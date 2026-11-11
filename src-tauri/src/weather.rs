//! Open-Meteo weather (#99, #153): geocode, rich forecast, air quality.
//!
//! APIs (no key):
//! - Geocoding: `https://geocoding-api.open-meteo.com/v1/search`
//! - Forecast: `https://api.open-meteo.com/v1/forecast`
//! - Air quality: `https://air-quality-api.open-meteo.com/v1/air-quality`
//!
//! Network runs only when the user has saved a place (or is searching).
//! Map / radar tiles are deferred to #157.

use crate::github::{self, AppConfig};
use serde::{Deserialize, Serialize};
use std::sync::Mutex;
use std::time::{Duration, Instant};

const GEOCODE_URL: &str = "https://geocoding-api.open-meteo.com/v1/search";
const FORECAST_URL: &str = "https://api.open-meteo.com/v1/forecast";
const AIR_QUALITY_URL: &str = "https://air-quality-api.open-meteo.com/v1/air-quality";
const CACHE_TTL: Duration = Duration::from_secs(45 * 60);
const USER_AGENT: &str = "ForgetMeNote/1.0 (weather; local-first notes app)";
const MAX_SAVED_PLACES: usize = 8;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WeatherPlace {
    pub id: i64,
    pub name: String,
    pub country: Option<String>,
    pub admin1: Option<String>,
    pub latitude: f64,
    pub longitude: f64,
    pub label: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct WeatherSavedPlace {
    pub label: String,
    pub latitude: f64,
    pub longitude: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WeatherCurrent {
    pub temperature: f64,
    pub weather_code: i32,
    pub wind_speed: Option<f64>,
    pub time: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub feels_like: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub humidity: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pressure: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub visibility: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cloud_cover: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub wind_direction: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub wind_gusts: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub dew_point: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub uv_index: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub is_day: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub precipitation: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WeatherHourly {
    pub time: String,
    pub temperature: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub feels_like: Option<f64>,
    pub weather_code: i32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub precip_probability: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub precip: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub wind_speed: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub uv_index: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub is_day: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WeatherMinutely {
    pub time: String,
    pub precipitation: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WeatherDaily {
    pub date: String,
    pub weather_code: i32,
    pub temp_max: f64,
    pub temp_min: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sunrise: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sunset: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub precip_sum: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub precip_probability: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub wind_max: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub uv_max: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WeatherAirQuality {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub european_aqi: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub us_aqi: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pm25: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pm10: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ozone: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub time: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WeatherForecast {
    pub place_label: String,
    pub latitude: f64,
    pub longitude: f64,
    pub units: String,
    pub current: WeatherCurrent,
    pub daily: Vec<WeatherDaily>,
    #[serde(default)]
    pub hourly: Vec<WeatherHourly>,
    #[serde(default)]
    pub minutely: Vec<WeatherMinutely>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub air_quality: Option<WeatherAirQuality>,
    pub fetched_at_ms: i64,
    pub cached: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WeatherPrefsView {
    pub enabled: bool,
    pub place_label: Option<String>,
    pub latitude: Option<f64>,
    pub longitude: Option<f64>,
    pub units: String,
    #[serde(default)]
    pub saved_places: Vec<WeatherSavedPlace>,
}

struct ForecastCache {
    key: String,
    forecast: WeatherForecast,
    at: Instant,
}

static FORECAST_CACHE: Mutex<Option<ForecastCache>> = Mutex::new(None);

fn http_client() -> Result<reqwest::blocking::Client, String> {
    reqwest::blocking::Client::builder()
        .timeout(Duration::from_secs(25))
        .user_agent(USER_AGENT)
        .build()
        .map_err(|e| format!("weather http client: {e}"))
}

fn place_label(name: &str, admin1: Option<&str>, country: Option<&str>) -> String {
    let mut parts = vec![name.trim().to_string()];
    if let Some(a) = admin1.map(str::trim).filter(|s| !s.is_empty()) {
        parts.push(a.to_string());
    }
    if let Some(c) = country.map(str::trim).filter(|s| !s.is_empty()) {
        parts.push(c.to_string());
    }
    parts.join(", ")
}

fn normalize_units(raw: Option<&str>) -> String {
    match raw.map(|s| s.trim().to_ascii_lowercase()).as_deref() {
        Some("fahrenheit") | Some("f") => "fahrenheit".into(),
        _ => "celsius".into(),
    }
}

fn same_place(a: &WeatherSavedPlace, lat: f64, lon: f64) -> bool {
    (a.latitude - lat).abs() < 0.00015 && (a.longitude - lon).abs() < 0.00015
}

fn saved_places_from_config(config: &AppConfig) -> Vec<WeatherSavedPlace> {
    let mut places = config.weather_saved_places.clone().unwrap_or_default();
    // Ensure primary scalar place is in the list (migration / Brief primary).
    if let (Some(label), Some(lat), Some(lon)) = (
        config
            .weather_place_label
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty()),
        config.weather_latitude,
        config.weather_longitude,
    ) {
        if !places.iter().any(|p| same_place(p, lat, lon)) {
            places.insert(
                0,
                WeatherSavedPlace {
                    label: label.to_string(),
                    latitude: lat,
                    longitude: lon,
                },
            );
        }
    }
    places.truncate(MAX_SAVED_PLACES);
    places
}

pub fn weather_prefs_view(config: &AppConfig) -> WeatherPrefsView {
    let lat = config.weather_latitude;
    let lon = config.weather_longitude;
    let label = config
        .weather_place_label
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string());
    let enabled = lat.is_some() && lon.is_some() && label.is_some();
    WeatherPrefsView {
        enabled,
        place_label: label,
        latitude: lat,
        longitude: lon,
        units: normalize_units(config.weather_units.as_deref()),
        saved_places: saved_places_from_config(config),
    }
}

#[tauri::command]
pub fn weather_geocode(query: String) -> Result<Vec<WeatherPlace>, String> {
    crate::crash::catch_panic(move || weather_geocode_inner(query))
}

fn weather_geocode_inner(query: String) -> Result<Vec<WeatherPlace>, String> {
    let q = query.trim();
    if q.is_empty() {
        return Ok(vec![]);
    }
    if q.chars().count() < 2 {
        return Err("Type at least 2 characters".into());
    }
    let client = http_client()?;
    let resp = client
        .get(GEOCODE_URL)
        .query(&[
            ("name", q),
            ("count", "8"),
            ("language", "en"),
            ("format", "json"),
        ])
        .send()
        .map_err(|e| format!("geocode request failed: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("geocode HTTP {}", resp.status()));
    }
    #[derive(Deserialize)]
    struct GeoResponse {
        results: Option<Vec<GeoHit>>,
    }
    #[derive(Deserialize)]
    struct GeoHit {
        id: i64,
        name: String,
        latitude: f64,
        longitude: f64,
        country: Option<String>,
        admin1: Option<String>,
    }
    let parsed: GeoResponse = resp
        .json()
        .map_err(|e| format!("geocode parse failed: {e}"))?;
    Ok(parsed
        .results
        .unwrap_or_default()
        .into_iter()
        .map(|h| {
            let label = place_label(h.name.as_str(), h.admin1.as_deref(), h.country.as_deref());
            WeatherPlace {
                id: h.id,
                name: h.name,
                country: h.country,
                admin1: h.admin1,
                latitude: h.latitude,
                longitude: h.longitude,
                label,
            }
        })
        .collect())
}

#[tauri::command]
pub fn weather_forecast(
    force: Option<bool>,
    latitude: Option<f64>,
    longitude: Option<f64>,
    place_label: Option<String>,
) -> Result<WeatherForecast, String> {
    crate::crash::catch_panic(move || {
        weather_forecast_inner(force.unwrap_or(false), latitude, longitude, place_label)
    })
}

fn weather_forecast_inner(
    force: bool,
    latitude: Option<f64>,
    longitude: Option<f64>,
    place_label_override: Option<String>,
) -> Result<WeatherForecast, String> {
    let config = github::load_config()?;
    let prefs = weather_prefs_view(&config);
    let (lat, lon, label) = match (
        latitude.or(prefs.latitude),
        longitude.or(prefs.longitude),
        place_label_override
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .or(prefs.place_label.clone()),
    ) {
        (Some(la), Some(lo), Some(lb)) => (la, lo, lb),
        _ => return Err("No weather location set".into()),
    };
    let units = prefs.units;
    let cache_key = format!("{lat:.4}:{lon:.4}:{units}");
    if !force {
        if let Ok(guard) = FORECAST_CACHE.lock() {
            if let Some(hit) = guard.as_ref() {
                if hit.key == cache_key && hit.at.elapsed() < CACHE_TTL {
                    let mut cached = hit.forecast.clone();
                    cached.cached = true;
                    return Ok(cached);
                }
            }
        }
    }

    let client = http_client()?;
    let temp_unit = if units == "fahrenheit" {
        "fahrenheit"
    } else {
        "celsius"
    };
    let wind_unit = if units == "fahrenheit" { "mph" } else { "kmh" };
    let precip_unit = if units == "fahrenheit" { "inch" } else { "mm" };

    let resp = client
        .get(FORECAST_URL)
        .query(&[
            ("latitude", lat.to_string()),
            ("longitude", lon.to_string()),
            (
                "current",
                "temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,cloud_cover,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m,visibility".into(),
            ),
            (
                "hourly",
                "temperature_2m,apparent_temperature,precipitation_probability,precipitation,weather_code,wind_speed_10m,uv_index,is_day,dewpoint_2m".into(),
            ),
            (
                "daily",
                "weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max,precipitation_sum,precipitation_probability_max,wind_speed_10m_max".into(),
            ),
            ("minutely_15", "precipitation".into()),
            ("timezone", "auto".into()),
            ("forecast_days", "14".into()),
            ("forecast_hours", "48".into()),
            ("temperature_unit", temp_unit.into()),
            ("wind_speed_unit", wind_unit.into()),
            ("precipitation_unit", precip_unit.into()),
        ])
        .send()
        .map_err(|e| format!("forecast request failed: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("forecast HTTP {}", resp.status()));
    }

    #[derive(Deserialize)]
    struct ForecastResponse {
        current: OmniCurrent,
        hourly: OmniHourly,
        daily: OmniDaily,
        minutely_15: Option<OmniMinutely>,
    }
    #[derive(Deserialize)]
    struct OmniCurrent {
        time: Option<String>,
        temperature_2m: f64,
        weather_code: i32,
        wind_speed_10m: Option<f64>,
        relative_humidity_2m: Option<f64>,
        apparent_temperature: Option<f64>,
        is_day: Option<i32>,
        precipitation: Option<f64>,
        cloud_cover: Option<f64>,
        pressure_msl: Option<f64>,
        wind_direction_10m: Option<f64>,
        wind_gusts_10m: Option<f64>,
        visibility: Option<f64>,
    }
    #[derive(Deserialize)]
    struct OmniHourly {
        time: Vec<String>,
        temperature_2m: Vec<f64>,
        apparent_temperature: Option<Vec<f64>>,
        precipitation_probability: Option<Vec<Option<f64>>>,
        precipitation: Option<Vec<f64>>,
        weather_code: Vec<i32>,
        wind_speed_10m: Option<Vec<f64>>,
        uv_index: Option<Vec<f64>>,
        is_day: Option<Vec<i32>>,
        dewpoint_2m: Option<Vec<f64>>,
    }
    #[derive(Deserialize)]
    struct OmniDaily {
        time: Vec<String>,
        weather_code: Vec<i32>,
        temperature_2m_max: Vec<f64>,
        temperature_2m_min: Vec<f64>,
        sunrise: Option<Vec<String>>,
        sunset: Option<Vec<String>>,
        uv_index_max: Option<Vec<f64>>,
        precipitation_sum: Option<Vec<f64>>,
        precipitation_probability_max: Option<Vec<Option<f64>>>,
        wind_speed_10m_max: Option<Vec<f64>>,
    }
    #[derive(Deserialize)]
    struct OmniMinutely {
        time: Vec<String>,
        precipitation: Vec<f64>,
    }

    let parsed: ForecastResponse = resp
        .json()
        .map_err(|e| format!("forecast parse failed: {e}"))?;

    let n_daily = parsed
        .daily
        .time
        .len()
        .min(parsed.daily.weather_code.len())
        .min(parsed.daily.temperature_2m_max.len())
        .min(parsed.daily.temperature_2m_min.len());
    let mut daily = Vec::with_capacity(n_daily);
    for i in 0..n_daily {
        daily.push(WeatherDaily {
            date: parsed.daily.time[i].clone(),
            weather_code: parsed.daily.weather_code[i],
            temp_max: parsed.daily.temperature_2m_max[i],
            temp_min: parsed.daily.temperature_2m_min[i],
            sunrise: parsed
                .daily
                .sunrise
                .as_ref()
                .and_then(|v| v.get(i).cloned()),
            sunset: parsed.daily.sunset.as_ref().and_then(|v| v.get(i).cloned()),
            precip_sum: parsed
                .daily
                .precipitation_sum
                .as_ref()
                .and_then(|v| v.get(i).copied()),
            precip_probability: parsed
                .daily
                .precipitation_probability_max
                .as_ref()
                .and_then(|v| v.get(i).copied())
                .flatten(),
            wind_max: parsed
                .daily
                .wind_speed_10m_max
                .as_ref()
                .and_then(|v| v.get(i).copied()),
            uv_max: parsed
                .daily
                .uv_index_max
                .as_ref()
                .and_then(|v| v.get(i).copied()),
        });
    }

    let n_hourly = parsed
        .hourly
        .time
        .len()
        .min(parsed.hourly.temperature_2m.len())
        .min(parsed.hourly.weather_code.len())
        .min(48);
    let mut hourly = Vec::with_capacity(n_hourly);
    for i in 0..n_hourly {
        hourly.push(WeatherHourly {
            time: parsed.hourly.time[i].clone(),
            temperature: parsed.hourly.temperature_2m[i],
            feels_like: parsed
                .hourly
                .apparent_temperature
                .as_ref()
                .and_then(|v| v.get(i).copied()),
            weather_code: parsed.hourly.weather_code[i],
            precip_probability: parsed
                .hourly
                .precipitation_probability
                .as_ref()
                .and_then(|v| v.get(i).copied())
                .flatten(),
            precip: parsed
                .hourly
                .precipitation
                .as_ref()
                .and_then(|v| v.get(i).copied()),
            wind_speed: parsed
                .hourly
                .wind_speed_10m
                .as_ref()
                .and_then(|v| v.get(i).copied()),
            uv_index: parsed
                .hourly
                .uv_index
                .as_ref()
                .and_then(|v| v.get(i).copied()),
            is_day: parsed
                .hourly
                .is_day
                .as_ref()
                .and_then(|v| v.get(i).copied())
                .map(|v| v == 1),
        });
    }

    let minutely = parsed
        .minutely_15
        .map(|m| {
            let n = m.time.len().min(m.precipitation.len()).min(8);
            (0..n)
                .map(|i| WeatherMinutely {
                    time: m.time[i].clone(),
                    precipitation: m.precipitation[i],
                })
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();

    let dew_point = parsed
        .hourly
        .dewpoint_2m
        .as_ref()
        .and_then(|v| v.first().copied());
    let uv_now = hourly.first().and_then(|h| h.uv_index);

    let air_quality = fetch_air_quality(&client, lat, lon).ok();

    let fetched_at_ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0);

    let forecast = WeatherForecast {
        place_label: label,
        latitude: lat,
        longitude: lon,
        units,
        current: WeatherCurrent {
            temperature: parsed.current.temperature_2m,
            weather_code: parsed.current.weather_code,
            wind_speed: parsed.current.wind_speed_10m,
            time: parsed.current.time,
            feels_like: parsed.current.apparent_temperature,
            humidity: parsed.current.relative_humidity_2m,
            pressure: parsed.current.pressure_msl,
            visibility: parsed.current.visibility,
            cloud_cover: parsed.current.cloud_cover,
            wind_direction: parsed.current.wind_direction_10m,
            wind_gusts: parsed.current.wind_gusts_10m,
            dew_point,
            uv_index: uv_now,
            is_day: parsed.current.is_day.map(|v| v == 1),
            precipitation: parsed.current.precipitation,
        },
        daily,
        hourly,
        minutely,
        air_quality,
        fetched_at_ms,
        cached: false,
    };

    if let Ok(mut guard) = FORECAST_CACHE.lock() {
        *guard = Some(ForecastCache {
            key: cache_key,
            forecast: forecast.clone(),
            at: Instant::now(),
        });
    }
    Ok(forecast)
}

fn fetch_air_quality(
    client: &reqwest::blocking::Client,
    lat: f64,
    lon: f64,
) -> Result<WeatherAirQuality, String> {
    let resp = client
        .get(AIR_QUALITY_URL)
        .query(&[
            ("latitude", lat.to_string()),
            ("longitude", lon.to_string()),
            ("current", "european_aqi,us_aqi,pm2_5,pm10,ozone".into()),
        ])
        .send()
        .map_err(|e| format!("air quality request failed: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("air quality HTTP {}", resp.status()));
    }
    #[derive(Deserialize)]
    struct AqResponse {
        current: OmniAq,
    }
    #[derive(Deserialize)]
    struct OmniAq {
        time: Option<String>,
        european_aqi: Option<f64>,
        us_aqi: Option<f64>,
        pm2_5: Option<f64>,
        pm10: Option<f64>,
        ozone: Option<f64>,
    }
    let parsed: AqResponse = resp
        .json()
        .map_err(|e| format!("air quality parse failed: {e}"))?;
    Ok(WeatherAirQuality {
        european_aqi: parsed.current.european_aqi,
        us_aqi: parsed.current.us_aqi,
        pm25: parsed.current.pm2_5,
        pm10: parsed.current.pm10,
        ozone: parsed.current.ozone,
        time: parsed.current.time,
    })
}

#[tauri::command]
pub fn set_weather_prefs(
    place_label: Option<String>,
    latitude: Option<f64>,
    longitude: Option<f64>,
    units: Option<String>,
    saved_places: Option<Vec<WeatherSavedPlace>>,
    make_primary: Option<bool>,
) -> Result<WeatherPrefsView, String> {
    crate::crash::catch_panic(move || {
        set_weather_prefs_inner(
            place_label,
            latitude,
            longitude,
            units,
            saved_places,
            make_primary.unwrap_or(true),
        )
    })
}

fn set_weather_prefs_inner(
    place_label: Option<String>,
    latitude: Option<f64>,
    longitude: Option<f64>,
    units: Option<String>,
    saved_places: Option<Vec<WeatherSavedPlace>>,
    make_primary: bool,
) -> Result<WeatherPrefsView, String> {
    let mut config = github::load_config()?;
    let label = place_label
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());

    if let Some(list) = saved_places {
        let mut cleaned = Vec::new();
        for p in list {
            let lb = p.label.trim().to_string();
            if lb.is_empty() {
                continue;
            }
            if cleaned
                .iter()
                .any(|x: &WeatherSavedPlace| same_place(x, p.latitude, p.longitude))
            {
                continue;
            }
            cleaned.push(WeatherSavedPlace {
                label: lb,
                latitude: p.latitude,
                longitude: p.longitude,
            });
            if cleaned.len() >= MAX_SAVED_PLACES {
                break;
            }
        }
        config.weather_saved_places = Some(cleaned);
    }

    let clear = label.is_none() || latitude.is_none() || longitude.is_none();
    if clear && make_primary {
        // Clear primary only; keep saved list unless explicitly replaced above.
        config.weather_place_label = None;
        config.weather_latitude = None;
        config.weather_longitude = None;
    } else if let (Some(lb), Some(lat), Some(lon)) = (label, latitude, longitude) {
        if make_primary {
            config.weather_place_label = Some(lb.clone());
            config.weather_latitude = Some(lat);
            config.weather_longitude = Some(lon);
        }
        let mut places = saved_places_from_config(&config);
        if !places.iter().any(|p| same_place(p, lat, lon)) {
            places.insert(
                0,
                WeatherSavedPlace {
                    label: lb,
                    latitude: lat,
                    longitude: lon,
                },
            );
            places.truncate(MAX_SAVED_PLACES);
            config.weather_saved_places = Some(places);
        } else if make_primary {
            // Move primary to front.
            if let Some(idx) = places.iter().position(|p| same_place(p, lat, lon)) {
                let item = places.remove(idx);
                places.insert(0, item);
                config.weather_saved_places = Some(places);
            }
        }
    }

    if let Some(u) = units {
        config.weather_units = Some(normalize_units(Some(u.as_str())));
    }
    github::save_config(&config)?;
    if let Ok(mut guard) = FORECAST_CACHE.lock() {
        *guard = None;
    }
    Ok(weather_prefs_view(&config))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn place_label_joins_parts() {
        assert_eq!(
            place_label("Milan", Some("Lombardy"), Some("Italy")),
            "Milan, Lombardy, Italy"
        );
        assert_eq!(place_label("Paris", None, Some("France")), "Paris, France");
    }

    #[test]
    fn units_normalize() {
        assert_eq!(normalize_units(Some("F")), "fahrenheit");
        assert_eq!(normalize_units(Some("celsius")), "celsius");
        assert_eq!(normalize_units(None), "celsius");
    }

    #[test]
    fn same_place_tolerance() {
        let p = WeatherSavedPlace {
            label: "X".into(),
            latitude: 45.46,
            longitude: 9.18,
        };
        assert!(same_place(&p, 45.46005, 9.18005));
        assert!(!same_place(&p, 45.5, 9.18));
    }
}
