use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use std::time::{Duration, Instant};

const MAX_RECENT_VAULTS: usize = 8;

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct AppConfig {
    pub client_id: Option<String>,
    /// When true (default), closing the main window hides to tray instead of quitting.
    pub run_in_background: Option<bool>,
    /// OS scheduler for due-task / alarm reminders after full Quit
    /// (macOS LaunchAgent, Windows Task Scheduler, or Linux systemd user timer).
    pub launch_agent_reminders: Option<bool>,
    /// In-app notification poll interval in minutes (default 3).
    pub notification_poll_minutes: Option<u32>,
    /// Quiet hours start `HH:MM` local (inclusive); null = disabled.
    pub quiet_hours_start: Option<String>,
    /// Quiet hours end `HH:MM` local (exclusive wrap across midnight).
    pub quiet_hours_end: Option<String>,
    /// Most-recently-used vault paths (absolute).
    pub recent_vaults: Option<Vec<String>>,
    /// UI theme preset: dark | light | midnight | forest | chalk | contrast.
    pub theme: Option<String>,
    /// UI font stack id (geist | system | humanist).
    pub ui_font: Option<String>,
    /// Editor font stack id (geist-mono | system-mono | serif | sans).
    pub editor_font: Option<String>,
    /// Markdown preview font id (default | opendyslexic).
    pub preview_font: Option<String>,
    /// Optional accent hex override (e.g. #8eb4d8); null = palette default.
    pub accent_color: Option<String>,
    /// Focus / pomodoro work length in minutes (default 25).
    pub focus_work_minutes: Option<u32>,
    /// Focus / pomodoro break length in minutes (default 5).
    pub focus_break_minutes: Option<u32>,
    /// Default countdown length in minutes (default 10).
    pub focus_countdown_minutes: Option<u32>,
    /// When true (default), append completed focus blocks to `.forgetmenote/sessions.jsonl`.
    pub focus_session_log: Option<bool>,
    /// When a note-linked Focus ends on a checklist: "ask" | "always" | "never" (default ask).
    pub focus_mark_task_done: Option<String>,
    /// Insight note graph mode: all | tag | folder | openTasks | wikiOnly.
    pub insight_map_mode: Option<String>,
    /// Last tag key for Insight map Tag mode.
    pub insight_map_tag: Option<String>,
    /// Last folder prefix for Insight map Folder mode.
    pub insight_map_folder: Option<String>,
    /// In-app start/end chimes for Focus timers (default true).
    pub focus_sounds_enabled: Option<bool>,
    /// Soft ambient bed while a Focus timer runs (default false).
    pub focus_ambient_enabled: Option<bool>,
    /// On-device Whisper language: en (default), it, es, fr, de, pt, nl, pl, ja, ko, zh, ar, or auto.
    pub stt_language: Option<String>,
    /// Whisper ggml size: "tiny" | "base" (default) | "small".
    pub stt_whisper_size: Option<String>,
    /// UI locale (BCP-47-ish): en, it, es, fr, de, pt, nl, pl, ja, zh-Hans, ko, ar.
    pub ui_locale: Option<String>,
    /// Assist chat backend: "cactus" (default) or "llama".
    pub assist_backend: Option<String>,
    /// Cactus chat model id (HF-style), e.g. LiquidAI/LFM2-VL-450M.
    pub assist_model_id: Option<String>,
    /// Prefill Assist "Use web" toggle.
    pub assist_web_enabled: Option<bool>,
    /// When true, Assist may propose allowlisted vault actions (always confirm).
    pub assist_actions_enabled: Option<bool>,
    /// When true, Advanced Settings unlocks llama.cpp backend.
    pub assist_llama_enabled: Option<bool>,
    /// GGUF filename under models/llm/ for llama backend.
    pub assist_llama_model: Option<String>,
    /// Periodic local vault zip backups (while app runs).
    pub backup_enabled: Option<bool>,
    /// Absolute folder for backup zips.
    pub backup_folder: Option<String>,
    /// Hours between automatic backups (default 24).
    pub backup_interval_hours: Option<u32>,
    /// Keep at most this many `vault-*.zip` files (default 7).
    pub backup_retain: Option<u32>,
    /// Last successful backup time (unix ms).
    pub backup_last_at_ms: Option<i64>,
    /// UI density: "comfortable" (default) | "compact".
    pub ui_density: Option<String>,
    /// Absolute path to a user CSS variables file (optional).
    pub custom_css_path: Option<String>,
    /// Last app version for which What's New was dismissed.
    pub last_seen_version: Option<String>,
    /// CodeMirror / editor spellcheck (default true).
    pub editor_spellcheck: Option<bool>,
    /// Hover preview of wiki link targets in the preview (default true, #107).
    pub wiki_peek_enabled: Option<bool>,
    /// Phones: ask before model downloads on mobile data (default true, #186).
    pub models_wifi_only: Option<bool>,
    /// Phones: heavy Assist recipes ask first when not charging (default false, #187).
    pub heavy_recipes_charging_only: Option<bool>,
    /// Optional `owner/repo` for GitHub Releases update checks.
    pub github_releases_repo: Option<String>,
    /// Show Morning brief when opening a vault (default true).
    pub brief_show_on_open: Option<bool>,
    /// Local calendar day (`YYYY-MM-DD`) the brief was dismissed for.
    pub brief_dismissed_day: Option<String>,
    /// JSON array of `{ id, visible }` Morning brief section prefs (#126).
    pub brief_sections: Option<String>,
    /// Hide empty brief sections (#126).
    pub brief_hide_empty: Option<bool>,
    /// JSON array of pinned mainMode ids for the icon rail (#127).
    pub pinned_modes: Option<String>,
    /// Show text labels on the mode rail when expanded (#127).
    pub nav_labels: Option<bool>,
    /// Auto-run Needle mid-confidence commands without confirm (never deletions).
    pub needle_auto_allow: Option<bool>,
    /// Weather place label (city search pick); none = weather off (#99).
    pub weather_place_label: Option<String>,
    pub weather_latitude: Option<f64>,
    pub weather_longitude: Option<f64>,
    /// "celsius" (default) | "fahrenheit".
    pub weather_units: Option<String>,
    /// Extra saved Weather places; Brief uses the primary scalar fields (#153).
    pub weather_saved_places: Option<Vec<crate::weather::WeatherSavedPlace>>,
    /// Weather map opt-in (#157, ADR-0009): contacts radar / satellite hosts.
    pub weather_map_enabled: Option<bool>,
    /// When true, register OS-global ⌘⇧N / Ctrl+Shift+N for Quick capture while
    /// hidden (#96). Default false — in-app shortcut only when focused.
    pub global_quick_capture: Option<bool>,
    /// Daily note rollover mode: off | ask | always (#114). Default off.
    pub rollover_mode: Option<String>,
    /// How many previous Daily notes to scan (default 7).
    pub rollover_lookback_days: Option<u32>,
    /// move | copy (#114). Default move.
    pub rollover_style: Option<String>,
    /// Local day key when auto rollover already ran (`YYYY-MM-DD`).
    pub rollover_done_day: Option<String>,
    /// Theme selection policy: fixed | system | schedule (#123).
    pub theme_policy: Option<String>,
    /// Preset used for light / day (#123).
    pub theme_light: Option<String>,
    /// Preset used for dark / night (#123).
    pub theme_dark: Option<String>,
    /// HH:MM when schedule switches to light (#123).
    pub theme_schedule_light_at: Option<String>,
    /// HH:MM when schedule switches to dark (#123).
    pub theme_schedule_dark_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitHubAuth {
    pub access_token: String,
    pub login: Option<String>,
    pub token_type: Option<String>,
    pub scope: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceCodeResponse {
    pub device_code: String,
    pub user_code: String,
    pub verification_uri: String,
    pub expires_in: u64,
    pub interval: u64,
}

#[derive(Debug, Deserialize)]
struct DeviceCodeApi {
    device_code: String,
    user_code: String,
    verification_uri: String,
    expires_in: u64,
    interval: u64,
}

#[derive(Debug, Deserialize)]
struct TokenApiOk {
    access_token: String,
    token_type: Option<String>,
    scope: Option<String>,
}

#[derive(Debug, Deserialize)]
struct TokenApiErr {
    error: String,
    error_description: Option<String>,
}

/// Optional override set from Tauri setup (`app.path().app_data_dir()`), required
/// on Android/iOS where `$HOME` is not the app sandbox (#136).
static APP_DATA_DIR_OVERRIDE: std::sync::OnceLock<PathBuf> = std::sync::OnceLock::new();

pub fn set_app_data_dir_override(dir: PathBuf) {
    let _ = APP_DATA_DIR_OVERRIDE.set(dir);
}

pub fn app_data_dir() -> Result<PathBuf, String> {
    if let Some(dir) = APP_DATA_DIR_OVERRIDE.get() {
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
        return Ok(dir.clone());
    }
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        // Before setup injects the override (e.g. panic hook during boot).
        let dir = std::env::temp_dir().join("forgetmenote-app");
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        return Ok(dir);
    }
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        let home = std::env::var_os("HOME")
            .or_else(|| std::env::var_os("USERPROFILE"))
            .ok_or_else(|| "Cannot resolve home directory".to_string())?;
        let home = PathBuf::from(home);
        let dir = home.join(".forgetmenote-app");
        let legacy = home.join(".takemenote-app");
        if !dir.exists() && legacy.exists() {
            fs::rename(&legacy, &dir).map_err(|e| e.to_string())?;
        }
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        Ok(dir)
    }
}

