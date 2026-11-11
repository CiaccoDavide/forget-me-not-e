//! In-process `git2` SyncBackend for Android (ADR-0012 / #142).
//!
//! Mirrors the desktop CLI flow in `github::git`: commit local work, pull
//! `--rebase`, push. Conflict markers never land on the remote (ADR-0004).

use crate::github::{
    apply_git_identity, ensure_gitignore, ConflictState, GitInfo, SyncOutcome, SYNC_OFFLINE,
};
use chrono::Local;
use git2::{
    build::CheckoutBuilder, Cred, CredentialType, ErrorCode, FetchOptions, IndexAddOption,
    PushOptions, RemoteCallbacks, Repository, ResetType, Signature,
};
use std::path::Path;

/// Android (and desktop fall-back) Sync via vendored libgit2.
pub struct LibGit;

fn map_err(e: git2::Error) -> String {
    e.message().to_string()
}

fn open_repo(vault: &Path) -> Result<Repository, String> {
    Repository::open(vault).map_err(map_err)
}

fn ensure_repo(vault: &Path) -> Result<Repository, String> {
    ensure_gitignore(vault)?;
    if vault.join(".git").exists() {
        return open_repo(vault);
    }
    let repo = Repository::init(vault).map_err(map_err)?;
    // Prefer `main` like desktop `git init -b main`.
    {
        let mut cfg = repo.config().map_err(map_err)?;
        let _ = cfg.set_str("init.defaultBranch", "main");
    }
    apply_git_identity(vault);
    // Apply identity into the repo config as well (CLI helper may no-op without git).
    if let Ok(mut cfg) = repo.config() {
        let _ = cfg.set_str("user.name", "Forget me not(e)");
        let _ = cfg.set_str("user.email", "forget-me-note@local");
    }
    Ok(repo)
}

fn remote_url(repo: &Repository) -> Option<String> {
    repo.find_remote("origin")
        .ok()
        .and_then(|r| r.url().map(|s| s.to_string()))
}

fn current_branch(repo: &Repository) -> Option<String> {
    let head = repo.head().ok()?;
    if head.is_branch() {
        head.shorthand().map(|s| s.to_string())
    } else {
        Some("HEAD".into())
    }
}

fn is_dirty(repo: &Repository) -> Result<bool, String> {
    let statuses = repo
        .statuses(Some(
            git2::StatusOptions::new()
                .include_untracked(true)
                .recurse_untracked_dirs(true)
                .exclude_submodules(true),
        ))
        .map_err(map_err)?;
    Ok(statuses.iter().next().is_some())
}

fn commits_ahead(repo: &Repository) -> u32 {
    let Ok(head) = repo.head() else {
        return 0;
    };
    let Ok(local) = head.peel_to_commit() else {
        return 0;
    };
    let remote = repo
        .find_remote("origin")
        .ok()
        .and_then(|r| r.name().map(|n| n.to_string()))
        .and_then(|_name| {
            let branch = head.shorthand()?;
            repo.find_reference(&format!("refs/remotes/origin/{branch}"))
                .ok()
                .and_then(|r| r.peel_to_commit().ok())
        });
    let Some(remote_commit) = remote else {
        // No upstream yet: count commits from root.
        let mut count = 0u32;
        let mut walk = match repo.revwalk() {
            Ok(w) => w,
            Err(_) => return 0,
        };
        let _ = walk.push(local.id());
        for _ in walk.flatten() {
            count = count.saturating_add(1);
        }
        return count;
    };
    repo.graph_ahead_behind(local.id(), remote_commit.id())
        .map(|(ahead, _)| ahead as u32)
        .unwrap_or(0)
}

fn rebase_in_progress(repo: &Repository) -> bool {
    // libgit2 exposes state; also check classic dirs for repos mid-CLI rebase.
    if !matches!(repo.state(), git2::RepositoryState::Clean) {
        return true;
    }
    let git = repo.path();
    git.join("rebase-merge").exists() || git.join("rebase-apply").exists()
}

fn list_unmerged(repo: &Repository) -> Result<Vec<String>, String> {
    let index = repo.index().map_err(map_err)?;
    let mut paths = Vec::new();
    for entry in index.iter() {
        // Stages 1–3 are unmerged; 0 is the normal slot.
        if entry.flags >> 12 > 0 {
            if let Ok(path) = std::str::from_utf8(&entry.path) {
                paths.push(path.replace('\\', "/"));
            }
        }
    }
    paths.sort();
    paths.dedup();
    Ok(paths)
}

