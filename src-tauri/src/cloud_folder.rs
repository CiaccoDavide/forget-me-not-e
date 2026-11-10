//! Cloud-folder mode (#31, phase 1): the vault lives in iCloud Drive,
//! Dropbox, Syncthing, OneDrive or Google Drive, and the OS client moves the
//! files. We detect the provider, surface the conflict copies those clients
//! create (never merging silently, as ADR-0004 requires) and fetch iCloud
//! placeholders that haven't been downloaded.

use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;
use std::fs;
use std::path::{Path, PathBuf};

use crate::state::AppState;
use crate::vault::{self, META_DIR};
use tauri::State;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Provider {
    Icloud,
    Dropbox,
    Syncthing,
    Onedrive,
    GoogleDrive,
}

/// Which sync client owns the folder, from the path and marker files.
pub fn detect_provider(vault: &Path) -> Option<Provider> {
    let s = vault.to_string_lossy().replace('\\', "/");
    if s.contains("/Library/Mobile Documents/") {
        return Some(Provider::Icloud);
    }
    for dir in vault.ancestors() {
        let name = dir
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_default();
        if dir.join(".stfolder").exists() {
            return Some(Provider::Syncthing);
        }
        if dir.join(".dropbox").exists() || name == "Dropbox" || name.starts_with("Dropbox-") {
            return Some(Provider::Dropbox);
        }
        if name.starts_with("OneDrive") {
            return Some(Provider::Onedrive);
        }
        if name.starts_with("GoogleDrive-") || name == "Google Drive" || name == "My Drive" {
            return Some(Provider::GoogleDrive);
        }
    }
    None
}

/// If `name` is a conflict copy, the file name it is a copy of.
///
/// - Dropbox: `Note (Ann's conflicted copy 2026-01-02).md`
/// - Syncthing: `Note.sync-conflict-20260102-101500-ABCDEF7.md`
/// - iCloud (only with `icloud`): `Note 2.md`; the caller checks the original exists.
pub fn conflict_original(name: &str, icloud: bool) -> Option<String> {
    let (stem, ext) = split_ext(name);
    if let Some(open) = stem.rfind(" (") {
        let inner = &stem[open + 2..];
        if inner.ends_with(')') && inner.contains("conflicted copy") {
            return Some(format!("{}{ext}", &stem[..open]));
        }
    }
    if let Some(i) = stem.find(".sync-conflict-") {
        let tail = &stem[i + ".sync-conflict-".len()..];
        let parts: Vec<&str> = tail.split('-').collect();
        if parts.len() >= 3
            && parts[0].len() == 8
            && parts[1].len() == 6
            && parts[..2]
                .iter()
                .all(|p| p.chars().all(|c| c.is_ascii_digit()))
        {
            return Some(format!("{}{ext}", &stem[..i]));
        }
    }
    if icloud {
        if let Some(sp) = stem.rfind(' ') {
            let n = &stem[sp + 1..];
            if !n.is_empty()
                && n.chars().all(|c| c.is_ascii_digit())
                && n.parse::<u32>().is_ok_and(|v| v >= 2)
                && sp > 0
            {
                return Some(format!("{}{ext}", &stem[..sp]));
            }
        }
    }
    None
}

fn split_ext(name: &str) -> (&str, &str) {
    // Safe: rfind('.') is always a char boundary (ASCII).
    match name.rfind('.') {
        Some(i) if i > 0 => (&name[..i], &name[i..]),
        _ => (name, ""),
    }
}