fn config_path() -> Result<PathBuf, String> {
    Ok(app_data_dir()?.join("config.json"))
}

fn auth_path() -> Result<PathBuf, String> {
    Ok(app_data_dir()?.join("github-auth.json"))
}

pub fn load_config() -> Result<AppConfig, String> {
    crate::atomic::read_json_or_recover(&config_path()?).map_err(|e| e.to_string())
}

pub fn save_config(config: &AppConfig) -> Result<(), String> {
    let path = config_path()?;
    let raw = serde_json::to_string_pretty(config).map_err(|e| e.to_string())?;
    crate::atomic::write_atomic(path, raw).map_err(|e| e.to_string())
}

pub fn set_client_id(client_id: String) -> Result<(), String> {
    let mut config = load_config()?;
    let trimmed = client_id.trim().to_string();
    config.client_id = if trimmed.is_empty() {
        None
    } else {
        Some(trimmed)
    };
    save_config(&config)
}

pub fn run_in_background() -> bool {
    load_config()
        .ok()
        .and_then(|c| c.run_in_background)
        .unwrap_or(true)
}

pub fn set_run_in_background(enabled: bool) -> Result<(), String> {
    let mut config = load_config()?;
    config.run_in_background = Some(enabled);
    save_config(&config)
}

pub fn set_launch_agent_reminders_flag(enabled: bool) -> Result<(), String> {
    let mut config = load_config()?;
    config.launch_agent_reminders = Some(enabled);
    save_config(&config)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppConfigView {
    pub client_id: Option<String>,
    pub run_in_background: bool,
    pub launch_agent_reminders: bool,
    pub notification_poll_minutes: u32,
    pub quiet_hours_start: Option<String>,
    pub quiet_hours_end: Option<String>,
    pub recent_vaults: Vec<String>,
    pub theme: String,
    pub ui_font: String,
    pub editor_font: String,
    pub preview_font: String,
    pub accent_color: Option<String>,
    pub focus_work_minutes: u32,
    pub focus_break_minutes: u32,
    pub focus_countdown_minutes: u32,
    pub focus_session_log: bool,
    pub focus_mark_task_done: String,
    pub insight_map_mode: String,
    pub insight_map_tag: Option<String>,
    pub insight_map_folder: Option<String>,
    pub focus_sounds_enabled: bool,
    pub focus_ambient_enabled: bool,
    pub stt_language: String,
    pub stt_whisper_size: String,
    pub ui_locale: String,
    pub assist_backend: String,
    pub assist_model_id: String,
    pub assist_web_enabled: bool,
    pub assist_actions_enabled: bool,
    pub assist_llama_enabled: bool,
    pub assist_llama_model: String,
    pub backup_enabled: bool,
    pub backup_folder: Option<String>,
    pub backup_interval_hours: u32,
    pub backup_retain: u32,
    pub backup_last_at_ms: Option<i64>,
    pub ui_density: String,
    pub custom_css_path: Option<String>,
    pub last_seen_version: Option<String>,
    pub editor_spellcheck: bool,
    pub wiki_peek_enabled: bool,
    pub models_wifi_only: bool,
    pub heavy_recipes_charging_only: bool,
    pub github_releases_repo: Option<String>,
    pub brief_show_on_open: bool,
    pub brief_dismissed_day: Option<String>,
    pub brief_sections: Option<String>,
    pub brief_hide_empty: bool,
    pub pinned_modes: Option<String>,
    pub nav_labels: bool,
    pub needle_auto_allow: bool,
    pub weather_place_label: Option<String>,
    pub weather_latitude: Option<f64>,
    pub weather_longitude: Option<f64>,
    pub weather_units: String,
    pub weather_saved_places: Vec<crate::weather::WeatherSavedPlace>,
    pub weather_map_enabled: bool,
    pub global_quick_capture: bool,
    pub rollover_mode: String,
    pub rollover_lookback_days: u32,
    pub rollover_style: String,
    pub rollover_done_day: Option<String>,
    pub theme_policy: String,
    pub theme_light: String,
    pub theme_dark: String,
    pub theme_schedule_light_at: String,
    pub theme_schedule_dark_at: String,
}

pub fn normalize_theme(value: Option<&str>) -> String {
    match value.map(|s| s.trim().to_ascii_lowercase()).as_deref() {
        Some("light") => "light".into(),
        Some("midnight") => "midnight".into(),
        Some("forest") => "forest".into(),
        Some("chalk") => "chalk".into(),
        Some("contrast") => "contrast".into(),
        Some("ocean") => "ocean".into(),
        Some("slate") => "slate".into(),
        Some("ember") => "ember".into(),
        Some("nord") => "nord".into(),
        Some("rose") => "rose".into(),
        Some("sand") => "sand".into(),
        Some("paper") => "paper".into(),
        Some("dusk") => "dusk".into(),
        _ => "dark".into(),
    }
}

pub fn normalize_theme_policy(value: Option<&str>) -> String {
    match value.map(|s| s.trim().to_ascii_lowercase()).as_deref() {
        Some("system") => "system".into(),
        Some("schedule") => "schedule".into(),
        _ => "fixed".into(),
    }
}

pub fn normalize_schedule_hm(value: Option<&str>, default: &str) -> String {
    let raw = value
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .unwrap_or(default);
    let parts: Vec<_> = raw.split(':').collect();
    if parts.len() != 2 {
        return default.into();
    }
    let Ok(h) = parts[0].parse::<u32>() else {
        return default.into();
    };
    let Ok(m) = parts[1].parse::<u32>() else {
        return default.into();
    };
    if h > 23 || m > 59 {
        return default.into();
    }
    format!("{h:02}:{m:02}")
}

pub fn normalize_ui_font(value: Option<&str>) -> String {
    match value.map(|s| s.trim().to_ascii_lowercase()).as_deref() {
        Some("system") => "system".into(),
        Some("humanist") => "humanist".into(),
        _ => "geist".into(),
    }
}

pub fn normalize_editor_font(value: Option<&str>) -> String {
    match value.map(|s| s.trim().to_ascii_lowercase()).as_deref() {
        Some("system-mono") => "system-mono".into(),
        Some("serif") => "serif".into(),
        Some("sans") => "sans".into(),
        _ => "geist-mono".into(),
    }
}

pub fn normalize_preview_font(value: Option<&str>) -> String {
    match value.map(|s| s.trim().to_ascii_lowercase()).as_deref() {
        Some("opendyslexic") => "opendyslexic".into(),
        _ => "default".into(),
    }
}

pub fn normalize_accent_color(value: Option<&str>) -> Option<String> {
    let raw = value?.trim();
    if raw.is_empty() {
        return None;
    }
    let lower = raw.to_ascii_lowercase();
    let hex = lower.strip_prefix('#').unwrap_or(&lower);
    if hex.len() == 3 && hex.chars().all(|c| c.is_ascii_hexdigit()) {
        let mut out = String::from("#");
        for c in hex.chars() {
            out.push(c);
            out.push(c);
        }
        return Some(out);
    }
    if hex.len() == 6 && hex.chars().all(|c| c.is_ascii_hexdigit()) {
        return Some(format!("#{hex}"));
    }
    None
}

pub fn normalize_stt_language(value: Option<&str>) -> String {
    let raw = value
        .map(|s| s.trim().to_ascii_lowercase())
        .unwrap_or_default();
    match raw.as_str() {
        "it" | "italian" => "it".into(),
        "es" | "spanish" => "es".into(),
        "fr" | "french" => "fr".into(),
        "de" | "german" => "de".into(),
        "pt" | "portuguese" => "pt".into(),
        "nl" | "dutch" => "nl".into(),
        "pl" | "polish" => "pl".into(),
        "ja" | "japanese" => "ja".into(),
        "ko" | "korean" => "ko".into(),
        "zh" | "zh-cn" | "zh-hans" | "zh_hans" | "chinese" => "zh".into(),
        "ar" | "arabic" => "ar".into(),
        "auto" => "auto".into(),
        _ => "en".into(),
    }
}

pub fn normalize_stt_whisper_size(value: Option<&str>) -> String {
    match value.map(|s| s.trim().to_ascii_lowercase()).as_deref() {
        Some("tiny") => "tiny".into(),
        Some("small") => "small".into(),
        _ => "base".into(),
    }
}

pub fn normalize_ui_locale(value: Option<&str>) -> String {
    let raw = value.map(|s| s.trim()).unwrap_or("");
    let lower = raw.to_ascii_lowercase();
    match lower.as_str() {
        "it" | "es" | "fr" | "de" | "pt" | "nl" | "pl" | "ja" | "ko" | "ar" => lower,
        "zh" | "zh-cn" | "zh-hans" | "zh_hans" => "zh-Hans".into(),
        "en" | "" => "en".into(),
        _ if lower.starts_with("pt") => "pt".into(),
        _ if lower.starts_with("zh") => "zh-Hans".into(),
        _ => "en".into(),
    }
}

pub fn get_stt_language() -> String {
    load_config()
        .ok()
        .map(|c| normalize_stt_language(c.stt_language.as_deref()))
        .unwrap_or_else(|| "en".into())
}

pub fn get_stt_whisper_size() -> String {
    load_config()
        .ok()
        .map(|c| normalize_stt_whisper_size(c.stt_whisper_size.as_deref()))
        .unwrap_or_else(|| "base".into())
}

pub fn get_ui_locale() -> String {
    load_config()
        .ok()
        .map(|c| normalize_ui_locale(c.ui_locale.as_deref()))
        .unwrap_or_else(|| "en".into())
}

pub fn get_app_config_view() -> Result<AppConfigView, String> {
    let config = load_config()?;
    let recent_vaults = existing_recent_vaults(&config);
    let weather_saved_places = crate::weather::weather_prefs_view(&config).saved_places;
    Ok(AppConfigView {
        client_id: config.client_id,
        run_in_background: config.run_in_background.unwrap_or(true),
        launch_agent_reminders: config.launch_agent_reminders.unwrap_or(false)
            && crate::reminders::is_installed(),
        notification_poll_minutes: config.notification_poll_minutes.unwrap_or(3).max(1),
        quiet_hours_start: config.quiet_hours_start.clone(),
        quiet_hours_end: config.quiet_hours_end.clone(),
        recent_vaults,
        theme: normalize_theme(config.theme.as_deref()),
        ui_font: normalize_ui_font(config.ui_font.as_deref()),
        editor_font: normalize_editor_font(config.editor_font.as_deref()),
        preview_font: normalize_preview_font(config.preview_font.as_deref()),
        accent_color: normalize_accent_color(config.accent_color.as_deref()),
        focus_work_minutes: config.focus_work_minutes.unwrap_or(25).clamp(1, 180),
        focus_break_minutes: config.focus_break_minutes.unwrap_or(5).clamp(1, 60),
        focus_countdown_minutes: config.focus_countdown_minutes.unwrap_or(10).clamp(1, 180),
        focus_session_log: config.focus_session_log.unwrap_or(true),
        focus_mark_task_done: normalize_focus_mark_task_done(
            config.focus_mark_task_done.as_deref(),
        ),
        insight_map_mode: normalize_insight_map_mode(config.insight_map_mode.as_deref()),
        insight_map_tag: config
            .insight_map_tag
            .as_ref()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty()),
        insight_map_folder: config
            .insight_map_folder
            .as_ref()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty()),
        focus_sounds_enabled: config.focus_sounds_enabled.unwrap_or(true),
        focus_ambient_enabled: config.focus_ambient_enabled.unwrap_or(false),
        stt_language: normalize_stt_language(config.stt_language.as_deref()),
        stt_whisper_size: normalize_stt_whisper_size(config.stt_whisper_size.as_deref()),
        ui_locale: normalize_ui_locale(config.ui_locale.as_deref()),
        assist_backend: {
            let llama_on = config.assist_llama_enabled.unwrap_or(false);
            match config.assist_backend.as_deref() {
                Some("llama") if llama_on => "llama".into(),
                _ => "cactus".into(),
            }
        },
        assist_model_id: config
            .assist_model_id
            .clone()
            .unwrap_or_else(|| "LiquidAI/LFM2-VL-450M".into()),
        assist_web_enabled: config.assist_web_enabled.unwrap_or(false),
        assist_actions_enabled: config.assist_actions_enabled.unwrap_or(false),
        assist_llama_enabled: config.assist_llama_enabled.unwrap_or(false),
        assist_llama_model: config
            .assist_llama_model
            .clone()
            .unwrap_or_else(|| "smollm2-360m-instruct-q4_k_m.gguf".into()),
        backup_enabled: config.backup_enabled.unwrap_or(false),
        backup_folder: config
            .backup_folder
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string()),
        backup_interval_hours: config.backup_interval_hours.unwrap_or(24).clamp(1, 168),
        backup_retain: config.backup_retain.unwrap_or(7).clamp(1, 50),
        backup_last_at_ms: config.backup_last_at_ms,
        ui_density: normalize_ui_density(config.ui_density.as_deref()),
        custom_css_path: config
            .custom_css_path
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string()),
        last_seen_version: config
            .last_seen_version
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string()),
        editor_spellcheck: config.editor_spellcheck.unwrap_or(true),
        wiki_peek_enabled: config.wiki_peek_enabled.unwrap_or(true),
        models_wifi_only: config.models_wifi_only.unwrap_or(true),
        heavy_recipes_charging_only: config.heavy_recipes_charging_only.unwrap_or(false),
        github_releases_repo: config
            .github_releases_repo
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string()),
        brief_show_on_open: config.brief_show_on_open.unwrap_or(true),
        brief_dismissed_day: config
            .brief_dismissed_day
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string()),
        brief_sections: config
            .brief_sections
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string()),
        brief_hide_empty: config.brief_hide_empty.unwrap_or(false),
        pinned_modes: config
            .pinned_modes
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string()),
        nav_labels: config.nav_labels.unwrap_or(false),
        needle_auto_allow: config.needle_auto_allow.unwrap_or(false),
        weather_place_label: config
            .weather_place_label
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string()),
        weather_latitude: config.weather_latitude,
        weather_longitude: config.weather_longitude,
        weather_units: match config
            .weather_units
            .as_deref()
            .map(|s| s.trim().to_ascii_lowercase())
            .as_deref()
        {
            Some("fahrenheit") | Some("f") => "fahrenheit".into(),
            _ => "celsius".into(),
        },
        weather_saved_places,
        weather_map_enabled: config.weather_map_enabled.unwrap_or(false),
        global_quick_capture: config.global_quick_capture.unwrap_or(false),
        rollover_mode: match config
            .rollover_mode
            .as_deref()
            .map(|s| s.trim().to_ascii_lowercase())
            .as_deref()
        {
            Some("ask") => "ask".into(),
            Some("always") => "always".into(),
            _ => "off".into(),
        },
        rollover_lookback_days: config.rollover_lookback_days.unwrap_or(7).clamp(1, 30),
        rollover_style: match config
            .rollover_style
            .as_deref()
            .map(|s| s.trim().to_ascii_lowercase())
            .as_deref()
        {
            Some("copy") => "copy".into(),
            _ => "move".into(),
        },
        rollover_done_day: config
            .rollover_done_day
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string()),
        theme_policy: normalize_theme_policy(config.theme_policy.as_deref()),
        theme_light: normalize_theme(config.theme_light.as_deref().or(Some("light"))),
        theme_dark: normalize_theme(config.theme_dark.as_deref().or(Some("dark"))),
        theme_schedule_light_at: normalize_schedule_hm(
            config.theme_schedule_light_at.as_deref(),
            "07:00",
        ),
        theme_schedule_dark_at: normalize_schedule_hm(
            config.theme_schedule_dark_at.as_deref(),
            "19:00",
        ),
    })
}

