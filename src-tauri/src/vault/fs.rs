use chrono::Local;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs;
use std::path::{Component, Path, PathBuf};
use thiserror::Error;
use uuid::Uuid;

pub const MEDIA_DIR: &str = "media";
pub const META_DIR: &str = ".forgetmenote";
pub const LEGACY_META_DIR: &str = ".takemenote";
pub const TRASH_DIR: &str = "trash";
pub const SETTINGS_FILE: &str = "settings.json";
pub const SESSIONS_FILE: &str = "sessions.jsonl";
pub const ASSIST_DIR: &str = "assist";
pub const ASSIST_CURRENT_FILE: &str = "current.json";
pub const ASSIST_THREADS_DIR: &str = "threads";
pub const ASSIST_ACTIONS_LOG: &str = "actions.jsonl";
pub const ASSIST_RECIPES_FILE: &str = "assist-recipes.json";
pub const ASSIST_MEMORY_DIR: &str = "assist-memory";
pub const ASSIST_MEMORY_CAP_BYTES: usize = 4096;
pub const BOARDS_DIR: &str = "boards";
pub const DEFAULT_BOARD_FILE: &str = "default.json";
pub const SRS_FILE: &str = "srs.json";
pub const SRS_VERSION: u32 = 2;
pub const REVIEWS_FILE: &str = "reviews.jsonl";
pub const RELAX_DIR: &str = "relax";
pub const RELAX_STATS_FILE: &str = "stats.json";
pub const WELCOME_NOTE: &str = "Welcome.md";

/// One-time rename `.takemenote` → `.forgetmenote` when opening an older vault.
pub fn migrate_vault_meta(vault: &Path) -> Result<(), VaultError> {
    let neu = vault.join(META_DIR);
    let old = vault.join(LEGACY_META_DIR);
    if !neu.exists() && old.exists() {
        fs::rename(&old, &neu)?;
    }
    Ok(())
}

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

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrashItem {
    pub id: String,
    pub original_path: String,
    pub name: String,
    pub deleted_at_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct TrashMeta {
    original_path: String,
    deleted_at_ms: u64,
    name: String,
}

fn trash_dir(vault: &Path) -> PathBuf {
    vault.join(META_DIR).join(TRASH_DIR)
}

fn ensure_trash_dir(vault: &Path) -> Result<PathBuf, VaultError> {
    let dir = trash_dir(vault);
    fs::create_dir_all(&dir)?;
    Ok(dir)
}

fn now_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn is_image_ext_str(ext: &str) -> bool {
    matches!(ext, "png" | "jpg" | "jpeg" | "gif" | "webp" | "svg" | "bmp")
}

fn is_media_ext_str(ext: &str) -> bool {
    is_image_ext_str(ext)
        || matches!(
            ext,
            "pdf"
                | "txt"
                | "md"
                | "markdown"
                | "rtf"
                | "csv"
                | "tsv"
                | "json"
                | "xml"
                | "html"
                | "htm"
                | "css"
                | "js"
                | "ts"
                | "py"
                | "rs"
                | "zip"
                | "mp3"
                | "wav"
                | "m4a"
                | "ogg"
                | "mp4"
                | "mov"
                | "webm"
                | "doc"
                | "docx"
                | "xls"
                | "xlsx"
                | "ppt"
                | "pptx"
                | "odt"
                | "ods"
                | "odp"
                | "epub"
        )
}

fn is_media_ext(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|e| is_media_ext_str(&e.to_ascii_lowercase()))
        .unwrap_or(false)
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct NoteTemplateEntry {
    pub id: String,
    pub name: String,
    pub body: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct SavedSearch {
    pub id: String,
    pub name: String,
    pub query: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Perspective {
    pub id: String,
    pub name: String,
    pub filter: String,
    pub tag_filter: Option<String>,
    pub category_filter: Option<String>,
    pub selected_folder_path: Option<String>,
    pub expanded_folders: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct VaultSettings {
    pub last_note: Option<String>,
    /// When true, successful note saves schedule a GitHub sync after a short debounce.
    pub auto_sync_on_save: Option<bool>,
    /// Preferred note editor chrome: "edit" | "split" | "preview".
    pub editor_view_mode: Option<String>,
    /// Starter body for new notes; `{{title}}` is replaced with the note stem.
    /// Kept for back-compat; prefer `note_templates` + `default_note_template_id`.
    pub note_template: Option<String>,
    /// Named note templates.
    pub note_templates: Option<Vec<NoteTemplateEntry>>,
    /// Id of the default template in `note_templates`.
    pub default_note_template_id: Option<String>,
    /// Template id for Daily notes (#116); None → default note template.
    pub daily_note_template_id: Option<String>,
    /// Template id for Weekly notes (#116); None → default note template.
    pub weekly_note_template_id: Option<String>,
    /// Template id for Quick capture notes (#116).
    pub quick_capture_template_id: Option<String>,
    /// Template id for web clippings (#116).
    pub clipping_template_id: Option<String>,
    /// Sidebar note order: "name" | "modified".
    pub note_sort: Option<String>,
    /// Editor font size in px (default 13.5).
    pub font_size: Option<f64>,
    /// Editor tab width in spaces (default 2).
    pub tab_width: Option<u32>,
    /// Debounce before auto-saving the open note, in ms (default 500).
    pub save_debounce_ms: Option<u32>,
    /// Calendar chrome: "month" | "week" | "day".
    pub calendar_view: Option<String>,
    /// Local git `user.name` for vault sync commits.
    pub git_user_name: Option<String>,
    /// Local git `user.email` for vault sync commits.
    pub git_user_email: Option<String>,
    /// Pinned note paths (vault-relative), sidebar order.
    pub pinned_notes: Option<Vec<String>>,
    /// Named vault search query presets.
    pub saved_searches: Option<Vec<SavedSearch>>,
    /// Named sidebar filter/folder layouts.
    pub perspectives: Option<Vec<Perspective>>,
    /// Last applied perspective id.
    pub active_perspective_id: Option<String>,
    /// When true (default), Assist chat auto-saves under `.forgetmenote/assist/`.
    pub assist_persist_conversations: Option<bool>,
    /// S3 bucket for remote media uploads (AWS CLI `aws s3 cp`).
    pub media_s3_bucket: Option<String>,
    /// Key prefix inside the bucket (default `media/`).
    pub media_s3_prefix: Option<String>,
    /// Optional AWS region passed to the CLI.
    pub media_s3_region: Option<String>,
    /// Public base URL for uploaded objects (e.g. CloudFront or S3 website URL).
    pub media_url_base: Option<String>,
    /// Map of vault-relative media path → public URL after upload.
    pub media_remote_urls: Option<std::collections::HashMap<String, String>>,
    /// Inbox note path (default Inbox.md).
    pub inbox_path: Option<String>,
    /// When true, quick capture appends to inbox instead of Capture/ dated files.
    pub capture_to_inbox: Option<bool>,
    /// When filing from Inbox, append wiki backlink (default true).
    pub inbox_file_backlink: Option<bool>,
    /// Stamp source/capturedAt on captures (default true).
    pub capture_stamp_source: Option<bool>,
    /// Include frontmost app name when stamping (default false).
    pub capture_stamp_front_app: Option<bool>,
    /// Preview-only readable mode (default false).
    pub readable_mode: Option<bool>,
    /// Distraction-free Zen writing mode (default false).
    pub zen_mode: Option<bool>,
    /// Center caret while typing in Zen (default true when Zen first enabled).
    pub zen_typewriter: Option<bool>,
    /// When true, checking a board-linked checklist moves the card to Done.
    pub board_complete_to_done: Option<bool>,
    /// Preferred Read aloud Voice id per language code (`en`, `de`, …) (#88).
    pub tts_voice_by_lang: Option<std::collections::HashMap<String, String>>,
    /// Preferred speaker id per Voice id (multi-speaker packs) (#88).
    pub tts_speaker_by_voice: Option<std::collections::HashMap<String, u32>>,
    /// Default Read aloud speed (0.75–2). Default 1.
    pub tts_speed: Option<f64>,
    /// When true, speak fenced code as text instead of skipping (#88).
    pub tts_read_code: Option<bool>,
    /// When true (default), keep longer pauses between paragraphs (#88).
    pub tts_pause_paragraphs: Option<bool>,
    /// Opt-in semantic vault index for Assist retrieval (#110). Default off.
    pub semantic_index: Option<bool>,
}

pub fn resolve_template_body(settings: &VaultSettings, template_key: Option<&str>) -> String {
    let templates = settings.note_templates.as_deref().unwrap_or(&[]);
    if let Some(key) = template_key.map(str::trim).filter(|s| !s.is_empty()) {
        if let Some(found) = templates
            .iter()
            .find(|t| t.id == key || t.name.eq_ignore_ascii_case(key))
        {
            let body = found.body.trim();
            if !body.is_empty() {
                return found.body.clone();
            }
        }
    }
    if let Some(default_id) = settings.default_note_template_id.as_deref() {
        if let Some(found) = templates.iter().find(|t| t.id == default_id) {
            let body = found.body.trim();
            if !body.is_empty() {
                return found.body.clone();
            }
        }
    }
    if let Some(first) = templates.first() {
        let body = first.body.trim();
        if !body.is_empty() {
            return first.body.clone();
        }
    }
    settings
        .note_template
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("# {{title}}\n\n")
        .to_string()
}

/// At most one automatic snapshot per note in this window (#47).
const HISTORY_INTERVAL: std::time::Duration = std::time::Duration::from_secs(5 * 60);
/// Snapshots kept per note (~4 h of continuous editing at the interval above).
const HISTORY_KEEP: usize = 50;

/// Pre-#47 key: lossy (`a/b.md` and `a_b.md` collided). Used only to migrate.
fn legacy_history_key(relative: &str) -> String {
    relative
        .replace('\\', "/")
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.' {
                c
            } else {
                '_'
            }
        })
        .collect()
}

/// Readable prefix plus a hash of the exact vault-relative path.
fn history_key(relative: &str) -> String {
    use sha2::{Digest, Sha256};
    let normalized = relative.replace('\\', "/");
    let digest = Sha256::digest(normalized.as_bytes());
    let hash: String = digest.iter().take(6).map(|b| format!("{b:02x}")).collect();
    format!("{}-{hash}", legacy_history_key(&normalized))
}

fn history_dir(vault: &Path, relative: &str) -> Result<PathBuf, VaultError> {
    let root = vault.join(META_DIR).join("history");
    let dir = root.join(history_key(relative));
    if !dir.exists() {
        let legacy = root.join(legacy_history_key(relative));
        if legacy.is_dir() {
            fs::rename(&legacy, &dir)?;
        }
    }
    fs::create_dir_all(&dir)?;
    Ok(dir)
}

fn snapshot_files(dir: &Path) -> Result<Vec<fs::DirEntry>, VaultError> {
    let mut entries: Vec<_> = fs::read_dir(dir)?
        .filter_map(|e| e.ok())
        .filter(|e| {
            e.path()
                .extension()
                .and_then(|x| x.to_str())
                .map(|x| x.eq_ignore_ascii_case("md"))
                .unwrap_or(false)
        })
        .collect();
    entries.sort_by_key(|e| e.file_name());
    Ok(entries)
}

/// Save `previous` as a snapshot. Unless `force`, skip when the newest
/// snapshot is younger than [`HISTORY_INTERVAL`] (autosave runs every keystroke pause).
fn snapshot_note_history(
    vault: &Path,
    relative: &str,
    previous: &str,
    force: bool,
) -> Result<(), VaultError> {
    if previous.is_empty() {
        return Ok(());
    }
    let dir = history_dir(vault, relative)?;
    let mut entries = snapshot_files(&dir)?;
    if !force {
        let recent = entries
            .last()
            .and_then(|e| e.metadata().ok())
            .and_then(|m| m.modified().ok())
            .and_then(|t| t.elapsed().ok())
            .map(|age| age < HISTORY_INTERVAL)
            .unwrap_or(false);
        if recent {
            return Ok(());
        }
    }
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| format!("{}-{:03}", d.as_secs(), d.subsec_millis()))
        .unwrap_or_else(|_| "0".into());
    crate::atomic::write_atomic(dir.join(format!("{stamp}.md")), previous)?;
    entries = snapshot_files(&dir)?;
    while entries.len() > HISTORY_KEEP {
        let old = entries.remove(0);
        let _ = fs::remove_file(old.path());
    }
    Ok(())
}

