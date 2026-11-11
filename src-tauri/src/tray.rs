use tauri::{AppHandle, Emitter, Manager, Runtime, WindowEvent};

pub const TRAY_ID: &str = "main-tray";

#[cfg(not(any(target_os = "android", target_os = "ios")))]
fn build_menu<R: Runtime>(
    app: &AppHandle<R>,
) -> Result<tauri::menu::Menu<R>, Box<dyn std::error::Error>> {
    use crate::i18n;
    use tauri::menu::{Menu, MenuItem};
    let show = MenuItem::with_id(app, "show", i18n::t("tray.show"), true, None::<&str>)?;
    let capture = MenuItem::with_id(
        app,
        "capture",
        i18n::t("tray.quickCapture"),
        true,
        None::<&str>,
    )?;
    let check = MenuItem::with_id(
        app,
        "check",
        i18n::t("tray.checkReminders"),
        true,
        None::<&str>,
    )?;
    let quit = MenuItem::with_id(app, "quit", i18n::t("tray.quit"), true, None::<&str>)?;
    Ok(Menu::with_items(app, &[&show, &capture, &check, &quit])?)
}

pub fn setup_tray<R: Runtime>(app: &AppHandle<R>) -> Result<(), Box<dyn std::error::Error>> {
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        let _ = app;
        return Ok(());
    }
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        use tauri::tray::{TrayIconBuilder, TrayIconEvent};
        let menu = build_menu(app)?;

        let mut builder = TrayIconBuilder::with_id(TRAY_ID)
            .menu(&menu)
            .tooltip(crate::i18n::t("tray.tooltip"))
            .on_menu_event(|app, event| match event.id.as_ref() {
                "show" => show_main_window(app),
                "capture" => trigger_quick_capture(app),
                "check" => {
                    let _ = app.emit("reminders-check", ());
                }
                "quit" => crate::quit::flush_and_exit(app, 0),
                _ => {}
            })
            .on_tray_icon_event(|tray, event| {
                if let TrayIconEvent::Click {
                    button: tauri::tray::MouseButton::Left,
                    button_state: tauri::tray::MouseButtonState::Up,
                    ..
                } = event
                {
                    show_main_window(tray.app_handle());
                }
            });

        if let Some(icon) = app.default_window_icon().cloned() {
            builder = builder.icon(icon);
        }

        builder.build(app)?;
        Ok(())
    }
}

/// Rebuild tray menu/tooltip after UI locale change.
pub fn rebuild_tray<R: Runtime>(app: &AppHandle<R>) -> Result<(), String> {
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        let _ = app;
        return Ok(());
    }
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        let Some(tray) = app.tray_by_id(TRAY_ID) else {
            return Ok(());
        };
        let menu = build_menu(app).map_err(|e| e.to_string())?;
        tray.set_menu(Some(menu)).map_err(|e| e.to_string())?;
        tray.set_tooltip(Some(crate::i18n::t("tray.tooltip").as_str()))
            .map_err(|e| e.to_string())?;
        Ok(())
    }
}

pub fn show_main_window<R: Runtime>(app: &AppHandle<R>) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        #[cfg(not(any(target_os = "android", target_os = "ios")))]
        {
            let _ = window.unminimize();
        }
        let _ = window.set_focus();
    }
}

/// Show the main window and ask the frontend to run quick capture (tray menu
/// or optional OS-global hotkey when enabled in Settings — #96).
pub fn trigger_quick_capture<R: Runtime>(app: &AppHandle<R>) {
    show_main_window(app);
    let _ = app.emit("quick-capture", ());
}

pub fn handle_window_event<R: Runtime>(window: &tauri::Window<R>, event: &WindowEvent) {
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        let _ = (window, event);
        return;
    }
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    if let WindowEvent::CloseRequested { api, .. } = event {
        api.prevent_close();
        if crate::github::run_in_background() {
            let _ = window.hide();
        } else {
            // Closing the only window quits; save pending edits first (#40).
            crate::quit::flush_and_exit(window.app_handle(), 0);
        }
    }
}