fn normalize_ui_density(value: Option<&str>) -> String {
    match value.map(|s| s.trim().to_ascii_lowercase()).as_deref() {
        Some("compact") => "compact".into(),
        _ => "comfortable".into(),
    }
}

pub fn set_backup_prefs(
    enabled: bool,
    folder: Option<String>,
    interval_hours: u32,
    retain: u32,
) -> Result<(), String> {
    let mut config = load_config()?;
    config.backup_enabled = Some(enabled);
    let mut folder = folder
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    // Mobile: default to app-private Backups/ when no folder picked (#145).
    if folder.is_none() && (cfg!(target_os = "android") || cfg!(target_os = "ios")) {
        let dir = app_data_dir()?.join("Backups");
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        folder = Some(dir.to_string_lossy().to_string());
    }
    config.backup_folder = folder;
    config.backup_interval_hours = Some(interval_hours.clamp(1, 168));
    config.backup_retain = Some(retain.clamp(1, 50));
    save_config(&config)
}

pub fn mark_backup_completed(at_ms: i64) -> Result<(), String> {
    let mut config = load_config()?;
    config.backup_last_at_ms = Some(at_ms);
    save_config(&config)
}

pub fn set_theme(theme: String) -> Result<(), String> {
    let mut config = load_config()?;
    config.theme = Some(normalize_theme(Some(&theme)));
    save_config(&config)
}