/// Move a note's history when the note moves (#47).
fn move_note_history(vault: &Path, from: &str, to: &str) -> Result<(), VaultError> {
    let src = history_dir(vault, from)?;
    let dst = vault.join(META_DIR).join("history").join(history_key(to));
    if !dst.exists() {
        fs::rename(&src, &dst)?;
        return Ok(());
    }
    for e in snapshot_files(&src)? {
        let target = dst.join(e.file_name());
        if !target.exists() {
            fs::rename(e.path(), target)?;
        }
    }
    let _ = fs::remove_dir_all(&src);
    Ok(())
}

pub(crate) fn ensure_inside_vault(vault: &Path, relative: &str) -> Result<PathBuf, VaultError> {
    let rel = Path::new(relative);
    if rel.is_absolute() {
        return Err(VaultError::Message("Absolute paths are not allowed".into()));
    }
    for component in rel.components() {
        if matches!(component, Component::ParentDir) {
            return Err(VaultError::Message("Path escapes vault".into()));
        }
    }
    // Fail closed: without a canonical vault root we can't check anything (#53).
    let canonical_vault = vault.canonicalize()?;
    let full = canonical_vault.join(rel);
    // Canonicalize the nearest existing ancestor (resolves symlinks), so a
    // symlinked folder pointing outside the vault is caught even when the
    // rest of the path doesn't exist yet.
    let mut existing = full.as_path();
    let mut rest: Vec<&std::ffi::OsStr> = Vec::new();
    while !existing.exists() {
        match (existing.file_name(), existing.parent()) {
            (Some(name), Some(parent)) => {
                rest.push(name);
                existing = parent;
            }
            _ => return Err(VaultError::Message("Path escapes vault".into())),
        }
    }
    let mut resolved = existing.canonicalize()?;
    if !resolved.starts_with(&canonical_vault) {
        return Err(VaultError::Message("Path escapes vault".into()));
    }
    for name in rest.into_iter().rev() {
        resolved.push(name);
    }
    Ok(resolved)
}

/// Note paths: inside the vault, `.md`, and never under git internals or
/// app meta — a stray write to `.git/hooks/*` would run on the next commit (#53).
fn ensure_note_path(vault: &Path, relative: &str) -> Result<PathBuf, VaultError> {
    let rel = Path::new(relative);
    let blocked = rel.components().any(|c| {
        let s = c.as_os_str();
        s == ".git" || s == META_DIR || s == ".takemenote"
    });
    if blocked {
        return Err(VaultError::Message(format!(
            "Not a note location: {relative}"
        )));
    }
    let is_md = rel
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.eq_ignore_ascii_case("md"))
        .unwrap_or(false);
    if !is_md {
        return Err(VaultError::Message(format!(
            "Notes must be .md files: {relative}"
        )));
    }
    ensure_inside_vault(vault, relative)
}

pub fn init_vault_structure(vault: &Path) -> Result<(), VaultError> {
    migrate_vault_meta(vault)?;
    fs::create_dir_all(vault.join(MEDIA_DIR))?;
    fs::create_dir_all(vault.join(META_DIR))?;

    let welcome = vault.join(WELCOME_NOTE);
    if !welcome.exists() {
        crate::atomic::write_atomic(
            &welcome,
            "# Welcome\n\nThis is your **Forget me not(e)** vault.\n\n- Notes are plain Markdown files\n- Drop or paste images — they land in `media/`\n- Checklists toggle in preview; due dates use `@due(YYYY-MM-DD)`\n\n## Example tasks\n\n- [ ] Try toggling this in preview\n- [ ] Add a due date @due(2099-01-15)\n\nThis folder is ready to become a git repo later.\n",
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
    migrate_vault_meta(vault)?;
    Ok(crate::atomic::read_json_or_recover(&settings_path(vault))?)
}

/// Serializes settings read-merge-write so concurrent updates can't drop
/// each other's keys (#48).
static SETTINGS_LOCK: parking_lot::Mutex<()> = parking_lot::Mutex::new(());

/// Merge `patch` (top-level camelCase keys) into the stored settings and write
/// them back atomically, under a lock. Returns the merged settings.
pub fn patch_settings(
    vault: &Path,
    patch: &serde_json::Value,
) -> Result<VaultSettings, VaultError> {
    let patch = patch
        .as_object()
        .ok_or_else(|| VaultError::Message("Settings patch must be an object".into()))?;
    let _guard = SETTINGS_LOCK.lock();
    let current = read_settings(vault)?;
    let mut merged = serde_json::to_value(&current)?;
    if let Some(obj) = merged.as_object_mut() {
        for (k, v) in patch {
            obj.insert(k.clone(), v.clone());
        }
    }
    let next: VaultSettings = serde_json::from_value(merged)?;
    write_settings_unlocked(vault, &next)?;
    Ok(next)
}

pub fn write_settings(vault: &Path, settings: &VaultSettings) -> Result<(), VaultError> {
    let _guard = SETTINGS_LOCK.lock();
    write_settings_unlocked(vault, settings)
}

fn write_settings_unlocked(vault: &Path, settings: &VaultSettings) -> Result<(), VaultError> {
    migrate_vault_meta(vault)?;
    fs::create_dir_all(vault.join(META_DIR))?;
    let raw = serde_json::to_string_pretty(settings)?;
    fs::write(settings_path(vault), raw)?;
    Ok(())
}

/// Append one JSON line to `.forgetmenote/sessions.jsonl`.
pub fn append_focus_session(
    vault: &Path,
    mode: &str,
    minutes: u32,
    note_path: Option<&str>,
) -> Result<(), VaultError> {
    migrate_vault_meta(vault)?;
    fs::create_dir_all(vault.join(META_DIR))?;
    let path = vault.join(META_DIR).join(SESSIONS_FILE);
    let record = serde_json::json!({
        "ts": Local::now().to_rfc3339(),
        "mode": mode,
        "minutes": minutes,
        "notePath": note_path,
    });
    let line = format!("{}\n", serde_json::to_string(&record)?);
    use std::io::Write;
    let mut file = fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(path)?;
    file.write_all(line.as_bytes())?;
    Ok(())
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FocusSessionEntry {
    pub ts: String,
    pub mode: String,
    pub minutes: u32,
    pub note_path: Option<String>,
}

/// Read focus session log (newest last; returns up to `limit` most recent).
pub fn list_focus_sessions(
    vault: &Path,
    limit: usize,
) -> Result<Vec<FocusSessionEntry>, VaultError> {
    migrate_vault_meta(vault)?;
    let path = vault.join(META_DIR).join(SESSIONS_FILE);
    if !path.exists() {
        return Ok(Vec::new());
    }
    let raw = fs::read_to_string(&path)?;
    let mut entries: Vec<FocusSessionEntry> = Vec::new();
    for line in raw.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        if let Ok(entry) = serde_json::from_str::<FocusSessionEntry>(trimmed) {
            entries.push(entry);
        }
    }
    if entries.len() > limit {
        let start = entries.len() - limit;
        entries = entries.split_off(start);
    }
    Ok(entries)
}

const FOCUS_END_FILE: &str = "focus-end.json";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FocusEndMarker {
    pub end_at_ms: i64,
    pub label: String,
    pub note_path: Option<String>,
}

pub fn write_focus_end(vault: &Path, marker: &FocusEndMarker) -> Result<(), VaultError> {
    migrate_vault_meta(vault)?;
    fs::create_dir_all(vault.join(META_DIR))?;
    let path = vault.join(META_DIR).join(FOCUS_END_FILE);
    let raw = serde_json::to_string_pretty(marker)?;
    crate::atomic::write_atomic(path, raw)?;
    Ok(())
}

pub fn clear_focus_end(vault: &Path) -> Result<(), VaultError> {
    let path = vault.join(META_DIR).join(FOCUS_END_FILE);
    if path.exists() {
        fs::remove_file(path)?;
    }
    Ok(())
}

pub fn read_focus_end(vault: &Path) -> Result<Option<FocusEndMarker>, VaultError> {
    let path = vault.join(META_DIR).join(FOCUS_END_FILE);
    if !path.exists() {
        return Ok(None);
    }
    let raw = fs::read_to_string(path)?;
    Ok(serde_json::from_str(&raw).ok())
}

pub fn list_notes(vault: &Path) -> Result<Vec<NoteEntry>, VaultError> {
    let mut notes = Vec::new();
    collect_notes(vault, vault, &mut notes)?;
    notes.sort_by_key(|a| a.path.to_lowercase());
    Ok(notes)
}

pub fn list_folders(vault: &Path) -> Result<Vec<String>, VaultError> {
    let mut folders = Vec::new();
    collect_folders(vault, vault, &mut folders)?;
    folders.sort_by_key(|a| a.to_lowercase());
    Ok(folders)
}

/// List non-hidden files under `root/rel_dir` (recursive). Returns vault-relative paths.
/// Used by Obsidian/Logseq import to discover attachment folders without opening the source vault.
pub fn list_files_under(root: &Path, rel_dir: &str) -> Result<Vec<String>, VaultError> {
    let rel = rel_dir.trim().trim_start_matches('/').replace('\\', "/");
    if rel.is_empty() || rel.contains("..") {
        return Err(VaultError::Message("Invalid directory".into()));
    }
    let dir = root.join(&rel);
    if !dir.is_dir() {
        return Ok(Vec::new());
    }
    let mut out = Vec::new();
    collect_files_under(root, &dir, &mut out)?;
    out.sort_by_key(|a| a.to_lowercase());
    Ok(out)
}

fn collect_files_under(root: &Path, dir: &Path, out: &mut Vec<String>) -> Result<(), VaultError> {
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with('.') {
            continue;
        }
        if path.is_dir() {
            collect_files_under(root, &path, out)?;
            continue;
        }
        if !path.is_file() {
            continue;
        }
        let rel = path
            .strip_prefix(root)
            .map_err(|_| VaultError::Message("Failed to relativize file path".into()))?
            .to_string_lossy()
            .replace('\\', "/");
        out.push(rel);
    }
    Ok(())
}

fn collect_folders(vault: &Path, dir: &Path, out: &mut Vec<String>) -> Result<(), VaultError> {
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with('.') || !path.is_dir() {
            continue;
        }
        if name == MEDIA_DIR {
            continue;
        }
        let rel = path
            .strip_prefix(vault)
            .map_err(|_| VaultError::Message("Failed to relativize folder path".into()))?
            .to_string_lossy()
            .replace('\\', "/");
        out.push(rel);
        collect_folders(vault, &path, out)?;
    }
    Ok(())
}

