//! `SyncBackend` trait + desktop CLI adapter (#142).

use crate::github::{ConflictState, GitInfo, SyncOutcome};
use std::path::Path;

/// Operations the Sync UI and commands need. ADR-0004 (rebase, never silent
/// merge) must hold for every implementor.
pub trait SyncBackend: Send + Sync {
    fn status(&self, vault: &Path) -> GitInfo;

    fn set_remote(&self, vault: &Path, url: &str) -> Result<(), String>;

    fn sync(
        &self,
        vault: &Path,
        token: &str,
        progress: &mut dyn FnMut(&str),
    ) -> Result<SyncOutcome, String>;

    fn conflict_state(&self, vault: &Path) -> Result<ConflictState, String>;

    fn checkout_conflict_side(&self, vault: &Path, path: &str, side: &str) -> Result<(), String>;

    fn show_stage(&self, vault: &Path, path: &str, stage: u8) -> Result<String, String>;

    fn rebase_continue(&self, vault: &Path) -> Result<String, String>;

    fn rebase_abort(&self, vault: &Path) -> Result<(), String>;
}

/// Desktop: shell out to system `git` (current `github::git` implementation).
pub struct CliGit;

impl SyncBackend for CliGit {
    fn status(&self, vault: &Path) -> GitInfo {
        crate::github::git_info(vault)
    }

    fn set_remote(&self, vault: &Path, url: &str) -> Result<(), String> {
        crate::github::set_remote(vault, url)
    }

    fn sync(
        &self,
        vault: &Path,
        token: &str,
        progress: &mut dyn FnMut(&str),
    ) -> Result<SyncOutcome, String> {
        crate::github::sync_vault(vault, token, progress)
    }

    fn conflict_state(&self, vault: &Path) -> Result<ConflictState, String> {
        crate::github::conflict_state(vault)
    }

    fn checkout_conflict_side(&self, vault: &Path, path: &str, side: &str) -> Result<(), String> {
        crate::github::checkout_conflict_side(vault, path, side)
    }

    fn show_stage(&self, vault: &Path, path: &str, stage: u8) -> Result<String, String> {
        crate::github::show_index_stage(vault, path, stage)
    }

    fn rebase_continue(&self, vault: &Path) -> Result<String, String> {
        crate::github::rebase_continue(vault)
    }

    fn rebase_abort(&self, vault: &Path) -> Result<(), String> {
        crate::github::rebase_abort(vault)
    }
}

/// Placeholder until the in-process Android backend lands (ADR-0012).
pub struct UnavailableBackend {
    reason: &'static str,
}

impl UnavailableBackend {
    pub const ANDROID: Self = Self {
        reason:
            "Sync is not available on this build yet (no in-process git). Desktop uses system git.",
    };
}

impl SyncBackend for UnavailableBackend {
    fn status(&self, _vault: &Path) -> GitInfo {
        GitInfo {
            is_repo: false,
            remote: None,
            branch: None,
            dirty: false,
            status_error: Some(self.reason.to_string()),
            ahead: 0,
        }
    }

    fn set_remote(&self, _vault: &Path, _url: &str) -> Result<(), String> {
        Err(self.reason.into())
    }

    fn sync(
        &self,
        _vault: &Path,
        _token: &str,
        _progress: &mut dyn FnMut(&str),
    ) -> Result<SyncOutcome, String> {
        Err(self.reason.into())
    }

    fn conflict_state(&self, _vault: &Path) -> Result<ConflictState, String> {
        Err(self.reason.into())
    }

    fn checkout_conflict_side(
        &self,
        _vault: &Path,
        _path: &str,
        _side: &str,
    ) -> Result<(), String> {
        Err(self.reason.into())
    }

    fn show_stage(&self, _vault: &Path, _path: &str, _stage: u8) -> Result<String, String> {
        Err(self.reason.into())
    }

    fn rebase_continue(&self, _vault: &Path) -> Result<String, String> {
        Err(self.reason.into())
    }

    fn rebase_abort(&self, _vault: &Path) -> Result<(), String> {
        Err(self.reason.into())
    }
}

/// Platform default: CLI git on desktop; unavailable stub on Android until LibGit.
pub fn default_backend() -> Box<dyn SyncBackend> {
    // `cfg!` (not `#[cfg]`) so both backends stay type-checked on every target.
    if cfg!(target_os = "android") {
        Box::new(UnavailableBackend::ANDROID)
    } else {
        Box::new(CliGit)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    #[test]
    fn cli_git_status_on_missing_vault_is_not_a_repo() {
        let backend = CliGit;
        let info = backend.status(&PathBuf::from("/tmp/definitely-not-a-fmn-vault-xyz"));
        assert!(!info.is_repo);
    }

    #[test]
    fn unavailable_rejects_sync() {
        let backend = UnavailableBackend::ANDROID;
        let err = backend
            .sync(Path::new("."), "token", &mut |_| {})
            .unwrap_err();
        assert!(err.contains("not available"), "{err}");
    }
}