pub fn set_theme_policy(
    policy: String,
    theme_light: String,
    theme_dark: String,
    schedule_light_at: String,
    schedule_dark_at: String,
) -> Result<(), String> {
    let mut config = load_config()?;
    config.theme_policy = Some(normalize_theme_policy(Some(&policy)));
    config.theme_light = Some(normalize_theme(Some(&theme_light)));
    config.theme_dark = Some(normalize_theme(Some(&theme_dark)));
    config.theme_schedule_light_at = Some(normalize_schedule_hm(Some(&schedule_light_at), "07:00"));
    config.theme_schedule_dark_at = Some(normalize_schedule_hm(Some(&schedule_dark_at), "19:00"));
    save_config(&config)
}

pub fn set_appearance(
    theme: String,
    ui_font: String,
    editor_font: String,
    preview_font: String,
    accent_color: Option<String>,
) -> Result<(), String> {
    let mut config = load_config()?;
    config.theme = Some(normalize_theme(Some(&theme)));
    config.ui_font = Some(normalize_ui_font(Some(&ui_font)));
    config.editor_font = Some(normalize_editor_font(Some(&editor_font)));
    config.preview_font = Some(normalize_preview_font(Some(&preview_font)));
    config.accent_color = normalize_accent_color(accent_color.as_deref());
    save_config(&config)
}