pub fn create_folder(vault: &Path, relative: &str) -> Result<String, VaultError> {
    let rel = relative.trim().trim_matches('/').replace('\\', "/");
    if rel.is_empty() {
        return Err(VaultError::Message("Folder path is empty".into()));
    }
    if rel.to_lowercase().ends_with(".md") {
        return Err(VaultError::Message(
            "Folder path must not end with .md".into(),
        ));
    }
    let first = rel.split('/').next().unwrap_or("");
    if first.eq_ignore_ascii_case(MEDIA_DIR) || first.starts_with('.') {
        return Err(VaultError::Message(format!(
            "Cannot create folder under reserved path: {first}"
        )));
    }
    for segment in rel.split('/') {
        if segment.is_empty() || segment == "." || segment == ".." || segment.starts_with('.') {
            return Err(VaultError::Message("Invalid folder path segment".into()));
        }
    }
    let path = ensure_inside_vault(vault, &rel)?;
    if path.exists() {
        if path.is_dir() {
            return Ok(rel);
        }
        return Err(VaultError::Message(format!(
            "A file already exists at: {rel}"
        )));
    }
    fs::create_dir_all(&path)?;
    Ok(rel)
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
    write_note_inner(vault, relative, content, false)
}

/// Write and always keep a history snapshot of the previous text, for
/// app-made edits the user did not type (e.g. link updates after a rename, #106).
pub fn write_note_with_snapshot(
    vault: &Path,
    relative: &str,
    content: &str,
) -> Result<(), VaultError> {
    write_note_inner(vault, relative, content, true)
}

fn write_note_inner(
    vault: &Path,
    relative: &str,
    content: &str,
    force_snapshot: bool,
) -> Result<(), VaultError> {
    let path = ensure_note_path(vault, relative)?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    if path.exists() {
        if let Ok(previous) = fs::read_to_string(&path) {
            if previous != content {
                let _ = snapshot_note_history(vault, relative, &previous, force_snapshot);
            }
        }
    }
    crate::atomic::write_atomic(path, content)?;
    Ok(())
}

/// When `body_override` is set, it is written as-is (TS already rendered variables, #116).
pub fn create_note(
    vault: &Path,
    relative: &str,
    template_key: Option<&str>,
    body_override: Option<&str>,
) -> Result<NoteEntry, VaultError> {
    let mut rel = relative.trim().to_string();
    if rel.is_empty() {
        return Err(VaultError::Message("Note path is empty".into()));
    }
    if !rel.to_lowercase().ends_with(".md") {
        rel.push_str(".md");
    }
    let path = ensure_note_path(vault, &rel)?;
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
    let body = if let Some(override_body) = body_override {
        override_body.to_string()
    } else {
        let settings = read_settings(vault).unwrap_or_default();
        let template = resolve_template_body(&settings, template_key);
        // Minimal fallback when callers skip the TS renderer.
        template.replace("{{title}}", &title)
    };
    crate::atomic::write_atomic(&path, body)?;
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

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteHistoryEntry {
    pub id: String,
    pub saved_at_ms: u64,
    pub preview: String,
}

pub fn list_note_history(
    vault: &Path,
    relative: &str,
) -> Result<Vec<NoteHistoryEntry>, VaultError> {
    let dir = history_dir(vault, relative)?;
    let mut out = Vec::new();
    if !dir.exists() {
        return Ok(out);
    }
    let mut entries: Vec<_> = fs::read_dir(&dir)?
        .filter_map(|e| e.ok())
        .filter(|e| {
            e.path()
                .extension()
                .and_then(|x| x.to_str())
                .map(|x| x.eq_ignore_ascii_case("md"))
                .unwrap_or(false)
        })
        .collect();
    entries.sort_by_key(|e| std::cmp::Reverse(e.file_name()));
    for e in entries {
        let name = e.file_name().to_string_lossy().to_string();
        let body = fs::read_to_string(e.path()).unwrap_or_default();
        let preview: String = body.chars().take(160).collect();
        let saved_at_ms = e
            .metadata()
            .ok()
            .and_then(|m| m.modified().ok())
            .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0);
        out.push(NoteHistoryEntry {
            id: name.trim_end_matches(".md").to_string(),
            saved_at_ms,
            preview,
        });
    }
    Ok(out)
}

pub fn read_note_history(
    vault: &Path,
    relative: &str,
    snapshot_id: &str,
) -> Result<String, VaultError> {
    let dir = history_dir(vault, relative)?;
    let id = snapshot_id.trim().trim_end_matches(".md");
    let path = dir.join(format!("{id}.md"));
    if !path.exists() {
        return Err(VaultError::Message("History snapshot not found".into()));
    }
    Ok(fs::read_to_string(path)?)
}

pub fn restore_note_history(
    vault: &Path,
    relative: &str,
    snapshot_id: &str,
) -> Result<String, VaultError> {
    let body = read_note_history(vault, relative, snapshot_id)?;
    // Always snapshot the current text first so a restore can be undone.
    write_note_inner(vault, relative, &body, true)?;
    Ok(body)
}

fn trash_blob_ext(path: &Path) -> String {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_string())
        .filter(|e| !e.is_empty())
        .unwrap_or_else(|| "bin".into())
}

fn find_trash_blob(dir: &Path, id: &str) -> Option<PathBuf> {
    let entries = fs::read_dir(dir).ok()?;
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        if path.extension().and_then(|e| e.to_str()) == Some("json") {
            continue;
        }
        let stem = path
            .file_stem()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_default();
        if stem == id {
            return Some(path);
        }
    }
    // Legacy note trash always used `{id}.md`.
    let legacy = dir.join(format!("{id}.md"));
    if legacy.exists() {
        return Some(legacy);
    }
    None
}

/// Soft-delete any vault-relative file into `.forgetmenote/trash/`.
pub fn trash_path(vault: &Path, relative: &str) -> Result<(), VaultError> {
    let cleaned = relative.trim().trim_start_matches("./").replace('\\', "/");
    if cleaned.is_empty() {
        return Err(VaultError::Message("Empty path".into()));
    }
    if cleaned.starts_with(META_DIR)
        || cleaned.starts_with(LEGACY_META_DIR)
        || cleaned.starts_with(".git/")
        || cleaned == ".git"
    {
        return Err(VaultError::Message(
            "Refusing to trash vault metadata or .git".into(),
        ));
    }
    let path = ensure_inside_vault(vault, &cleaned)?;
    if !path.exists() {
        return Err(VaultError::Message(format!("File not found: {cleaned}")));
    }
    if path.is_dir() {
        return Err(VaultError::Message("Refusing to trash a directory".into()));
    }
    let dir = ensure_trash_dir(vault)?;
    let id = Uuid::new_v4().to_string();
    let name = path
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "Untitled".into());
    let ext = trash_blob_ext(&path);
    let meta = TrashMeta {
        original_path: cleaned.clone(),
        deleted_at_ms: now_ms(),
        name,
    };
    let blob_path = dir.join(format!("{id}.{ext}"));
    let meta_path = dir.join(format!("{id}.json"));
    fs::rename(&path, &blob_path)?;
    crate::atomic::write_atomic(&meta_path, serde_json::to_string_pretty(&meta)?)?;
    if cleaned.to_lowercase().ends_with(".md") {
        let _ = clear_assist_note_memory(vault, &cleaned);
    }
    Ok(())
}

pub fn delete_note(vault: &Path, relative: &str) -> Result<(), VaultError> {
    let cleaned = relative.trim().replace('\\', "/");
    if !cleaned.to_lowercase().ends_with(".md") {
        return Err(VaultError::Message(format!(
            "Not a markdown note: {cleaned}"
        )));
    }
    trash_path(vault, &cleaned)
}

pub fn list_trash(vault: &Path) -> Result<Vec<TrashItem>, VaultError> {
    let dir = trash_dir(vault);
    if !dir.exists() {
        return Ok(vec![]);
    }
    let mut items = Vec::new();
    for entry in fs::read_dir(&dir)? {
        let entry = entry?;
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) != Some("json") {
            continue;
        }
        let id = path
            .file_stem()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_default();
        if id.is_empty() {
            continue;
        }
        let raw = fs::read_to_string(&path)?;
        let meta: TrashMeta = match serde_json::from_str(&raw) {
            Ok(m) => m,
            Err(_) => continue,
        };
        items.push(TrashItem {
            id,
            original_path: meta.original_path,
            name: meta.name,
            deleted_at_ms: meta.deleted_at_ms,
        });
    }
    items.sort_by_key(|i| std::cmp::Reverse(i.deleted_at_ms));
    Ok(items)
}

