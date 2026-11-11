//! Weather map data (#157, ADR-0009): radar tiles (RainViewer), satellite
//! tiles (NASA GIBS) and a forecast grid (Open-Meteo), fetched here so the
//! webview CSP stays closed.
//!
//! Commands take a layer id, a frame time and tile coordinates and build the
//! URL themselves: this is not a general proxy. Everything is cached under
//! `~/.forgetmenote-app/cache/weather-map/` (outside the vault), pruned by
//! age and size. Nothing runs unless the user turned the map on.

use crate::github;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime};

const RAINVIEWER_INDEX: &str = "https://api.rainviewer.com/public/weather-maps.json";
const GIBS_BASE: &str = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best";
const OPEN_METEO: &str = "https://api.open-meteo.com/v1/forecast";
const USER_AGENT: &str = "ForgetMeNote/1.0 (weather; local-first notes app)";

const RADAR_MAX_ZOOM: u8 = 7;
const SATELLITE_MAX_ZOOM: u8 = 6;
const INDEX_TTL: Duration = Duration::from_secs(5 * 60);
const GRID_TTL: Duration = Duration::from_secs(60 * 60);
const CACHE_MAX_AGE: Duration = Duration::from_secs(24 * 60 * 60);
const CACHE_MAX_BYTES: u64 = 64 * 1024 * 1024;
const PRUNE_EVERY: u32 = 60;

pub const GRID_COLS: usize = 11;
pub const GRID_ROWS: usize = 9;
const GRID_STEP_LON: f64 = 1.6;
const GRID_STEP_LAT: f64 = 1.1;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WeatherMapIndex {
    /// Unix seconds of the radar frames on offer, oldest first.
    pub radar_times: Vec<i64>,
    /// Set when the radar index could not be fetched; other layers still work.
    pub radar_error: Option<String>,
    pub fetched_at_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WeatherMapGrid {
    /// Row latitudes, north to south.
    pub lats: Vec<f64>,
    /// Column longitudes, west to east.
    pub lons: Vec<f64>,
    /// Unix seconds per hourly step.
    pub times: Vec<i64>,
    /// One row-major array (rows × cols) per time step; null where unknown.
    pub precipitation: Vec<Vec<Option<f32>>>,
    pub cloud_cover: Vec<Vec<Option<f32>>>,
    pub temperature: Vec<Vec<Option<f32>>>,
    pub wind_speed: Vec<Vec<Option<f32>>>,
    pub wind_direction: Vec<Vec<Option<f32>>>,
    /// "celsius" | "fahrenheit" (wind is always km/h, precipitation mm).
    pub units: String,
    pub fetched_at_ms: i64,
    /// True when the network failed and an older cached grid is returned.
    pub stale: bool,
}

struct RadarIndex {
    at: Instant,
    host: String,
    /// (unix seconds, path such as `/v2/radar/abc123`).
    frames: Vec<(i64, String)>,
}

static RADAR_INDEX: Mutex<Option<RadarIndex>> = Mutex::new(None);
static WRITES: AtomicU32 = AtomicU32::new(0);

fn now_ms() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

fn http_client() -> Result<reqwest::blocking::Client, String> {
    reqwest::blocking::Client::builder()
        .timeout(Duration::from_secs(20))
        .user_agent(USER_AGENT)
        .build()
        .map_err(|e| format!("weather map http client: {e}"))
}

fn map_enabled() -> Result<(), String> {
    let config = github::load_config()?;
    if config.weather_map_enabled == Some(true) {
        Ok(())
    } else {
        Err("Weather map is turned off".into())
    }
}

fn cache_dir() -> Result<PathBuf, String> {
    let dir = github::app_data_dir()?.join("cache").join("weather-map");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

/// GIBS layer for a satellite id; unknown ids are rejected.
fn satellite_layer(id: &str) -> Option<&'static str> {
    match id {
        "sat-goes-east" => Some("GOES-East_ABI_Band13_Clean_Infrared"),
        "sat-goes-west" => Some("GOES-West_ABI_Band13_Clean_Infrared"),
        "sat-himawari" => Some("Himawari_AHI_Band13_Clean_Infrared"),
        _ => None,
    }
}

fn tile_in_range(z: u8, x: u32, y: u32, max_zoom: u8) -> bool {
    z <= max_zoom && x < (1u32 << z) && y < (1u32 << z)
}

/// The index names the tile host and frame paths; only accept what looks
/// like RainViewer so a tampered index cannot point us elsewhere.
fn rainviewer_tile_url(host: &str, path: &str, z: u8, x: u32, y: u32) -> Option<String> {
    let host_ok = host
        .strip_prefix("https://")
        .map(|h| {
            (h == "rainviewer.com" || h.ends_with(".rainviewer.com"))
                && h.chars()
                    .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-')
        })
        .unwrap_or(false);
    let path_ok = path.starts_with("/v2/radar/")
        && path.len() < 80
        && path
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '/' || c == '_');
    if !host_ok || !path_ok {
        return None;
    }
    // 256 px tiles, colour scheme 2 (universal blue), smoothed, snow shown.
    Some(format!("{host}{path}/256/{z}/{x}/{y}/2/1_1.png"))
}