pub fn set_stt_language(language: String) -> Result<(), String> {
    let mut config = load_config()?;
    config.stt_language = Some(normalize_stt_language(Some(&language)));
    save_config(&config)
}

pub fn set_stt_whisper_size(size: String) -> Result<(), String> {
    let mut config = load_config()?;
    config.stt_whisper_size = Some(normalize_stt_whisper_size(Some(&size)));
    save_config(&config)
}

pub fn set_ui_locale(locale: String) -> Result<(), String> {
    let mut config = load_config()?;
    config.ui_locale = Some(normalize_ui_locale(Some(&locale)));
    save_config(&config)
}

pub fn set_focus_prefs(
    work_minutes: u32,
    break_minutes: u32,
    countdown_minutes: u32,
) -> Result<(), String> {
    let mut config = load_config()?;
    config.focus_work_minutes = Some(work_minutes.clamp(1, 180));
    config.focus_break_minutes = Some(break_minutes.clamp(1, 60));
    config.focus_countdown_minutes = Some(countdown_minutes.clamp(1, 180));
    save_config(&config)
}

pub fn set_focus_session_log(enabled: bool) -> Result<(), String> {
    let mut config = load_config()?;
    config.focus_session_log = Some(enabled);
    save_config(&config)
}

fn normalize_focus_mark_task_done(value: Option<&str>) -> String {
    match value.map(|s| s.trim().to_ascii_lowercase()).as_deref() {
        Some("always") => "always".into(),
        Some("never") => "never".into(),
        _ => "ask".into(),
    }
}

