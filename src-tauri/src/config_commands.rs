use crate::github::{self, AppConfigView};
use crate::reminders;
use crate::tray;
use tauri::{AppHandle, Emitter};

#[tauri::command]
pub fn get_app_config() -> Result<AppConfigView, String> {
    github::get_app_config_view()
}

#[tauri::command]
pub fn set_run_in_background(enabled: bool) -> Result<(), String> {
    github::set_run_in_background(enabled)
}

/// Enable/disable OS-scheduled headless `--reminders-agent` (LaunchAgent /
/// Task Scheduler / systemd user timer). Invoke name kept for compatibility.
#[tauri::command]
pub fn set_launch_agent_reminders(enabled: bool) -> Result<(), String> {
    if enabled {
        reminders::install()?;
    } else {
        reminders::uninstall()?;
    }
    github::set_launch_agent_reminders_flag(enabled)
}

#[tauri::command]
pub fn set_notification_prefs(
    poll_minutes: u32,
    quiet_hours_start: Option<String>,
    quiet_hours_end: Option<String>,
) -> Result<(), String> {
    github::set_notification_prefs(poll_minutes, quiet_hours_start, quiet_hours_end)
}

#[tauri::command]
pub fn set_theme(theme: String) -> Result<(), String> {
    github::set_theme(theme)
}

#[tauri::command]
pub fn set_appearance(
    theme: String,
    ui_font: String,
    editor_font: String,
    preview_font: String,
    accent_color: Option<String>,
) -> Result<(), String> {
    github::set_appearance(theme, ui_font, editor_font, preview_font, accent_color)
}

#[tauri::command]
pub fn set_stt_language(language: String) -> Result<(), String> {
    github::set_stt_language(language)
}

#[tauri::command]
pub fn set_stt_whisper_size(size: String) -> Result<(), String> {
    github::set_stt_whisper_size(size)
}

#[tauri::command]
pub fn set_ui_locale(app: AppHandle, locale: String) -> Result<(), String> {
    github::set_ui_locale(locale)?;
    let normalized = github::get_ui_locale();
    tray::rebuild_tray(&app)?;
    let _ = app.emit("ui-locale-changed", &normalized);
    Ok(())
}

#[tauri::command]
pub fn set_focus_prefs(
    work_minutes: u32,
    break_minutes: u32,
    countdown_minutes: u32,
) -> Result<(), String> {
    github::set_focus_prefs(work_minutes, break_minutes, countdown_minutes)
}

#[tauri::command]
pub fn set_focus_session_log(enabled: bool) -> Result<(), String> {
    github::set_focus_session_log(enabled)
}

#[tauri::command]
pub fn set_focus_mark_task_done(mode: String) -> Result<(), String> {
    github::set_focus_mark_task_done(mode)
}

#[tauri::command]
pub fn set_insight_map_prefs(
    mode: String,
    tag: Option<String>,
    folder: Option<String>,
) -> Result<(), String> {
    github::set_insight_map_prefs(mode, tag, folder)
}

#[tauri::command]
pub fn set_focus_sound_prefs(sounds_enabled: bool, ambient_enabled: bool) -> Result<(), String> {
    github::set_focus_sound_prefs(sounds_enabled, ambient_enabled)
}

#[tauri::command]
pub fn set_ui_density(density: String) -> Result<(), String> {
    github::set_ui_density(density)
}

#[tauri::command]
pub fn set_custom_css_path(path: Option<String>) -> Result<(), String> {
    github::set_custom_css_path(path)
}

#[tauri::command]
pub fn set_last_seen_version(version: String) -> Result<(), String> {
    github::set_last_seen_version(version)
}

#[tauri::command]
pub fn set_editor_spellcheck(enabled: bool) -> Result<(), String> {
    github::set_editor_spellcheck(enabled)
}

#[tauri::command]
pub fn set_wiki_peek_enabled(enabled: bool) -> Result<(), String> {
    github::set_wiki_peek_enabled(enabled)
}

#[tauri::command]
pub fn set_models_wifi_only(enabled: bool) -> Result<(), String> {
    github::set_models_wifi_only(enabled)
}

#[tauri::command]
pub fn set_heavy_recipes_charging_only(enabled: bool) -> Result<(), String> {
    github::set_heavy_recipes_charging_only(enabled)
}

#[tauri::command]
pub fn set_github_releases_repo(repo: Option<String>) -> Result<(), String> {
    github::set_github_releases_repo(repo)
}

#[tauri::command]
pub fn set_needle_auto_allow(enabled: bool) -> Result<(), String> {
    github::set_needle_auto_allow(enabled)
}

#[tauri::command]
pub fn set_assist_actions_enabled(enabled: bool) -> Result<(), String> {
    github::set_assist_actions_enabled(enabled)
}

#[tauri::command]
pub fn set_brief_prefs(
    show_on_open: bool,
    dismissed_day: Option<String>,
    brief_sections: Option<String>,
    brief_hide_empty: Option<bool>,
) -> Result<(), String> {
    github::set_brief_prefs(
        show_on_open,
        dismissed_day,
        brief_sections,
        brief_hide_empty,
    )
}

#[tauri::command]
pub fn set_pinned_modes(
    pinned_modes: Option<String>,
    nav_labels: Option<bool>,
) -> Result<(), String> {
    github::set_pinned_modes(pinned_modes, nav_labels)
}

#[tauri::command]
pub fn set_rollover_prefs(
    mode: String,
    lookback_days: u32,
    style: String,
    done_day: Option<String>,
) -> Result<(), String> {
    github::set_rollover_prefs(mode, lookback_days, style, done_day)
}

#[tauri::command]
pub fn set_backup_prefs(
    enabled: bool,
    folder: Option<String>,
    interval_hours: u32,
    retain: u32,
) -> Result<(), String> {
    github::set_backup_prefs(enabled, folder, interval_hours, retain)
}

#[tauri::command]
pub fn set_theme_policy(
    policy: String,
    theme_light: String,
    theme_dark: String,
    schedule_light_at: String,
    schedule_dark_at: String,
) -> Result<(), String> {
    github::set_theme_policy(
        policy,
        theme_light,
        theme_dark,
        schedule_light_at,
        schedule_dark_at,
    )
}