fn gibs_tile_url(layer: &str, time: i64, z: u8, x: u32, y: u32) -> Option<String> {
    if time <= 0 || time % 600 != 0 {
        return None;
    }
    let stamp = chrono::DateTime::from_timestamp(time, 0)?
        .format("%Y-%m-%dT%H:%M:%SZ")
        .to_string();
    Some(format!(
        "{GIBS_BASE}/{layer}/default/{stamp}/GoogleMapsCompatible_Level{SATELLITE_MAX_ZOOM}/{z}/{y}/{x}.png"
    ))
}

/// Lattice around a place, snapped to 0.5° so nearby places share a cache
/// entry and exact coordinates are not sent.
pub fn grid_axes(lat: f64, lon: f64) -> (Vec<f64>, Vec<f64>) {
    let snap = |v: f64| (v * 2.0).round() / 2.0;
    let half_lat = GRID_STEP_LAT * (GRID_ROWS as f64 - 1.0) / 2.0;
    let half_lon = GRID_STEP_LON * (GRID_COLS as f64 - 1.0) / 2.0;
    let clat = snap(lat.clamp(-84.0 + half_lat, 84.0 - half_lat));
    let clon = snap(lon.clamp(-180.0, 180.0));
    let lats = (0..GRID_ROWS)
        .map(|r| clat + half_lat - r as f64 * GRID_STEP_LAT)
        .collect();
    let lons = (0..GRID_COLS)
        .map(|c| {
            let v = clon - half_lon + c as f64 * GRID_STEP_LON;
            // Keep longitudes in -180..180 for the API.
            ((v + 540.0).rem_euclid(360.0)) - 180.0
        })
        .collect();
    (lats, lons)
}

fn read_fresh(path: &Path, max_age: Duration) -> Option<Vec<u8>> {
    let meta = fs::metadata(path).ok()?;
    let age = SystemTime::now()
        .duration_since(meta.modified().ok()?)
        .unwrap_or(Duration::ZERO);
    if age > max_age {
        return None;
    }
    fs::read(path).ok()
}

/// Drop files past `max_age`, then the oldest until the total fits.
fn prune(dir: &Path, max_bytes: u64, max_age: Duration) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    let now = SystemTime::now();
    let mut files: Vec<(SystemTime, u64, PathBuf)> = Vec::new();
    for entry in entries.flatten() {
        let Ok(meta) = entry.metadata() else { continue };
        if !meta.is_file() {
            continue;
        }
        let modified = meta.modified().unwrap_or(now);
        if now.duration_since(modified).unwrap_or(Duration::ZERO) > max_age {
            let _ = fs::remove_file(entry.path());
        } else {
            files.push((modified, meta.len(), entry.path()));
        }
    }
    let mut total: u64 = files.iter().map(|f| f.1).sum();
    files.sort_by_key(|f| f.0);
    for (_, len, path) in files {
        if total <= max_bytes {
            break;
        }
        if fs::remove_file(&path).is_ok() {
            total = total.saturating_sub(len);
        }
    }
}

fn store(dir: &Path, name: &str, bytes: &[u8]) {
    let _ = fs::write(dir.join(name), bytes);
    if WRITES.fetch_add(1, Ordering::Relaxed) % PRUNE_EVERY == PRUNE_EVERY - 1 {
        prune(dir, CACHE_MAX_BYTES, CACHE_MAX_AGE);
    }
}

