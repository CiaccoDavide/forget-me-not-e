//! Files outside the vault that the user explicitly chose (#79).
//!
//! Export/import commands take absolute paths from the webview. To keep a
//! compromised webview from reading or overwriting arbitrary files, those
//! paths must come from a file dialog opened by Rust in this session
//! ([`pick_save_path`] / [`pick_open_path`]). Reading additionally allows the
//! configured custom CSS file, which is loaded at startup without a dialog.

use parking_lot::Mutex;
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use tauri::AppHandle;
use tauri_plugin_dialog::DialogExt;

static PICKED: Mutex<Option<HashSet<PathBuf>>> = Mutex::new(None);

fn normalize(p: &Path) -> PathBuf {
    // The file may not exist yet (save dialog); canonicalize its folder.
    match (p.parent(), p.file_name()) {
        (Some(dir), Some(name)) => dir
            .canonicalize()
            .map(|d| d.join(name))
            .unwrap_or_else(|_| p.to_path_buf()),
        _ => p.to_path_buf(),
    }
}

fn remember(p: &Path) {
    PICKED
        .lock()
        .get_or_insert_with(HashSet::new)
        .insert(normalize(p));
}

fn was_picked(p: &Path) -> bool {
    PICKED
        .lock()
        .as_ref()
        .map(|s| s.contains(&normalize(p)))
        .unwrap_or(false)
}

/// Allow writing `path` only if it was picked in a dialog this session.
pub fn check_write(path: &Path) -> Result<(), String> {
    if was_picked(path) {
        Ok(())
    } else {
        Err("Choose the destination with the file dialog first".into())
    }
}

/// Allow reading `path` if it was picked, or is the configured custom CSS file.
pub fn check_read(path: &Path, custom_css: Option<&str>) -> Result<(), String> {
    let is_custom_css = custom_css
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|css| normalize(Path::new(css)) == normalize(path))
        .unwrap_or(false);
    if is_custom_css || was_picked(path) {
        Ok(())
    } else {
        Err("Choose the file with the file dialog first".into())
    }
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PickOptions {
    title: Option<String>,
    default_name: Option<String>,
    filter_name: Option<String>,
    #[serde(default)]
    extensions: Vec<String>,
}

fn builder(
    app: &AppHandle,
    opts: &PickOptions,
) -> tauri_plugin_dialog::FileDialogBuilder<tauri::Wry> {
    let mut b = app.dialog().file();
    if let Some(t) = &opts.title {
        b = b.set_title(t);
    }
    if !opts.extensions.is_empty() {
        let exts: Vec<&str> = opts.extensions.iter().map(String::as_str).collect();
        b = b.add_filter(opts.filter_name.clone().unwrap_or_default(), &exts);
    }
    b
}

/// Save dialog run from Rust; the chosen path may then be written (#79).
#[tauri::command(async)]
pub fn pick_save_path(app: AppHandle, options: PickOptions) -> Result<Option<String>, String> {
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        let _ = (app, options);
        return crate::platform::unavailable();
    }
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        let mut b = builder(&app, &options);
        if let Some(name) = &options.default_name {
            b = b.set_file_name(name);
        }
        let Some(picked) = b.blocking_save_file() else {
            return Ok(None);
        };
        let path = picked.into_path().map_err(|e| e.to_string())?;
        remember(&path);
        Ok(Some(path.to_string_lossy().into_owned()))
    }
}

/// Open dialog run from Rust; the chosen file may then be read (#79).
#[tauri::command(async)]
pub fn pick_open_path(app: AppHandle, options: PickOptions) -> Result<Option<String>, String> {
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        let _ = (app, options);
        return crate::platform::unavailable();
    }
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        let Some(picked) = builder(&app, &options).blocking_pick_file() else {
            return Ok(None);
        };
        let path = picked.into_path().map_err(|e| e.to_string())?;
        remember(&path);
        Ok(Some(path.to_string_lossy().into_owned()))
    }
}

/// Folder dialog run from Rust; the chosen folder may be used as an export
/// destination (static site publish).
#[tauri::command(async)]
pub fn pick_folder_path(app: AppHandle, options: PickOptions) -> Result<Option<String>, String> {
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        let _ = (app, options);
        return crate::platform::unavailable();
    }
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        let Some(picked) = builder(&app, &options).blocking_pick_folder() else {
            return Ok(None);
        };
        let path = picked.into_path().map_err(|e| e.to_string())?;
        remember(&path);
        Ok(Some(path.to_string_lossy().into_owned()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("fmn-userfiles-{}-{name}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn unpicked_paths_are_refused() {
        let d = tmp("refuse");
        assert!(check_write(&d.join("x.html")).is_err());
        assert!(check_read(&d.join("secret.txt"), None).is_err());
    }

    #[test]
    fn picked_paths_are_allowed_even_before_the_file_exists() {
        let d = tmp("allow");
        let target = d.join("export.ics");
        remember(&target);
        assert!(check_write(&target).is_ok());
        assert!(check_read(&target, None).is_ok());
        // A sibling that wasn't picked stays refused.
        assert!(check_write(&d.join("other.ics")).is_err());
    }

    #[test]
    fn configured_custom_css_is_readable() {
        let d = tmp("css");
        let css = d.join("theme.css");
        std::fs::write(&css, ":root{}").unwrap();
        assert!(check_read(&css, Some(css.to_str().unwrap())).is_ok());
        assert!(check_read(&css, Some("")).is_err());
        assert!(check_write(&css).is_err(), "custom CSS is read-only");
    }
}
