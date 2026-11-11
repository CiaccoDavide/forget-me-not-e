//! Vault sync backends (#142). Desktop stays on CLI `git` (`CliGit`);
//! Android will get an in-process backend later (ADR-0012).

mod backend;

pub use backend::{default_backend, SyncBackend};
// `CliGit` / `UnavailableBackend` live in `backend` for implementors and tests.
