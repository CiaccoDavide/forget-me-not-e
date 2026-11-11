//! Files outside the vault that the user explicitly chose (#79 / #145).
//!
//! Export/import commands take absolute paths (desktop) or content URIs
//! (Android) from the webview. Those tokens must come from a file dialog
//! opened by Rust in this session ([`pick_save_path`] / [`pick_open_path`]).
//! Reading additionally allows the configured custom CSS file.

use parking_lot::Mutex;
use std::collections::HashSet;
#[cfg(any(target_os = "android", target_os = "ios"))]
use std::io::Write;
use std::path::{Path, PathBuf};
#[cfg(any(target_os = "android", target_os = "ios"))]
use std::str::FromStr;
use tauri::AppHandle;
use tauri_plugin_dialog::DialogExt;
#[cfg(any(target_os = "android", target_os = "ios"))]
use tauri_plugin_fs::{FilePath, FsExt, OpenOptions};

static PICKED: Mutex<Option<HashSet<String>>> = Mutex::new(None);

fn normalize_path(p: &Path) -> PathBuf {
    // The file may not exist yet (save dialog); canonicalize its folder.
    match (p.parent(), p.file_name()) {
        (Some(dir), Some(name)) => dir
            .canonicalize()
            .map(|d| d.join(name))
            .unwrap_or_else(|_| p.to_path_buf()),
        _ => p.to_path_buf(),
    }
}

fn token_for_path(p: &Path) -> String {
    normalize_path(p).to_string_lossy().into_owned()
}

/// True for Android `content://` (and rare `file://`) dialog results.
pub fn is_uri_token(token: &str) -> bool {
    let t = token.trim();
    t.starts_with("content://") || t.starts_with("file://")
}

fn remember_token(token: String) {
    PICKED.lock().get_or_insert_with(HashSet::new).insert(token);
}

#[cfg(test)]
fn remember_path(p: &Path) {
    remember_token(token_for_path(p));
}

fn was_picked_token(token: &str) -> bool {
    let t = token.trim();
    if t.is_empty() {
        return false;
    }
    let guard = PICKED.lock();
    let Some(set) = guard.as_ref() else {
        return false;
    };
    if set.contains(t) {
        return true;
    }
    if !is_uri_token(t) {
        set.contains(&token_for_path(Path::new(t)))
    } else {
        false
    }
}

fn was_picked_path(p: &Path) -> bool {
    was_picked_token(&token_for_path(p))
}

/// Allow writing `path` only if it was picked in a dialog this session.
pub fn check_write(path: &Path) -> Result<(), String> {
    if was_picked_path(path) {
        Ok(())
    } else {
        Err("Choose the destination with the file dialog first".into())
    }
}

/// Allow writing a dialog token (filesystem path or content URI).
pub fn check_write_token(token: &str) -> Result<(), String> {
    if was_picked_token(token) {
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
        .map(|css| normalize_path(Path::new(css)) == normalize_path(path))
        .unwrap_or(false);
    if is_custom_css || was_picked_path(path) {
        Ok(())
    } else {
        Err("Choose the file with the file dialog first".into())
    }
}

/// Allow reading a dialog token (filesystem path or content URI).
pub fn check_read_token(token: &str, custom_css: Option<&str>) -> Result<(), String> {
    if is_uri_token(token) {
        if was_picked_token(token) {
            Ok(())
        } else {
            Err("Choose the file with the file dialog first".into())
        }
    } else {
        check_read(Path::new(token), custom_css)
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

fn remember_file_path(picked: tauri_plugin_dialog::FilePath) -> Result<String, String> {
    let token = picked.to_string();
    if token.trim().is_empty() {
        return Err("Empty file path from dialog".into());
    }
    remember_token(token.clone());
    Ok(token)
}

/// Save dialog run from Rust; the chosen path/URI may then be written (#79 / #145).
#[tauri::command(async)]
pub fn pick_save_path(app: AppHandle, options: PickOptions) -> Result<Option<String>, String> {
    let mut b = builder(&app, &options);
    if let Some(name) = &options.default_name {
        b = b.set_file_name(name);
    }
    let Some(picked) = b.blocking_save_file() else {
        return Ok(None);
    };
    Ok(Some(remember_file_path(picked)?))
}

/// Open dialog run from Rust; the chosen file may then be read (#79 / #145).
#[tauri::command(async)]
pub fn pick_open_path(app: AppHandle, options: PickOptions) -> Result<Option<String>, String> {
    let Some(picked) = builder(&app, &options).blocking_pick_file() else {
        return Ok(None);
    };
    Ok(Some(remember_file_path(picked)?))
}

/// Folder dialog run from Rust; the chosen folder may be used as an export
/// destination (static site publish). Not available on Android/iOS.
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
        Ok(Some(remember_file_path(picked)?))
    }
}

/// Read bytes from a previously picked path or content URI.
pub fn read_picked_bytes(app: &AppHandle, token: &str) -> Result<Vec<u8>, String> {
    check_read_token(token, None)?;
    if is_uri_token(token) {
        #[cfg(any(target_os = "android", target_os = "ios"))]
        {
            let path = FilePath::from_str(token).expect("FilePath::from_str is infallible");
            return app.fs().read(path).map_err(|e| e.to_string());
        }
        #[cfg(not(any(target_os = "android", target_os = "ios")))]
        {
            let _ = app;
            return Err("URI file tokens are only supported on mobile".into());
        }
    }
    std::fs::read(Path::new(token)).map_err(|e| e.to_string())
}

/// Write bytes to a previously picked path or content URI.
pub fn write_picked_bytes(app: &AppHandle, token: &str, data: &[u8]) -> Result<(), String> {
    check_write_token(token)?;
    if is_uri_token(token) {
        #[cfg(any(target_os = "android", target_os = "ios"))]
        {
            let path = FilePath::from_str(token).expect("FilePath::from_str is infallible");
            let mut opts = OpenOptions::new();
            opts.read(false).write(true).create(true).truncate(true);
            let mut file = app.fs().open(path, opts).map_err(|e| e.to_string())?;
            file.write_all(data).map_err(|e| e.to_string())?;
            file.flush().map_err(|e| e.to_string())?;
            return Ok(());
        }
        #[cfg(not(any(target_os = "android", target_os = "ios")))]
        {
            let _ = (app, data);
            return Err("URI file tokens are only supported on mobile".into());
        }
    }
    let path = Path::new(token);
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    std::fs::write(path, data).map_err(|e| e.to_string())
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
        assert!(check_write_token("content://com.android/tree/1").is_err());
    }

    #[test]
    fn picked_paths_are_allowed_even_before_the_file_exists() {
        let d = tmp("allow");
        let target = d.join("export.ics");
        remember_path(&target);
        assert!(check_write(&target).is_ok());
        assert!(check_read(&target, None).is_ok());
        // A sibling that wasn't picked stays refused.
        assert!(check_write(&d.join("other.ics")).is_err());
    }

    #[test]
    fn picked_uri_tokens_are_allowed() {
        let uri = "content://com.android.providers.downloads.documents/document/42";
        remember_token(uri.into());
        assert!(check_write_token(uri).is_ok());
        assert!(check_read_token(uri, None).is_ok());
        assert!(is_uri_token(uri));
        assert!(!is_uri_token("/tmp/vault.zip"));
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
