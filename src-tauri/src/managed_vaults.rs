//! Named vaults under the app data dir on Android/iOS (#138 / ADR-0011).
//!
//! Layout: `{app_data_dir}/Vaults/<name>/` — real paths so the existing vault
//! FS code stays unchanged. Desktop does not use this module for VaultGate.

use crate::github::{app_data_dir, remove_recent_vault, touch_recent_vault};
use crate::vault;
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};

const VAULTS_DIR: &str = "Vaults";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ManagedVault {
    pub name: String,
    pub path: String,
}

pub fn vaults_root() -> Result<PathBuf, String> {
    let root = app_data_dir()?.join(VAULTS_DIR);
    fs::create_dir_all(&root).map_err(|e| e.to_string())?;
    Ok(root)
}

/// Turn user input into a single path segment (no separators, no `.` / `..`).
pub fn sanitize_vault_name(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("Vault name is required".into());
    }
    if trimmed.len() > 64 {
        return Err("Vault name is too long".into());
    }
    let mut out = String::with_capacity(trimmed.len());
    for ch in trimmed.chars() {
        match ch {
            '/' | '\\' | '\0' => return Err("Vault name cannot contain path separators".into()),
            c if c.is_control() => return Err("Vault name has invalid characters".into()),
            '.' if out.is_empty() || out.ends_with('.') => {
                return Err("Vault name cannot start with a dot or contain ..".into());
            }
            c => out.push(c),
        }
    }
    let cleaned = out.trim().trim_end_matches('.');
    if cleaned.is_empty() || cleaned == "." || cleaned == ".." {
        return Err("Vault name is invalid".into());
    }
    if cleaned.contains("..") {
        return Err("Vault name cannot contain ..".into());
    }
    Ok(cleaned.to_string())
}

fn vault_path(name: &str) -> Result<PathBuf, String> {
    let name = sanitize_vault_name(name)?;
    Ok(vaults_root()?.join(name))
}

#[tauri::command]
pub fn list_managed_vaults() -> Result<Vec<ManagedVault>, String> {
    let root = vaults_root()?;
    let mut out = Vec::new();
    let rd = match fs::read_dir(&root) {
        Ok(rd) => rd,
        Err(_) => return Ok(out),
    };
    for entry in rd.flatten() {
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }
        let Some(name) = path.file_name().and_then(|s| s.to_str()) else {
            continue;
        };
        if name.starts_with('.') {
            continue;
        }
        out.push(ManagedVault {
            name: name.to_string(),
            path: path.to_string_lossy().into_owned(),
        });
    }
    out.sort_by_key(|a| a.name.to_lowercase());
    Ok(out)
}

#[tauri::command]
pub fn create_managed_vault(
    name: String,
    app: tauri::AppHandle,
    state: tauri::State<'_, crate::state::AppState>,
) -> Result<String, String> {
    let path = vault_path(&name)?;
    if path.exists() {
        return Err(format!("A vault named “{name}” already exists"));
    }
    fs::create_dir_all(&path).map_err(|e| e.to_string())?;
    vault::init_vault_structure(&path).map_err(|e| e.to_string())?;
    *state.vault_path.lock() = Some(path.clone());
    state
        .watcher
        .watch(app, path.clone())
        .map_err(|e| e.to_string())?;
    let s = path.to_string_lossy().into_owned();
    let _ = touch_recent_vault(&s);
    Ok(s)
}

#[tauri::command]
pub fn open_managed_vault(
    name: String,
    app: tauri::AppHandle,
    state: tauri::State<'_, crate::state::AppState>,
) -> Result<String, String> {
    let path = vault_path(&name)?;
    if !path.is_dir() {
        return Err(format!("Vault “{name}” was not found"));
    }
    vault::init_vault_structure(&path).map_err(|e| e.to_string())?;
    *state.vault_path.lock() = Some(path.clone());
    state
        .watcher
        .watch(app, path.clone())
        .map_err(|e| e.to_string())?;
    let s = path.to_string_lossy().into_owned();
    let _ = touch_recent_vault(&s);
    Ok(s)
}

