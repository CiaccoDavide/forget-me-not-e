#[cfg(not(any(target_os = "android", target_os = "ios")))]
use notify::{Event, RecommendedWatcher, RecursiveMode, Watcher};
#[cfg(not(any(target_os = "android", target_os = "ios")))]
use parking_lot::Mutex;
use std::collections::BTreeSet;
use std::path::{Path, PathBuf};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError};
use std::sync::Arc;
use std::time::{Duration, Instant};
use tauri::AppHandle;
#[cfg(not(any(target_os = "android", target_os = "ios")))]
use tauri::Emitter;

/// Emit once the vault has been quiet this long…
#[cfg_attr(any(target_os = "android", target_os = "ios"), allow(dead_code))]
const QUIET: Duration = Duration::from_millis(250);
/// …or at the latest this long after the first change of a burst.
#[cfg_attr(any(target_os = "android", target_os = "ios"), allow(dead_code))]
const MAX_WAIT: Duration = Duration::from_secs(1);

pub struct VaultWatcher {
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    _watcher: Mutex<Option<RecommendedWatcher>>,
}

#[cfg_attr(any(target_os = "android", target_os = "ios"), allow(dead_code))]
enum Msg {
    Paths(Vec<PathBuf>),
    Error(String),
}

/// Changes inside git internals and app meta never matter to the UI, and a
/// sync touches thousands of `.git/objects` files (#46).
#[cfg_attr(any(target_os = "android", target_os = "ios"), allow(dead_code))]
fn is_ignored(vault: &Path, path: &Path) -> bool {
    let rel = path.strip_prefix(vault).unwrap_or(path);
    rel.components().any(|c| {
        let s = c.as_os_str();
        s == ".git" || s == ".forgetmenote" || s == ".takemenote"
    })
}

/// Coalesce raw events into one batch per burst; returns when `rx` closes.
#[cfg_attr(any(target_os = "android", target_os = "ios"), allow(dead_code))]
fn run_batcher(
    rx: Receiver<Msg>,
    quiet: Duration,
    max_wait: Duration,
    mut emit: impl FnMut(Vec<String>),
    mut emit_error: impl FnMut(String),
) {
    loop {
        let first = match rx.recv() {
            Ok(m) => m,
            Err(_) => return,
        };
        let mut batch = BTreeSet::new();
        let started = Instant::now();
        let mut closed = false;
        let mut next = Some(first);
        loop {
            match next.take() {
                Some(Msg::Paths(ps)) => {
                    batch.extend(ps.into_iter().map(|p| p.to_string_lossy().into_owned()));
                }
                Some(Msg::Error(e)) => emit_error(e),
                None => {}
            }
            let left = max_wait.saturating_sub(started.elapsed());
            if left.is_zero() {
                break;
            }
            match rx.recv_timeout(quiet.min(left)) {
                Ok(m) => next = Some(m),
                Err(RecvTimeoutError::Timeout) => break,
                Err(RecvTimeoutError::Disconnected) => {
                    closed = true;
                    break;
                }
            }
        }
        if !batch.is_empty() {
            emit(batch.into_iter().collect());
        }
        if closed {
            return;
        }
    }
}

impl VaultWatcher {
    pub fn new() -> Self {
        Self {
            #[cfg(not(any(target_os = "android", target_os = "ios")))]
            _watcher: Mutex::new(None),
        }
    }

