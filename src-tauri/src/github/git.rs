use chrono::Local;
use std::fs;
use std::path::Path;
use std::process::Command;

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitInfo {
    pub is_repo: bool,
    pub remote: Option<String>,
    pub branch: Option<String>,
    pub dirty: bool,
    /// Set when `git status` failed (the repo may be broken or locked).
    pub status_error: Option<String>,
    /// Local commits not on any remote yet: the offline queue (#32).
    pub ahead: u32,
}

/// One git operation on the vault at a time. Commands now run off the main
/// thread (#42), so sync, conflict actions and remote changes can overlap.
static GIT_LOCK: parking_lot::Mutex<()> = parking_lot::Mutex::new(());

/// Run `f` while holding the vault-wide git lock.
pub fn with_git_lock<T>(f: impl FnOnce() -> T) -> T {
    let _guard = GIT_LOCK.lock();
    f()
}

/// Local git commands should finish in seconds; network ones get longer.
const GIT_LOCAL_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(120);
const GIT_NETWORK_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(10 * 60);

/// `git config --get <key>` without going through `run_git` (no recursion).
fn git_config_get(vault: &Path, key: &str) -> Option<String> {
    let mut cmd = Command::new("git");
    cmd.args(["config", "--get", key]).current_dir(vault);
    let out = crate::proc::output_with_timeout(&mut cmd, None, std::time::Duration::from_secs(10))
        .ok()?;
    let v = String::from_utf8_lossy(&out.stdout).trim().to_string();
    (out.status.success() && !v.is_empty()).then_some(v)
}

pub fn run_git(vault: &Path, args: &[&str], token: Option<&str>) -> Result<String, String> {
    let mut cmd = Command::new("git");
    cmd.args(args).current_dir(vault);
    // Avoid interactive prompts
    cmd.env("GIT_TERMINAL_PROMPT", "0");
    // Read-only calls (status polling) must never take index.lock mid-sync.
    cmd.env("GIT_OPTIONAL_LOCKS", "0");
    if let Some(token) = token {
        // Authenticate HTTPS without storing token in remote URL
        let header = format!("Authorization: Bearer {token}");
        cmd.env("GIT_CONFIG_COUNT", "1");
        cmd.env("GIT_CONFIG_KEY_0", "http.extraHeader");
        cmd.env("GIT_CONFIG_VALUE_0", header);
    }

    if matches!(
        args.first(),
        Some(&("pull" | "push" | "fetch" | "clone" | "ls-remote"))
    ) {
        // SSH remotes must fail fast instead of waiting on a host-key or
        // passphrase prompt nobody can see (#44). Keep any custom sshCommand.
        if std::env::var_os("GIT_SSH_COMMAND").is_none() {
            let base = git_config_get(vault, "core.sshCommand").unwrap_or_else(|| "ssh".into());
            cmd.env("GIT_SSH_COMMAND", format!("{base} -o BatchMode=yes"));
        }
    }

    let timeout = if token.is_some() {
        GIT_NETWORK_TIMEOUT
    } else {
        GIT_LOCAL_TIMEOUT
    };
    let output = crate::proc::output_with_timeout(&mut cmd, None, timeout).map_err(|e| {
        if e.contains("not found on PATH") {
            "git not found on PATH. Install Git and retry.".to_string()
        } else {
            e
        }
    })?;

    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let stderr = output.stderr;
    if output.status.success() {
        Ok(stdout)
    } else {
        let msg = if stderr.is_empty() { stdout } else { stderr };
        Err(msg)
    }
}

pub fn is_repo(vault: &Path) -> bool {
    vault.join(".git").exists()
}

const MANAGED_IGNORE: &str = ".forgetmenote/";
const LEGACY_MANAGED_IGNORE: &str = ".takemenote/";

fn is_managed_ignore_line(line: &str) -> bool {
    let t = line.trim();
    t == MANAGED_IGNORE || t == LEGACY_MANAGED_IGNORE
}

