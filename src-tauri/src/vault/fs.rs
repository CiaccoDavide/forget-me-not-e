use chrono::Local;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Component, Path, PathBuf};
use thiserror::Error;
use uuid::Uuid;

pub const MEDIA_DIR: &str = "media";
pub const META_DIR: &str = ".takemenote";
pub const SETTINGS_FILE: &str = "settings.json";
pub const WELCOME_NOTE: &str = "Welcome.md";

#[derive(Debug, Error)]
pub enum VaultError {
    #[error("{0}")]
    Message(String),
    #[error(transparent)]
    Io(#[from] std::io::Error),
    #[error(transparent)]
    Json(#[from] serde_json::Error),
}

impl Serialize for VaultError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        serializer.serialize_str(&self.to_string())
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteEntry {
    pub path: String,
    pub name: String,
    pub modified_ms: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaEntry {
    pub path: String,
    pub name: String,
    pub size_bytes: u64,
    pub modified_ms: Option<u64>,
}

fn is_image_ext(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|e| {
            matches!(
                e.to_ascii_lowercase().as_str(),
                "png" | "jpg" | "jpeg" | "gif" | "webp" | "svg" | "bmp"
            )
        })
        .unwrap_or(false)
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct VaultSettings {
    pub last_note: Option<String>,
    /// When true, successful note saves schedule a GitHub sync after a short debounce.
    pub auto_sync_on_save: Option<bool>,
}

fn ensure_inside_vault(vault: &Path, relative: &str) -> Result<PathBuf, VaultError> {
    let rel = Path::new(relative);
    if rel.is_absolute() {
        return Err(VaultError::Message("Absolute paths are not allowed".into()));
    }
    for component in rel.components() {
        if matches!(component, Component::ParentDir) {
            return Err(VaultError::Message("Path escapes vault".into()));
        }
    }
    let full = vault.join(rel);
    let canonical_vault = vault
        .canonicalize()
        .unwrap_or_else(|_| vault.to_path_buf());
    if let Ok(canonical_full) = full.canonicalize() {
        if !canonical_full.starts_with(&canonical_vault) {
            return Err(VaultError::Message("Path escapes vault".into()));
        }
        return Ok(canonical_full);
    }
    // File may not exist yet — validate parent stays inside vault.
    if let Some(parent) = full.parent() {
        if parent.exists() {
            let canonical_parent = parent.canonicalize()?;
            if !canonical_parent.starts_with(&canonical_vault) {
                return Err(VaultError::Message("Path escapes vault".into()));
            }
        }
    }
    Ok(full)
}

pub fn init_vault_structure(vault: &Path) -> Result<(), VaultError> {
    fs::create_dir_all(vault.join(MEDIA_DIR))?;
    fs::create_dir_all(vault.join(META_DIR))?;

    let welcome = vault.join(WELCOME_NOTE);
    if !welcome.exists() {
        fs::write(
            &welcome,
            "# Welcome\n\nThis is your **Take me note** vault.\n\n- Notes are plain Markdown files\n- Drop or paste images — they land in `media/`\n- Checklists toggle in preview; due dates use `@due(YYYY-MM-DD)`\n\n## Example tasks\n\n- [ ] Try toggling this in preview\n- [ ] Add a due date @due(2099-01-15)\n\nThis folder is ready to become a git repo later.\n",
        )?;
    }

    let settings_path = vault.join(META_DIR).join(SETTINGS_FILE);
    if !settings_path.exists() {
        write_settings(vault, &VaultSettings::default())?;
    }

    Ok(())
}

pub fn settings_path(vault: &Path) -> PathBuf {
    vault.join(META_DIR).join(SETTINGS_FILE)
}

pub fn read_settings(vault: &Path) -> Result<VaultSettings, VaultError> {
    let path = settings_path(vault);
    if !path.exists() {
        return Ok(VaultSettings::default());
    }
    let raw = fs::read_to_string(path)?;
    Ok(serde_json::from_str(&raw)?)
}

pub fn write_settings(vault: &Path, settings: &VaultSettings) -> Result<(), VaultError> {
    fs::create_dir_all(vault.join(META_DIR))?;
    let raw = serde_json::to_string_pretty(settings)?;
    fs::write(settings_path(vault), raw)?;
    Ok(())
}

pub fn list_notes(vault: &Path) -> Result<Vec<NoteEntry>, VaultError> {
    let mut notes = Vec::new();
    collect_notes(vault, vault, &mut notes)?;
    notes.sort_by(|a, b| a.path.to_lowercase().cmp(&b.path.to_lowercase()));
    Ok(notes)
}

fn collect_notes(vault: &Path, dir: &Path, out: &mut Vec<NoteEntry>) -> Result<(), VaultError> {
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with('.') {
            continue;
        }
        if path.is_dir() {
            if name == MEDIA_DIR {
                continue;
            }
            collect_notes(vault, &path, out)?;
            continue;
        }
        if path
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.eq_ignore_ascii_case("md"))
            != Some(true)
        {
            continue;
        }
        let rel = path
            .strip_prefix(vault)
            .map_err(|_| VaultError::Message("Failed to relativize note path".into()))?
            .to_string_lossy()
            .replace('\\', "/");
        let modified_ms = entry
            .metadata()
            .ok()
            .and_then(|m| m.modified().ok())
            .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|d| d.as_millis() as u64);
        out.push(NoteEntry {
            path: rel,
            name: path
                .file_stem()
                .map(|s| s.to_string_lossy().to_string())
                .unwrap_or(name),
            modified_ms,
        });
    }
    Ok(())
}

pub fn read_note(vault: &Path, relative: &str) -> Result<String, VaultError> {
    let path = ensure_inside_vault(vault, relative)?;
    Ok(fs::read_to_string(path)?)
}