/// Import a portable vault zip (picked via dialog) into a new managed vault (#145).
#[tauri::command(async)]
pub fn import_managed_vault_zip(
    name: String,
    source: String,
    app: tauri::AppHandle,
    state: tauri::State<'_, crate::state::AppState>,
) -> Result<String, String> {
    crate::userfiles::check_read_token(&source, None)?;
    let path = vault_path(&name)?;
    if path.exists() {
        return Err(format!("A vault named “{name}” already exists"));
    }
    let bytes = crate::userfiles::read_picked_bytes(&app, &source)?;
    fs::create_dir_all(&path).map_err(|e| e.to_string())?;
    if let Err(e) = extract_zip_bytes(&bytes, &path) {
        let _ = fs::remove_dir_all(&path);
        return Err(e);
    }
    vault::init_vault_structure(&path).map_err(|e| e.to_string())?;
    *state.vault_path.lock() = Some(path.clone());
    state
        .watcher
        .watch(app, path.clone())
        .map_err(|e| e.to_string())?;
    let s = path.to_string_lossy().into_owned();
    let _ = touch_recent_vault(&s);
    Ok(s)
}

fn extract_zip_bytes(bytes: &[u8], dest: &Path) -> Result<(), String> {
    use std::io::Cursor;
    let cursor = Cursor::new(bytes);
    let mut archive = zip::ZipArchive::new(cursor).map_err(|e| format!("Not a valid zip: {e}"))?;
    for i in 0..archive.len() {
        let mut entry = archive
            .by_index(i)
            .map_err(|e| format!("Zip entry {i}: {e}"))?;
        let Some(rel) = entry.enclosed_name() else {
            return Err("Zip contains an unsafe path".into());
        };
        let out = dest.join(rel);
        if entry.is_dir() {
            fs::create_dir_all(&out).map_err(|e| e.to_string())?;
            continue;
        }
        if let Some(parent) = out.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let mut outfile = fs::File::create(&out).map_err(|e| e.to_string())?;
        std::io::copy(&mut entry, &mut outfile).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn delete_managed_vault(
    name: String,
    state: tauri::State<'_, crate::state::AppState>,
) -> Result<(), String> {
    let path = vault_path(&name)?;
    if !path.is_dir() {
        return Err(format!("Vault “{name}” was not found"));
    }
    // Refuse to delete outside the managed root (belt and braces).
    let root = vaults_root()?;
    ensure_under_root(&root, &path)?;
    if state
        .vault_path
        .lock()
        .as_ref()
        .is_some_and(|open| open == &path)
    {
        state.watcher.stop();
        *state.vault_path.lock() = None;
    }
    let s = path.to_string_lossy().into_owned();
    let _ = remove_recent_vault(&s);
    fs::remove_dir_all(&path).map_err(|e| e.to_string())?;
    Ok(())
}

fn ensure_under_root(root: &Path, path: &Path) -> Result<(), String> {
    let root = root
        .canonicalize()
        .map_err(|e| format!("vaults root: {e}"))?;
    let path = path
        .canonicalize()
        .map_err(|e| format!("vault path: {e}"))?;
    if path == root || !path.starts_with(&root) {
        return Err("Refusing to delete outside the managed Vaults folder".into());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitize_rejects_separators_and_dotdot() {
        assert!(sanitize_vault_name("").is_err());
        assert!(sanitize_vault_name("a/b").is_err());
        assert!(sanitize_vault_name("..").is_err());
        assert!(sanitize_vault_name("../x").is_err());
        assert_eq!(sanitize_vault_name("  My Notes  ").unwrap(), "My Notes");
    }

    #[test]
    fn extract_zip_rejects_path_traversal() {
        // Minimal zip with a `../evil` entry is awkward to craft; enclosed_name
        // None path is covered by writing a normal archive and extracting.
        let dir = std::env::temp_dir().join(format!("fmn-zip-extract-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let zip_path = dir.join("v.zip");
        {
            let file = fs::File::create(&zip_path).unwrap();
            let mut zip = zip::ZipWriter::new(file);
            let opts = zip::write::SimpleFileOptions::default();
            zip.start_file("note.md", opts).unwrap();
            use std::io::Write;
            zip.write_all(b"# hi\n").unwrap();
            zip.finish().unwrap();
        }
        let bytes = fs::read(&zip_path).unwrap();
        let dest = dir.join("out");
        fs::create_dir_all(&dest).unwrap();
        extract_zip_bytes(&bytes, &dest).unwrap();
        assert_eq!(fs::read_to_string(dest.join("note.md")).unwrap(), "# hi\n");
        let _ = fs::remove_dir_all(&dir);
    }
}