    pub fn watch(&self, app: AppHandle, vault: PathBuf) -> Result<(), String> {
        #[cfg(any(target_os = "android", target_os = "ios"))]
        {
            let _ = (self, app, vault);
            return Ok(());
        }
        #[cfg(not(any(target_os = "android", target_os = "ios")))]
        {
            let mut slot = self._watcher.lock();
            // Drop previous watcher by replacing (its batcher thread then exits).
            *slot = None;

            let (tx, rx) = mpsc::channel::<Msg>();
            let emit_app = app.clone();
            std::thread::spawn(move || {
                run_batcher(
                    rx,
                    QUIET,
                    MAX_WAIT,
                    |paths| {
                        let _ = emit_app.emit(
                            "vault-changed",
                            serde_json::json!({ "kind": "batch", "paths": paths }),
                        );
                    },
                    |err| {
                        let _ = app.emit(
                            "vault-changed",
                            serde_json::json!({ "kind": "error", "paths": [err] }),
                        );
                    },
                )
            });

            let root = vault.clone();
            let mut watcher =
                notify::recommended_watcher(move |res: Result<Event, notify::Error>| {
                    let msg = match res {
                        Ok(event) => {
                            let paths: Vec<PathBuf> = event
                                .paths
                                .into_iter()
                                .filter(|p| !is_ignored(&root, p))
                                .collect();
                            if paths.is_empty() {
                                return;
                            }
                            Msg::Paths(paths)
                        }
                        Err(err) => Msg::Error(err.to_string()),
                    };
                    let _ = tx.send(msg);
                })
                .map_err(|e| e.to_string())?;

            watcher
                .watch(&vault, RecursiveMode::Recursive)
                .map_err(|e| e.to_string())?;

            *slot = Some(watcher);
            Ok(())
        }
    }

    pub fn stop(&self) {
        #[cfg(not(any(target_os = "android", target_os = "ios")))]
        {
            *self._watcher.lock() = None;
        }
    }
}

pub type SharedWatcher = Arc<VaultWatcher>;

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc::Sender;

    #[test]
    fn ignores_git_and_app_meta() {
        let v = Path::new("/vault");
        assert!(is_ignored(v, Path::new("/vault/.git/objects/ab/cdef")));
        assert!(is_ignored(
            v,
            Path::new("/vault/.forgetmenote/settings.json")
        ));
        assert!(!is_ignored(v, Path::new("/vault/Daily/2026-11-09.md")));
        assert!(!is_ignored(v, Path::new("/vault/notes/.gitkeep")));
    }

    fn collect(
        quiet_ms: u64,
        max_ms: u64,
        feed: impl FnOnce(Sender<Msg>) + Send + 'static,
    ) -> Vec<Vec<String>> {
        let (tx, rx) = mpsc::channel();
        let feeder = std::thread::spawn(move || feed(tx));
        let mut batches = Vec::new();
        run_batcher(
            rx,
            Duration::from_millis(quiet_ms),
            Duration::from_millis(max_ms),
            |b| batches.push(b),
            |_| {},
        );
        feeder.join().unwrap();
        batches
    }

    #[test]
    fn a_burst_becomes_one_deduplicated_batch() {
        let batches = collect(100, 2000, |tx| {
            for i in 0..500 {
                let p = PathBuf::from(format!("/vault/n{}.md", i % 3));
                tx.send(Msg::Paths(vec![p])).unwrap();
            }
        });
        assert_eq!(batches.len(), 1, "{batches:?}");
        assert_eq!(
            batches[0],
            vec!["/vault/n0.md", "/vault/n1.md", "/vault/n2.md"]
        );
    }

    #[test]
    fn separate_bursts_become_separate_batches() {
        let batches = collect(50, 2000, |tx| {
            tx.send(Msg::Paths(vec!["/vault/a.md".into()])).unwrap();
            std::thread::sleep(Duration::from_millis(200));
            tx.send(Msg::Paths(vec!["/vault/b.md".into()])).unwrap();
        });
        assert_eq!(
            batches,
            vec![
                vec!["/vault/a.md".to_string()],
                vec!["/vault/b.md".to_string()]
            ]
        );
    }

    #[test]
    fn a_never_ending_stream_still_flushes_by_max_wait() {
        let batches = collect(100, 200, |tx| {
            for _ in 0..30 {
                tx.send(Msg::Paths(vec!["/vault/live.md".into()])).unwrap();
                std::thread::sleep(Duration::from_millis(20));
            }
        });
        assert!(batches.len() >= 2, "flushed {} times", batches.len());
    }
}
