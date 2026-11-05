use crate::github::{self, AppConfigView};

#[tauri::command]
pub fn get_app_config() -> Result<AppConfigView, String> {
    github::get_app_config_view()
}

#[tauri::command]
pub fn set_run_in_background(enabled: bool) -> Result<(), String> {
    github::set_run_in_background(enabled)
}
