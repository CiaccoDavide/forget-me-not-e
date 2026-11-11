//! Optional OS-global Quick capture hotkey (#96).
//! Default off so ⌘⇧N / Ctrl+Shift+N is not stolen while the app is in the background.

use tauri::{AppHandle, Runtime};

use crate::github;

pub const QUICK_CAPTURE_SHORTCUT: &str = "CommandOrControl+Shift+N";

pub fn global_quick_capture_enabled() -> bool {
    github::load_config()
        .ok()
        .and_then(|c| c.global_quick_capture)
        .unwrap_or(false)
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
pub fn apply_quick_capture_hotkey<R: Runtime>(
    app: &AppHandle<R>,
    enabled: bool,
) -> Result<(), String> {
    use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

    let gs = app.global_shortcut();
    // Always try unregister first so re-enable is idempotent.
    let _ = gs.unregister(QUICK_CAPTURE_SHORTCUT);
    if !enabled {
        return Ok(());
    }
    gs.on_shortcut(QUICK_CAPTURE_SHORTCUT, |app, _shortcut, event| {
        if event.state == ShortcutState::Pressed {
            crate::tray::trigger_quick_capture(app);
        }
    })
    .map_err(|e| format!("global quick-capture hotkey: {e}"))
}

#[cfg(any(target_os = "android", target_os = "ios"))]
pub fn apply_quick_capture_hotkey<R: Runtime>(
    _app: &AppHandle<R>,
    _enabled: bool,
) -> Result<(), String> {
    Ok(())
}

#[tauri::command]
pub fn set_global_quick_capture<R: Runtime>(
    app: AppHandle<R>,
    enabled: bool,
) -> Result<(), String> {
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        let _ = app;
        let _ = enabled;
        return crate::platform::unavailable();
    }
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        let mut config = github::load_config()?;
        config.global_quick_capture = Some(enabled);
        github::save_config(&config)?;
        apply_quick_capture_hotkey(&app, enabled)
    }
}