pub fn set_focus_mark_task_done(mode: String) -> Result<(), String> {
    let mut config = load_config()?;
    config.focus_mark_task_done = Some(normalize_focus_mark_task_done(Some(&mode)));
    save_config(&config)
}

fn normalize_insight_map_mode(value: Option<&str>) -> String {
    match value.map(|s| s.trim()) {
        Some("tag") => "tag".into(),
        Some("folder") => "folder".into(),
        Some("openTasks") => "openTasks".into(),
        Some("wikiOnly") => "wikiOnly".into(),
        _ => "all".into(),
    }
}

pub fn set_insight_map_prefs(
    mode: String,
    tag: Option<String>,
    folder: Option<String>,
) -> Result<(), String> {
    let mut config = load_config()?;
    config.insight_map_mode = Some(normalize_insight_map_mode(Some(&mode)));
    config.insight_map_tag = tag.map(|s| s.trim().to_string()).filter(|s| !s.is_empty());
    config.insight_map_folder = folder
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    save_config(&config)
}

pub fn set_ui_density(density: String) -> Result<(), String> {
    let mut config = load_config()?;
    config.ui_density = Some(normalize_ui_density(Some(&density)));
    save_config(&config)
}

pub fn set_custom_css_path(path: Option<String>) -> Result<(), String> {
    let mut config = load_config()?;
    config.custom_css_path = path.map(|s| s.trim().to_string()).filter(|s| !s.is_empty());
    save_config(&config)
}

pub fn set_last_seen_version(version: String) -> Result<(), String> {
    let mut config = load_config()?;
    config.last_seen_version = Some(version.trim().to_string());
    save_config(&config)
}

pub fn set_editor_spellcheck(enabled: bool) -> Result<(), String> {
    let mut config = load_config()?;
    config.editor_spellcheck = Some(enabled);
    save_config(&config)
}