/// `.Note.md.icloud` → `Note.md` (an iCloud file not downloaded yet).
pub fn placeholder_target(name: &str) -> Option<String> {
    let inner = name.strip_prefix('.')?.strip_suffix(".icloud")?;
    (!inner.is_empty()).then(|| inner.to_string())
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CloudConflict {
    /// Vault-relative path of the conflict copy.
    pub copy: String,
    /// Vault-relative path of the file it conflicts with.
    pub original: String,
    pub original_exists: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CloudStatus {
    pub provider: Option<Provider>,
    /// `.git/` inside a cloud folder: clients can corrupt it mid-sync.
    pub git_inside: bool,
    pub conflicts: Vec<CloudConflict>,
    /// Vault-relative paths of files iCloud hasn't downloaded yet.
    pub placeholders: Vec<String>,
}

const IGNORE_FILE: &str = "cloud-conflicts-kept.json";

fn kept_path(vault: &Path) -> PathBuf {
    vault.join(META_DIR).join(IGNORE_FILE)
}

fn read_kept(vault: &Path) -> BTreeSet<String> {
    fs::read_to_string(kept_path(vault))
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

fn rel(vault: &Path, p: &Path) -> String {
    p.strip_prefix(vault)
        .unwrap_or(p)
        .to_string_lossy()
        .replace('\\', "/")
}

fn walk(vault: &Path, dir: &Path, icloud: bool, kept: &BTreeSet<String>, out: &mut CloudStatus) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        let Ok(ft) = entry.file_type() else { continue };
        if ft.is_dir() {
            if !name.starts_with('.') {
                walk(vault, &path, icloud, kept, out);
            }
            continue;
        }
        if !ft.is_file() {
            continue;
        }
        if let Some(target) = placeholder_target(&name) {
            out.placeholders.push(rel(vault, &dir.join(target)));
            continue;
        }
        if name.starts_with('.') {
            continue;
        }
        let Some(orig_name) = conflict_original(&name, icloud) else {
            continue;
        };
        let original = dir.join(&orig_name);
        let original_exists = original.is_file();
        // `Note 2.md` is only a conflict when `Note.md` sits next to it.
        let distinctive = conflict_original(&name, false).is_some();
        if !distinctive && !original_exists {
            continue;
        }
        let copy = rel(vault, &path);
        if kept.contains(&copy) {
            continue;
        }
        out.conflicts.push(CloudConflict {
            copy,
            original: rel(vault, &original),
            original_exists,
        });
    }
}

pub fn scan(vault: &Path) -> CloudStatus {
    let provider = detect_provider(vault);
    let mut out = CloudStatus {
        provider,
        git_inside: provider.is_some() && vault.join(".git").exists(),
        conflicts: Vec::new(),
        placeholders: Vec::new(),
    };
    if provider.is_some() {
        let kept = read_kept(vault);
        walk(
            vault,
            vault,
            provider == Some(Provider::Icloud),
            &kept,
            &mut out,
        );
        out.conflicts.sort_by(|a, b| a.copy.cmp(&b.copy));
        out.placeholders.sort();
    }
    out
}

#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Resolution {
    /// Keep the original; the copy goes to the app's Trash.
    #[serde(rename = "keepOriginal")]
    Original,
    /// The copy replaces the original; the original goes to the app's Trash.
    #[serde(rename = "keepCopy")]
    Copy,
    /// Keep both files as they are and stop listing this copy.
    #[serde(rename = "keepBoth")]
    Both,
}

pub fn resolve(vault: &Path, copy: &str, original: &str, how: Resolution) -> Result<(), String> {
    let copy_abs = vault::ensure_inside_vault(vault, copy).map_err(|e| e.to_string())?;
    let orig_abs = vault::ensure_inside_vault(vault, original).map_err(|e| e.to_string())?;
    if !copy_abs.is_file() {
        return Err(format!("File not found: {copy}"));
    }
    match how {
        Resolution::Original => vault::trash_path(vault, copy).map_err(|e| e.to_string()),
        Resolution::Copy => {
            if orig_abs.exists() {
                vault::trash_path(vault, original).map_err(|e| e.to_string())?;
            }
            fs::rename(&copy_abs, &orig_abs).map_err(|e| e.to_string())
        }
        Resolution::Both => {
            let mut kept = read_kept(vault);
            kept.insert(copy.to_string());
            let raw = serde_json::to_string_pretty(&kept).map_err(|e| e.to_string())?;
            fs::create_dir_all(vault.join(META_DIR)).map_err(|e| e.to_string())?;
            crate::atomic::write_atomic(kept_path(vault), raw).map_err(|e| e.to_string())
        }
    }
}

/// Ask iCloud to download placeholders (`brctl download`, macOS only).
pub fn download(vault: &Path, paths: &[String]) -> Result<usize, String> {
    if !cfg!(target_os = "macos") {
        return Err("Downloading iCloud files is only available on macOS.".into());
    }
    let mut started = 0;
    for p in paths {
        let abs = vault::ensure_inside_vault(vault, p).map_err(|e| e.to_string())?;
        let mut cmd = std::process::Command::new("brctl");
        cmd.arg("download").arg(&abs);
        let out =
            crate::proc::output_with_timeout(&mut cmd, None, std::time::Duration::from_secs(30))?;
        if out.status.success() {
            started += 1;
        }
    }
    Ok(started)
}

