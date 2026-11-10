//! Open-Meteo weather (#99): geocode a city, fetch current + daily forecast.
//!
//! APIs (no key):
//! - Geocoding: `https://geocoding-api.open-meteo.com/v1/search`
//! - Forecast: `https://api.open-meteo.com/v1/forecast`
//!
//! Network runs only when the user has saved a place (or is searching).

use crate::github::{self, AppConfig};
use serde::{Deserialize, Serialize};
use std::sync::Mutex;
use std::time::{Duration, Instant};

const GEOCODE_URL: &str = "https://geocoding-api.open-meteo.com/v1/search";
const FORECAST_URL: &str = "https://api.open-meteo.com/v1/forecast";
const CACHE_TTL: Duration = Duration::from_secs(45 * 60);
const USER_AGENT: &str = "ForgetMeNote/1.0 (weather; local-first notes app)";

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

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WeatherCurrent {
    pub temperature: f64,
    pub weather_code: i32,
    pub wind_speed: Option<f64>,
    pub time: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WeatherDaily {
    pub date: String,
    pub weather_code: i32,
    pub temp_max: f64,
    pub temp_min: f64,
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
}

struct ForecastCache {
    key: String,
    forecast: WeatherForecast,
    at: Instant,
}

static FORECAST_CACHE: Mutex<Option<ForecastCache>> = Mutex::new(None);

fn http_client() -> Result<reqwest::blocking::Client, String> {
    reqwest::blocking::Client::builder()
        .timeout(Duration::from_secs(20))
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
pub fn weather_forecast(force: Option<bool>) -> Result<WeatherForecast, String> {
    crate::crash::catch_panic(move || weather_forecast_inner(force.unwrap_or(false)))
}

fn weather_forecast_inner(force: bool) -> Result<WeatherForecast, String> {
    let config = github::load_config()?;
    let prefs = weather_prefs_view(&config);
    let (lat, lon, label) = match (prefs.latitude, prefs.longitude, prefs.place_label.clone()) {
        (Some(la), Some(lo), Some(lb)) if prefs.enabled => (la, lo, lb),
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
    let resp = client
        .get(FORECAST_URL)
        .query(&[
            ("latitude", lat.to_string()),
            ("longitude", lon.to_string()),
            (
                "current",
                "temperature_2m,weather_code,wind_speed_10m".into(),
            ),
            (
                "daily",
                "weather_code,temperature_2m_max,temperature_2m_min".into(),
            ),
            ("timezone", "auto".into()),
            ("forecast_days", "7".into()),
            ("temperature_unit", temp_unit.into()),
            ("wind_speed_unit", wind_unit.into()),
        ])
        .send()
        .map_err(|e| format!("forecast request failed: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("forecast HTTP {}", resp.status()));
    }

    #[derive(Deserialize)]
    struct ForecastResponse {
        current: OmniCurrent,
        daily: OmniDaily,
    }
    #[derive(Deserialize)]
    struct OmniCurrent {
        time: Option<String>,
        temperature_2m: f64,
        weather_code: i32,
        wind_speed_10m: Option<f64>,
    }
    #[derive(Deserialize)]
    struct OmniDaily {
        time: Vec<String>,
        weather_code: Vec<i32>,
        temperature_2m_max: Vec<f64>,
        temperature_2m_min: Vec<f64>,
    }

    let parsed: ForecastResponse = resp
        .json()
        .map_err(|e| format!("forecast parse failed: {e}"))?;

    let n = parsed
        .daily
        .time
        .len()
        .min(parsed.daily.weather_code.len())
        .min(parsed.daily.temperature_2m_max.len())
        .min(parsed.daily.temperature_2m_min.len());
    let mut daily = Vec::with_capacity(n);
    for i in 0..n {
        daily.push(WeatherDaily {
            date: parsed.daily.time[i].clone(),
            weather_code: parsed.daily.weather_code[i],
            temp_max: parsed.daily.temperature_2m_max[i],
            temp_min: parsed.daily.temperature_2m_min[i],
        });
    }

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
        },
        daily,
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

#[tauri::command]
pub fn set_weather_prefs(
    place_label: Option<String>,
    latitude: Option<f64>,
    longitude: Option<f64>,
    units: Option<String>,
) -> Result<WeatherPrefsView, String> {
    crate::crash::catch_panic(move || {
        set_weather_prefs_inner(place_label, latitude, longitude, units)
    })
}

fn set_weather_prefs_inner(
    place_label: Option<String>,
    latitude: Option<f64>,
    longitude: Option<f64>,
    units: Option<String>,
) -> Result<WeatherPrefsView, String> {
    let mut config = github::load_config()?;
    let label = place_label
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    // Clearing: empty label or missing coords.
    let clear = label.is_none() || latitude.is_none() || longitude.is_none();
    if clear {
        config.weather_place_label = None;
        config.weather_latitude = None;
        config.weather_longitude = None;
    } else {
        config.weather_place_label = label;
        config.weather_latitude = latitude;
        config.weather_longitude = longitude;
    }
    if let Some(u) = units {
        config.weather_units = Some(normalize_units(Some(u.as_str())));
    }
    github::save_config(&config)?;
    // Drop cache when place/units change.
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
}