fn make_callbacks<'a>(token: &'a str) -> RemoteCallbacks<'a> {
    let mut cb = RemoteCallbacks::new();
    cb.credentials(move |_url, _username_from_url, allowed| {
        if allowed.contains(CredentialType::USER_PASS_PLAINTEXT) {
            Cred::userpass_plaintext("x-access-token", token)
        } else if allowed.contains(CredentialType::DEFAULT) {
            Cred::default()
        } else {
            Err(git2::Error::from_str("no supported credential type"))
        }
    });
    cb
}

fn signature(repo: &Repository) -> Result<Signature<'static>, String> {
    match repo.signature() {
        Ok(sig) => Signature::now(
            sig.name().unwrap_or("Forget me not(e)"),
            sig.email().unwrap_or("forget-me-note@local"),
        )
        .map_err(map_err),
        Err(_) => Signature::now("Forget me not(e)", "forget-me-note@local").map_err(map_err),
    }
}

fn format_sync_summary(pulled: bool, pull_skipped: bool, committed: bool, pushed: bool) -> String {
    let pull = if pulled {
        "pulled"
    } else if pull_skipped {
        "pull skipped"
    } else {
        "pull noted"
    };
    let commit = if committed {
        "committed"
    } else {
        "nothing to commit"
    };
    let push = if pushed { "pushed" } else { "not pushed" };
    if !committed && pushed && (pulled || pull_skipped) {
        format!("Clean — {pull} · {commit} · {push}")
    } else {
        format!("{pull} · {commit} · {push}")
    }
}

fn is_offline_error(err: &str) -> bool {
    let lower = err.to_lowercase();
    lower.contains("could not resolve")
        || lower.contains("failed to connect")
        || lower.contains("timed out")
        || lower.contains("network is unreachable")
        || lower.contains("ssl")
        || lower.contains("tls")
}

impl crate::sync::SyncBackend for LibGit {
    fn status(&self, vault: &Path) -> GitInfo {
        if !vault.join(".git").exists() {
            return GitInfo {
                is_repo: false,
                remote: None,
                branch: None,
                dirty: false,
                status_error: None,
                ahead: 0,
            };
        }
        match open_repo(vault) {
            Ok(repo) => {
                let dirty = is_dirty(&repo);
                GitInfo {
                    is_repo: true,
                    remote: remote_url(&repo),
                    branch: current_branch(&repo),
                    dirty: *dirty.as_ref().unwrap_or(&false),
                    status_error: dirty.err(),
                    ahead: commits_ahead(&repo),
                }
            }
            Err(e) => GitInfo {
                is_repo: true,
                remote: None,
                branch: None,
                dirty: false,
                status_error: Some(e),
                ahead: 0,
            },
        }
    }

    fn set_remote(&self, vault: &Path, url: &str) -> Result<(), String> {
        let repo = ensure_repo(vault)?;
        match repo.find_remote("origin") {
            Ok(_) => {
                repo.remote_set_url("origin", url).map_err(map_err)?;
            }
            Err(_) => {
                repo.remote("origin", url).map_err(map_err)?;
            }
        }
        Ok(())
    }

    fn sync(
        &self,
        vault: &Path,
        token: &str,
        progress: &mut dyn FnMut(&str),
    ) -> Result<SyncOutcome, String> {
        let repo = ensure_repo(vault)?;
        apply_git_identity(vault);
        let _ = remote_url(&repo).ok_or_else(|| {
            "No origin remote. Set a GitHub repo URL or create a repo first.".to_string()
        })?;

        if rebase_in_progress(&repo) || !list_unmerged(&repo)?.is_empty() {
            return Err(format!(
                "SYNC_CONFLICT: {}",
                crate::i18n::t("sync.rebaseInProgress")
            ));
        }
        let branch = current_branch(&repo).unwrap_or_else(|| "main".into());
        if branch == "HEAD" {
            return Err(crate::i18n::t("sync.detachedHead"));
        }

        progress(&crate::i18n::t("sync.staging"));
        {
            let mut index = repo.index().map_err(map_err)?;
            index
                .add_all(["."], IndexAddOption::DEFAULT, None)
                .map_err(map_err)?;
            index.write().map_err(map_err)?;
        }

        let mut committed = false;
        {
            let mut index = repo.index().map_err(map_err)?;
            let tree_id = index.write_tree().map_err(map_err)?;
            let tree = repo.find_tree(tree_id).map_err(map_err)?;
            let sig = signature(&repo)?;
            let parents: Vec<git2::Commit<'_>> = match repo.head() {
                Ok(head) => match head.peel_to_commit() {
                    Ok(c) => vec![c],
                    Err(_) => Vec::new(),
                },
                Err(_) => Vec::new(),
            };
            let parent_refs: Vec<&git2::Commit<'_>> = parents.iter().collect();
            let has_change = if parent_refs.is_empty() {
                // Unborn: any staged path counts.
                index.iter().next().is_some()
            } else {
                let parent_tree = parent_refs[0].tree().map_err(map_err)?;
                tree.id() != parent_tree.id()
            };
            if has_change {
                let msg = format!(
                    "forget-me-note: sync {}",
                    Local::now().format("%Y-%m-%d %H:%M")
                );
                progress(&crate::i18n::t("sync.committing"));
                repo.commit(Some("HEAD"), &sig, &sig, &msg, &tree, &parent_refs)
                    .map_err(map_err)?;
                committed = true;
            } else {
                progress(&crate::i18n::t("sync.nothingToCommit"));
            }
        }