pub fn set_wiki_peek_enabled(enabled: bool) -> Result<(), String> {
    let mut config = load_config()?;
    config.wiki_peek_enabled = Some(enabled);
    save_config(&config)
}

pub fn set_models_wifi_only(enabled: bool) -> Result<(), String> {
    let mut config = load_config()?;
    config.models_wifi_only = Some(enabled);
    save_config(&config)
}

pub fn set_heavy_recipes_charging_only(enabled: bool) -> Result<(), String> {
    let mut config = load_config()?;
    config.heavy_recipes_charging_only = Some(enabled);
    save_config(&config)
}

pub fn set_github_releases_repo(repo: Option<String>) -> Result<(), String> {
    let mut config = load_config()?;
    config.github_releases_repo = repo.map(|s| s.trim().to_string()).filter(|s| !s.is_empty());
    save_config(&config)
}

pub fn set_needle_auto_allow(enabled: bool) -> Result<(), String> {
    let mut config = load_config()?;
    config.needle_auto_allow = Some(enabled);
    save_config(&config)
}

pub fn set_assist_actions_enabled(enabled: bool) -> Result<(), String> {
    let mut config = load_config()?;
    config.assist_actions_enabled = Some(enabled);
    save_config(&config)
}

pub fn set_brief_prefs(
    show_on_open: bool,
    dismissed_day: Option<String>,
    brief_sections: Option<String>,
    brief_hide_empty: Option<bool>,
) -> Result<(), String> {
    let mut config = load_config()?;
    config.brief_show_on_open = Some(show_on_open);
    config.brief_dismissed_day = dismissed_day
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    if let Some(raw) = brief_sections {
        let trimmed = raw.trim().to_string();
        config.brief_sections = if trimmed.is_empty() {
            None
        } else {
            Some(trimmed)
        };
    }
    if let Some(hide) = brief_hide_empty {
        config.brief_hide_empty = Some(hide);
    }
    save_config(&config)
}

pub fn set_pinned_modes(
    pinned_modes: Option<String>,
    nav_labels: Option<bool>,
) -> Result<(), String> {
    let mut config = load_config()?;
    if let Some(raw) = pinned_modes {
        let trimmed = raw.trim().to_string();
        config.pinned_modes = if trimmed.is_empty() {
            None
        } else {
            Some(trimmed)
        };
    }
    if let Some(labels) = nav_labels {
        config.nav_labels = Some(labels);
    }
    save_config(&config)
}

pub fn set_rollover_prefs(
    mode: String,
    lookback_days: u32,
    style: String,
    done_day: Option<String>,
) -> Result<(), String> {
    let mut config = load_config()?;
    let mode_norm = match mode.trim().to_ascii_lowercase().as_str() {
        "ask" => "ask",
        "always" => "always",
        _ => "off",
    };
    let style_norm = match style.trim().to_ascii_lowercase().as_str() {
        "copy" => "copy",
        _ => "move",
    };
    config.rollover_mode = Some(mode_norm.into());
    config.rollover_lookback_days = Some(lookback_days.clamp(1, 30));
    config.rollover_style = Some(style_norm.into());
    config.rollover_done_day = done_day
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    save_config(&config)
}

pub fn set_focus_sound_prefs(sounds_enabled: bool, ambient_enabled: bool) -> Result<(), String> {
    let mut config = load_config()?;
    config.focus_sounds_enabled = Some(sounds_enabled);
    config.focus_ambient_enabled = Some(ambient_enabled);
    save_config(&config)
}

pub fn set_notification_prefs(
    poll_minutes: u32,
    quiet_start: Option<String>,
    quiet_end: Option<String>,
) -> Result<(), String> {
    let mut config = load_config()?;
    config.notification_poll_minutes = Some(poll_minutes.max(1));
    config.quiet_hours_start = quiet_start
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    config.quiet_hours_end = quiet_end
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    save_config(&config)
}

fn existing_recent_vaults(config: &AppConfig) -> Vec<String> {
    config
        .recent_vaults
        .clone()
        .unwrap_or_default()
        .into_iter()
        .filter(|p| PathBuf::from(p).is_dir())
        .collect()
}

pub fn get_recent_vaults() -> Result<Vec<String>, String> {
    let config = load_config()?;
    let mut list = existing_recent_vaults(&config);
    // Migrate legacy last-vault.txt if recent list empty
    if list.is_empty() {
        if let Some(last) = read_legacy_last_vault() {
            list.push(last);
        }
    }
    Ok(list)
}

fn read_legacy_last_vault() -> Option<String> {
    let path = app_data_dir().ok()?.join("last-vault.txt");
    let raw = fs::read_to_string(path).ok()?;
    let trimmed = raw.trim().to_string();
    if trimmed.is_empty() || !PathBuf::from(&trimmed).is_dir() {
        return None;
    }
    Some(trimmed)
}