#[derive(Deserialize)]
struct RvFrame {
    time: i64,
    path: String,
}
#[derive(Deserialize)]
struct RvRadar {
    #[serde(default)]
    past: Vec<RvFrame>,
    #[serde(default)]
    nowcast: Vec<RvFrame>,
}
#[derive(Deserialize)]
struct RvIndex {
    host: String,
    radar: RvRadar,
}

fn parse_radar_index(body: &str) -> Result<(String, Vec<(i64, String)>), String> {
    let parsed: RvIndex = serde_json::from_str(body).map_err(|e| format!("radar index: {e}"))?;
    let mut frames: Vec<(i64, String)> = parsed
        .radar
        .past
        .into_iter()
        .chain(parsed.radar.nowcast)
        .filter(|f| f.time > 0)
        .map(|f| (f.time, f.path))
        .collect();
    frames.sort_by_key(|f| f.0);
    frames.dedup_by_key(|f| f.0);
    Ok((parsed.host, frames))
}

fn radar_frames(force: bool) -> Result<(String, Vec<(i64, String)>), String> {
    if !force {
        if let Ok(guard) = RADAR_INDEX.lock() {
            if let Some(hit) = guard.as_ref() {
                if hit.at.elapsed() < INDEX_TTL {
                    return Ok((hit.host.clone(), hit.frames.clone()));
                }
            }
        }
    }
    let body = http_client()?
        .get(RAINVIEWER_INDEX)
        .send()
        .and_then(|r| r.error_for_status())
        .and_then(|r| r.text())
        .map_err(|e| format!("radar index: {e}"))?;
    let (host, frames) = parse_radar_index(&body)?;
    if let Ok(mut guard) = RADAR_INDEX.lock() {
        *guard = Some(RadarIndex {
            at: Instant::now(),
            host: host.clone(),
            frames: frames.clone(),
        });
    }
    Ok((host, frames))
}

fn index_inner() -> Result<WeatherMapIndex, String> {
    map_enabled()?;
    let (radar_times, radar_error) = match radar_frames(false) {
        Ok((_, frames)) => (frames.into_iter().map(|f| f.0).collect(), None),
        Err(e) => (Vec::new(), Some(e)),
    };
    Ok(WeatherMapIndex {
        radar_times,
        radar_error,
        fetched_at_ms: now_ms(),
    })
}

