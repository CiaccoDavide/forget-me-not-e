use crate::state::AppState;
use crate::vault::{
    self, MediaEntry, NoteEntry, TrashItem, VaultError, VaultSettings, MEDIA_DIR, META_DIR,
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

/// Open the OS microphone privacy settings so the user can grant access.
#[tauri::command]
pub fn open_microphone_settings() -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg("x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone")
            .spawn()
            .map_err(|e| format!("Could not open Microphone settings: {e}"))?;
        Ok(())
    }

    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("cmd")
            .args(["/C", "start", "ms-settings:privacy-microphone"])
            .spawn()
            .map_err(|e| format!("Could not open Microphone settings: {e}"))?;
        return Ok(());
    }

    #[cfg(target_os = "linux")]
    {
        // Best-effort; distros vary.
        let _ = std::process::Command::new("xdg-open")
            .arg("settings://privacy/microphone")
            .spawn();
        Ok(())
    }

    #[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
    {
        Err("Microphone settings are not available on this platform".into())
    }
}

/// Best-effort start of OS voice typing. Windows: Win+H. Other platforms: no-op.
#[tauri::command]
pub fn start_os_dictation() -> Result<(), String> {
    #[cfg(windows)]
    {
        const VK_LWIN: u8 = 0x5B;
        const VK_H: u8 = 0x48;
        const KEYEVENTF_KEYUP: u32 = 0x0002;

        #[link(name = "user32")]
        extern "system" {
            fn keybd_event(b_vk: u8, b_scan: u8, dw_flags: u32, dw_extra_info: usize);
        }

        unsafe {
            keybd_event(VK_LWIN, 0, 0, 0);
            keybd_event(VK_H, 0, 0, 0);
            keybd_event(VK_H, 0, KEYEVENTF_KEYUP, 0);
            keybd_event(VK_LWIN, 0, KEYEVENTF_KEYUP, 0);
        }
        return Ok(());
    }

    #[cfg(not(windows))]
    {
        Ok(())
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

/// Read many notes in one IPC call (cold-start indexing, #45). A note that
/// can't be read comes back as `null` instead of failing the whole batch.
#[tauri::command(async)]
pub fn read_notes(
    paths: Vec<String>,
    state: State<'_, AppState>,
) -> Result<Vec<Option<String>>, VaultError> {
    let vault = require_vault(&state)?;
    Ok(paths
        .iter()
        .map(|p| vault::read_note(&vault, p).ok())
        .collect())
}

#[tauri::command]
pub fn write_note(
    path: String,
    content: String,
    snapshot: Option<bool>,
    state: State<'_, AppState>,
) -> Result<(), VaultError> {
    let vault = require_vault(&state)?;
    if snapshot.unwrap_or(false) {
        vault::write_note_with_snapshot(&vault, &path, &content)
    } else {
        vault::write_note(&vault, &path, &content)
    }
}

#[tauri::command]
pub fn create_note(
    path: String,
    template: Option<String>,
    body: Option<String>,
    state: State<'_, AppState>,
) -> Result<NoteEntry, VaultError> {
    let vault = require_vault(&state)?;
    vault::create_note(&vault, &path, template.as_deref(), body.as_deref())
}

#[tauri::command]
pub fn list_note_history(
    path: String,
    state: State<'_, AppState>,
) -> Result<Vec<vault::NoteHistoryEntry>, VaultError> {
    let vault = require_vault(&state)?;
    vault::list_note_history(&vault, &path)
}

#[tauri::command]
pub fn read_note_history(
    path: String,
    snapshot_id: String,
    state: State<'_, AppState>,
) -> Result<String, VaultError> {
    let vault = require_vault(&state)?;
    vault::read_note_history(&vault, &path, &snapshot_id)
}

#[tauri::command]
pub fn restore_note_history(
    path: String,
    snapshot_id: String,
    state: State<'_, AppState>,
) -> Result<String, VaultError> {
    let vault = require_vault(&state)?;
    vault::restore_note_history(&vault, &path, &snapshot_id)
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QuickCaptureResult {
    pub path: String,
    pub appended: bool,
}

fn capture_text(snippet: Option<String>) -> Result<String, VaultError> {
    match snippet {
        Some(s) => {
            let t = s.trim().to_string();
            if t.is_empty() {
                return Err(VaultError::Message("Clipboard is empty".into()));
            }
            Ok(t)
        }
        None => {
            #[cfg(any(target_os = "android", target_os = "ios"))]
            {
                return Err(VaultError::Message(
                    crate::platform::UNAVAILABLE.to_string(),
                ));
            }
            #[cfg(not(any(target_os = "android", target_os = "ios")))]
            {
                let mut clipboard = arboard::Clipboard::new()
                    .map_err(|e| VaultError::Message(format!("Clipboard unavailable: {e}")))?;
                let t = clipboard.get_text().unwrap_or_default().trim().to_string();
                if t.is_empty() {
                    return Err(VaultError::Message("Clipboard is empty".into()));
                }
                Ok(t)
            }
        }
    }
}

fn normalize_inbox_path(raw: Option<&str>) -> String {
    let cleaned = raw
        .unwrap_or("Inbox.md")
        .trim()
        .trim_start_matches('/')
        .replace('\\', "/");
    if cleaned.is_empty() {
        return "Inbox.md".into();
    }
    if cleaned.to_ascii_lowercase().ends_with(".md") {
        cleaned
    } else {
        format!("{cleaned}.md")
    }
}

/// Best-effort frontmost app name (macOS). Other platforms omit.
fn frontmost_app_name() -> Option<String> {
    #[cfg(target_os = "macos")]
    {
        let output = std::process::Command::new("osascript")
            .args([
                "-e",
                "tell application \"System Events\" to get name of first application process whose frontmost is true",
            ])
            .output()
            .ok()?;
        if !output.status.success() {
            return None;
        }
        let name = String::from_utf8_lossy(&output.stdout).trim().to_string();
        if name.is_empty() {
            None
        } else {
            Some(name)
        }
    }
    #[cfg(not(target_os = "macos"))]
    {
        None
    }
}

fn capture_heading(
    title_time: &str,
    source: &str,
    stamp_source: bool,
    front_app: Option<&str>,
) -> String {
    if !stamp_source {
        return format!("## {title_time}");
    }
    let mut heading = format!("## {title_time} · {source}");
    if let Some(app) = front_app.map(str::trim).filter(|s| !s.is_empty()) {
        heading.push_str(" · ");
        heading.push_str(app);
    }
    heading
}

fn capture_frontmatter(source: &str, captured_at: &str, front_app: Option<&str>) -> String {
    let mut lines = vec![
        "---".into(),
        format!("source: {source}"),
        format!("capturedAt: {captured_at}"),
    ];
    if let Some(app) = front_app.map(str::trim).filter(|s| !s.is_empty()) {
        lines.push(format!("frontApp: {app}"));
    }
    lines.push("---".into());
    lines.push(String::new());
    lines.join("\n")
}

#[tauri::command]
pub fn quick_capture(
    snippet: Option<String>,
    source: Option<String>,
    state: State<'_, AppState>,
) -> Result<QuickCaptureResult, VaultError> {
    let vault = require_vault(&state)?;
    let text = capture_text(snippet)?;
    let settings = vault::read_settings(&vault).unwrap_or_default();
    let now = chrono::Local::now();
    let stamp = now.format("%Y-%m-%d-%H%M%S").to_string();
    let title_time = now.format("%Y-%m-%d %H:%M").to_string();
    let captured_at = now.to_rfc3339();
    let source_label = source
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("clipboard");
    let stamp_source = settings.capture_stamp_source.unwrap_or(true);
    let stamp_front = settings.capture_stamp_front_app.unwrap_or(false);
    let front_app = if stamp_source && stamp_front {
        frontmost_app_name()
    } else {
        None
    };

    if settings.capture_to_inbox.unwrap_or(false) {
        let rel = normalize_inbox_path(settings.inbox_path.as_deref());
        let heading = capture_heading(
            &title_time,
            source_label,
            stamp_source,
            front_app.as_deref(),
        );
        let block = format!("{heading}\n\n{text}\n");
        if vault.join(&rel).exists() {
            let existing = vault::read_note(&vault, &rel)?;
            let next = if existing.trim().is_empty() {
                let template = vault::resolve_template_body(
                    &settings,
                    settings.quick_capture_template_id.as_deref(),
                );
                let headed = template.replace("{{title}}", "Inbox");
                let base = if headed.trim_end().is_empty() {
                    "# Inbox\n".to_string()
                } else if headed.ends_with('\n') {
                    headed
                } else {
                    format!("{headed}\n")
                };
                format!("{base}\n{block}")
            } else if existing.ends_with('\n') {
                format!("{existing}\n{block}")
            } else {
                format!("{existing}\n\n{block}")
            };
            vault::write_note(&vault, &rel, &next)?;
        } else {
            let template = vault::resolve_template_body(
                &settings,
                settings.quick_capture_template_id.as_deref(),
            );
            let headed = template.replace("{{title}}", "Inbox");
            let base = if headed.trim_end().is_empty() {
                "# Inbox\n".to_string()
            } else if headed.ends_with('\n') {
                headed
            } else {
                format!("{headed}\n")
            };
            vault::write_note(&vault, &rel, &format!("{base}\n{block}"))?;
        }
        return Ok(QuickCaptureResult {
            path: rel,
            appended: true,
        });
    }

    let mut rel = format!("Capture/{stamp}.md");
    let mut n = 2u32;
    while vault.join(&rel).exists() {
        rel = format!("Capture/{stamp}-{n}.md");
        n += 1;
        if n > 100 {
            return Err(VaultError::Message(
                "Could not allocate a unique capture filename".into(),
            ));
        }
    }

    let title = format!("Capture {title_time}");
    let template_key = settings.quick_capture_template_id.as_deref();
    let template = vault::resolve_template_body(&settings, template_key);
    let mut headed = template.replace("{{title}}", &title);
    let has_clipboard = headed.contains("{{clipboard}}");
    headed = headed.replace("{{clipboard}}", &text);
    // Minimal date/time so purpose templates work without the TS renderer.
    let date = now.format("%Y-%m-%d").to_string();
    let time = now.format("%H:%M").to_string();
    headed = headed.replace("{{date}}", &date).replace("{{time}}", &time);
    let mut body = if headed.trim_end().is_empty() {
        format!("# {title}\n\n{text}\n")
    } else if has_clipboard {
        if headed.ends_with('\n') {
            headed
        } else {
            format!("{headed}\n")
        }
    } else if headed.ends_with('\n') {
        format!("{headed}{text}\n")
    } else {
        format!("{headed}\n\n{text}\n")
    };
    if stamp_source {
        let fm = capture_frontmatter(source_label, &captured_at, front_app.as_deref());
        body = format!("{fm}{body}");
    }
    vault::write_note(&vault, &rel, &body)?;
    Ok(QuickCaptureResult {
        path: rel,
        appended: false,
    })
}

#[tauri::command]
pub fn list_folders(state: State<'_, AppState>) -> Result<Vec<String>, VaultError> {
    let vault = require_vault(&state)?;
    vault::list_folders(&vault)
}

#[tauri::command]
pub fn create_folder(path: String, state: State<'_, AppState>) -> Result<String, VaultError> {
    let vault = require_vault(&state)?;
    vault::create_folder(&vault, &path)
}

#[tauri::command]
pub fn delete_note(path: String, state: State<'_, AppState>) -> Result<(), VaultError> {
    let vault = require_vault(&state)?;
    vault::delete_note(&vault, &path)
}

#[tauri::command]
pub fn trash_path(path: String, state: State<'_, AppState>) -> Result<(), VaultError> {
    let vault = require_vault(&state)?;
    vault::trash_path(&vault, &path)
}

#[tauri::command]
pub fn list_trash(state: State<'_, AppState>) -> Result<Vec<TrashItem>, VaultError> {
    let vault = require_vault(&state)?;
    vault::list_trash(&vault)
}

#[tauri::command]
pub fn restore_note(id: String, state: State<'_, AppState>) -> Result<NoteEntry, VaultError> {
    let vault = require_vault(&state)?;
    vault::restore_note(&vault, &id)
}

#[tauri::command]
pub fn purge_trash_note(id: String, state: State<'_, AppState>) -> Result<(), VaultError> {
    let vault = require_vault(&state)?;
    vault::purge_trash_note(&vault, &id)
}

#[tauri::command]
pub fn empty_trash(state: State<'_, AppState>) -> Result<(), VaultError> {
    let vault = require_vault(&state)?;
    vault::empty_trash(&vault)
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
pub fn duplicate_note(
    from: String,
    to: String,
    state: State<'_, AppState>,
) -> Result<NoteEntry, VaultError> {
    let vault = require_vault(&state)?;
    vault::duplicate_note(&vault, &from, &to)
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
pub fn import_media_path(path: String, state: State<'_, AppState>) -> Result<String, VaultError> {
    let vault = require_vault(&state)?;
    vault::import_media_path(&vault, PathBuf::from(path).as_path())
}

#[tauri::command]
pub fn delete_media(path: String, state: State<'_, AppState>) -> Result<(), VaultError> {
    let vault = require_vault(&state)?;
    vault::delete_media(&vault, &path)
}

#[tauri::command(async)]
pub fn export_vault_zip(
    app: tauri::AppHandle,
    dest: String,
    state: State<'_, AppState>,
) -> Result<String, VaultError> {
    let vault = require_vault(&state)?;
    crate::userfiles::check_write_token(&dest).map_err(VaultError::Message)?;
    if crate::userfiles::is_uri_token(&dest) {
        let tmp_dir = crate::github::app_data_dir()
            .map_err(VaultError::Message)?
            .join("exports");
        std::fs::create_dir_all(&tmp_dir)?;
        let tmp = tmp_dir.join(format!(
            "vault-{}.zip",
            chrono::Local::now().format("%Y%m%d-%H%M%S-%f")
        ));
        vault::export_vault_zip(&vault, &tmp)?;
        let bytes = std::fs::read(&tmp).map_err(|e| VaultError::Message(e.to_string()))?;
        let copy = crate::userfiles::write_picked_bytes(&app, &dest, &bytes);
        let _ = std::fs::remove_file(&tmp);
        copy.map_err(VaultError::Message)?;
        Ok(dest)
    } else {
        let dest_path = PathBuf::from(&dest);
        vault::export_vault_zip(&vault, &dest_path)
    }
}

/// App-private backup root on mobile when no folder is configured (#145).
fn default_mobile_backup_dir() -> Result<PathBuf, VaultError> {
    let dir = crate::github::app_data_dir()
        .map_err(VaultError::Message)?
        .join("Backups");
    std::fs::create_dir_all(&dir)?;
    Ok(dir)
}

/// Write a timestamped vault zip into the configured (or given) backup folder and prune old ones.
#[tauri::command(async)]
pub fn run_vault_backup(
    folder: Option<String>,
    retain: Option<u32>,
    state: State<'_, AppState>,
) -> Result<String, VaultError> {
    let vault = require_vault(&state)?;
    let view = crate::github::get_app_config_view().map_err(VaultError::Message)?;
    let dest_dir = folder
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string())
        .or(view.backup_folder.clone())
        .or_else(|| {
            if cfg!(target_os = "android") || cfg!(target_os = "ios") {
                default_mobile_backup_dir()
                    .ok()
                    .map(|p| p.to_string_lossy().to_string())
            } else {
                None
            }
        })
        .ok_or_else(|| VaultError::Message("Backup folder not configured".into()))?;
    let retain_n = retain.unwrap_or(view.backup_retain).clamp(1, 50) as usize;

    let dest_root = PathBuf::from(&dest_dir);
    std::fs::create_dir_all(&dest_root)?;
    let stamp = chrono::Local::now().format("%Y%m%d-%H%M%S");
    let dest = dest_root.join(format!("vault-{stamp}.zip"));
    let written = vault::backup_vault_zip(&vault, &dest)?;

    // Prune oldest vault-*.zip beyond retain.
    let mut zips: Vec<(std::time::SystemTime, PathBuf)> = Vec::new();
    if let Ok(entries) = std::fs::read_dir(&dest_root) {
        for entry in entries.flatten() {
            let path = entry.path();
            let name = entry.file_name().to_string_lossy().to_string();
            if !name.starts_with("vault-") || !name.ends_with(".zip") {
                continue;
            }
            let modified = entry
                .metadata()
                .ok()
                .and_then(|m| m.modified().ok())
                .unwrap_or(std::time::SystemTime::UNIX_EPOCH);
            zips.push((modified, path));
        }
    }
    zips.sort_by_key(|z| std::cmp::Reverse(z.0));
    for (_, path) in zips.into_iter().skip(retain_n) {
        let _ = std::fs::remove_file(path);
    }

    let now_ms = chrono::Local::now().timestamp_millis();
    let _ = crate::github::mark_backup_completed(now_ms);
    Ok(written)
}

#[tauri::command]
pub fn list_notes_at(vault_path: String) -> Result<Vec<NoteEntry>, VaultError> {
    let root = PathBuf::from(vault_path.trim());
    if !root.is_dir() {
        return Err(VaultError::Message("Vault path not found".into()));
    }
    vault::list_notes(&root)
}

#[tauri::command]
pub fn read_note_at(vault_path: String, path: String) -> Result<String, VaultError> {
    let root = PathBuf::from(vault_path.trim());
    if !root.is_dir() {
        return Err(VaultError::Message("Vault path not found".into()));
    }
    vault::read_note(&root, &path)
}

#[tauri::command]
pub fn list_files_under(root_path: String, rel_dir: String) -> Result<Vec<String>, VaultError> {
    let root = PathBuf::from(root_path.trim());
    if !root.is_dir() {
        return Err(VaultError::Message("Path not found".into()));
    }
    vault::list_files_under(&root, &rel_dir)
}

#[tauri::command(async)]
pub fn export_notes_html_zip(
    dest: String,
    entries: Vec<vault::HtmlZipEntry>,
) -> Result<String, VaultError> {
    let dest = PathBuf::from(dest);
    crate::userfiles::check_write(&dest).map_err(VaultError::Message)?;
    vault::export_notes_html_zip(&dest, &entries)
}

#[derive(Debug, Clone, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PublishSitePage {
    pub path: String,
    pub html: String,
}

#[tauri::command(async)]
pub fn publish_static_site(
    dest: String,
    pages: Vec<PublishSitePage>,
    media: Vec<String>,
    index_html: String,
    state: State<'_, AppState>,
) -> Result<String, VaultError> {
    let vault = require_vault(&state)?;
    let dest_root = PathBuf::from(&dest);
    if dest_root.as_os_str().is_empty() {
        return Err(VaultError::Message("Publish destination is empty".into()));
    }
    crate::userfiles::check_write(&dest_root).map_err(VaultError::Message)?;
    std::fs::create_dir_all(&dest_root)?;
    std::fs::write(dest_root.join("index.html"), index_html)?;

    for page in &pages {
        let rel = page
            .path
            .replace('\\', "/")
            .trim_start_matches('/')
            .to_string();
        if rel.is_empty() || rel.contains("..") {
            continue;
        }
        let out = dest_root.join(&rel);
        if let Some(parent) = out.parent() {
            std::fs::create_dir_all(parent)?;
        }
        std::fs::write(out, &page.html)?;
    }

    for rel_media in &media {
        let cleaned = rel_media
            .replace('\\', "/")
            .trim_start_matches('/')
            .to_string();
        if cleaned.is_empty() || cleaned.contains("..") || !cleaned.starts_with("media/") {
            continue;
        }
        let src = vault::resolve_vault_file(&vault, &cleaned)?;
        if !src.is_file() {
            continue;
        }
        let out = dest_root.join(&cleaned);
        if let Some(parent) = out.parent() {
            std::fs::create_dir_all(parent)?;
        }
        std::fs::copy(&src, &out)?;
    }

    Ok(dest_root.display().to_string())
}

#[tauri::command]
pub fn write_text_file(path: String, contents: String) -> Result<(), VaultError> {
    let dest = PathBuf::from(&path);
    crate::userfiles::check_write(&dest).map_err(VaultError::Message)?;
    if let Some(parent) = dest.parent() {
        if !parent.as_os_str().is_empty() {
            std::fs::create_dir_all(parent)?;
        }
    }
    crate::atomic::write_atomic(dest, contents)?;
    Ok(())
}

#[tauri::command]
pub fn write_binary_file(path: String, contents_base64: String) -> Result<(), VaultError> {
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(contents_base64.trim())
        .map_err(|e| VaultError::Message(format!("Invalid base64 payload: {e}")))?;
    let dest = PathBuf::from(&path);
    crate::userfiles::check_write(&dest).map_err(VaultError::Message)?;
    if let Some(parent) = dest.parent() {
        if !parent.as_os_str().is_empty() {
            std::fs::create_dir_all(parent)?;
        }
    }
    crate::atomic::write_atomic(dest, bytes)?;
    Ok(())
}

#[tauri::command]
pub fn read_text_file(path: String) -> Result<String, VaultError> {
    let custom_css = crate::github::load_config()
        .ok()
        .and_then(|c| c.custom_css_path);
    crate::userfiles::check_read(std::path::Path::new(&path), custom_css.as_deref())
        .map_err(VaultError::Message)?;
    let bytes = std::fs::read(PathBuf::from(&path))?;
    String::from_utf8(bytes).map_err(|e| VaultError::Message(e.to_string()))
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GithubReleaseInfo {
    pub tag_name: String,
    pub name: String,
    pub html_url: String,
    pub published_at: Option<String>,
}

/// Fetch latest GitHub Release for `owner/repo` (user-triggered update check).
#[tauri::command(async)]
pub fn check_github_release(repo: String) -> Result<GithubReleaseInfo, VaultError> {
    let cleaned = repo.trim().trim_matches('/');
    let parts: Vec<_> = cleaned.split('/').filter(|s| !s.is_empty()).collect();
    if parts.len() != 2
        || !parts[0]
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
        || !parts[1]
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.')
    {
        return Err(VaultError::Message("Repo must look like owner/name".into()));
    }
    let url = format!(
        "https://api.github.com/repos/{}/{}/releases/latest",
        parts[0], parts[1]
    );
    let client = reqwest::blocking::Client::builder()
        .user_agent("forget-me-note-update-check")
        .timeout(std::time::Duration::from_secs(15))
        .build()
        .map_err(|e| VaultError::Message(e.to_string()))?;
    let resp = client
        .get(&url)
        .header("Accept", "application/vnd.github+json")
        .send()
        .map_err(|e| VaultError::Message(e.to_string()))?;
    if !resp.status().is_success() {
        return Err(VaultError::Message(format!(
            "GitHub Releases returned {}",
            resp.status()
        )));
    }
    let body: serde_json::Value = resp
        .json()
        .map_err(|e| VaultError::Message(e.to_string()))?;
    Ok(GithubReleaseInfo {
        tag_name: body
            .get("tag_name")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string(),
        name: body
            .get("name")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string(),
        html_url: body
            .get("html_url")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string(),
        published_at: body
            .get("published_at")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string()),
    })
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

/// Merge top-level keys into vault settings under a lock (#48).
#[tauri::command]
pub fn patch_settings(
    patch: serde_json::Value,
    state: State<'_, AppState>,
) -> Result<VaultSettings, VaultError> {
    let vault = require_vault(&state)?;
    vault::patch_settings(&vault, &patch)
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
    crate::github::get_recent_vaults()
        .ok()
        .and_then(|list| list.into_iter().next())
}

#[tauri::command]
pub fn set_last_vault(path: String) -> Result<(), VaultError> {
    crate::github::touch_recent_vault(&path).map_err(VaultError::Message)
}

#[tauri::command]
pub fn get_recent_vaults() -> Result<Vec<String>, VaultError> {
    crate::github::get_recent_vaults().map_err(VaultError::Message)
}

#[tauri::command]
pub fn remove_recent_vault(path: String) -> Result<(), VaultError> {
    crate::github::remove_recent_vault(&path).map_err(VaultError::Message)
}

#[tauri::command]
pub fn append_focus_session(
    mode: String,
    minutes: u32,
    note_path: Option<String>,
    state: State<'_, AppState>,
) -> Result<(), VaultError> {
    let vault = require_vault(&state)?;
    vault::append_focus_session(&vault, &mode, minutes, note_path.as_deref())
}

#[tauri::command]
pub fn list_focus_sessions(
    limit: Option<usize>,
    state: State<'_, AppState>,
) -> Result<Vec<vault::FocusSessionEntry>, VaultError> {
    let vault = require_vault(&state)?;
    vault::list_focus_sessions(&vault, limit.unwrap_or(100))
}

#[tauri::command]
pub fn set_focus_end(
    end_at_ms: i64,
    label: String,
    note_path: Option<String>,
    state: State<'_, AppState>,
) -> Result<(), VaultError> {
    let vault = require_vault(&state)?;
    vault::write_focus_end(
        &vault,
        &vault::FocusEndMarker {
            end_at_ms,
            label,
            note_path,
        },
    )
}

#[tauri::command]
pub fn clear_focus_end(state: State<'_, AppState>) -> Result<(), VaultError> {
    let vault = require_vault(&state)?;
    vault::clear_focus_end(&vault)
}

#[tauri::command]
pub fn set_tray_tooltip(app: tauri::AppHandle, tooltip: String) -> Result<(), String> {
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        let _ = (app, tooltip);
        return Ok(());
    }
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        if let Some(tray) = app.tray_by_id(crate::tray::TRAY_ID) {
            tray.set_tooltip(Some(tooltip.as_str()))
                .map_err(|e| e.to_string())?;
        }
        Ok(())
    }
}

#[tauri::command]
pub fn list_alarms() -> Result<Vec<crate::alarms::Alarm>, String> {
    crate::alarms::list_alarms()
}

#[tauri::command]
pub fn upsert_alarm(
    at: String,
    label: String,
    id: Option<String>,
) -> Result<crate::alarms::Alarm, String> {
    crate::alarms::upsert_alarm(at, label, id)
}

#[tauri::command]
pub fn delete_alarm(id: String) -> Result<(), String> {
    crate::alarms::delete_alarm(&id)
}

#[tauri::command]
pub fn mark_alarm_fired(id: String) -> Result<(), String> {
    crate::alarms::mark_alarm_fired(&id)
}

#[tauri::command]
pub fn due_alarms() -> Result<Vec<crate::alarms::Alarm>, String> {
    crate::alarms::due_alarms_now()
}

#[tauri::command(async)]
pub fn media_remote_status(
    state: State<'_, AppState>,
) -> Result<crate::media_remote::MediaRemoteStatus, VaultError> {
    let vault = require_vault(&state)?;
    crate::media_remote::media_remote_status(&vault)
}

#[tauri::command(async)]
pub fn upload_media_to_s3(
    path: String,
    state: State<'_, AppState>,
) -> Result<crate::media_remote::MediaUploadResult, VaultError> {
    let vault = require_vault(&state)?;
    crate::media_remote::upload_media_to_s3(&vault, &path)
}

#[tauri::command(async)]
pub fn list_media_with_remote(
    state: State<'_, AppState>,
) -> Result<Vec<crate::media_remote::MediaEntryWithRemote>, VaultError> {
    let vault = require_vault(&state)?;
    crate::media_remote::list_media_with_remote(&vault)
}

#[tauri::command]
pub fn read_assist_current(
    state: State<'_, AppState>,
) -> Result<Option<vault::AssistThread>, VaultError> {
    let vault = require_vault(&state)?;
    if !vault::assist_persist_enabled(&vault) {
        return Ok(None);
    }
    vault::read_assist_current(&vault)
}

#[tauri::command]
pub fn write_assist_current(
    thread: vault::AssistThread,
    state: State<'_, AppState>,
) -> Result<(), VaultError> {
    let vault = require_vault(&state)?;
    if !vault::assist_persist_enabled(&vault) {
        return Ok(());
    }
    vault::write_assist_current(&vault, &thread)
}

#[tauri::command]
pub fn list_assist_threads(
    limit: Option<usize>,
    state: State<'_, AppState>,
) -> Result<Vec<vault::AssistThreadSummary>, VaultError> {
    let vault = require_vault(&state)?;
    if !vault::assist_persist_enabled(&vault) {
        return Ok(Vec::new());
    }
    vault::list_assist_threads(&vault, limit.unwrap_or(30))
}

#[tauri::command]
pub fn read_assist_thread(
    id: String,
    state: State<'_, AppState>,
) -> Result<vault::AssistThread, VaultError> {
    let vault = require_vault(&state)?;
    if !vault::assist_persist_enabled(&vault) {
        return Err(VaultError::Message(
            "Assist conversation persistence is disabled".into(),
        ));
    }
    vault::read_assist_thread(&vault, &id)
}

#[tauri::command]
pub fn read_assist_recipes(
    state: State<'_, AppState>,
) -> Result<vault::AssistRecipesFile, VaultError> {
    let vault = require_vault(&state)?;
    vault::read_assist_recipes(&vault)
}

#[tauri::command]
pub fn write_assist_recipes(
    file: vault::AssistRecipesFile,
    state: State<'_, AppState>,
) -> Result<(), VaultError> {
    let vault = require_vault(&state)?;
    vault::write_assist_recipes(&vault, &file)
}

#[tauri::command]
pub fn read_task_board(state: State<'_, AppState>) -> Result<vault::TaskBoard, VaultError> {
    let vault = require_vault(&state)?;
    vault::read_task_board(&vault)
}

#[tauri::command]
pub fn write_task_board(
    board: vault::TaskBoard,
    state: State<'_, AppState>,
) -> Result<(), VaultError> {
    let vault = require_vault(&state)?;
    vault::write_task_board(&vault, &board)
}

#[tauri::command]
pub fn append_review_log(
    entry: serde_json::Value,
    state: State<'_, AppState>,
) -> Result<(), VaultError> {
    let vault = require_vault(&state)?;
    vault::append_review_log(&vault, &entry)
}

#[tauri::command]
pub fn read_review_log(state: State<'_, AppState>) -> Result<Vec<serde_json::Value>, VaultError> {
    let vault = require_vault(&state)?;
    vault::read_review_log(&vault)
}

#[tauri::command]
pub fn read_relax_state(state: State<'_, AppState>) -> Result<serde_json::Value, VaultError> {
    let vault = require_vault(&state)?;
    vault::read_relax_state(&vault)
}

#[tauri::command]
pub fn write_relax_state(
    state: serde_json::Value,
    app_state: State<'_, AppState>,
) -> Result<(), VaultError> {
    let vault = require_vault(&app_state)?;
    vault::write_relax_state(&vault, &state)
}

#[tauri::command]
pub fn read_srs(state: State<'_, AppState>) -> Result<vault::SrsStateFile, VaultError> {
    let vault = require_vault(&state)?;
    vault::read_srs(&vault)
}

#[tauri::command]
pub fn write_srs(file: vault::SrsStateFile, state: State<'_, AppState>) -> Result<(), VaultError> {
    let vault = require_vault(&state)?;
    vault::write_srs(&vault, &file)
}

#[tauri::command]
pub fn append_assist_action_log(
    tool: String,
    ok: bool,
    args_summary: Option<String>,
    error: Option<String>,
    state: State<'_, AppState>,
) -> Result<(), VaultError> {
    let vault = require_vault(&state)?;
    vault::append_assist_action_log(&vault, &tool, ok, args_summary.as_deref(), error.as_deref())
}

#[tauri::command]
pub fn archive_assist_current(state: State<'_, AppState>) -> Result<Option<String>, VaultError> {
    let vault = require_vault(&state)?;
    if !vault::assist_persist_enabled(&vault) {
        return Ok(None);
    }
    vault::archive_assist_current(&vault)
}

#[tauri::command]
pub fn delete_assist_thread(id: String, state: State<'_, AppState>) -> Result<(), VaultError> {
    let vault = require_vault(&state)?;
    if !vault::assist_persist_enabled(&vault) {
        return Ok(());
    }
    vault::delete_assist_thread(&vault, &id)
}

#[tauri::command]
pub fn read_assist_note_memory(
    path: String,
    state: State<'_, AppState>,
) -> Result<String, VaultError> {
    let vault = require_vault(&state)?;
    vault::read_assist_note_memory(&vault, &path)
}

#[tauri::command]
pub fn write_assist_note_memory(
    path: String,
    body: String,
    state: State<'_, AppState>,
) -> Result<(), VaultError> {
    let vault = require_vault(&state)?;
    vault::write_assist_note_memory(&vault, &path, &body)
}

#[tauri::command]
pub fn clear_assist_note_memory(
    path: String,
    state: State<'_, AppState>,
) -> Result<(), VaultError> {
    let vault = require_vault(&state)?;
    vault::clear_assist_note_memory(&vault, &path)
}