pub fn write_note(vault: &Path, relative: &str, content: &str) -> Result<(), VaultError> {
    let path = ensure_inside_vault(vault, relative)?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    fs::write(path, content)?;
    Ok(())
}

pub fn create_note(vault: &Path, relative: &str) -> Result<NoteEntry, VaultError> {
    let mut rel = relative.trim().to_string();
    if rel.is_empty() {
        return Err(VaultError::Message("Note path is empty".into()));
    }
    if !rel.to_lowercase().ends_with(".md") {
        rel.push_str(".md");
    }
    let path = ensure_inside_vault(vault, &rel)?;
    if path.exists() {
        return Err(VaultError::Message(format!("Note already exists: {rel}")));
    }
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let title = path
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "Untitled".into());
    fs::write(&path, format!("# {title}\n\n"))?;
    Ok(NoteEntry {
        path: rel.replace('\\', "/"),
        name: title,
        modified_ms: Some(
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0),
        ),
    })
}

pub fn delete_note(vault: &Path, relative: &str) -> Result<(), VaultError> {
    let path = ensure_inside_vault(vault, relative)?;
    if !path.exists() {
        return Err(VaultError::Message(format!("Note not found: {relative}")));
    }
    fs::remove_file(path)?;
    Ok(())
}

pub fn rename_note(vault: &Path, from: &str, to: &str) -> Result<NoteEntry, VaultError> {
    let mut to_rel = to.trim().to_string();
    if !to_rel.to_lowercase().ends_with(".md") {
        to_rel.push_str(".md");
    }
    let from_path = ensure_inside_vault(vault, from)?;
    let to_path = ensure_inside_vault(vault, &to_rel)?;
    if !from_path.exists() {
        return Err(VaultError::Message(format!("Note not found: {from}")));
    }
    if to_path.exists() {
        return Err(VaultError::Message(format!("Note already exists: {to_rel}")));
    }
    if let Some(parent) = to_path.parent() {
        fs::create_dir_all(parent)?;
    }
    fs::rename(&from_path, &to_path)?;
    let name = to_path
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "Untitled".into());
    Ok(NoteEntry {
        path: to_rel.replace('\\', "/"),
        name,
        modified_ms: Some(
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0),
        ),
    })
}

pub fn import_media(
    vault: &Path,
    bytes: &[u8],
    suggested_name: Option<&str>,
) -> Result<String, VaultError> {
    fs::create_dir_all(vault.join(MEDIA_DIR))?;
    let ext = suggested_name
        .and_then(|n| Path::new(n).extension())
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase())
        .filter(|e| matches!(e.as_str(), "png" | "jpg" | "jpeg" | "gif" | "webp" | "svg" | "bmp"))
        .unwrap_or_else(|| "png".into());

    let stamp = Local::now().format("%Y-%m-%d");
    let id = Uuid::new_v4().simple().to_string();
    let short = &id[..8];
    let filename = format!("{stamp}-{short}.{ext}");
    let relative = format!("{MEDIA_DIR}/{filename}");
    let full = ensure_inside_vault(vault, &relative)?;
    fs::write(full, bytes)?;
    Ok(relative)
}

pub fn list_media(vault: &Path) -> Result<Vec<MediaEntry>, VaultError> {
    let media_root = vault.join(MEDIA_DIR);
    if !media_root.exists() {
        return Ok(Vec::new());
    }
    let mut items = Vec::new();
    collect_media(vault, &media_root, &mut items)?;
    items.sort_by(|a, b| b.modified_ms.cmp(&a.modified_ms).then_with(|| a.path.cmp(&b.path)));
    Ok(items)
}

fn collect_media(vault: &Path, dir: &Path, out: &mut Vec<MediaEntry>) -> Result<(), VaultError> {
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with('.') {
            continue;
        }
        if path.is_dir() {
            collect_media(vault, &path, out)?;
            continue;
        }
        if !is_image_ext(&path) {
            continue;
        }
        let meta = entry.metadata()?;
        let rel = path
            .strip_prefix(vault)
            .map_err(|_| VaultError::Message("Failed to relativize media path".into()))?
            .to_string_lossy()
            .replace('\\', "/");
        let modified_ms = meta
            .modified()
            .ok()
            .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|d| d.as_millis() as u64);
        out.push(MediaEntry {
            path: rel,
            name,
            size_bytes: meta.len(),
            modified_ms,
        });
    }
    Ok(())
}

pub fn import_media_path(vault: &Path, source: &Path) -> Result<String, VaultError> {
    if !source.is_file() {
        return Err(VaultError::Message(format!(
            "Not a file: {}",
            source.display()
        )));
    }
    let bytes = fs::read(source)?;
    let name = source
        .file_name()
        .and_then(|n| n.to_str())
        .map(|s| s.to_string());
    import_media(vault, &bytes, name.as_deref())
}

pub fn delete_media(vault: &Path, relative: &str) -> Result<(), VaultError> {
    let cleaned = relative.trim_start_matches("./").replace('\\', "/");
    if !cleaned.starts_with(&format!("{MEDIA_DIR}/")) && cleaned != MEDIA_DIR {
        return Err(VaultError::Message(
            "Can only delete files under media/".into(),
        ));
    }
    let path = ensure_inside_vault(vault, &cleaned)?;
    if !path.exists() {
        return Err(VaultError::Message(format!("Media not found: {cleaned}")));
    }
    if path.is_dir() {
        return Err(VaultError::Message("Refusing to delete a directory".into()));
    }
    fs::remove_file(path)?;
    Ok(())
}

pub fn resolve_vault_file(vault: &Path, relative: &str) -> Result<PathBuf, VaultError> {
    ensure_inside_vault(vault, relative)
}