        progress(&crate::i18n::t("sync.pulling"));
        let mut pulled = false;
        let mut pull_skipped = false;
        {
            let mut remote = repo.find_remote("origin").map_err(map_err)?;
            let mut fetch_opts = FetchOptions::new();
            fetch_opts.remote_callbacks(make_callbacks(token));
            match remote.fetch(&[&branch], Some(&mut fetch_opts), None) {
                Ok(()) => {
                    let fetch_head = repo
                        .find_reference("FETCH_HEAD")
                        .ok()
                        .and_then(|r| r.peel_to_commit().ok());
                    if let Some(their) = fetch_head {
                        let our_ann = repo
                            .head()
                            .ok()
                            .and_then(|h| h.peel_to_commit().ok())
                            .and_then(|c| repo.find_annotated_commit(c.id()).ok());
                        let their_ann = repo.find_annotated_commit(their.id()).map_err(map_err)?;
                        if let Some(our_ann) = our_ann {
                            let mut rebase = repo
                                .rebase(Some(&our_ann), Some(&their_ann), None, None)
                                .map_err(|e| {
                                    format!(
                                        "SYNC_CONFLICT: Pull could not rebase onto origin/{branch}.\n{}",
                                        e.message()
                                    )
                                })?;
                            loop {
                                match rebase.next() {
                                    Some(Ok(_)) => {
                                        let sig = signature(&repo)?;
                                        if let Err(e) = rebase.commit(None, &sig, None) {
                                            if e.code() == ErrorCode::Applied {
                                                continue;
                                            }
                                            let _ = rebase.abort();
                                            return Err(format!(
                                                "SYNC_CONFLICT: Pull could not rebase onto origin/{branch}.\n{}",
                                                e.message()
                                            ));
                                        }
                                    }
                                    Some(Err(e)) => {
                                        let _ = rebase.abort();
                                        return Err(format!(
                                            "SYNC_CONFLICT: Pull could not rebase onto origin/{branch}.\n{}",
                                            e.message()
                                        ));
                                    }
                                    None => break,
                                }
                            }
                            rebase.finish(None).map_err(map_err)?;
                            pulled = true;
                            progress(&crate::i18n::t("sync.pullComplete"));
                        } else {
                            // Unborn local: reset to fetched tip.
                            let obj = their.into_object();
                            repo.reset(&obj, ResetType::Hard, Some(CheckoutBuilder::new().force()))
                                .map_err(map_err)?;
                            pulled = true;
                            progress(&crate::i18n::t("sync.pullComplete"));
                        }
                    } else {
                        pull_skipped = true;
                        progress(&crate::i18n::t("sync.remoteEmpty"));
                    }
                }
                Err(e) => {
                    let err = e.message().to_string();
                    let lower = err.to_lowercase();
                    if lower.contains("couldn't find remote ref")
                        || lower.contains("not found")
                        || lower.contains("does not exist")
                        || e.code() == ErrorCode::NotFound
                    {
                        pull_skipped = true;
                        progress(&crate::i18n::t("sync.remoteEmpty"));
                    } else if is_offline_error(&err) {
                        return Err(format!(
                            "{SYNC_OFFLINE} {}\n{err}",
                            crate::i18n::t("sync.offline")
                        ));
                    } else {
                        return Err(crate::i18n::t_vars("sync.pullFailed", &[("error", &err)]));
                    }
                }
            }
        }

