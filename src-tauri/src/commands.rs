use crate::state::AppState;
use crate::vault::{
    self, MediaEntry, NoteEntry, VaultError, VaultSettings, MEDIA_DIR, META_DIR,
};
use base64::Engine;
use std::path::PathBuf;
use tauri::State;

fn require_vault(state: &AppState) -> Result<PathBuf, VaultError> {
    state
        .vault_path
        .lock()
        .clone()
        .ok_or_else(|| VaultError::Message("No vault open".into()))
}

#[tauri::command]
pub fn get_platform() -> String {
    match std::env::consts::OS {
        "macos" => "macos".into(),
        "windows" => "windows".into(),
        "linux" => "linux".into(),
        other => other.into(),
    }
}

#[tauri::command]
pub fn get_vault_path(state: State<'_, AppState>) -> Option<String> {
    state
        .vault_path
        .lock()
        .as_ref()
        .map(|p| p.to_string_lossy().to_string())
}

#[tauri::command]
pub fn open_vault(
    path: String,
    app: tauri::AppHandle,
    state: State<'_, AppState>,
) -> Result<String, VaultError> {
    let vault = PathBuf::from(&path);
    if !vault.exists() {
        return Err(VaultError::Message(format!("Path does not exist: {path}")));
    }
    if !vault.is_dir() {
        return Err(VaultError::Message("Vault path must be a directory".into()));
    }
    vault::init_vault_structure(&vault)?;
    *state.vault_path.lock() = Some(vault.clone());
    state
        .watcher
        .watch(app, vault.clone())
        .map_err(VaultError::Message)?;
    Ok(vault.to_string_lossy().to_string())
}

#[tauri::command]
pub fn create_vault(
    path: String,
    app: tauri::AppHandle,
    state: State<'_, AppState>,
) -> Result<String, VaultError> {
    let vault = PathBuf::from(&path);
    std::fs::create_dir_all(&vault)?;
    vault::init_vault_structure(&vault)?;
    *state.vault_path.lock() = Some(vault.clone());
    state
        .watcher
        .watch(app, vault.clone())
        .map_err(VaultError::Message)?;
    Ok(vault.to_string_lossy().to_string())
}

#[tauri::command]
pub fn close_vault(state: State<'_, AppState>) {
    state.watcher.stop();
    *state.vault_path.lock() = None;
}

#[tauri::command]
pub fn list_notes(state: State<'_, AppState>) -> Result<Vec<NoteEntry>, VaultError> {
    let vault = require_vault(&state)?;
    vault::list_notes(&vault)
}

#[tauri::command]
pub fn read_note(path: String, state: State<'_, AppState>) -> Result<String, VaultError> {
    let vault = require_vault(&state)?;
    vault::read_note(&vault, &path)
}

#[tauri::command]
pub fn write_note(
    path: String,
    content: String,
    state: State<'_, AppState>,
) -> Result<(), VaultError> {
    let vault = require_vault(&state)?;
    vault::write_note(&vault, &path, &content)
}

#[tauri::command]
pub fn create_note(path: String, state: State<'_, AppState>) -> Result<NoteEntry, VaultError> {
    let vault = require_vault(&state)?;
    vault::create_note(&vault, &path)
}

#[tauri::command]
pub fn delete_note(path: String, state: State<'_, AppState>) -> Result<(), VaultError> {
    let vault = require_vault(&state)?;
    vault::delete_note(&vault, &path)
}

#[tauri::command]
pub fn rename_note(
    from: String,
    to: String,
    state: State<'_, AppState>,
) -> Result<NoteEntry, VaultError> {
    let vault = require_vault(&state)?;
    vault::rename_note(&vault, &from, &to)
}

#[tauri::command]
pub fn import_media(
    data_base64: String,
    suggested_name: Option<String>,
    state: State<'_, AppState>,
) -> Result<String, VaultError> {
    let vault = require_vault(&state)?;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(data_base64.trim())
        .map_err(|e| VaultError::Message(format!("Invalid media payload: {e}")))?;
    vault::import_media(&vault, &bytes, suggested_name.as_deref())
}

#[tauri::command]
pub fn list_media(state: State<'_, AppState>) -> Result<Vec<MediaEntry>, VaultError> {
    let vault = require_vault(&state)?;
    vault::list_media(&vault)
}

#[tauri::command]
pub fn import_media_path(
    path: String,
    state: State<'_, AppState>,
) -> Result<String, VaultError> {
    let vault = require_vault(&state)?;
    vault::import_media_path(&vault, PathBuf::from(path).as_path())
}

#[tauri::command]
pub fn delete_media(path: String, state: State<'_, AppState>) -> Result<(), VaultError> {
    let vault = require_vault(&state)?;
    vault::delete_media(&vault, &path)
}

#[tauri::command]
pub fn resolve_media_path(
    relative: String,
    state: State<'_, AppState>,
) -> Result<String, VaultError> {
    let vault = require_vault(&state)?;
    // Only allow media/ (and nested) for convertFileSrc safety on the frontend.
    let cleaned = relative.trim_start_matches("./");
    if !cleaned.starts_with(MEDIA_DIR) && !cleaned.contains('/') {
        // bare filename under media
        let full = vault::resolve_vault_file(&vault, &format!("{MEDIA_DIR}/{cleaned}"))?;
        return Ok(full.to_string_lossy().to_string());
    }
    if cleaned.starts_with(META_DIR) {
        return Err(VaultError::Message("Cannot resolve meta paths".into()));
    }
    let full = vault::resolve_vault_file(&vault, cleaned)?;
    Ok(full.to_string_lossy().to_string())
}

#[tauri::command]
pub fn read_settings(state: State<'_, AppState>) -> Result<VaultSettings, VaultError> {
    let vault = require_vault(&state)?;
    vault::read_settings(&vault)
}

#[tauri::command]
pub fn write_settings(
    settings: VaultSettings,
    state: State<'_, AppState>,
) -> Result<(), VaultError> {
    let vault = require_vault(&state)?;
    vault::write_settings(&vault, &settings)
}

#[tauri::command]
pub fn get_last_vault() -> Option<String> {
    last_vault_store_path()
        .and_then(|p| std::fs::read_to_string(p).ok())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty() && PathBuf::from(s).is_dir())
}

#[tauri::command]
pub fn set_last_vault(path: String) -> Result<(), VaultError> {
    let store = last_vault_store_path()
        .ok_or_else(|| VaultError::Message("Cannot resolve app data dir".into()))?;
    if let Some(parent) = store.parent() {
        std::fs::create_dir_all(parent)?;
    }
    std::fs::write(store, path)?;
    Ok(())
}

fn last_vault_store_path() -> Option<PathBuf> {
    dirs_next_path().map(|d| d.join("last-vault.txt"))
}

fn dirs_next_path() -> Option<PathBuf> {
    // Prefer platform app data without adding another crate: use home/.takemenote-app
    std::env::var_os("HOME")
        .or_else(|| std::env::var_os("USERPROFILE"))
        .map(PathBuf::from)
        .map(|h| h.join(".takemenote-app"))
}