pub fn restore_note(vault: &Path, id: &str) -> Result<NoteEntry, VaultError> {
    let dir = trash_dir(vault);
    let meta_path = dir.join(format!("{id}.json"));
    let Some(blob_path) = find_trash_blob(&dir, id) else {
        return Err(VaultError::Message(format!("Trash item not found: {id}")));
    };
    if !meta_path.exists() {
        return Err(VaultError::Message(format!("Trash item not found: {id}")));
    }
    let meta: TrashMeta = serde_json::from_str(&fs::read_to_string(&meta_path)?)?;
    let to_path = ensure_inside_vault(vault, &meta.original_path)?;
    if to_path.exists() {
        return Err(VaultError::Message(format!(
            "A file already exists at: {}",
            meta.original_path
        )));
    }
    if let Some(parent) = to_path.parent() {
        fs::create_dir_all(parent)?;
    }
    fs::rename(&blob_path, &to_path)?;
    fs::remove_file(&meta_path)?;
    Ok(NoteEntry {
        path: meta.original_path.replace('\\', "/"),
        name: meta.name,
        modified_ms: Some(now_ms()),
    })
}

pub fn purge_trash_note(vault: &Path, id: &str) -> Result<(), VaultError> {
    let dir = trash_dir(vault);
    let meta_path = dir.join(format!("{id}.json"));
    let blob = find_trash_blob(&dir, id);
    if blob.is_none() && !meta_path.exists() {
        return Err(VaultError::Message(format!("Trash item not found: {id}")));
    }
    if let Some(path) = blob {
        fs::remove_file(path)?;
    }
    if meta_path.exists() {
        fs::remove_file(&meta_path)?;
    }
    Ok(())
}

pub fn empty_trash(vault: &Path) -> Result<(), VaultError> {
    let dir = trash_dir(vault);
    if !dir.exists() {
        return Ok(());
    }
    for entry in fs::read_dir(&dir)? {
        let entry = entry?;
        let path = entry.path();
        if path.is_file() {
            fs::remove_file(path)?;
        }
    }
    Ok(())
}

/// Whether two existing paths are the same file on disk.
fn same_file(a: &Path, b: &Path) -> bool {
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        match (fs::metadata(a), fs::metadata(b)) {
            (Ok(x), Ok(y)) => x.dev() == y.dev() && x.ino() == y.ino(),
            _ => false,
        }
    }
    #[cfg(not(unix))]
    {
        match (fs::canonicalize(a), fs::canonicalize(b)) {
            (Ok(x), Ok(y)) => x == y,
            _ => false,
        }
    }
}

