//! Crash logging and panic survival (#91).
//!
//! Release builds use `panic = "unwind"` so a panic in a long-running command
//! can be caught and returned as an error instead of aborting the process.
//! Every panic (caught or not) still writes a local crash log under
//! `~/.forgetmenote-app/logs/` and leaves a pending notice for the next launch.

use crate::github::app_data_dir;
use serde::{Deserialize, Serialize};
use std::backtrace::Backtrace;
use std::fs;
use std::io::Write;
use std::panic::{self, AssertUnwindSafe, UnwindSafe};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

const KEEP_LOGS: usize = 10;
const PENDING_NAME: &str = "pending.json";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CrashReport {
    pub path: String,
    pub summary: String,
    pub at: String,
}

fn logs_dir() -> Result<PathBuf, String> {
    let dir = app_data_dir()?.join("logs");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

fn pending_path() -> Result<PathBuf, String> {
    Ok(logs_dir()?.join(PENDING_NAME))
}

fn stamp() -> String {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    format!("{secs}")
}

fn panic_summary(info: &panic::PanicHookInfo<'_>) -> String {
    if let Some(s) = info.payload().downcast_ref::<&str>() {
        (*s).to_string()
    } else if let Some(s) = info.payload().downcast_ref::<String>() {
        s.clone()
    } else {
        "unknown panic".into()
    }
}

fn payload_summary(payload: &Box<dyn std::any::Any + Send>) -> String {
    if let Some(s) = payload.downcast_ref::<&str>() {
        (*s).to_string()
    } else if let Some(s) = payload.downcast_ref::<String>() {
        s.clone()
    } else {
        "unknown panic".into()
    }
}

/// Write a crash log and mark it pending for the next-launch UI.
pub fn record_panic(summary: &str, location: Option<String>) -> Result<PathBuf, String> {
    let dir = logs_dir()?;
    let path = dir.join(format!("crash-{}.log", stamp()));
    let thread = std::thread::current()
        .name()
        .unwrap_or("unnamed")
        .to_string();
    let bt = Backtrace::force_capture();
    let body = format!(
        "Forget me not(e) crash log\n\
         version: {}\n\
         time: {}\n\
         thread: {thread}\n\
         location: {}\n\
         message: {summary}\n\n\
         backtrace:\n{bt}\n",
        env!("CARGO_PKG_VERSION"),
        chrono::Utc::now().to_rfc3339(),
        location.unwrap_or_else(|| "unknown".into()),
    );
    {
        let mut f = fs::File::create(&path).map_err(|e| e.to_string())?;
        f.write_all(body.as_bytes()).map_err(|e| e.to_string())?;
        let _ = f.sync_all();
    }
    let report = CrashReport {
        path: path.to_string_lossy().into_owned(),
        summary: summary.to_string(),
        at: chrono::Utc::now().to_rfc3339(),
    };
    let pending = serde_json::to_string_pretty(&report).map_err(|e| e.to_string())?;
    crate::atomic::write_atomic(pending_path()?, pending).map_err(|e| e.to_string())?;
    prune_logs(&dir);
    Ok(path)
}

fn prune_logs(dir: &Path) {
    let mut logs: Vec<PathBuf> = match fs::read_dir(dir) {
        Ok(rd) => rd
            .filter_map(|e| e.ok())
            .map(|e| e.path())
            .filter(|p| {
                p.file_name()
                    .and_then(|n| n.to_str())
                    .is_some_and(|n| n.starts_with("crash-") && n.ends_with(".log"))
            })
            .collect(),
        Err(_) => return,
    };
    logs.sort();
    let excess = logs.len().saturating_sub(KEEP_LOGS);
    for old in logs.into_iter().take(excess) {
        let _ = fs::remove_file(old);
    }
}

/// Install once at process start. Always logs; previous hook still runs.
pub fn install_panic_hook() {
    let previous = panic::take_hook();
    panic::set_hook(Box::new(move |info| {
        let summary = panic_summary(info);
        let location = info
            .location()
            .map(|l| format!("{}:{}:{}", l.file(), l.line(), l.column()));
        let _ = record_panic(&summary, location);
        previous(info);
    }));
}

/// Run `f`; on panic, return `Err("internal error: …")` (log already written by the hook).
pub fn catch_panic<T>(f: impl FnOnce() -> Result<T, String> + UnwindSafe) -> Result<T, String> {
    match panic::catch_unwind(AssertUnwindSafe(f)) {
        Ok(r) => r,
        Err(payload) => {
            let summary = payload_summary(&payload);
            Err(format!("internal error: {summary}"))
        }
    }
}

/// Drain the pending next-launch crash notice (if any).
#[tauri::command]
pub fn take_pending_crash() -> Option<CrashReport> {
    let path = pending_path().ok()?;
    let raw = fs::read_to_string(&path).ok()?;
    let _ = fs::remove_file(&path);
    serde_json::from_str(&raw).ok()
}

/// Read a crash log under the app logs dir (path must stay inside that dir).
#[tauri::command]
pub fn read_crash_log(path: String) -> Result<String, String> {
    let dir = logs_dir()?;
    let p = PathBuf::from(&path);
    let canon = p.canonicalize().map_err(|e| e.to_string())?;
    let dir_canon = dir.canonicalize().map_err(|e| e.to_string())?;
    if !canon.starts_with(&dir_canon) {
        return Err("crash log path outside app logs".into());
    }
    fs::read_to_string(&canon).map_err(|e| e.to_string())
}

/// Dev-only: panic inside [`catch_panic`] so the UI gets an error and a log is written.
#[cfg(debug_assertions)]
#[tauri::command(async)]
pub fn debug_trigger_panic() -> Result<(), String> {
    catch_panic(|| panic!("deliberate test panic (#91)"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};
    use std::sync::Mutex;

    static N: AtomicU64 = AtomicU64::new(0);
    /// Serialize tests that mutate HOME (env is process-global).
    static HOME_LOCK: Mutex<()> = Mutex::new(());

    fn temp_home() -> PathBuf {
        let d = std::env::temp_dir().join(format!(
            "fmn-crash-{}-{}",
            std::process::id(),
            N.fetch_add(1, Ordering::Relaxed)
        ));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn catch_panic_returns_internal_error() {
        let err = catch_panic(|| -> Result<(), String> { panic!("boom-test") }).unwrap_err();
        assert!(err.contains("internal error"), "{err}");
        assert!(err.contains("boom-test"), "{err}");
    }

    #[test]
    fn record_and_take_pending() {
        let _guard = HOME_LOCK.lock().unwrap();
        let home = temp_home();
        let prev = std::env::var_os("HOME");
        std::env::set_var("HOME", &home);
        let path = record_panic("unit-test panic", Some("crash.rs:1:1".into())).unwrap();
        assert!(path.exists(), "{}", path.display());
        let body = fs::read_to_string(&path).unwrap();
        assert!(body.contains("unit-test panic"), "{body}");
        assert!(body.contains("backtrace:"), "{body}");
        let pending = take_pending_crash().expect("pending notice");
        assert_eq!(pending.summary, "unit-test panic");
        assert!(take_pending_crash().is_none());
        match prev {
            Some(v) => std::env::set_var("HOME", v),
            None => std::env::remove_var("HOME"),
        }
        let _ = fs::remove_dir_all(&home);
    }

    #[test]
    fn prune_keeps_ten() {
        let _guard = HOME_LOCK.lock().unwrap();
        let home = temp_home();
        let prev = std::env::var_os("HOME");
        std::env::set_var("HOME", &home);
        let dir = logs_dir().unwrap();
        for i in 0..15 {
            fs::write(dir.join(format!("crash-{i:02}.log")), "x").unwrap();
        }
        prune_logs(&dir);
        let n = fs::read_dir(&dir)
            .unwrap()
            .filter(|e| {
                e.as_ref()
                    .ok()
                    .and_then(|e| e.file_name().into_string().ok())
                    .is_some_and(|n| n.starts_with("crash-") && n.ends_with(".log"))
            })
            .count();
        assert_eq!(n, KEEP_LOGS);
        match prev {
            Some(v) => std::env::set_var("HOME", v),
            None => std::env::remove_var("HOME"),
        }
        let _ = fs::remove_dir_all(&home);
    }
}