pub fn touch_recent_vault(path: &str) -> Result<(), String> {
    let trimmed = path.trim();
    if trimmed.is_empty() {
        return Err("Vault path is empty".into());
    }
    let mut config = load_config()?;
    let mut list = config.recent_vaults.take().unwrap_or_default();
    list.retain(|p| p != trimmed);
    list.insert(0, trimmed.to_string());
    list.truncate(MAX_RECENT_VAULTS);
    config.recent_vaults = Some(list);
    save_config(&config)?;
    // Keep legacy file for older builds / get_last_vault fallback
    let legacy = app_data_dir()?.join("last-vault.txt");
    crate::atomic::write_atomic(legacy, trimmed).map_err(|e| e.to_string())?;
    Ok(())
}

pub fn remove_recent_vault(path: &str) -> Result<(), String> {
    let mut config = load_config()?;
    let mut list = config.recent_vaults.take().unwrap_or_default();
    list.retain(|p| p != path);
    config.recent_vaults = Some(list);
    save_config(&config)
}

pub fn require_client_id() -> Result<String, String> {
    load_config()?
        .client_id
        .filter(|s| !s.trim().is_empty())
        .ok_or_else(|| {
            "GitHub OAuth Client ID not set. Create an OAuth App with Device Flow and paste the Client ID in Sync settings.".into()
        })
}

pub fn load_auth() -> Result<Option<GitHubAuth>, String> {
    let path = auth_path()?;
    if !path.exists() {
        return Ok(None);
    }
    // Older versions wrote the token world-readable; tighten it (#54).
    let _ = crate::atomic::restrict_to_owner(&path);
    let raw = fs::read_to_string(path).map_err(|e| e.to_string())?;
    let auth: GitHubAuth = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
    Ok(Some(auth))
}

pub fn save_auth(auth: &GitHubAuth) -> Result<(), String> {
    let path = auth_path()?;
    let raw = serde_json::to_string_pretty(auth).map_err(|e| e.to_string())?;
    crate::atomic::write_atomic_private(path, raw).map_err(|e| e.to_string())
}

pub fn clear_auth() -> Result<(), String> {
    let path = auth_path()?;
    if path.exists() {
        fs::remove_file(path).map_err(|e| e.to_string())?;
    }
    Ok(())
}

pub fn require_token() -> Result<String, String> {
    load_auth()?
        .map(|a| a.access_token)
        .filter(|t| !t.is_empty())
        .ok_or_else(|| "Not signed in to GitHub".into())
}

pub fn start_device_flow() -> Result<DeviceCodeResponse, String> {
    let client_id = require_client_id()?;
    let client = reqwest::blocking::Client::new();
    let res = client
        .post("https://github.com/login/device/code")
        .header("Accept", "application/json")
        .form(&[
            ("client_id", client_id.as_str()),
            ("scope", "repo read:user"),
        ])
        .send()
        .map_err(|e| e.to_string())?;

    if !res.status().is_success() {
        return Err(format!("Device code request failed: {}", res.status()));
    }

    let body: DeviceCodeApi = res.json().map_err(|e| e.to_string())?;
    Ok(DeviceCodeResponse {
        device_code: body.device_code,
        user_code: body.user_code,
        verification_uri: body.verification_uri,
        expires_in: body.expires_in,
        interval: body.interval.max(1),
    })
}

pub fn poll_device_flow(device_code: &str) -> Result<Option<GitHubAuth>, String> {
    let client_id = require_client_id()?;
    let client = reqwest::blocking::Client::new();
    let res = client
        .post("https://github.com/login/oauth/access_token")
        .header("Accept", "application/json")
        .form(&[
            ("client_id", client_id.as_str()),
            ("device_code", device_code),
            ("grant_type", "urn:ietf:params:oauth:grant-type:device_code"),
        ])
        .send()
        .map_err(|e| e.to_string())?;

    let status = res.status();
    let text = res.text().map_err(|e| e.to_string())?;

    if let Ok(err) = serde_json::from_str::<TokenApiErr>(&text) {
        match err.error.as_str() {
            "authorization_pending" | "slow_down" => return Ok(None),
            "expired_token" => return Err("Device code expired. Start login again.".into()),
            "access_denied" => return Err("Access denied.".into()),
            other => {
                return Err(err.error_description.unwrap_or_else(|| other.to_string()));
            }
        }
    }

    if !status.is_success() {
        return Err(format!("Token poll failed ({status}): {text}"));
    }

    let ok: TokenApiOk = serde_json::from_str(&text).map_err(|e| format!("{e}: {text}"))?;
    let mut auth = GitHubAuth {
        access_token: ok.access_token,
        login: None,
        token_type: ok.token_type,
        scope: ok.scope,
    };

    if let Ok(login) = crate::github::api::fetch_login(&auth.access_token) {
        auth.login = Some(login);
    }
    save_auth(&auth)?;
    Ok(Some(auth))
}

/// Poll until authorized, expired, or timeout (uses interval from device response).
pub fn wait_device_flow(
    device_code: &str,
    interval_secs: u64,
    expires_in: u64,
) -> Result<GitHubAuth, String> {
    let deadline = Instant::now() + Duration::from_secs(expires_in);
    let mut interval = Duration::from_secs(interval_secs.max(1));

    while Instant::now() < deadline {
        std::thread::sleep(interval);
        match poll_device_flow(device_code)? {
            Some(auth) => return Ok(auth),
            None => {
                // keep waiting; GitHub may ask for slow_down via error — handled as None
                interval = Duration::from_secs(interval_secs.max(1));
            }
        }
    }
    Err("Device login timed out".into())
}