fn tile_inner(layer: String, time: i64, z: u8, x: u32, y: u32) -> Result<Vec<u8>, String> {
    map_enabled()?;
    let satellite = satellite_layer(&layer);
    let max_zoom = if layer == "radar" {
        RADAR_MAX_ZOOM
    } else if satellite.is_some() {
        SATELLITE_MAX_ZOOM
    } else {
        return Err("Unknown map layer".into());
    };
    if !tile_in_range(z, x, y, max_zoom) || time <= 0 {
        return Err("Tile out of range".into());
    }
    let dir = cache_dir()?;
    let name = format!("{layer}_{time}_{z}_{x}_{y}.png");
    if let Some(bytes) = read_fresh(&dir.join(&name), CACHE_MAX_AGE) {
        return Ok(bytes);
    }
    let url = if let Some(gibs) = satellite {
        gibs_tile_url(gibs, time, z, x, y).ok_or("Bad frame time")?
    } else {
        let find =
            |frames: &[(i64, String)]| frames.iter().find(|f| f.0 == time).map(|f| f.1.clone());
        let (mut host, frames) = radar_frames(false)?;
        let mut path = find(&frames);
        if path.is_none() {
            let (h, fresh) = radar_frames(true)?;
            host = h;
            path = find(&fresh);
        }
        let path = path.ok_or("Radar frame is no longer available")?;
        rainviewer_tile_url(&host, &path, z, x, y).ok_or("Unexpected radar tile address")?
    };
    let resp = http_client()?
        .get(&url)
        .send()
        .map_err(|e| format!("map tile: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("map tile: HTTP {}", resp.status().as_u16()));
    }
    let bytes = resp.bytes().map_err(|e| format!("map tile: {e}"))?;
    // PNG signature: never hand an error page to the image decoder.
    if bytes.len() < 8 || &bytes[..8] != b"\x89PNG\r\n\x1a\n" || bytes.len() > 4 * 1024 * 1024 {
        return Err("map tile: not an image".into());
    }
    store(&dir, &name, &bytes);
    Ok(bytes.to_vec())
}

fn parse_grid(
    body: &str,
    lats: Vec<f64>,
    lons: Vec<f64>,
    units: &str,
) -> Result<WeatherMapGrid, String> {
    let value: serde_json::Value =
        serde_json::from_str(body).map_err(|e| format!("forecast grid: {e}"))?;
    // One object per coordinate (a single coordinate would not be an array).
    let points: Vec<&serde_json::Value> = match &value {
        serde_json::Value::Array(a) => a.iter().collect(),
        other => vec![other],
    };
    let cells = lats.len() * lons.len();
    if points.len() != cells {
        return Err(format!(
            "forecast grid: expected {cells} points, got {}",
            points.len()
        ));
    }
    let times: Vec<i64> = points[0]["hourly"]["time"]
        .as_array()
        .ok_or("forecast grid: no time axis")?
        .iter()
        .filter_map(|t| t.as_i64())
        .collect();
    if times.is_empty() {
        return Err("forecast grid: empty time axis".into());
    }
    let field = |name: &str| -> Vec<Vec<Option<f32>>> {
        (0..times.len())
            .map(|t| {
                points
                    .iter()
                    .map(|p| p["hourly"][name][t].as_f64().map(|v| v as f32))
                    .collect()
            })
            .collect()
    };
    Ok(WeatherMapGrid {
        precipitation: field("precipitation"),
        cloud_cover: field("cloud_cover"),
        temperature: field("temperature_2m"),
        wind_speed: field("wind_speed_10m"),
        wind_direction: field("wind_direction_10m"),
        lats,
        lons,
        times,
        units: units.to_string(),
        fetched_at_ms: now_ms(),
        stale: false,
    })
}

fn grid_inner(latitude: f64, longitude: f64) -> Result<WeatherMapGrid, String> {
    map_enabled()?;
    if !latitude.is_finite() || !longitude.is_finite() || latitude.abs() > 90.0 {
        return Err("Bad coordinates".into());
    }
    let config = github::load_config()?;
    let units = crate::weather::weather_prefs_view(&config).units;
    let (lats, lons) = grid_axes(latitude, longitude);
    let dir = cache_dir()?;
    let name = format!(
        "grid_{:.1}_{:.1}_{units}.json",
        lats[GRID_ROWS / 2],
        lons[GRID_COLS / 2]
    );
    let file = dir.join(&name);
    let read = |max_age: Duration| -> Option<WeatherMapGrid> {
        read_fresh(&file, max_age).and_then(|b| serde_json::from_slice(&b).ok())
    };
    if let Some(hit) = read(GRID_TTL) {
        return Ok(hit);
    }
    // Row-major: every latitude paired with every longitude.
    let mut lat_list = Vec::with_capacity(GRID_ROWS * GRID_COLS);
    let mut lon_list = Vec::with_capacity(GRID_ROWS * GRID_COLS);
    for la in &lats {
        for lo in &lons {
            lat_list.push(format!("{la:.2}"));
            lon_list.push(format!("{lo:.2}"));
        }
    }
    let fetched = (|| -> Result<WeatherMapGrid, String> {
        let body = http_client()?
            .get(OPEN_METEO)
            .query(&[
                ("latitude", lat_list.join(",")),
                ("longitude", lon_list.join(",")),
                (
                    "hourly",
                    "precipitation,cloud_cover,temperature_2m,wind_speed_10m,wind_direction_10m"
                        .to_string(),
                ),
                ("past_hours", "3".to_string()),
                ("forecast_hours", "48".to_string()),
                ("timeformat", "unixtime".to_string()),
                ("temperature_unit", units.clone()),
                ("wind_speed_unit", "kmh".to_string()),
            ])
            .send()
            .and_then(|r| r.error_for_status())
            .and_then(|r| r.text())
            .map_err(|e| format!("forecast grid: {e}"))?;
        parse_grid(&body, lats.clone(), lons.clone(), &units)
    })();
    match fetched {
        Ok(grid) => {
            if let Ok(bytes) = serde_json::to_vec(&grid) {
                store(&dir, &name, &bytes);
            }
            Ok(grid)
        }
        // Offline: an older grid is better than none, and says so.
        Err(e) => match read(CACHE_MAX_AGE) {
            Some(mut old) => {
                old.stale = true;
                Ok(old)
            }
            None => Err(e),
        },
    }
}

async fn blocking<T: Send + 'static>(
    work: impl FnOnce() -> Result<T, String> + Send + 'static + std::panic::UnwindSafe,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(move || crate::crash::catch_panic(work))
        .await
        .map_err(|e| format!("weather map task: {e}"))?
}

