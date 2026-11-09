//! Crash-safe file writes and corrupt-JSON recovery (#43).
//!
//! [`write_atomic`] writes to a temp file in the same directory, fsyncs it and
//! renames it over the target, so a crash leaves either the old or the new
//! file — never a truncated one. [`read_json_or_recover`] moves an unreadable
//! JSON file aside, records a notice for the UI, and returns defaults.

use parking_lot::Mutex;
use serde::de::DeserializeOwned;
use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

static TMP_SEQ: AtomicU64 = AtomicU64::new(0);
static RECOVERY_NOTICES: Mutex<Vec<String>> = Mutex::new(Vec::new());

fn temp_path_for(path: &Path) -> io::Result<PathBuf> {
    let name = path
        .file_name()
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidInput, "path has no file name"))?;
    let tmp = format!(
        ".{}.tmp-{}-{}",
        name.to_string_lossy(),
        std::process::id(),
        TMP_SEQ.fetch_add(1, Ordering::Relaxed)
    );
    Ok(path.with_file_name(tmp))
}

/// Replace `path` with `contents` atomically (temp file + fsync + rename).
pub fn write_atomic(path: impl AsRef<Path>, contents: impl AsRef<[u8]>) -> io::Result<()> {
    write_atomic_mode(path.as_ref(), contents.as_ref(), None)
}

/// Like [`write_atomic`], but readable by the owner only (0600 on Unix), for
/// secrets such as the GitHub token (#54).
pub fn write_atomic_private(path: impl AsRef<Path>, contents: impl AsRef<[u8]>) -> io::Result<()> {
    write_atomic_mode(path.as_ref(), contents.as_ref(), Some(0o600))
}

/// Tighten an existing secret file to owner-only (no-op elsewhere).
pub fn restrict_to_owner(path: &Path) -> io::Result<()> {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(path, fs::Permissions::from_mode(0o600))?;
    }
    #[cfg(not(unix))]
    let _ = path;
    Ok(())
}

fn write_atomic_mode(path: &Path, contents: &[u8], mode: Option<u32>) -> io::Result<()> {
    let tmp = temp_path_for(path)?;
    let result = (|| {
        let mut opts = fs::OpenOptions::new();
        opts.write(true).create_new(true);
        #[cfg(unix)]
        if let Some(m) = mode {
            use std::os::unix::fs::OpenOptionsExt;
            opts.mode(m);
        }
        #[cfg(not(unix))]
        let _ = mode;
        let mut file = opts.open(&tmp)?;
        file.write_all(contents)?;
        file.sync_all()?;
        drop(file);
        fs::rename(&tmp, path)?;
        // Persist the rename itself (best effort; not supported everywhere).
        #[cfg(unix)]
        if let Some(dir) = path.parent() {
            if let Ok(d) = fs::File::open(if dir.as_os_str().is_empty() {
                Path::new(".")
            } else {
                dir
            }) {
                let _ = d.sync_all();
            }
        }
        Ok(())
    })();
    if result.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    result
}

/// Read JSON from `path`; a missing file gives `T::default()`. A file that
/// can't be parsed is renamed to `<name>.corrupt-<unix secs>`, a notice is
/// recorded for [`take_recovery_notices`], and defaults are returned.
pub fn read_json_or_recover<T: DeserializeOwned + Default>(path: &Path) -> io::Result<T> {
    let raw = match fs::read_to_string(path) {
        Ok(raw) => raw,
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(T::default()),
        Err(e) => return Err(e),
    };
    match serde_json::from_str(&raw) {
        Ok(v) => Ok(v),
        Err(err) => {
            let secs = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_secs())
                .unwrap_or(0);
            let name = path
                .file_name()
                .map(|n| n.to_string_lossy().into_owned())
                .unwrap_or_default();
            let backup = path.with_file_name(format!("{name}.corrupt-{secs}"));
            let kept = fs::rename(path, &backup).is_ok();
            let shown = if kept {
                backup.display().to_string()
            } else {
                path.display().to_string()
            };
            eprintln!("recovered unreadable {}: {err}", path.display());
            RECOVERY_NOTICES.lock().push(shown);
            Ok(T::default())
        }
    }
}

