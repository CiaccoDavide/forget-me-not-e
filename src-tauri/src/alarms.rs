use crate::github::app_data_dir;
use chrono::{Local, NaiveDateTime, Timelike};
use serde::{Deserialize, Serialize};
use std::fs;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Alarm {
    pub id: String,
    /// Local wall time `YYYY-MM-DD HH:MM`.
    pub at: String,
    pub label: String,
    #[serde(default)]
    pub fired: bool,
}

#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AlarmStore {
    alarms: Vec<Alarm>,
}

fn store_path() -> Result<std::path::PathBuf, String> {
    Ok(app_data_dir()?.join("alarms.json"))
}

fn load_store() -> Result<AlarmStore, String> {
    let path = store_path()?;
    if !path.exists() {
        return Ok(AlarmStore::default());
    }
    let raw = fs::read_to_string(path).map_err(|e| e.to_string())?;
    serde_json::from_str(&raw).map_err(|e| e.to_string())
}

fn save_store(store: &AlarmStore) -> Result<(), String> {
    let path = store_path()?;
    let raw = serde_json::to_string_pretty(store).map_err(|e| e.to_string())?;
    crate::atomic::write_atomic(path, raw).map_err(|e| e.to_string())
}

fn parse_at(at: &str) -> Option<NaiveDateTime> {
    let trimmed = at.trim().replace('T', " ");
    NaiveDateTime::parse_from_str(&trimmed, "%Y-%m-%d %H:%M").ok()
}

pub fn list_alarms() -> Result<Vec<Alarm>, String> {
    let mut store = load_store()?;
    store.alarms.sort_by(|a, b| a.at.cmp(&b.at));
    Ok(store.alarms)
}

pub fn upsert_alarm(at: String, label: String, id: Option<String>) -> Result<Alarm, String> {
    let at = at.trim().replace('T', " ");
    if parse_at(&at).is_none() {
        return Err("Alarm time must be YYYY-MM-DD HH:MM".into());
    }
    let label = label.trim().to_string();
    if label.is_empty() {
        return Err("Alarm label required".into());
    }
    let mut store = load_store()?;
    let alarm = if let Some(existing_id) = id.filter(|s| !s.is_empty()) {
        if let Some(slot) = store.alarms.iter_mut().find(|a| a.id == existing_id) {
            slot.at = at;
            slot.label = label;
            slot.fired = false;
            slot.clone()
        } else {
            let alarm = Alarm {
                id: existing_id,
                at,
                label,
                fired: false,
            };
            store.alarms.push(alarm.clone());
            alarm
        }
    } else {
        let alarm = Alarm {
            id: Uuid::new_v4().to_string(),
            at,
            label,
            fired: false,
        };
        store.alarms.push(alarm.clone());
        alarm
    };
    save_store(&store)?;
    Ok(alarm)
}

pub fn delete_alarm(id: &str) -> Result<(), String> {
    let mut store = load_store()?;
    let before = store.alarms.len();
    store.alarms.retain(|a| a.id != id);
    if store.alarms.len() == before {
        return Err("Alarm not found".into());
    }
    save_store(&store)
}

pub fn mark_alarm_fired(id: &str) -> Result<(), String> {
    let mut store = load_store()?;
    let Some(alarm) = store.alarms.iter_mut().find(|a| a.id == id) else {
        return Err("Alarm not found".into());
    };
    alarm.fired = true;
    save_store(&store)
}

/// Due alarms that have not been fired yet (at <= now).
pub fn due_alarms_now() -> Result<Vec<Alarm>, String> {
    let now = Local::now().naive_local();
    let store = load_store()?;
    Ok(store
        .alarms
        .into_iter()
        .filter(|a| !a.fired)
        .filter(|a| parse_at(&a.at).map(|t| t <= now).unwrap_or(false))
        .collect())
}

/// Quiet hours check matching the frontend (`HH:MM` start inclusive, end exclusive).
pub fn is_quiet_hours_now(
    start: Option<&str>,
    end: Option<&str>,
) -> bool {
    let (Some(start), Some(end)) = (start, end) else {
        return false;
    };
    let parse = |v: &str| -> Option<u32> {
        let parts: Vec<_> = v.trim().split(':').collect();
        if parts.len() != 2 {
            return None;
        }
        let h: u32 = parts[0].parse().ok()?;
        let m: u32 = parts[1].parse().ok()?;
        if h > 23 || m > 59 {
            return None;
        }
        Some(h * 60 + m)
    };
    let (Some(s), Some(e)) = (parse(start), parse(end)) else {
        return false;
    };
    let now = Local::now();
    let cur = now.hour() * 60 + now.minute();
    if s == e {
        return true;
    }
    if s < e {
        cur >= s && cur < e
    } else {
        cur >= s || cur < e
    }
}