#[tauri::command]
pub async fn weather_map_index() -> Result<WeatherMapIndex, String> {
    blocking(index_inner).await
}

#[tauri::command]
pub async fn weather_map_tile(
    layer: String,
    time: i64,
    z: u8,
    x: u32,
    y: u32,
) -> Result<tauri::ipc::Response, String> {
    let bytes = blocking(move || tile_inner(layer, time, z, x, y)).await?;
    Ok(tauri::ipc::Response::new(bytes))
}

#[tauri::command]
pub async fn weather_map_grid(latitude: f64, longitude: f64) -> Result<WeatherMapGrid, String> {
    blocking(move || grid_inner(latitude, longitude)).await
}

/// Turn the map on or off. Off also forgets the radar index and deletes
/// the cache, so nothing from the extra hosts stays behind.
#[tauri::command]
pub async fn set_weather_map_enabled(enabled: bool) -> Result<bool, String> {
    blocking(move || {
        let mut config = github::load_config()?;
        config.weather_map_enabled = Some(enabled);
        github::save_config(&config)?;
        if !enabled {
            if let Ok(mut guard) = RADAR_INDEX.lock() {
                *guard = None;
            }
            if let Ok(dir) = cache_dir() {
                let _ = fs::remove_dir_all(dir);
            }
        }
        Ok(enabled)
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn satellite_ids_are_a_closed_list() {
        assert!(satellite_layer("sat-goes-east").is_some());
        assert!(satellite_layer("sat-himawari").is_some());
        assert!(satellite_layer("radar").is_none());
        assert!(satellite_layer("../etc").is_none());
    }

    #[test]
    fn tiles_must_exist_at_their_zoom() {
        assert!(tile_in_range(0, 0, 0, 7));
        assert!(tile_in_range(7, 127, 127, 7));
        assert!(!tile_in_range(7, 128, 0, 7));
        assert!(!tile_in_range(8, 0, 0, 7));
        assert!(!tile_in_range(3, 0, 8, 7));
    }

    #[test]
    fn radar_urls_only_point_at_rainviewer() {
        let ok = rainviewer_tile_url(
            "https://tilecache.rainviewer.com",
            "/v2/radar/abc123",
            5,
            17,
            11,
        );
        assert_eq!(
            ok.as_deref(),
            Some("https://tilecache.rainviewer.com/v2/radar/abc123/256/5/17/11/2/1_1.png")
        );
        for (host, path) in [
            ("http://tilecache.rainviewer.com", "/v2/radar/abc"),
            ("https://evil.example", "/v2/radar/abc"),
            ("https://rainviewer.com.evil.example", "/v2/radar/abc"),
            (
                "https://tilecache.rainviewer.com@evil.example",
                "/v2/radar/abc",
            ),
            ("https://tilecache.rainviewer.com", "/v2/radar/../../x"),
            ("https://tilecache.rainviewer.com", "/other/abc"),
            ("https://tilecache.rainviewer.com", "/v2/radar/abc?x=1"),
        ] {
            assert!(
                rainviewer_tile_url(host, path, 5, 1, 1).is_none(),
                "{host}{path}"
            );
        }
    }

    #[test]
    fn gibs_urls_use_ten_minute_frames_and_row_before_column() {
        // 2026-11-11T12:00:00Z
        let t = 1_794_398_400;
        let url = gibs_tile_url("GOES-East_ABI_Band13_Clean_Infrared", t, 5, 9, 12).unwrap();
        assert_eq!(
            url,
            "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/GOES-East_ABI_Band13_Clean_Infrared/default/2026-11-11T12:00:00Z/GoogleMapsCompatible_Level6/5/12/9.png"
        );
        assert!(gibs_tile_url("x", t + 60, 5, 9, 12).is_none());
        assert!(gibs_tile_url("x", 0, 5, 9, 12).is_none());
    }

    #[test]
    fn grid_is_centred_snapped_and_ordered() {
        let (lats, lons) = grid_axes(45.47, 9.19);
        assert_eq!(lats.len(), GRID_ROWS);
        assert_eq!(lons.len(), GRID_COLS);
        assert!((lats[GRID_ROWS / 2] - 45.5).abs() < 1e-9);
        assert!((lons[GRID_COLS / 2] - 9.0).abs() < 1e-9);
        assert!(lats.windows(2).all(|w| w[0] > w[1]), "north to south");
        assert!(lons.windows(2).all(|w| w[0] < w[1]), "west to east");
        // Nearby places share the lattice (and so the cache entry).
        assert_eq!(grid_axes(45.60, 9.05), grid_axes(45.47, 9.19));
        // Poles and the date line stay inside valid coordinates.
        let (plats, _) = grid_axes(89.0, 0.0);
        assert!(plats.iter().all(|v| v.abs() <= 90.0));
        let (_, dlons) = grid_axes(0.0, 179.0);
        assert!(dlons.iter().all(|v| (-180.0..=180.0).contains(v)));
    }

    #[test]
    fn radar_index_parses_and_orders_frames() {
        let body = r#"{"version":"2.0","generated":1,"host":"https://tilecache.rainviewer.com",
            "radar":{"past":[{"time":200,"path":"/v2/radar/b"},{"time":100,"path":"/v2/radar/a"}],"nowcast":[]},
            "satellite":{"infrared":[]}}"#;
        let (host, frames) = parse_radar_index(body).unwrap();
        assert_eq!(host, "https://tilecache.rainviewer.com");
        assert_eq!(
            frames,
            vec![(100, "/v2/radar/a".into()), (200, "/v2/radar/b".into())]
        );
        assert!(parse_radar_index("<html>").is_err());
    }

    #[test]
    fn grid_response_becomes_row_major_fields() {
        let point = |p: f64| {
            format!(
                r#"{{"hourly":{{"time":[10,20],"precipitation":[{p},null],"cloud_cover":[50,60],
                "temperature_2m":[1.5,2.5],"wind_speed_10m":[3,4],"wind_direction_10m":[90,180]}}}}"#
            )
        };
        let body = format!(
            "[{},{},{},{}]",
            point(0.0),
            point(1.0),
            point(2.0),
            point(3.0)
        );
        let grid = parse_grid(&body, vec![2.0, 1.0], vec![5.0, 6.0], "celsius").unwrap();
        assert_eq!(grid.times, vec![10, 20]);
        assert_eq!(
            grid.precipitation[0],
            vec![Some(0.0), Some(1.0), Some(2.0), Some(3.0)]
        );
        assert_eq!(grid.precipitation[1], vec![None, None, None, None]);
        assert_eq!(grid.wind_direction[1][3], Some(180.0));
        // A response for the wrong number of points is refused.
        assert!(parse_grid(&body, vec![1.0], vec![5.0, 6.0], "celsius").is_err());
    }

    #[test]
    fn prune_drops_oldest_until_under_the_cap() {
        let dir = std::env::temp_dir().join(format!("fmn-wmap-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        for i in 0..5 {
            fs::write(dir.join(format!("f{i}.png")), vec![0u8; 100]).unwrap();
            std::thread::sleep(Duration::from_millis(15));
        }
        prune(&dir, 250, Duration::from_secs(3600));
        let mut left: Vec<String> = fs::read_dir(&dir)
            .unwrap()
            .flatten()
            .map(|e| e.file_name().to_string_lossy().into_owned())
            .collect();
        left.sort();
        assert_eq!(left, vec!["f3.png", "f4.png"]);
        prune(&dir, 250, Duration::ZERO);
        assert_eq!(fs::read_dir(&dir).unwrap().count(), 0);
        let _ = fs::remove_dir_all(&dir);
    }
}