fn vault_of(state: &State<'_, AppState>) -> Result<PathBuf, String> {
    state
        .vault_path
        .lock()
        .clone()
        .ok_or_else(|| "No vault open".to_string())
}

#[tauri::command(async)]
pub fn cloud_status(state: State<'_, AppState>) -> Result<CloudStatus, String> {
    Ok(scan(&vault_of(&state)?))
}

#[tauri::command(async)]
pub fn cloud_resolve_conflict(
    copy: String,
    original: String,
    resolution: Resolution,
    state: State<'_, AppState>,
) -> Result<CloudStatus, String> {
    let vault = vault_of(&state)?;
    resolve(&vault, &copy, &original, resolution)?;
    Ok(scan(&vault))
}

#[tauri::command(async)]
pub fn cloud_download(paths: Vec<String>, state: State<'_, AppState>) -> Result<usize, String> {
    download(&vault_of(&state)?, &paths)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recognizes_conflict_copy_names() {
        let c = |n: &str, ic: bool| conflict_original(n, ic);
        assert_eq!(
            c("Note (Ann's conflicted copy 2026-01-02).md", false).as_deref(),
            Some("Note.md")
        );
        assert_eq!(
            c("Plan (conflicted copy 2026-01-02 1).md", false).as_deref(),
            Some("Plan.md")
        );
        assert_eq!(
            c("Note.sync-conflict-20260102-101500-ABCDEF7.md", false).as_deref(),
            Some("Note.md")
        );
        assert_eq!(c("Note 2.md", true).as_deref(), Some("Note.md"));
        assert_eq!(c("Note 2.md", false), None, "iCloud pattern only in iCloud");
        assert_eq!(c("Note 1.md", true), None);
        assert_eq!(c("Meeting (draft).md", false), None);
        assert_eq!(c("Note.md", true), None);
        assert_eq!(c("2.md", true), None);
    }

    #[test]
    fn recognizes_icloud_placeholders() {
        assert_eq!(
            placeholder_target(".Note.md.icloud").as_deref(),
            Some("Note.md")
        );
        assert_eq!(placeholder_target(".DS_Store"), None);
        assert_eq!(placeholder_target("Note.md"), None);
    }

    fn tmp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("fmn-cloud-{}-{name}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn scans_resolves_and_keeps_both() {
        let root = tmp("scan");
        fs::write(root.join(".stfolder"), "").unwrap();
        let v = root.join("vault");
        fs::create_dir_all(v.join("sub")).unwrap();
        vault::init_vault_structure(&v).unwrap();
        fs::write(v.join("a.md"), "mine").unwrap();
        fs::write(
            v.join("a.sync-conflict-20260102-101500-ABCDEF7.md"),
            "theirs",
        )
        .unwrap();
        fs::write(v.join("sub/b.md"), "b").unwrap();
        fs::write(v.join("sub/b (Ann's conflicted copy 2026-01-02).md"), "b2").unwrap();
        fs::write(v.join("Week 2.md"), "not a conflict outside iCloud").unwrap();

        let s = scan(&v);
        assert_eq!(s.provider, Some(Provider::Syncthing));
        assert_eq!(s.conflicts.len(), 2, "{:?}", s.conflicts);

        // The copy wins: original goes to Trash, copy takes its name.
        resolve(
            &v,
            "a.sync-conflict-20260102-101500-ABCDEF7.md",
            "a.md",
            Resolution::Copy,
        )
        .unwrap();
        assert_eq!(fs::read_to_string(v.join("a.md")).unwrap(), "theirs");
        // Keep both: files stay, the copy is no longer listed.
        resolve(
            &v,
            "sub/b (Ann's conflicted copy 2026-01-02).md",
            "sub/b.md",
            Resolution::Both,
        )
        .unwrap();
        assert!(v
            .join("sub/b (Ann's conflicted copy 2026-01-02).md")
            .exists());
        assert!(scan(&v).conflicts.is_empty());
        // Paths must stay inside the vault.
        assert!(resolve(&v, "../x.md", "a.md", Resolution::Original).is_err());
    }

    #[test]
    fn no_provider_means_nothing_to_scan() {
        let v = tmp("plain");
        fs::write(v.join("a (conflicted copy 2026-01-01).md"), "").unwrap();
        let s = scan(&v);
        // A plain temp dir may still sit under a synced home; only assert shape.
        if s.provider.is_none() {
            assert!(s.conflicts.is_empty() && !s.git_inside);
        }
    }
}
