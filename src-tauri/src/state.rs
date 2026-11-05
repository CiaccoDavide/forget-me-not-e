use crate::vault::{SharedWatcher, VaultWatcher};
use parking_lot::Mutex;
use std::path::PathBuf;
use std::sync::Arc;

pub struct AppState {
    pub vault_path: Mutex<Option<PathBuf>>,
    pub watcher: SharedWatcher,
}

impl AppState {
    pub fn new() -> Self {
        Self {
            vault_path: Mutex::new(None),
            watcher: Arc::new(VaultWatcher::new()),
        }
    }
}
