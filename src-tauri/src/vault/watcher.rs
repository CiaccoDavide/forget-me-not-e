use notify::{Event, RecommendedWatcher, RecursiveMode, Watcher};
use parking_lot::Mutex;
use std::path::PathBuf;
use std::sync::Arc;
use tauri::{AppHandle, Emitter};

pub struct VaultWatcher {
    _watcher: Mutex<Option<RecommendedWatcher>>,
}

impl VaultWatcher {
    pub fn new() -> Self {
        Self {
            _watcher: Mutex::new(None),
        }
    }

    pub fn watch(&self, app: AppHandle, vault: PathBuf) -> Result<(), String> {
        let mut slot = self._watcher.lock();
        // Drop previous watcher by replacing.
        *slot = None;

        let mut watcher = notify::recommended_watcher(move |res: Result<Event, notify::Error>| {
            match res {
                Ok(event) => {
                    let _ = app.emit(
                        "vault-changed",
                        serde_json::json!({
                            "kind": format!("{:?}", event.kind),
                            "paths": event
                                .paths
                                .iter()
                                .map(|p| p.to_string_lossy().to_string())
                                .collect::<Vec<_>>(),
                        }),
                    );
                }
                Err(err) => {
                    let _ = app.emit(
                        "vault-changed",
                        serde_json::json!({
                            "kind": "error",
                            "paths": [err.to_string()],
                        }),
                    );
                }
            }
        })
        .map_err(|e| e.to_string())?;

        watcher
            .watch(&vault, RecursiveMode::Recursive)
            .map_err(|e| e.to_string())?;

        *slot = Some(watcher);
        Ok(())
    }

    pub fn stop(&self) {
        *self._watcher.lock() = None;
    }
}

pub type SharedWatcher = Arc<VaultWatcher>;