pub fn ensure_gitignore(vault: &Path) -> Result<(), String> {
    let path = vault.join(".gitignore");
    if path.exists() {
        let raw = fs::read_to_string(&path).map_err(|e| e.to_string())?;
        let has_new = raw.lines().any(|l| l.trim() == MANAGED_IGNORE);
        let has_legacy = raw.lines().any(|l| l.trim() == LEGACY_MANAGED_IGNORE);
        if has_new && !has_legacy {
            return Ok(());
        }
        let mut lines: Vec<String> = raw
            .lines()
            .filter(|l| !is_managed_ignore_line(l))
            .map(|l| l.to_string())
            .collect();
        lines.insert(0, MANAGED_IGNORE.to_string());
        let mut body = lines.join("\n");
        body.push('\n');
        crate::atomic::write_atomic(path, body).map_err(|e| e.to_string())
    } else {
        crate::atomic::write_atomic(path, format!("{MANAGED_IGNORE}\n")).map_err(|e| e.to_string())
    }
}

/// Extra `.gitignore` lines (everything except the managed `.forgetmenote/` entry).
pub fn get_sync_ignore_extras(vault: &Path) -> Result<String, String> {
    ensure_gitignore(vault)?;
    let path = vault.join(".gitignore");
    let raw = fs::read_to_string(&path).map_err(|e| e.to_string())?;
    let extras: Vec<&str> = raw.lines().filter(|l| !is_managed_ignore_line(l)).collect();
    let mut out = extras.join("\n");
    if !out.is_empty() && !out.ends_with('\n') {
        out.push('\n');
    }
    Ok(out)
}

/// Rewrite `.gitignore` as managed entry + user extras (one pattern per line).
pub fn set_sync_ignore_extras(vault: &Path, extras: &str) -> Result<String, String> {
    let path = vault.join(".gitignore");
    let mut lines: Vec<String> = vec![MANAGED_IGNORE.to_string()];
    for line in extras.lines() {
        let trimmed = line.trim_end();
        if trimmed.is_empty() {
            continue;
        }
        if is_managed_ignore_line(trimmed) {
            continue;
        }
        lines.push(trimmed.to_string());
    }
    let mut body = lines.join("\n");
    body.push('\n');
    crate::atomic::write_atomic(&path, &body).map_err(|e| e.to_string())?;
    get_sync_ignore_extras(vault)
}

pub fn apply_git_identity(vault: &Path) {
    let settings = crate::vault::read_settings(vault).unwrap_or_default();
    let name = settings
        .git_user_name
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("Forget me not(e)");
    let email = settings
        .git_user_email
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("forget-me-note@local");
    let _ = run_git(vault, &["config", "user.name", name], None);
    let _ = run_git(vault, &["config", "user.email", email], None);
}

pub fn ensure_repo(vault: &Path) -> Result<(), String> {
    ensure_gitignore(vault)?;
    if !is_repo(vault) {
        run_git(vault, &["init", "-b", "main"], None)?;
    }
    apply_git_identity(vault);
    Ok(())
}

pub fn get_remote(vault: &Path) -> Option<String> {
    run_git(vault, &["remote", "get-url", "origin"], None).ok()
}

pub fn set_remote(vault: &Path, url: &str) -> Result<(), String> {
    ensure_repo(vault)?;
    match get_remote(vault) {
        Some(_) => {
            run_git(vault, &["remote", "set-url", "origin", url], None)?;
        }
        None => {
            run_git(vault, &["remote", "add", "origin", url], None)?;
        }
    }
    Ok(())
}

pub fn current_branch(vault: &Path) -> Option<String> {
    run_git(vault, &["rev-parse", "--abbrev-ref", "HEAD"], None).ok()
}

/// Whether the index differs from HEAD (true for a repo with no commits yet).
fn has_staged_changes(vault: &Path) -> Result<bool, String> {
    if run_git(vault, &["rev-parse", "--verify", "-q", "HEAD"], None).is_err() {
        // Unborn branch: anything staged is new.
        return Ok(!run_git(vault, &["ls-files"], None)?.is_empty());
    }
    let mut cmd = Command::new("git");
    cmd.args(["diff", "--cached", "--quiet"]).current_dir(vault);
    let out = crate::proc::output_with_timeout(&mut cmd, None, GIT_LOCAL_TIMEOUT)?;
    match out.status.code() {
        Some(0) => Ok(false),
        Some(1) => Ok(true),
        _ => Err("git diff --cached failed".to_string()),
    }
}

/// Whether the working tree has changes. A git failure is an error, not
/// "clean" — that used to hide broken repos (#54).
pub fn is_dirty(vault: &Path) -> Result<bool, String> {
    run_git(vault, &["status", "--porcelain"], None).map(|s| !s.is_empty())
}

