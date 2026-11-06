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
}

pub fn run_git(
    vault: &Path,
    args: &[&str],
    token: Option<&str>,
) -> Result<String, String> {
    let mut cmd = Command::new("git");
    cmd.args(args).current_dir(vault);
    // Avoid interactive prompts
    cmd.env("GIT_TERMINAL_PROMPT", "0");
    if let Some(token) = token {
        // Authenticate HTTPS without storing token in remote URL
        let header = format!("Authorization: Bearer {token}");
        cmd.env("GIT_CONFIG_COUNT", "1");
        cmd.env("GIT_CONFIG_KEY_0", "http.extraHeader");
        cmd.env("GIT_CONFIG_VALUE_0", header);
    }

    let output = cmd.output().map_err(|e| {
        if e.kind() == std::io::ErrorKind::NotFound {
            "git not found on PATH. Install Git and retry.".to_string()
        } else {
            e.to_string()
        }
    })?;

    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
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
        fs::write(path, body).map_err(|e| e.to_string())
    } else {
        fs::write(path, format!("{MANAGED_IGNORE}\n")).map_err(|e| e.to_string())
    }
}

/// Extra `.gitignore` lines (everything except the managed `.forgetmenote/` entry).
pub fn get_sync_ignore_extras(vault: &Path) -> Result<String, String> {
    ensure_gitignore(vault)?;
    let path = vault.join(".gitignore");
    let raw = fs::read_to_string(&path).map_err(|e| e.to_string())?;
    let extras: Vec<&str> = raw
        .lines()
        .filter(|l| !is_managed_ignore_line(l))
        .collect();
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
    fs::write(&path, &body).map_err(|e| e.to_string())?;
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

pub fn is_dirty(vault: &Path) -> bool {
    run_git(vault, &["status", "--porcelain"], None)
        .map(|s| !s.is_empty())
        .unwrap_or(false)
}

pub fn git_info(vault: &Path) -> GitInfo {
    if !is_repo(vault) {
        return GitInfo {
            is_repo: false,
            remote: None,
            branch: None,
            dirty: false,
        };
    }
    GitInfo {
        is_repo: true,
        remote: get_remote(vault),
        branch: current_branch(vault),
        dirty: is_dirty(vault),
    }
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
    if !committed && pulled && pushed {
        format!("Clean — {pull} · {commit} · {push}")
    } else if !committed && !pulled && pull_skipped && pushed {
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

    let branch = current_branch(vault).unwrap_or_else(|| "main".into());
    progress(&crate::i18n::t("sync.pulling"));

    let mut pulled = false;
    let mut pull_skipped = false;

    // Pull may fail if remote empty — that's OK for first push
    match run_git(
        vault,
        &["pull", "--rebase", "--autostash", "origin", &branch],
        Some(token),
    ) {
        Ok(_) => {
            pulled = true;
            progress(&crate::i18n::t("sync.pullComplete"));
        }
        Err(err) => {
            let lower = err.to_lowercase();
            if lower.contains("couldn't find remote ref")
                || lower.contains("no tracking information")
                || lower.contains("origin does not appear")
                || lower.contains("ref does not exist")
                || lower.contains("few commits")
                || lower.contains("couldn't find remote")
            {
                pull_skipped = true;
                progress(&crate::i18n::t("sync.remoteEmpty"));
            } else if lower.contains("conflict") || lower.contains("unmerged") {
                return Err(format!(
                    "SYNC_CONFLICT: Pull could not rebase onto origin/{branch}.\n{err}"
                ));
            } else {
                // Still try to continue for first-push cases
                progress(&crate::i18n::t_vars("sync.pullNote", &[("error", &err)]));
            }
        }
    }

    progress(&crate::i18n::t("sync.staging"));
    // Respect `.gitignore` (including user extras); do not force-add ignored paths.
    run_git(vault, &["add", "--all", "--", "."], None)?;
    apply_git_identity(vault);

    let mut committed = false;
    if is_dirty(vault) {
        let msg = format!("forget-me-note: sync {}", Local::now().format("%Y-%m-%d %H:%M"));
        progress(&crate::i18n::t("sync.committing"));
        run_git(vault, &["commit", "-m", &msg], None)?;
        committed = true;
    } else {
        progress(&crate::i18n::t("sync.nothingToCommit"));
    }

    progress(&crate::i18n::t("sync.pushing"));
    match run_git(
        vault,
        &["push", "-u", "origin", &branch],
        Some(token),
    ) {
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
        Err(err) => Err(crate::i18n::t_vars("sync.pushFailed", &[("error", &err)])),
    }
}
