use crate::github::{self, CreatedRepo, DeviceCodeResponse, GitHubAuth, GitInfo};
use crate::state::AppState;
use crate::sync::{default_backend, SyncBackend};
use serde::Serialize;
use std::path::PathBuf;
use tauri::{Emitter, State};

fn backend() -> Box<dyn SyncBackend> {
    default_backend()
}

fn require_vault(state: &AppState) -> Result<PathBuf, String> {
    state
        .vault_path
        .lock()
        .clone()
        .ok_or_else(|| "No vault open".into())
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitHubStatus {
    pub logged_in: bool,
    pub login: Option<String>,
    pub client_id_set: bool,
    pub client_id: Option<String>,
    pub remote: Option<String>,
    pub branch: Option<String>,
    pub dirty: bool,
    pub is_repo: bool,
    pub vault_name: Option<String>,
    pub status_error: Option<String>,
    /// Local commits waiting to be pushed (#32).
    pub ahead: u32,
}

#[tauri::command(async)]
pub fn github_get_status(state: State<'_, AppState>) -> Result<GitHubStatus, String> {
    let config = github::load_config()?;
    let auth = github::load_auth()?;
    let vault = state.vault_path.lock().clone();
    let git = vault
        .as_ref()
        .map(|v| backend().status(v))
        .unwrap_or(GitInfo {
            is_repo: false,
            remote: None,
            branch: None,
            dirty: false,
            status_error: None,
            ahead: 0,
        });
    let vault_name = vault
        .as_ref()
        .and_then(|v| v.file_name().map(|n| n.to_string_lossy().to_string()));

    Ok(GitHubStatus {
        logged_in: auth.is_some(),
        login: auth.and_then(|a| a.login),
        client_id_set: config
            .client_id
            .as_ref()
            .map(|s| !s.trim().is_empty())
            .unwrap_or(false),
        client_id: config.client_id,
        remote: git.remote,
        branch: git.branch,
        dirty: git.dirty,
        is_repo: git.is_repo,
        vault_name,
        status_error: git.status_error,
        ahead: git.ahead,
    })
}

#[tauri::command(async)]
pub fn github_set_client_id(client_id: String) -> Result<(), String> {
    github::set_client_id(client_id)
}

#[tauri::command(async)]
pub fn github_start_device_login() -> Result<DeviceCodeResponse, String> {
    github::start_device_flow()
}

#[tauri::command(async)]
pub fn github_poll_device_login(device_code: String) -> Result<Option<GitHubAuth>, String> {
    github::poll_device_flow(&device_code)
}

#[tauri::command(async)]
pub fn github_wait_device_login(
    device_code: String,
    interval: u64,
    expires_in: u64,
) -> Result<GitHubAuth, String> {
    github::wait_device_flow(&device_code, interval, expires_in)
}

#[tauri::command(async)]
pub fn github_logout() -> Result<(), String> {
    github::clear_auth()
}

#[tauri::command(async)]
pub fn github_set_remote(url: String, state: State<'_, AppState>) -> Result<(), String> {
    let vault = require_vault(&state)?;
    let trimmed = url.trim();
    if trimmed.is_empty() {
        return Err("Remote URL is empty".into());
    }
    github::with_git_lock(|| backend().set_remote(&vault, trimmed))
}

#[tauri::command(async)]
pub fn github_create_repo(
    name: String,
    private: bool,
    state: State<'_, AppState>,
) -> Result<CreatedRepo, String> {
    let vault = require_vault(&state)?;
    let token = github::require_token()?;
    let repo_name = name.trim();
    if repo_name.is_empty() {
        return Err("Repo name is empty".into());
    }
    let created = github::create_repo(&token, repo_name, private)?;
    github::with_git_lock(|| backend().set_remote(&vault, &created.clone_url))?;
    Ok(created)
}

#[tauri::command(async)]
pub fn github_sync(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
) -> Result<github::SyncOutcome, String> {
    let vault = require_vault(&state)?;
    let token = github::require_token()?;
    crate::crash::catch_panic(std::panic::AssertUnwindSafe(|| {
        github::with_git_lock(|| {
            backend().sync(&vault, &token, &mut |msg| {
                let _ = app.emit("github-sync-progress", msg);
            })
        })
    }))
}

#[tauri::command(async)]
pub fn github_conflict_state(state: State<'_, AppState>) -> Result<github::ConflictState, String> {
    let vault = require_vault(&state)?;
    github::with_git_lock(|| backend().conflict_state(&vault))
}

#[tauri::command(async)]
pub fn github_conflict_checkout(
    path: String,
    side: String,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let vault = require_vault(&state)?;
    github::with_git_lock(|| backend().checkout_conflict_side(&vault, &path, &side))
}

#[tauri::command(async)]
pub fn github_show_stage(
    path: String,
    stage: u8,
    state: State<'_, AppState>,
) -> Result<String, String> {
    let vault = require_vault(&state)?;
    github::with_git_lock(|| backend().show_stage(&vault, &path, stage))
}

#[tauri::command(async)]
pub fn github_rebase_continue(state: State<'_, AppState>) -> Result<String, String> {
    let vault = require_vault(&state)?;
    github::with_git_lock(|| backend().rebase_continue(&vault))
}

#[tauri::command(async)]
pub fn github_rebase_abort(state: State<'_, AppState>) -> Result<(), String> {
    let vault = require_vault(&state)?;
    github::with_git_lock(|| backend().rebase_abort(&vault))
}

#[tauri::command(async)]
pub fn github_add_path(path: String, state: State<'_, AppState>) -> Result<(), String> {
    let vault = require_vault(&state)?;
    github::with_git_lock(|| github::git_add_path(&vault, &path))
}

#[tauri::command(async)]
pub fn get_sync_ignore_extras(state: State<'_, AppState>) -> Result<String, String> {
    let vault = require_vault(&state)?;
    github::get_sync_ignore_extras(&vault)
}

#[tauri::command(async)]
pub fn set_sync_ignore_extras(
    extras: String,
    state: State<'_, AppState>,
) -> Result<String, String> {
    let vault = require_vault(&state)?;
    github::with_git_lock(|| github::set_sync_ignore_extras(&vault, &extras))
}