pub fn git_info(vault: &Path) -> GitInfo {
    if !is_repo(vault) {
        return GitInfo {
            is_repo: false,
            remote: None,
            branch: None,
            dirty: false,
            status_error: None,
            ahead: 0,
        };
    }
    let status = is_dirty(vault);
    GitInfo {
        is_repo: true,
        remote: get_remote(vault),
        branch: current_branch(vault),
        dirty: *status.as_ref().unwrap_or(&false),
        status_error: status.err(),
        ahead: commits_ahead(vault),
    }
}

/// Commits reachable from HEAD that no remote-tracking ref has (0 on an
/// empty repo). Works before the first push, unlike `@{u}..HEAD`.
pub fn commits_ahead(vault: &Path) -> u32 {
    run_git(
        vault,
        &["rev-list", "--count", "HEAD", "--not", "--remotes"],
        None,
    )
    .ok()
    .and_then(|s| s.trim().parse().ok())
    .unwrap_or(0)
}

/// Prefix for sync errors caused by the network, not by the repo (#32).
pub const SYNC_OFFLINE: &str = "SYNC_OFFLINE:";

/// True when a pull/push failed because the remote couldn't be reached
/// (DNS, connection, timeout, server 5xx / 429). Auth and repo errors are not.
pub fn is_offline_error(err: &str) -> bool {
    let e = err.to_lowercase();
    const NETWORK: &[&str] = &[
        "could not resolve host",
        "could not resolve hostname",
        "failed to connect",
        "couldn't connect to server",
        "connection timed out",
        "operation timed out",
        "connection refused",
        "connection reset",
        "network is unreachable",
        "no route to host",
        "temporary failure in name resolution",
        "nodename nor servname",
        "ssl_connect",
        "the remote end hung up unexpectedly",
        "early eof",
        "timed out after",
    ];
    if NETWORK.iter().any(|n| e.contains(n)) {
        return true;
    }
    // "The requested URL returned error: 503" (server side, retryable)
    if let Some(i) = e.find("returned error: ") {
        let code = &e[i + "returned error: ".len()..];
        return code.starts_with('5') || code.starts_with("429");
    }
    false
}

