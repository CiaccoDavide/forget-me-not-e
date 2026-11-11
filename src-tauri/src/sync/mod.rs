//! Vault sync backends (#142). Desktop stays on CLI `git` (`CliGit`);
//! Android uses in-process `LibGit` (git2) per ADR-0012.

mod backend;
mod libgit;

pub use backend::{default_backend, SyncBackend};
pub use libgit::LibGit;