pub fn rename_note(vault: &Path, from: &str, to: &str) -> Result<NoteEntry, VaultError> {
    let mut to_rel = to.trim().to_string();
    if !to_rel.to_lowercase().ends_with(".md") {
        to_rel.push_str(".md");
    }
    let from_path = ensure_inside_vault(vault, from)?;
    let to_path = ensure_note_path(vault, &to_rel)?;
    if !from_path.exists() {
        return Err(VaultError::Message(format!("Note not found: {from}")));
    }
    // On case-insensitive filesystems `Note.md` "exists" when renaming
    // `note.md` → `Note.md`: it's the same file, not a clash (#52).
    let case_only = to_path.exists() && same_file(&from_path, &to_path);
    if to_path.exists() && !case_only {
        return Err(VaultError::Message(format!(
            "Note already exists: {to_rel}"
        )));
    }
    if let Some(parent) = to_path.parent() {
        fs::create_dir_all(parent)?;
    }
    if case_only {
        // Go through a temp name: some filesystems ignore a case-only rename.
        let tmp = from_path.with_file_name(format!(
            ".{}.rename-{}",
            from_path
                .file_name()
                .map(|n| n.to_string_lossy().into_owned())
                .unwrap_or_default(),
            std::process::id()
        ));
        // `to_path` may come back canonicalized to the on-disk (old) case,
        // so use the requested file name for the final step.
        let requested = Path::new(&to_rel)
            .file_name()
            .map(|n| to_path.with_file_name(n))
            .unwrap_or_else(|| to_path.clone());
        fs::rename(&from_path, &tmp)?;
        if let Err(e) = fs::rename(&tmp, &requested) {
            let _ = fs::rename(&tmp, &from_path);
            return Err(e.into());
        }
    } else {
        fs::rename(&from_path, &to_path)?;
    }
    let _ = move_note_history(vault, from, &to_rel);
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

pub fn duplicate_note(vault: &Path, from: &str, to: &str) -> Result<NoteEntry, VaultError> {
    let mut to_rel = to.trim().to_string();
    if to_rel.is_empty() {
        return Err(VaultError::Message("Note path is empty".into()));
    }
    if !to_rel.to_lowercase().ends_with(".md") {
        to_rel.push_str(".md");
    }
    let from_path = ensure_inside_vault(vault, from)?;
    let to_path = ensure_note_path(vault, &to_rel)?;
    if !from_path.exists() {
        return Err(VaultError::Message(format!("Note not found: {from}")));
    }
    if to_path.exists() {
        return Err(VaultError::Message(format!(
            "Note already exists: {to_rel}"
        )));
    }
    if let Some(parent) = to_path.parent() {
        fs::create_dir_all(parent)?;
    }
    let content = fs::read_to_string(&from_path)?;
    crate::atomic::write_atomic(&to_path, content)?;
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
        .filter(|e| is_media_ext_str(e))
        .unwrap_or_else(|| "bin".into());

    let stamp = Local::now().format("%Y-%m-%d");
    let id = Uuid::new_v4().simple().to_string();
    let short = &id[..8];
    let filename = format!("{stamp}-{short}.{ext}");
    let relative = format!("{MEDIA_DIR}/{filename}");
    let full = ensure_inside_vault(vault, &relative)?;
    crate::atomic::write_atomic(full, bytes)?;
    Ok(relative)
}

pub fn list_media(vault: &Path) -> Result<Vec<MediaEntry>, VaultError> {
    let media_root = vault.join(MEDIA_DIR);
    if !media_root.exists() {
        return Ok(Vec::new());
    }
    let mut items = Vec::new();
    collect_media(vault, &media_root, &mut items)?;
    items.sort_by(|a, b| {
        b.modified_ms
            .cmp(&a.modified_ms)
            .then_with(|| a.path.cmp(&b.path))
    });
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
        if !is_media_ext(&path) {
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

fn zip_skip_name(name: &str, include_meta: bool) -> bool {
    match name {
        ".git" | "node_modules" | ".DS_Store" | "Thumbs.db" => true,
        ".forgetmenote" | ".takemenote" => !include_meta,
        // In-flight atomic writes and partial zips are never content.
        _ => (name.starts_with('.') && name.contains(".tmp-")) || name.ends_with(".partial"),
    }
}

struct ZipWalk<'a> {
    vault: &'a Path,
    include_meta: bool,
    /// Canonical folder to leave out (the backup destination, if inside the vault).
    skip_dir: Option<PathBuf>,
    options: zip::write::SimpleFileOptions,
}

fn add_dir_to_zip(
    zip: &mut zip::ZipWriter<fs::File>,
    walk: &ZipWalk,
    dir: &Path,
) -> Result<(), VaultError> {
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        if zip_skip_name(&name, walk.include_meta) {
            continue;
        }
        // file_type() does not follow symlinks: links are skipped, so a link
        // back up the tree can't recurse forever (#50).
        let kind = entry.file_type()?;
        if kind.is_symlink() {
            continue;
        }
        if kind.is_dir() {
            if let Some(skip) = &walk.skip_dir {
                if fs::canonicalize(&path).map(|c| &c == skip).unwrap_or(false) {
                    continue;
                }
            }
            add_dir_to_zip(zip, walk, &path)?;
            continue;
        }
        let rel = path
            .strip_prefix(walk.vault)
            .map_err(|_| VaultError::Message("Failed to relativize zip path".into()))?
            .to_string_lossy()
            .replace('\\', "/");
        zip.start_file(rel, walk.options)
            .map_err(|e| VaultError::Message(format!("Zip write failed: {e}")))?;
        let mut file = fs::File::open(&path)?;
        std::io::copy(&mut file, zip)?;
    }
    Ok(())
}

/// Zip the vault into `dest` via `dest.partial`, renamed only on success.
fn write_vault_zip(vault: &Path, dest: &Path, include_meta: bool) -> Result<String, VaultError> {
    let parent = dest.parent().filter(|p| !p.as_os_str().is_empty());
    if let Some(parent) = parent {
        fs::create_dir_all(parent)?;
    }
    let skip_dir = parent.and_then(|p| fs::canonicalize(p).ok());
    let partial = dest.with_file_name(format!(
        "{}.partial",
        dest.file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_default()
    ));
    let result = (|| {
        let file = fs::File::create(&partial).map_err(|e| {
            VaultError::Message(format!("Cannot create zip {}: {e}", dest.display()))
        })?;
        let mut zip = zip::ZipWriter::new(file);
        let walk = ZipWalk {
            vault,
            include_meta,
            skip_dir,
            options: zip::write::SimpleFileOptions::default()
                .compression_method(zip::CompressionMethod::Deflated),
        };
        add_dir_to_zip(&mut zip, &walk, vault)?;
        let file = zip
            .finish()
            .map_err(|e| VaultError::Message(format!("Zip finish failed: {e}")))?;
        file.sync_all()?;
        fs::rename(&partial, dest)?;
        Ok(dest.display().to_string())
    })();
    if result.is_err() {
        let _ = fs::remove_file(&partial);
    }
    result
}

/// Export vault notes to a zip for sharing: excludes `.git` and app meta.
pub fn export_vault_zip(vault: &Path, dest: &Path) -> Result<String, VaultError> {
    write_vault_zip(vault, dest, false)
}

/// Full backup: notes plus app meta (SRS, boards, history, trash, settings),
/// excluding `.git` and the backup folder itself (#50).
pub fn backup_vault_zip(vault: &Path, dest: &Path) -> Result<String, VaultError> {
    write_vault_zip(vault, dest, true)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HtmlZipEntry {
    /// Path inside the zip (e.g. `Daily/2026-01-01.html`).
    pub name: String,
    pub html: String,
}

/// Zip pre-rendered HTML note exports (batch export).
pub fn export_notes_html_zip(dest: &Path, entries: &[HtmlZipEntry]) -> Result<String, VaultError> {
    if entries.is_empty() {
        return Err(VaultError::Message("No notes to export".into()));
    }
    if let Some(parent) = dest.parent() {
        if !parent.as_os_str().is_empty() {
            fs::create_dir_all(parent)?;
        }
    }
    let file = fs::File::create(dest)
        .map_err(|e| VaultError::Message(format!("Cannot create zip {}: {e}", dest.display())))?;
    let mut zip = zip::ZipWriter::new(file);
    let options = zip::write::SimpleFileOptions::default()
        .compression_method(zip::CompressionMethod::Deflated);
    for entry in entries {
        let mut name = entry
            .name
            .replace('\\', "/")
            .trim_start_matches('/')
            .to_string();
        if name.is_empty() || name.contains("..") {
            continue;
        }
        if !name.to_lowercase().ends_with(".html") {
            name.push_str(".html");
        }
        zip.start_file(&name, options)
            .map_err(|e| VaultError::Message(format!("Zip entry failed: {e}")))?;
        use std::io::Write;
        zip.write_all(entry.html.as_bytes())
            .map_err(|e| VaultError::Message(format!("Zip write failed: {e}")))?;
    }
    zip.finish()
        .map_err(|e| VaultError::Message(format!("Zip finish failed: {e}")))?;
    Ok(dest.display().to_string())
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AssistThreadMessage {
    pub role: String,
    pub content: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub selection_action: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AssistThread {
    pub version: u32,
    pub updated_at: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    #[serde(default)]
    pub use_web: bool,
    #[serde(default = "default_true")]
    pub use_vault: bool,
    #[serde(default)]
    pub draft: String,
    #[serde(default)]
    pub messages: Vec<AssistThreadMessage>,
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AssistThreadSummary {
    pub id: String,
    pub title: String,
    pub updated_at: String,
    pub message_count: usize,
}

fn assist_root(vault: &Path) -> PathBuf {
    vault.join(META_DIR).join(ASSIST_DIR)
}

fn assist_current_path(vault: &Path) -> PathBuf {
    assist_root(vault).join(ASSIST_CURRENT_FILE)
}

fn assist_threads_dir(vault: &Path) -> PathBuf {
    assist_root(vault).join(ASSIST_THREADS_DIR)
}

fn ensure_assist_dirs(vault: &Path) -> Result<(), VaultError> {
    migrate_vault_meta(vault)?;
    fs::create_dir_all(assist_threads_dir(vault))?;
    Ok(())
}

fn assist_actions_log_path(vault: &Path) -> PathBuf {
    assist_root(vault).join(ASSIST_ACTIONS_LOG)
}

/// Append one JSON line to `.forgetmenote/assist/actions.jsonl` (best-effort audit).
pub fn append_assist_action_log(
    vault: &Path,
    tool: &str,
    ok: bool,
    args_summary: Option<&str>,
    error: Option<&str>,
) -> Result<(), VaultError> {
    ensure_assist_dirs(vault)?;
    let path = assist_actions_log_path(vault);
    let mut rec = serde_json::Map::new();
    rec.insert(
        "ts".into(),
        serde_json::Value::String(Local::now().to_rfc3339()),
    );
    rec.insert(
        "tool".into(),
        serde_json::Value::String(tool.trim().to_string()),
    );
    rec.insert("ok".into(), serde_json::Value::Bool(ok));
    if let Some(s) = args_summary.map(str::trim).filter(|s| !s.is_empty()) {
        rec.insert(
            "argsSummary".into(),
            serde_json::Value::String(s.chars().take(240).collect()),
        );
    }
    if let Some(e) = error.map(str::trim).filter(|s| !s.is_empty()) {
        rec.insert(
            "error".into(),
            serde_json::Value::String(e.chars().take(240).collect()),
        );
    }
    let line = serde_json::to_string(&serde_json::Value::Object(rec))?;
    use std::io::Write;
    let mut file = fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(&path)?;
    writeln!(file, "{line}")?;
    Ok(())
}

fn sanitize_thread_slug(title: &str) -> String {
    let mut out = String::new();
    for ch in title.chars().take(40) {
        if ch.is_ascii_alphanumeric() {
            out.push(ch.to_ascii_lowercase());
        } else if (ch == ' ' || ch == '-' || ch == '_') && !out.ends_with('-') {
            out.push('-');
        }
    }
    let trimmed = out.trim_matches('-').to_string();
    if trimmed.is_empty() {
        "chat".into()
    } else {
        trimmed
    }
}

fn thread_title_from(thread: &AssistThread) -> String {
    if let Some(t) = thread
        .title
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        return t.chars().take(80).collect();
    }
    thread
        .messages
        .iter()
        .find(|m| m.role == "user")
        .map(|m| {
            m.content
                .lines()
                .next()
                .unwrap_or("")
                .trim()
                .chars()
                .take(80)
                .collect::<String>()
        })
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "Chat".into())
}

fn is_safe_thread_id(id: &str) -> bool {
    !id.is_empty()
        && !id.contains("..")
        && !id.contains('/')
        && !id.contains('\\')
        && id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.')
}

pub fn assist_persist_enabled(vault: &Path) -> bool {
    read_settings(vault)
        .ok()
        .and_then(|s| s.assist_persist_conversations)
        .unwrap_or(true)
}

pub fn read_assist_current(vault: &Path) -> Result<Option<AssistThread>, VaultError> {
    ensure_assist_dirs(vault)?;
    let path = assist_current_path(vault);
    if !path.exists() {
        return Ok(None);
    }
    let raw = fs::read_to_string(&path)?;
    if raw.trim().is_empty() {
        return Ok(None);
    }
    let thread: AssistThread = serde_json::from_str(&raw)?;
    Ok(Some(thread))
}

pub fn write_assist_current(vault: &Path, thread: &AssistThread) -> Result<(), VaultError> {
    ensure_assist_dirs(vault)?;
    let mut saved = thread.clone();
    saved.version = 1;
    if saved.updated_at.trim().is_empty() {
        saved.updated_at = Local::now().to_rfc3339();
    }
    if saved
        .title
        .as_deref()
        .map(str::trim)
        .unwrap_or("")
        .is_empty()
    {
        saved.title = Some(thread_title_from(&saved));
    }
    // Empty transcript → remove current so reopen stays empty.
    if saved.messages.is_empty() && saved.draft.trim().is_empty() {
        let path = assist_current_path(vault);
        if path.exists() {
            fs::remove_file(path)?;
        }
        return Ok(());
    }
    let path = assist_current_path(vault);
    let raw = serde_json::to_string_pretty(&saved)?;
    crate::atomic::write_atomic(path, raw)?;
    Ok(())
}

pub fn list_assist_threads(
    vault: &Path,
    limit: usize,
) -> Result<Vec<AssistThreadSummary>, VaultError> {
    ensure_assist_dirs(vault)?;
    let dir = assist_threads_dir(vault);
    let mut out: Vec<(u64, AssistThreadSummary)> = Vec::new();
    if dir.is_dir() {
        for entry in fs::read_dir(&dir)? {
            let entry = entry?;
            let path = entry.path();
            if path.extension().and_then(|e| e.to_str()) != Some("json") {
                continue;
            }
            let id = path
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("")
                .to_string();
            if !is_safe_thread_id(&id) {
                continue;
            }
            let raw = match fs::read_to_string(&path) {
                Ok(r) => r,
                Err(_) => continue,
            };
            let thread: AssistThread = match serde_json::from_str(&raw) {
                Ok(t) => t,
                Err(_) => continue,
            };
            let mtime = entry
                .metadata()
                .ok()
                .and_then(|m| m.modified().ok())
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0);
            out.push((
                mtime,
                AssistThreadSummary {
                    id,
                    title: thread_title_from(&thread),
                    updated_at: thread.updated_at,
                    message_count: thread.messages.len(),
                },
            ));
        }
    }
    out.sort_by_key(|o| std::cmp::Reverse(o.0));
    let cap = if limit == 0 { 30 } else { limit.min(50) };
    Ok(out.into_iter().take(cap).map(|(_, s)| s).collect())
}

pub fn read_assist_thread(vault: &Path, id: &str) -> Result<AssistThread, VaultError> {
    ensure_assist_dirs(vault)?;
    if !is_safe_thread_id(id) {
        return Err(VaultError::Message("Invalid assist thread id".into()));
    }
    let path = assist_threads_dir(vault).join(format!("{id}.json"));
    if !path.exists() {
        return Err(VaultError::Message("Assist thread not found".into()));
    }
    let raw = fs::read_to_string(path)?;
    Ok(serde_json::from_str(&raw)?)
}

/// Archive non-empty current thread into `threads/`, then clear current.
pub fn archive_assist_current(vault: &Path) -> Result<Option<String>, VaultError> {
    ensure_assist_dirs(vault)?;
    let Some(mut thread) = read_assist_current(vault)? else {
        return Ok(None);
    };
    if thread.messages.is_empty() && thread.draft.trim().is_empty() {
        let path = assist_current_path(vault);
        if path.exists() {
            fs::remove_file(path)?;
        }
        return Ok(None);
    }
    thread.updated_at = Local::now().to_rfc3339();
    let title = thread_title_from(&thread);
    thread.title = Some(title.clone());
    let stamp = Local::now().format("%Y%m%dT%H%M%S").to_string();
    let slug = sanitize_thread_slug(&title);
    let mut id = format!("{stamp}-{slug}");
    let threads = assist_threads_dir(vault);
    let mut n = 0u32;
    while threads.join(format!("{id}.json")).exists() {
        n += 1;
        id = format!("{stamp}-{slug}-{n}");
    }
    let dest = threads.join(format!("{id}.json"));
    crate::atomic::write_atomic(&dest, serde_json::to_string_pretty(&thread)?)?;
    let current = assist_current_path(vault);
    if current.exists() {
        fs::remove_file(current)?;
    }
    Ok(Some(id))
}

pub fn delete_assist_thread(vault: &Path, id: &str) -> Result<(), VaultError> {
    ensure_assist_dirs(vault)?;
    if !is_safe_thread_id(id) {
        return Err(VaultError::Message("Invalid assist thread id".into()));
    }
    let path = assist_threads_dir(vault).join(format!("{id}.json"));
    if path.exists() {
        fs::remove_file(path)?;
    }
    Ok(())
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AssistRecipe {
    pub id: String,
    pub title: String,
    pub prompt: String,
    /// "selection" | "note"
    pub mode: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AssistRecipesFile {
    pub version: u32,
    #[serde(default)]
    pub recipes: Vec<AssistRecipe>,
}

fn assist_recipes_path(vault: &Path) -> PathBuf {
    vault.join(META_DIR).join(ASSIST_RECIPES_FILE)
}

fn normalize_recipe_mode(mode: &str) -> String {
    match mode.trim().to_ascii_lowercase().as_str() {
        "selection" => "selection".into(),
        _ => "note".into(),
    }
}

pub fn read_assist_recipes(vault: &Path) -> Result<AssistRecipesFile, VaultError> {
    migrate_vault_meta(vault)?;
    let path = assist_recipes_path(vault);
    if !path.exists() {
        return Ok(AssistRecipesFile {
            version: 1,
            recipes: Vec::new(),
        });
    }
    let raw = fs::read_to_string(&path)?;
    if raw.trim().is_empty() {
        return Ok(AssistRecipesFile {
            version: 1,
            recipes: Vec::new(),
        });
    }
    let mut file: AssistRecipesFile = serde_json::from_str(&raw)?;
    file.version = 1;
    file.recipes = file
        .recipes
        .into_iter()
        .filter(|r| !r.id.trim().is_empty())
        .map(|mut r| {
            r.id = r.id.trim().to_string();
            r.title = r.title.trim().to_string();
            if r.title.is_empty() {
                r.title = r.id.clone();
            }
            r.prompt = r.prompt.trim().to_string();
            r.mode = normalize_recipe_mode(&r.mode);
            r
        })
        .collect();
    Ok(file)
}

pub fn write_assist_recipes(vault: &Path, file: &AssistRecipesFile) -> Result<(), VaultError> {
    migrate_vault_meta(vault)?;
    fs::create_dir_all(vault.join(META_DIR))?;
    let mut saved = file.clone();
    saved.version = 1;
    saved.recipes = saved
        .recipes
        .into_iter()
        .filter(|r| !r.id.trim().is_empty())
        .map(|mut r| {
            r.id = r.id.trim().to_string();
            r.title = r.title.trim().to_string();
            if r.title.is_empty() {
                r.title = r.id.clone();
            }
            r.prompt = r.prompt.trim().to_string();
            r.mode = normalize_recipe_mode(&r.mode);
            r
        })
        .collect();
    let path = assist_recipes_path(vault);
    crate::atomic::write_atomic(&path, serde_json::to_string_pretty(&saved)?)?;
    Ok(())
}

fn assist_memory_dir(vault: &Path) -> PathBuf {
    vault.join(META_DIR).join(ASSIST_MEMORY_DIR)
}

/// First 16 hex chars of SHA-256 of the normalized vault-relative path.
pub fn assist_memory_key_for_path(note_path: &str) -> String {
    let cleaned = note_path.trim().trim_start_matches("./").replace('\\', "/");
    let digest = Sha256::digest(cleaned.as_bytes());
    digest.iter().take(8).map(|b| format!("{b:02x}")).collect()
}

fn assist_memory_path(vault: &Path, note_path: &str) -> PathBuf {
    let key = assist_memory_key_for_path(note_path);
    assist_memory_dir(vault).join(format!("{key}.md"))
}

fn truncate_utf8_bytes(text: &str, max_bytes: usize) -> String {
    if text.len() <= max_bytes {
        return text.to_string();
    }
    let mut end = max_bytes;
    while end > 0 && !text.is_char_boundary(end) {
        end -= 1;
    }
    text[..end].to_string()
}

fn strip_memory_header(raw: &str) -> String {
    let mut lines = raw.lines();
    match lines.next() {
        Some(first) if first.trim_start().starts_with("<!-- note:") => {
            lines.collect::<Vec<_>>().join("\n").trim().to_string()
        }
        _ => raw.trim().to_string(),
    }
}

pub fn read_assist_note_memory(vault: &Path, note_path: &str) -> Result<String, VaultError> {
    migrate_vault_meta(vault)?;
    let cleaned = note_path.trim().trim_start_matches("./").replace('\\', "/");
    if cleaned.is_empty() {
        return Ok(String::new());
    }
    let path = assist_memory_path(vault, &cleaned);
    if !path.exists() {
        return Ok(String::new());
    }
    let raw = fs::read_to_string(&path)?;
    Ok(strip_memory_header(&raw))
}

pub fn write_assist_note_memory(
    vault: &Path,
    note_path: &str,
    body: &str,
) -> Result<(), VaultError> {
    migrate_vault_meta(vault)?;
    let cleaned = note_path.trim().trim_start_matches("./").replace('\\', "/");
    if cleaned.is_empty() {
        return Err(VaultError::Message("Empty note path".into()));
    }
    let trimmed = truncate_utf8_bytes(body.trim(), ASSIST_MEMORY_CAP_BYTES);
    let dir = assist_memory_dir(vault);
    fs::create_dir_all(&dir)?;
    let path = assist_memory_path(vault, &cleaned);
    if trimmed.is_empty() {
        let _ = fs::remove_file(&path);
        return Ok(());
    }
    let contents = format!("<!-- note: {cleaned} -->\n{trimmed}\n");
    crate::atomic::write_atomic(&path, contents)?;
    Ok(())
}

pub fn clear_assist_note_memory(vault: &Path, note_path: &str) -> Result<(), VaultError> {
    migrate_vault_meta(vault)?;
    let cleaned = note_path.trim().trim_start_matches("./").replace('\\', "/");
    if cleaned.is_empty() {
        return Ok(());
    }
    let path = assist_memory_path(vault, &cleaned);
    if path.exists() {
        fs::remove_file(&path)?;
    }
    Ok(())
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct TaskBoardTaskRef {
    pub line_index: u32,
    pub task_index: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct TaskBoardColumn {
    pub id: String,
    pub title: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub archived: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct TaskBoardCard {
    pub id: String,
    pub title: String,
    pub column_id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub note_path: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub task_ref: Option<TaskBoardTaskRef>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub due_iso: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub archived: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskBoard {
    pub version: u32,
    pub id: String,
    pub title: String,
    pub columns: Vec<TaskBoardColumn>,
    pub cards: Vec<TaskBoardCard>,
    pub updated_at: String,
}

fn boards_dir(vault: &Path) -> PathBuf {
    vault.join(META_DIR).join(BOARDS_DIR)
}

fn default_board_path(vault: &Path) -> PathBuf {
    boards_dir(vault).join(DEFAULT_BOARD_FILE)
}

fn new_id() -> String {
    Uuid::new_v4().to_string()
}

pub fn seed_default_task_board() -> TaskBoard {
    let backlog = new_id();
    let doing = new_id();
    let done = new_id();
    TaskBoard {
        version: 1,
        id: new_id(),
        title: "Board".into(),
        columns: vec![
            TaskBoardColumn {
                id: backlog,
                title: "Backlog".into(),
                archived: None,
            },
            TaskBoardColumn {
                id: doing,
                title: "Doing".into(),
                archived: None,
            },
            TaskBoardColumn {
                id: done,
                title: "Done".into(),
                archived: None,
            },
        ],
        cards: Vec::new(),
        updated_at: Local::now().to_rfc3339(),
    }
}

fn normalize_task_board(mut board: TaskBoard) -> TaskBoard {
    board.version = 1;
    if board.id.trim().is_empty() {
        board.id = new_id();
    }
    board.title = board.title.trim().to_string();
    if board.title.is_empty() {
        board.title = "Board".into();
    }
    board.columns = board
        .columns
        .into_iter()
        .filter(|c| !c.id.trim().is_empty())
        .map(|mut c| {
            c.id = c.id.trim().to_string();
            c.title = c.title.trim().to_string();
            if c.title.is_empty() {
                c.title = "Column".into();
            }
            c
        })
        .collect();
    if board.columns.is_empty() {
        return seed_default_task_board();
    }
    let col_ids: std::collections::HashSet<_> =
        board.columns.iter().map(|c| c.id.clone()).collect();
    let fallback = board.columns[0].id.clone();
    board.cards = board
        .cards
        .into_iter()
        .filter(|c| !c.id.trim().is_empty())
        .map(|mut c| {
            c.id = c.id.trim().to_string();
            c.title = c.title.trim().to_string();
            if c.title.is_empty() {
                c.title = "Card".into();
            }
            c.column_id = c.column_id.trim().to_string();
            if !col_ids.contains(&c.column_id) {
                c.column_id = fallback.clone();
            }
            if let Some(path) = c.note_path.as_mut() {
                let cleaned = path.trim().replace('\\', "/");
                if cleaned.is_empty() {
                    c.note_path = None;
                } else {
                    *path = cleaned;
                }
            }
            if let Some(due) = c.due_iso.as_mut() {
                let cleaned = due.trim().to_string();
                if cleaned.is_empty() {
                    c.due_iso = None;
                } else {
                    *due = cleaned;
                }
            }
            c
        })
        .collect();
    if board.updated_at.trim().is_empty() {
        board.updated_at = Local::now().to_rfc3339();
    }
    board
}

pub fn read_task_board(vault: &Path) -> Result<TaskBoard, VaultError> {
    migrate_vault_meta(vault)?;
    let path = default_board_path(vault);
    if !path.exists() {
        return Ok(seed_default_task_board());
    }
    let raw = fs::read_to_string(&path)?;
    if raw.trim().is_empty() {
        return Ok(seed_default_task_board());
    }
    let board: TaskBoard = serde_json::from_str(&raw)?;
    Ok(normalize_task_board(board))
}

pub fn write_task_board(vault: &Path, board: &TaskBoard) -> Result<(), VaultError> {
    migrate_vault_meta(vault)?;
    fs::create_dir_all(boards_dir(vault))?;
    let mut saved = normalize_task_board(board.clone());
    saved.updated_at = Local::now().to_rfc3339();
    let path = default_board_path(vault);
    crate::atomic::write_atomic(&path, serde_json::to_string_pretty(&saved)?)?;
    Ok(())
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SrsCardState {
    pub ease: f64,
    pub interval_days: f64,
    pub repetitions: u32,
    pub due_ms: u64,
    /// Note and front of the card when last graded, so progress can follow
    /// an edited front (#111).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub front: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SrsStateFile {
    pub version: u32,
    pub cards: std::collections::BTreeMap<String, SrsCardState>,
    /// Cap on never-graded cards introduced per day (#111).
    #[serde(default, rename = "newPerDay", skip_serializing_if = "Option::is_none")]
    pub new_per_day: Option<u32>,
}

fn srs_path(vault: &Path) -> PathBuf {
    vault.join(META_DIR).join(SRS_FILE)
}

pub fn empty_srs_state() -> SrsStateFile {
    SrsStateFile {
        version: SRS_VERSION,
        cards: std::collections::BTreeMap::new(),
        new_per_day: None,
    }
}

pub fn read_srs(vault: &Path) -> Result<SrsStateFile, VaultError> {
    migrate_vault_meta(vault)?;
    let path = srs_path(vault);
    if !path.exists() {
        return Ok(empty_srs_state());
    }
    let raw = fs::read_to_string(&path)?;
    if raw.trim().is_empty() {
        return Ok(empty_srs_state());
    }
    let file: SrsStateFile = serde_json::from_str(&raw)?;
    Ok(file)
}

pub fn write_srs(vault: &Path, file: &SrsStateFile) -> Result<(), VaultError> {
    migrate_vault_meta(vault)?;
    fs::create_dir_all(vault.join(META_DIR))?;
    let mut saved = file.clone();
    saved.version = SRS_VERSION;
    crate::atomic::write_atomic(srs_path(vault), serde_json::to_string_pretty(&saved)?)?;
    Ok(())
}

const REVIEW_LOG_MAX_READ: usize = 20_000;

/// Append one grade (or undo) to `.forgetmenote/reviews.jsonl` (#111).
pub fn append_review_log(vault: &Path, entry: &serde_json::Value) -> Result<(), VaultError> {
    migrate_vault_meta(vault)?;
    if !entry.is_object() {
        return Err(VaultError::Message(
            "Review log entry must be an object".into(),
        ));
    }
    fs::create_dir_all(vault.join(META_DIR))?;
    let line = format!("{}\n", serde_json::to_string(entry)?);
    use std::io::Write;
    let mut file = fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(vault.join(META_DIR).join(REVIEWS_FILE))?;
    file.write_all(line.as_bytes())?;
    Ok(())
}

/// Most recent review log entries, oldest first. Unreadable lines are skipped.
pub fn read_review_log(vault: &Path) -> Result<Vec<serde_json::Value>, VaultError> {
    migrate_vault_meta(vault)?;
    let path = vault.join(META_DIR).join(REVIEWS_FILE);
    if !path.exists() {
        return Ok(Vec::new());
    }
    let raw = fs::read_to_string(&path)?;
    let mut entries: Vec<serde_json::Value> = raw
        .lines()
        .filter_map(|line| serde_json::from_str::<serde_json::Value>(line.trim()).ok())
        .filter(|v| v.is_object())
        .collect();
    if entries.len() > REVIEW_LOG_MAX_READ {
        entries.drain(..entries.len() - REVIEW_LOG_MAX_READ);
    }
    Ok(entries)
}

#[cfg(test)]
mod review_log_tests {
    use super::*;

    #[test]
    fn appends_lines_and_skips_garbage() {
        let vault = std::env::temp_dir().join(format!("fmn-reviews-{}", std::process::id()));
        let _ = fs::remove_dir_all(&vault);
        fs::create_dir_all(vault.join(META_DIR)).unwrap();

        assert!(read_review_log(&vault).unwrap().is_empty());
        append_review_log(
            &vault,
            &serde_json::json!({ "ts": 1, "cardId": "a", "grade": "good" }),
        )
        .unwrap();
        append_review_log(
            &vault,
            &serde_json::json!({ "ts": 2, "cardId": "a", "undo": true }),
        )
        .unwrap();
        assert!(append_review_log(&vault, &serde_json::json!("nope")).is_err());

        use std::io::Write;
        let mut f = fs::OpenOptions::new()
            .append(true)
            .open(vault.join(META_DIR).join(REVIEWS_FILE))
            .unwrap();
        f.write_all(b"{ broken\n\n").unwrap();

        let log = read_review_log(&vault).unwrap();
        assert_eq!(log.len(), 2);
        assert_eq!(log[1]["undo"], true);

        // Old srs.json (version 1, no new fields) still loads; new fields round-trip.
        fs::write(
            srs_path(&vault),
            r#"{"version":1,"cards":{"x":{"ease":2.5,"intervalDays":1,"repetitions":1,"dueMs":5}}}"#,
        )
        .unwrap();
        let mut srs = read_srs(&vault).unwrap();
        assert!(srs.cards["x"].note.is_none() && srs.new_per_day.is_none());
        srs.new_per_day = Some(5);
        srs.cards.get_mut("x").unwrap().front = Some("Q".into());
        write_srs(&vault, &srs).unwrap();
        let again = read_srs(&vault).unwrap();
        assert_eq!(again.version, SRS_VERSION);
        assert_eq!(again.new_per_day, Some(5));
        assert_eq!(again.cards["x"].front.as_deref(), Some("Q"));

        let _ = fs::remove_dir_all(&vault);
    }
}

fn relax_stats_path(vault: &Path) -> PathBuf {
    vault.join(META_DIR).join(RELAX_DIR).join(RELAX_STATS_FILE)
}

/// Relax state (#129) is an opaque JSON document owned by the frontend.
/// A missing, empty or corrupt file reads as `null` so the UI starts clean.
pub fn read_relax_state(vault: &Path) -> Result<serde_json::Value, VaultError> {
    migrate_vault_meta(vault)?;
    let path = relax_stats_path(vault);
    if !path.exists() {
        return Ok(serde_json::Value::Null);
    }
    let raw = fs::read_to_string(&path)?;
    Ok(serde_json::from_str(&raw).unwrap_or(serde_json::Value::Null))
}

pub fn write_relax_state(vault: &Path, state: &serde_json::Value) -> Result<(), VaultError> {
    migrate_vault_meta(vault)?;
    if !state.is_object() {
        return Err(VaultError::Message(
            "Relax state must be a JSON object".into(),
        ));
    }
    let path = relax_stats_path(vault);
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    crate::atomic::write_atomic(path, serde_json::to_string_pretty(state)?)?;
    Ok(())
}

#[cfg(test)]
mod relax_state_tests {
    use super::*;

    #[test]
    fn missing_and_corrupt_read_as_null_and_objects_round_trip() {
        let vault = std::env::temp_dir().join(format!("fmn-relax-{}", std::process::id()));
        let _ = fs::remove_dir_all(&vault);
        fs::create_dir_all(vault.join(META_DIR)).unwrap();

        assert!(read_relax_state(&vault).unwrap().is_null());

        let state = serde_json::json!({ "version": 1, "games": { "g": { "plays": 2 } } });
        write_relax_state(&vault, &state).unwrap();
        assert_eq!(read_relax_state(&vault).unwrap(), state);

        assert!(write_relax_state(&vault, &serde_json::json!([1, 2])).is_err());

        fs::write(relax_stats_path(&vault), "{ not json").unwrap();
        assert!(read_relax_state(&vault).unwrap().is_null());

        let _ = fs::remove_dir_all(&vault);
    }
}

#[cfg(test)]
mod atomic_settings_tests {
    use super::*;

    #[test]
    fn corrupt_settings_fall_back_to_defaults() {
        let vault = std::env::temp_dir().join(format!("fmn-settings-{}", std::process::id()));
        let _ = fs::remove_dir_all(&vault);
        fs::create_dir_all(vault.join(META_DIR)).unwrap();
        fs::write(settings_path(&vault), "{ not json").unwrap();
        let s = read_settings(&vault).expect("corrupt settings must not be an error");
        assert_eq!(
            serde_json::to_string(&s).unwrap(),
            serde_json::to_string(&VaultSettings::default()).unwrap()
        );
        // Writing afterwards works and is readable again.
        write_settings(&vault, &s).unwrap();
        read_settings(&vault).unwrap();
    }
}

#[cfg(test)]
mod history_tests {
    //! Note history (#47).
    use super::*;
    use std::sync::atomic::{AtomicUsize, Ordering};

    static N: AtomicUsize = AtomicUsize::new(0);

    fn vault() -> PathBuf {
        let v = std::env::temp_dir().join(format!(
            "fmn-history-{}-{}",
            std::process::id(),
            N.fetch_add(1, Ordering::SeqCst)
        ));
        let _ = fs::remove_dir_all(&v);
        fs::create_dir_all(v.join(META_DIR)).unwrap();
        v
    }

    #[test]
    fn rapid_autosaves_keep_one_snapshot_per_interval() {
        let v = vault();
        for i in 0..30 {
            write_note(&v, "n.md", &format!("version {i}")).unwrap();
        }
        let h = list_note_history(&v, "n.md").unwrap();
        assert_eq!(h.len(), 1, "got {} snapshots", h.len());
        assert_eq!(
            read_note_history(&v, "n.md", &h[0].id).unwrap(),
            "version 0"
        );
    }

    #[test]
    fn similar_paths_have_separate_histories() {
        let v = vault();
        fs::create_dir_all(v.join("a")).unwrap();
        write_note(&v, "a/b.md", "nested 1").unwrap();
        write_note(&v, "a/b.md", "nested 2").unwrap();
        write_note(&v, "a_b.md", "flat 1").unwrap();
        write_note(&v, "a_b.md", "flat 2").unwrap();
        let nested = list_note_history(&v, "a/b.md").unwrap();
        let flat = list_note_history(&v, "a_b.md").unwrap();
        assert_eq!(nested.len(), 1);
        assert_eq!(flat.len(), 1);
        assert_eq!(
            read_note_history(&v, "a/b.md", &nested[0].id).unwrap(),
            "nested 1"
        );
        assert_eq!(
            read_note_history(&v, "a_b.md", &flat[0].id).unwrap(),
            "flat 1"
        );
    }

    #[test]
    fn rename_keeps_history() {
        let v = vault();
        write_note(&v, "old.md", "one").unwrap();
        write_note(&v, "old.md", "two").unwrap();
        rename_note(&v, "old.md", "new.md").unwrap();
        let h = list_note_history(&v, "new.md").unwrap();
        assert_eq!(h.len(), 1, "history should follow the rename");
        assert_eq!(read_note_history(&v, "new.md", &h[0].id).unwrap(), "one");
    }

    #[test]
    fn restore_always_snapshots_current_text() {
        let v = vault();
        write_note(&v, "n.md", "one").unwrap();
        write_note(&v, "n.md", "two").unwrap(); // snapshot "one"
        let first = list_note_history(&v, "n.md").unwrap()[0].id.clone();
        std::thread::sleep(std::time::Duration::from_millis(5));
        restore_note_history(&v, "n.md", &first).unwrap();
        assert_eq!(fs::read_to_string(v.join("n.md")).unwrap(), "one");
        let bodies: Vec<String> = list_note_history(&v, "n.md")
            .unwrap()
            .iter()
            .map(|e| read_note_history(&v, "n.md", &e.id).unwrap())
            .collect();
        assert!(
            bodies.contains(&"two".to_string()),
            "restore must be undoable: {bodies:?}"
        );
    }

    #[test]
    fn legacy_history_folder_is_migrated() {
        let v = vault();
        let legacy = v.join(META_DIR).join("history").join("notes_x.md");
        fs::create_dir_all(&legacy).unwrap();
        fs::write(legacy.join("100-000.md"), "old snapshot").unwrap();
        let h = list_note_history(&v, "notes/x.md").unwrap();
        assert_eq!(h.len(), 1);
        assert_eq!(
            read_note_history(&v, "notes/x.md", &h[0].id).unwrap(),
            "old snapshot"
        );
    }
}

#[cfg(test)]
mod patch_settings_tests {
    use super::*;

    #[test]
    fn concurrent_patches_to_different_keys_all_survive() {
        let vault = std::env::temp_dir().join(format!("fmn-patch-{}", std::process::id()));
        let _ = fs::remove_dir_all(&vault);
        fs::create_dir_all(vault.join(META_DIR)).unwrap();
        let handles: Vec<_> = (0..16)
            .map(|i| {
                let v = vault.clone();
                std::thread::spawn(move || {
                    let patch = if i % 2 == 0 {
                        serde_json::json!({ "autoSyncOnSave": true })
                    } else {
                        serde_json::json!({ "pinnedNotes": [format!("n{i}.md")] })
                    };
                    patch_settings(&v, &patch).unwrap();
                })
            })
            .collect();
        for h in handles {
            h.join().unwrap();
        }
        let s = serde_json::to_value(read_settings(&vault).unwrap()).unwrap();
        assert_eq!(s["autoSyncOnSave"], serde_json::json!(true));
        assert_eq!(s["pinnedNotes"].as_array().map(|a| a.len()), Some(1));
    }

    #[test]
    fn patch_rejects_unknown_shapes_without_writing() {
        let vault = std::env::temp_dir().join(format!("fmn-patch-bad-{}", std::process::id()));
        let _ = fs::remove_dir_all(&vault);
        fs::create_dir_all(vault.join(META_DIR)).unwrap();
        assert!(patch_settings(&vault, &serde_json::json!(["not", "an", "object"])).is_err());
        assert!(patch_settings(&vault, &serde_json::json!({ "pinnedNotes": 42 })).is_err());
        assert!(!settings_path(&vault).exists());
    }
}

#[cfg(test)]
mod backup_tests {
    //! Vault backups (#50).
    use super::*;
    use std::io::Read;
    use std::sync::atomic::{AtomicUsize, Ordering};

    static N: AtomicUsize = AtomicUsize::new(0);

    fn vault() -> PathBuf {
        let v = std::env::temp_dir().join(format!(
            "fmn-backup-{}-{}",
            std::process::id(),
            N.fetch_add(1, Ordering::SeqCst)
        ));
        let _ = fs::remove_dir_all(&v);
        fs::create_dir_all(v.join(META_DIR).join("boards")).unwrap();
        fs::create_dir_all(v.join(".git")).unwrap();
        fs::write(v.join("note.md"), "hello").unwrap();
        fs::write(v.join(META_DIR).join("srs.json"), "{}").unwrap();
        fs::write(v.join(".git").join("HEAD"), "ref").unwrap();
        v
    }

    fn names(zip_path: &Path) -> Vec<String> {
        let mut a = zip::ZipArchive::new(fs::File::open(zip_path).unwrap()).unwrap();
        let mut out: Vec<String> = (0..a.len())
            .map(|i| {
                let mut f = a.by_index(i).unwrap();
                let mut s = String::new();
                let _ = f.read_to_string(&mut s);
                f.name().to_string()
            })
            .collect();
        out.sort();
        out
    }

    #[test]
    fn backup_includes_app_meta_but_not_git() {
        let v = vault();
        let dest = std::env::temp_dir().join(format!("fmn-b-out-{}-1.zip", std::process::id()));
        backup_vault_zip(&v, &dest).unwrap();
        let n = names(&dest);
        assert!(n.contains(&"note.md".to_string()), "{n:?}");
        assert!(n.contains(&format!("{META_DIR}/srs.json")), "{n:?}");
        assert!(!n.iter().any(|x| x.starts_with(".git/")), "{n:?}");
    }

    #[test]
    fn plain_export_still_excludes_app_meta() {
        let v = vault();
        let dest = std::env::temp_dir().join(format!("fmn-b-out-{}-2.zip", std::process::id()));
        export_vault_zip(&v, &dest).unwrap();
        assert!(!names(&dest).iter().any(|x| x.starts_with(META_DIR)));
    }

    #[test]
    fn backup_folder_inside_vault_is_not_included() {
        let v = vault();
        let backups = v.join("Backups");
        fs::create_dir_all(&backups).unwrap();
        fs::write(backups.join("vault-old.zip"), "old zip").unwrap();
        let dest = backups.join("vault-new.zip");
        backup_vault_zip(&v, &dest).unwrap();
        let n = names(&dest);
        assert!(!n.iter().any(|x| x.starts_with("Backups/")), "{n:?}");
    }

    #[cfg(unix)]
    #[test]
    fn symlink_loops_are_not_followed() {
        let v = vault();
        std::os::unix::fs::symlink(&v, v.join("loop")).unwrap();
        let dest = std::env::temp_dir().join(format!("fmn-b-out-{}-3.zip", std::process::id()));
        backup_vault_zip(&v, &dest).unwrap();
        assert!(!names(&dest).iter().any(|x| x.starts_with("loop/")));
    }

    #[cfg(unix)]
    #[test]
    fn failed_backup_leaves_no_zip_or_partial() {
        use std::os::unix::fs::PermissionsExt;
        let v = vault();
        let secret = v.join("locked.md");
        fs::write(&secret, "x").unwrap();
        fs::set_permissions(&secret, fs::Permissions::from_mode(0o000)).unwrap();
        let out_dir = std::env::temp_dir().join(format!("fmn-b-fail-{}", std::process::id()));
        let _ = fs::remove_dir_all(&out_dir);
        fs::create_dir_all(&out_dir).unwrap();
        let res = backup_vault_zip(&v, &out_dir.join("vault-x.zip"));
        fs::set_permissions(&secret, fs::Permissions::from_mode(0o600)).unwrap();
        assert!(res.is_err());
        assert_eq!(
            fs::read_dir(&out_dir).unwrap().count(),
            0,
            "no zip, no partial"
        );
    }
}

#[cfg(test)]
mod rename_tests {
    //! Case-only rename (#52).
    use super::*;

    fn vault(name: &str) -> PathBuf {
        let v = std::env::temp_dir().join(format!("fmn-rename-{}-{name}", std::process::id()));
        let _ = fs::remove_dir_all(&v);
        fs::create_dir_all(v.join(META_DIR)).unwrap();
        v
    }

    fn listed(v: &Path) -> Vec<String> {
        let mut n: Vec<String> = fs::read_dir(v)
            .unwrap()
            .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
            .filter(|n| n.ends_with(".md"))
            .collect();
        n.sort();
        n
    }

    #[test]
    fn case_only_rename_works() {
        let v = vault("case");
        fs::write(v.join("note.md"), "body").unwrap();
        let entry = rename_note(&v, "note.md", "Note.md").expect("case-only rename");
        assert_eq!(entry.path, "Note.md");
        assert_eq!(listed(&v), vec!["Note.md".to_string()]);
        assert_eq!(fs::read_to_string(v.join("Note.md")).unwrap(), "body");
    }

    #[test]
    fn renaming_onto_a_different_existing_note_is_refused() {
        let v = vault("clash");
        fs::write(v.join("a.md"), "a").unwrap();
        fs::write(v.join("b.md"), "b").unwrap();
        assert!(rename_note(&v, "a.md", "b.md").is_err());
        assert_eq!(fs::read_to_string(v.join("b.md")).unwrap(), "b");
    }
}

#[cfg(test)]
mod path_safety_tests {
    //! Vault path safety (#53).
    use super::*;

    fn vault(name: &str) -> PathBuf {
        let v = std::env::temp_dir().join(format!("fmn-paths-{}-{name}", std::process::id()));
        let _ = fs::remove_dir_all(&v);
        fs::create_dir_all(v.join(".git").join("hooks")).unwrap();
        fs::create_dir_all(v.join(META_DIR)).unwrap();
        v
    }

    #[test]
    fn parent_dir_and_absolute_paths_are_rejected() {
        let v = vault("parent");
        assert!(write_note(&v, "../escape.md", "x").is_err());
        assert!(write_note(&v, "/tmp/abs.md", "x").is_err());
    }

    #[cfg(unix)]
    #[test]
    fn symlinked_parent_outside_the_vault_is_rejected_even_if_missing_below() {
        let v = vault("symlink");
        let outside = std::env::temp_dir().join(format!("fmn-outside-{}", std::process::id()));
        let _ = fs::remove_dir_all(&outside);
        fs::create_dir_all(&outside).unwrap();
        std::os::unix::fs::symlink(&outside, v.join("link")).unwrap();
        assert!(write_note(&v, "link/sub/new.md", "x").is_err());
        assert!(
            !outside.join("sub").exists(),
            "nothing created outside the vault"
        );
    }

    #[test]
    fn notes_cannot_be_written_into_git_or_app_meta() {
        let v = vault("meta");
        assert!(write_note(&v, ".git/hooks/pre-commit.md", "x").is_err());
        assert!(write_note(&v, ".git/hooks/pre-commit", "#!/bin/sh").is_err());
        assert!(write_note(&v, ".forgetmenote/settings.md", "x").is_err());
        assert!(create_note(&v, ".git/x", None, None).is_err());
        assert!(!v.join(".git/hooks/pre-commit").exists());
    }

    #[test]
    fn notes_must_be_markdown() {
        let v = vault("ext");
        assert!(write_note(&v, "script.sh", "x").is_err());
        write_note(&v, "ok.md", "fine").unwrap();
        write_note(&v, "Folder/Nested.MD", "fine").unwrap();
        assert_eq!(fs::read_to_string(v.join("ok.md")).unwrap(), "fine");
    }
}

#[cfg(test)]
mod trash_tests {
    //! Trash round trip (#55).
    use super::*;

    #[test]
    fn trash_restore_and_purge() {
        let v = std::env::temp_dir().join(format!("fmn-trash-{}", std::process::id()));
        let _ = fs::remove_dir_all(&v);
        fs::create_dir_all(v.join(META_DIR)).unwrap();
        fs::create_dir_all(v.join("Projects")).unwrap();
        fs::write(v.join("Projects/plan.md"), "keep me").unwrap();

        trash_path(&v, "Projects/plan.md").unwrap();
        assert!(
            !v.join("Projects/plan.md").exists(),
            "moved out of the vault tree"
        );
        let items = list_trash(&v).unwrap();
        assert_eq!(items.len(), 1);

        let restored = restore_note(&v, &items[0].id).unwrap();
        assert_eq!(restored.path, "Projects/plan.md");
        assert_eq!(
            fs::read_to_string(v.join("Projects/plan.md")).unwrap(),
            "keep me"
        );
        assert!(list_trash(&v).unwrap().is_empty());

        trash_path(&v, "Projects/plan.md").unwrap();
        let id = list_trash(&v).unwrap()[0].id.clone();
        purge_trash_note(&v, &id).unwrap();
        assert!(list_trash(&v).unwrap().is_empty());
        assert!(!v.join("Projects/plan.md").exists());
    }
}