fn offline_error(err: &str) -> String {
    format!("{SYNC_OFFLINE} {}\n{err}", crate::i18n::t("sync.offline"))
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncOutcome {
    pub message: String,
    pub pulled: bool,
    pub pull_skipped: bool,
    pub committed: bool,
    pub pushed: bool,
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

pub fn sync_vault<F>(vault: &Path, token: &str, mut progress: F) -> Result<SyncOutcome, String>
where
    F: FnMut(&str),
{
    ensure_repo(vault)?;
    let remote = get_remote(vault).ok_or_else(|| {
        "No origin remote. Set a GitHub repo URL or create a repo first.".to_string()
    })?;
    let _ = remote;

    // Never stage or commit while a rebase is open or files are unmerged:
    // that is how conflict markers used to reach the remote (#41, ADR-0004).
    if rebase_in_progress(vault) || !list_unmerged_paths(vault)?.is_empty() {
        return Err(format!(
            "SYNC_CONFLICT: {}",
            crate::i18n::t("sync.rebaseInProgress")
        ));
    }
    let branch = current_branch(vault).unwrap_or_else(|| "main".into());
    if branch == "HEAD" {
        return Err(crate::i18n::t("sync.detachedHead"));
    }

    // Commit local work first, so the pull below is a plain rebase of our
    // commit (conflicts land in the Conflict timeline, never in a stash pop).
    progress(&crate::i18n::t("sync.staging"));
    // Respect `.gitignore` (including user extras); do not force-add ignored paths.
    run_git(vault, &["add", "--all", "--", "."], None)?;
    apply_git_identity(vault);

    let mut committed = false;
    if has_staged_changes(vault)? {
        let msg = format!(
            "forget-me-note: sync {}",
            Local::now().format("%Y-%m-%d %H:%M")
        );
        progress(&crate::i18n::t("sync.committing"));
        run_git(vault, &["commit", "-m", &msg], None)?;
        committed = true;
    } else {
        progress(&crate::i18n::t("sync.nothingToCommit"));
    }

    progress(&crate::i18n::t("sync.pulling"));
    let mut pulled = false;
    let mut pull_skipped = false;
    match run_git(vault, &["pull", "--rebase", "origin", &branch], Some(token)) {
        Ok(_) => {
            pulled = true;
            progress(&crate::i18n::t("sync.pullComplete"));
        }
        Err(err) => {
            let lower = err.to_lowercase();
            if rebase_in_progress(vault) || lower.contains("conflict") || lower.contains("unmerged")
            {
                return Err(format!(
                    "SYNC_CONFLICT: Pull could not rebase onto origin/{branch}.\n{err}"
                ));
            } else if lower.contains("couldn't find remote ref")
                || lower.contains("no tracking information")
                || lower.contains("ref does not exist")
                || lower.contains("few commits")
                || lower.contains("couldn't find remote")
            {
                // Remote is empty or the branch is new: first push.
                pull_skipped = true;
                progress(&crate::i18n::t("sync.remoteEmpty"));
            } else if is_offline_error(&err) {
                return Err(offline_error(&err));
            } else {
                return Err(crate::i18n::t_vars("sync.pullFailed", &[("error", &err)]));
            }
        }
    }

    progress(&crate::i18n::t("sync.pushing"));
    match run_git(vault, &["push", "-u", "origin", &branch], Some(token)) {
        Ok(_) => {
            progress(&crate::i18n::t("sync.pushComplete"));
            let message = format_sync_summary(pulled, pull_skipped, committed, true);
            Ok(SyncOutcome {
                message,
                pulled,
                pull_skipped,
                committed,
                pushed: true,
            })
        }
        Err(err) if is_offline_error(&err) => Err(offline_error(&err)),
        Err(err) => Err(crate::i18n::t_vars("sync.pushFailed", &[("error", &err)])),
    }
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConflictState {
    pub rebase_in_progress: bool,
    pub paths: Vec<String>,
}

fn is_unmerged_code(xy: &str) -> bool {
    matches!(xy, "UU" | "AA" | "DD" | "AU" | "UA" | "DU" | "UD")
        || (xy.len() == 2 && xy.contains('U'))
}

pub fn rebase_in_progress(vault: &Path) -> bool {
    let git = vault.join(".git");
    git.join("rebase-merge").exists() || git.join("rebase-apply").exists()
}

pub fn list_unmerged_paths(vault: &Path) -> Result<Vec<String>, String> {
    let out = run_git(vault, &["status", "--porcelain"], None)?;
    let mut paths = Vec::new();
    for line in out.lines() {
        if line.len() < 4 {
            continue;
        }
        let code = &line[..2];
        if !is_unmerged_code(code) {
            continue;
        }
        // porcelain: XY PATH or XY ORIG -> PATH
        let rest = line[3..].trim();
        let path = if let Some((_, right)) = rest.split_once(" -> ") {
            right.trim()
        } else {
            rest
        };
        // Unquoted paths; strip surrounding quotes if present
        let path = path.trim_matches('"');
        if !path.is_empty() {
            paths.push(path.replace('\\', "/"));
        }
    }
    paths.sort();
    paths.dedup();
    Ok(paths)
}

pub fn conflict_state(vault: &Path) -> Result<ConflictState, String> {
    if !is_repo(vault) {
        return Ok(ConflictState {
            rebase_in_progress: false,
            paths: Vec::new(),
        });
    }
    Ok(ConflictState {
        rebase_in_progress: rebase_in_progress(vault),
        paths: list_unmerged_paths(vault)?,
    })
}

pub fn checkout_conflict_side(vault: &Path, path: &str, side: &str) -> Result<(), String> {
    let flag = match side {
        "ours" => "--ours",
        "theirs" => "--theirs",
        _ => return Err("side must be ours or theirs".into()),
    };
    let rel = path.trim().trim_start_matches('/').replace('\\', "/");
    if rel.is_empty() || rel.contains("..") {
        return Err("Invalid path".into());
    }
    run_git(vault, &["checkout", flag, "--", &rel], None)?;
    run_git(vault, &["add", "--", &rel], None)?;
    Ok(())
}

pub fn show_index_stage(vault: &Path, path: &str, stage: u8) -> Result<String, String> {
    if stage == 0 || stage > 3 {
        return Err("stage must be 1, 2, or 3".into());
    }
    let rel = path.trim().trim_start_matches('/').replace('\\', "/");
    if rel.is_empty() || rel.contains("..") {
        return Err("Invalid path".into());
    }
    let spec = format!(":{stage}:{rel}");
    let bytes = {
        let mut cmd = Command::new("git");
        cmd.args(["show", &spec]).current_dir(vault);
        cmd.env("GIT_TERMINAL_PROMPT", "0");
        let output = crate::proc::output_with_timeout(&mut cmd, None, GIT_LOCAL_TIMEOUT)?;
        if !output.status.success() {
            let stderr = output.stderr;
            return Err(if stderr.is_empty() {
                "Could not read git stage".into()
            } else {
                stderr
            });
        }
        output.stdout
    };
    // Reject likely-binary (NUL byte)
    if bytes.contains(&0) {
        return Err("Binary file".into());
    }
    String::from_utf8(bytes).map_err(|_| "Binary or non-UTF-8 file".into())
}

pub fn rebase_continue(vault: &Path) -> Result<String, String> {
    // Non-interactive: avoid editor prompts
    let mut cmd = Command::new("git");
    cmd.args(["rebase", "--continue"])
        .current_dir(vault)
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("GIT_EDITOR", "true");
    let output = crate::proc::output_with_timeout(&mut cmd, None, GIT_LOCAL_TIMEOUT)?;
    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let stderr = output.stderr;
    if output.status.success() {
        Ok(if stdout.is_empty() {
            "Rebase continued".into()
        } else {
            stdout
        })
    } else {
        let msg = if stderr.is_empty() { stdout } else { stderr };
        Err(msg)
    }
}

pub fn rebase_abort(vault: &Path) -> Result<(), String> {
    run_git(vault, &["rebase", "--abort"], None)?;
    Ok(())
}

pub fn git_add_path(vault: &Path, path: &str) -> Result<(), String> {
    let rel = path.trim().trim_start_matches('/').replace('\\', "/");
    if rel.is_empty() || rel.contains("..") {
        return Err("Invalid path".into());
    }
    run_git(vault, &["add", "--", &rel], None)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    //! Sync safety (#41), against a real local bare remote.
    use super::*;
    use std::path::PathBuf;
    use std::sync::atomic::{AtomicUsize, Ordering};

    static N: AtomicUsize = AtomicUsize::new(0);

    fn tmp(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "fmn-sync-{}-{}-{name}",
            std::process::id(),
            N.fetch_add(1, Ordering::SeqCst)
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn git(dir: &Path, args: &[&str]) -> String {
        run_git(dir, args, None).unwrap_or_else(|e| panic!("git {args:?}: {e}"))
    }

    fn sync(dir: &Path) -> Result<SyncOutcome, String> {
        sync_vault(dir, "test-token", |_| {})
    }

    /// Bare remote + clone `a` with one synced note + clone `b` of it.
    fn two_clones() -> (PathBuf, PathBuf) {
        let root = tmp("pair");
        let remote = root.join("remote.git");
        fs::create_dir_all(&remote).unwrap();
        git(&remote, &["init", "--bare", "-b", "main"]);
        let a = root.join("a");
        fs::create_dir_all(&a).unwrap();
        git(&a, &["init", "-b", "main"]);
        git(&a, &["remote", "add", "origin", remote.to_str().unwrap()]);
        fs::write(a.join("note.md"), "base\n").unwrap();
        sync(&a).expect("first sync from a");
        git(&root, &["clone", "-q", remote.to_str().unwrap(), "b"]);
        (a, root.join("b"))
    }

    fn committed_markers(dir: &Path) -> bool {
        let revs = git(dir, &["rev-list", "--all"]);
        revs.lines()
            .any(|rev| run_git(dir, &["grep", "-q", "<<<<<<<", rev], None).is_ok())
    }

    #[test]
    fn conflicting_edits_report_conflict_without_committing_markers() {
        let (a, b) = two_clones();
        fs::write(a.join("note.md"), "from a\n").unwrap();
        sync(&a).expect("sync a");
        fs::write(b.join("note.md"), "from b\n").unwrap();

        let err = sync(&b).expect_err("b must hit a conflict");
        assert!(err.starts_with("SYNC_CONFLICT:"), "got: {err}");
        assert!(!committed_markers(&b), "conflict markers were committed");

        // Retrying (e.g. auto-sync on the next save) must not commit markers either.
        let again = sync(&b).expect_err("sync during a conflict is refused");
        assert!(again.starts_with("SYNC_CONFLICT:"), "got: {again}");
        assert!(!committed_markers(&b), "markers committed on retry");
    }

    #[test]
    fn local_edits_are_committed_and_rebased_onto_remote() {
        let (a, b) = two_clones();
        fs::write(a.join("other.md"), "a\n").unwrap();
        sync(&a).expect("sync a");
        fs::write(b.join("note.md"), "edited in b\n").unwrap();
        let out = sync(&b).expect("non-overlapping sync succeeds");
        assert!(out.committed && out.pushed);
        assert_eq!(fs::read_to_string(b.join("other.md")).unwrap(), "a\n");
        assert!(!rebase_in_progress(&b));
    }

    #[test]
    fn concurrent_syncs_under_the_git_lock_both_succeed() {
        let (a, b) = two_clones();
        fs::write(a.join("from-a.md"), "a\n").unwrap();
        sync(&a).expect("sync a");
        fs::write(b.join("from-b.md"), "b\n").unwrap();
        let handles: Vec<_> = (0..2)
            .map(|_| {
                let b = b.clone();
                std::thread::spawn(move || with_git_lock(|| sync(&b)))
            })
            .collect();
        for h in handles {
            h.join().unwrap().expect("each locked sync succeeds");
        }
        assert!(b.join("from-a.md").exists());
    }

    #[test]
    fn refuses_to_sync_on_detached_head() {
        let (a, _b) = two_clones();
        let head = git(&a, &["rev-parse", "HEAD"]);
        git(&a, &["checkout", "-q", "--detach", &head]);
        fs::write(a.join("note.md"), "detached edit\n").unwrap();
        let err = sync(&a).expect_err("detached HEAD refused");
        assert!(!err.starts_with("SYNC_CONFLICT:"), "got: {err}");
        assert_eq!(git(&a, &["rev-parse", "HEAD"]), head, "nothing committed");
    }

    #[test]
    fn classifies_network_failures_as_offline() {
        for e in [
            "fatal: unable to access 'https://github.com/u/v.git/': Could not resolve host: github.com",
            "fatal: unable to access 'https://github.com/u/v.git/': Failed to connect to github.com port 443 after 3 ms: Couldn't connect to server",
            "fatal: unable to access '…': Connection timed out after 300001 milliseconds",
            "ssh: Could not resolve hostname github.com: nodename nor servname provided, or not known",
            "fatal: unable to access '…': The requested URL returned error: 503",
            "fatal: unable to access '…': The requested URL returned error: 429",
            "git timed out after 600s",
        ] {
            assert!(is_offline_error(e), "should be offline: {e}");
        }
        for e in [
            "remote: Invalid username or token.\nfatal: Authentication failed for 'https://github.com/u/v.git/'",
            "fatal: unable to access '…': The requested URL returned error: 403",
            "fatal: unable to access '…': The requested URL returned error: 404",
            "CONFLICT (content): Merge conflict in note.md",
            "! [rejected] main -> main (non-fast-forward)",
        ] {
            assert!(!is_offline_error(e), "should not be offline: {e}");
        }
    }

    #[test]
    fn unreachable_remote_keeps_edits_as_local_commits() {
        let (a, _b) = two_clones();
        assert_eq!(commits_ahead(&a), 0, "in sync after first push");
        // Nothing listens on port 9: connection refused, like being offline.
        git(
            &a,
            &[
                "remote",
                "set-url",
                "origin",
                "http://127.0.0.1:9/vault.git",
            ],
        );
        fs::write(a.join("note.md"), "written offline\n").unwrap();
        let err = sync(&a).expect_err("remote unreachable");
        assert!(err.starts_with(SYNC_OFFLINE), "got: {err}");
        assert_eq!(commits_ahead(&a), 1, "edit queued as a local commit");
        assert!(!is_dirty(&a).unwrap(), "working tree committed");
        fs::write(a.join("more.md"), "again\n").unwrap();
        let _ = sync(&a).expect_err("still offline");
        assert_eq!(commits_ahead(&a), 2);
    }
}