/// Files recovered since the last call (drained).
pub fn take_recovery_notices() -> Vec<String> {
    std::mem::take(&mut *RECOVERY_NOTICES.lock())
}

/// UI: list (and clear) files that were unreadable and reset to defaults.
#[tauri::command]
pub fn recovered_files() -> Vec<String> {
    take_recovery_notices()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp_dir(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!(
            "fmn-atomic-{}-{}-{name}",
            std::process::id(),
            TMP_SEQ.fetch_add(1, Ordering::Relaxed)
        ));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    fn entries(dir: &Path) -> Vec<String> {
        let mut v: Vec<String> = fs::read_dir(dir)
            .unwrap()
            .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
            .collect();
        v.sort();
        v
    }

    #[test]
    fn write_atomic_replaces_and_leaves_no_temp_files() {
        let d = tmp_dir("replace");
        let p = d.join("note.md");
        write_atomic(&p, "one").unwrap();
        write_atomic(&p, "two").unwrap();
        assert_eq!(fs::read_to_string(&p).unwrap(), "two");
        assert_eq!(entries(&d), vec!["note.md".to_string()]);
    }

    #[cfg(unix)]
    #[test]
    fn failed_write_keeps_the_old_file_intact() {
        use std::os::unix::fs::PermissionsExt;
        let d = tmp_dir("fail");
        let p = d.join("settings.json");
        fs::write(&p, "{\"ok\":true}").unwrap();
        fs::set_permissions(&d, fs::Permissions::from_mode(0o500)).unwrap();
        let res = write_atomic(&p, "partial garbage");
        fs::set_permissions(&d, fs::Permissions::from_mode(0o700)).unwrap();
        assert!(res.is_err(), "write into read-only dir must fail");
        assert_eq!(fs::read_to_string(&p).unwrap(), "{\"ok\":true}");
        assert_eq!(entries(&d), vec!["settings.json".to_string()]);
    }

    #[derive(serde::Deserialize, Default, Debug, PartialEq)]
    struct Prefs {
        theme: Option<String>,
    }

    #[test]
    fn corrupt_json_is_moved_aside_and_defaults_returned() {
        let d = tmp_dir("corrupt");
        let p = d.join("config.json");
        fs::write(&p, "{\"theme\": \"dark\"").unwrap(); // truncated
        let got: Prefs = read_json_or_recover(&p).unwrap();
        assert_eq!(got, Prefs::default());
        assert!(!p.exists(), "corrupt file moved away");
        let names = entries(&d);
        assert!(
            names.iter().any(|n| n.starts_with("config.json.corrupt-")),
            "{names:?}"
        );
        let notices = take_recovery_notices();
        assert!(
            notices.iter().any(|n| n.contains("config.json.corrupt-")),
            "{notices:?}"
        );
    }

    #[cfg(unix)]
    #[test]
    fn private_writes_are_owner_only() {
        use std::os::unix::fs::PermissionsExt;
        let d = tmp_dir("private");
        let p = d.join("github-auth.json");
        fs::write(&p, "old").unwrap();
        fs::set_permissions(&p, fs::Permissions::from_mode(0o644)).unwrap();
        write_atomic_private(&p, "{\"token\":\"x\"}").unwrap();
        let mode = fs::metadata(&p).unwrap().permissions().mode() & 0o777;
        assert_eq!(mode, 0o600, "mode {mode:o}");
    }

    #[test]
    fn missing_json_gives_defaults_without_notice() {
        let d = tmp_dir("missing");
        let got: Prefs = read_json_or_recover(&d.join("nope.json")).unwrap();
        assert_eq!(got, Prefs::default());
    }
}