        progress(&crate::i18n::t("sync.pushing"));
        {
            let mut remote = repo.find_remote("origin").map_err(map_err)?;
            let mut push_opts = PushOptions::new();
            push_opts.remote_callbacks(make_callbacks(token));
            let refspec = format!("refs/heads/{branch}:refs/heads/{branch}");
            match remote.push(&[&refspec], Some(&mut push_opts)) {
                Ok(()) => {
                    progress(&crate::i18n::t("sync.pushComplete"));
                    Ok(SyncOutcome {
                        message: format_sync_summary(pulled, pull_skipped, committed, true),
                        pulled,
                        pull_skipped,
                        committed,
                        pushed: true,
                    })
                }
                Err(e) => {
                    let err = e.message().to_string();
                    if is_offline_error(&err) {
                        Err(format!(
                            "{SYNC_OFFLINE} {}\n{err}",
                            crate::i18n::t("sync.offline")
                        ))
                    } else {
                        Err(crate::i18n::t_vars("sync.pushFailed", &[("error", &err)]))
                    }
                }
            }
        }
    }

    fn conflict_state(&self, vault: &Path) -> Result<ConflictState, String> {
        if !vault.join(".git").exists() {
            return Ok(ConflictState {
                rebase_in_progress: false,
                paths: Vec::new(),
            });
        }
        let repo = open_repo(vault)?;
        Ok(ConflictState {
            rebase_in_progress: rebase_in_progress(&repo),
            paths: list_unmerged(&repo)?,
        })
    }

    fn checkout_conflict_side(&self, vault: &Path, path: &str, side: &str) -> Result<(), String> {
        let rel = path.trim().trim_start_matches('/').replace('\\', "/");
        if rel.is_empty() || rel.contains("..") {
            return Err("Invalid path".into());
        }
        let repo = open_repo(vault)?;
        let index = repo.index().map_err(map_err)?;
        let stage = match side {
            "ours" => 2,
            "theirs" => 3,
            _ => return Err("side must be ours or theirs".into()),
        };
        let entry = index
            .get_path(Path::new(&rel), stage)
            .ok_or_else(|| format!("No {side} stage for {rel}"))?;
        let blob = repo.find_blob(entry.id).map_err(map_err)?;
        let abs = vault.join(&rel);
        if let Some(parent) = abs.parent() {
            std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        std::fs::write(&abs, blob.content()).map_err(|e| e.to_string())?;
        let mut index = repo.index().map_err(map_err)?;
        index.add_path(Path::new(&rel)).map_err(map_err)?;
        index.write().map_err(map_err)?;
        Ok(())
    }

    fn show_stage(&self, vault: &Path, path: &str, stage: u8) -> Result<String, String> {
        if stage == 0 || stage > 3 {
            return Err("stage must be 1, 2, or 3".into());
        }
        let rel = path.trim().trim_start_matches('/').replace('\\', "/");
        if rel.is_empty() || rel.contains("..") {
            return Err("Invalid path".into());
        }
        let repo = open_repo(vault)?;
        let index = repo.index().map_err(map_err)?;
        let entry = index
            .get_path(Path::new(&rel), stage as i32)
            .ok_or_else(|| "Could not read git stage".to_string())?;
        let blob = repo.find_blob(entry.id).map_err(map_err)?;
        let bytes = blob.content();
        if bytes.contains(&0) {
            return Err("Binary file".into());
        }
        String::from_utf8(bytes.to_vec()).map_err(|_| "Binary or non-UTF-8 file".into())
    }

    fn rebase_continue(&self, vault: &Path) -> Result<String, String> {
        let repo = open_repo(vault)?;
        // Prefer finishing an in-memory/libgit2 rebase; fall back to error if
        // the repo was left mid-CLI rebase (rare on Android).
        let mut rebase = repo
            .open_rebase(None)
            .map_err(|e| e.message().to_string())?;
        let sig = signature(&repo)?;
        loop {
            match rebase.next() {
                Some(Ok(_)) => {
                    if let Err(e) = rebase.commit(None, &sig, None) {
                        if e.code() == ErrorCode::Applied {
                            continue;
                        }
                        return Err(e.message().to_string());
                    }
                }
                Some(Err(e)) => return Err(e.message().to_string()),
                None => break,
            }
        }
        rebase.finish(None).map_err(map_err)?;
        Ok("Rebase continued".into())
    }

    fn rebase_abort(&self, vault: &Path) -> Result<(), String> {
        let repo = open_repo(vault)?;
        let mut rebase = repo
            .open_rebase(None)
            .map_err(|e| e.message().to_string())?;
        rebase.abort().map_err(map_err)?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::sync::SyncBackend;
    use std::path::PathBuf;
    use std::sync::atomic::{AtomicUsize, Ordering};

    static N: AtomicUsize = AtomicUsize::new(0);

    fn tmp() -> PathBuf {
        let n = N.fetch_add(1, Ordering::SeqCst);
        let dir = std::env::temp_dir().join(format!("fmn-libgit-{n}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn status_on_missing_is_not_repo() {
        let info = LibGit.status(&PathBuf::from("/tmp/definitely-not-a-fmn-libgit-xyz"));
        assert!(!info.is_repo);
    }

    #[test]
    fn init_and_set_remote() {
        let dir = tmp();
        LibGit
            .set_remote(&dir, "https://example.com/repo.git")
            .unwrap();
        let info = LibGit.status(&dir);
        assert!(info.is_repo);
        assert_eq!(info.remote.as_deref(), Some("https://example.com/repo.git"));
        let _ = std::fs::remove_dir_all(&dir);
    }
}
