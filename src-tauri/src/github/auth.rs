use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use std::time::{Duration, Instant};

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct AppConfig {
    pub client_id: Option<String>,
    /// When true (default), closing the main window hides to tray instead of quitting.
    pub run_in_background: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitHubAuth {
    pub access_token: String,
    pub login: Option<String>,
    pub token_type: Option<String>,
    pub scope: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceCodeResponse {
    pub device_code: String,
    pub user_code: String,
    pub verification_uri: String,
    pub expires_in: u64,
    pub interval: u64,
}

#[derive(Debug, Deserialize)]
struct DeviceCodeApi {
    device_code: String,
    user_code: String,
    verification_uri: String,
    expires_in: u64,
    interval: u64,
}

#[derive(Debug, Deserialize)]
struct TokenApiOk {
    access_token: String,
    token_type: Option<String>,
    scope: Option<String>,
}

#[derive(Debug, Deserialize)]
struct TokenApiErr {
    error: String,
    error_description: Option<String>,
}

pub fn app_data_dir() -> Result<PathBuf, String> {
    let home = std::env::var_os("HOME")
        .or_else(|| std::env::var_os("USERPROFILE"))
        .ok_or_else(|| "Cannot resolve home directory".to_string())?;
    let dir = PathBuf::from(home).join(".takemenote-app");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

fn config_path() -> Result<PathBuf, String> {
    Ok(app_data_dir()?.join("config.json"))
}

fn auth_path() -> Result<PathBuf, String> {
    Ok(app_data_dir()?.join("github-auth.json"))
}

pub fn load_config() -> Result<AppConfig, String> {
    let path = config_path()?;
    if !path.exists() {
        return Ok(AppConfig::default());
    }
    let raw = fs::read_to_string(path).map_err(|e| e.to_string())?;
    serde_json::from_str(&raw).map_err(|e| e.to_string())
}

pub fn save_config(config: &AppConfig) -> Result<(), String> {
    let path = config_path()?;
    let raw = serde_json::to_string_pretty(config).map_err(|e| e.to_string())?;
    fs::write(path, raw).map_err(|e| e.to_string())
}

pub fn set_client_id(client_id: String) -> Result<(), String> {
    let mut config = load_config()?;
    let trimmed = client_id.trim().to_string();
    config.client_id = if trimmed.is_empty() {
        None
    } else {
        Some(trimmed)
    };
    save_config(&config)
}

pub fn run_in_background() -> bool {
    load_config()
        .ok()
        .and_then(|c| c.run_in_background)
        .unwrap_or(true)
}

pub fn set_run_in_background(enabled: bool) -> Result<(), String> {
    let mut config = load_config()?;
    config.run_in_background = Some(enabled);
    save_config(&config)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppConfigView {
    pub client_id: Option<String>,
    pub run_in_background: bool,
}

pub fn get_app_config_view() -> Result<AppConfigView, String> {
    let config = load_config()?;
    Ok(AppConfigView {
        client_id: config.client_id,
        run_in_background: config.run_in_background.unwrap_or(true),
    })
}

pub fn require_client_id() -> Result<String, String> {
    load_config()?
        .client_id
        .filter(|s| !s.trim().is_empty())
        .ok_or_else(|| {
            "GitHub OAuth Client ID not set. Create an OAuth App with Device Flow and paste the Client ID in Sync settings.".into()
        })
}

pub fn load_auth() -> Result<Option<GitHubAuth>, String> {
    let path = auth_path()?;
    if !path.exists() {
        return Ok(None);
    }
    let raw = fs::read_to_string(path).map_err(|e| e.to_string())?;
    let auth: GitHubAuth = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
    Ok(Some(auth))
}

pub fn save_auth(auth: &GitHubAuth) -> Result<(), String> {
    let path = auth_path()?;
    let raw = serde_json::to_string_pretty(auth).map_err(|e| e.to_string())?;
    fs::write(path, raw).map_err(|e| e.to_string())
}

pub fn clear_auth() -> Result<(), String> {
    let path = auth_path()?;
    if path.exists() {
        fs::remove_file(path).map_err(|e| e.to_string())?;
    }
    Ok(())
}

pub fn require_token() -> Result<String, String> {
    load_auth()?
        .map(|a| a.access_token)
        .filter(|t| !t.is_empty())
        .ok_or_else(|| "Not signed in to GitHub".into())
}

pub fn start_device_flow() -> Result<DeviceCodeResponse, String> {
    let client_id = require_client_id()?;
    let client = reqwest::blocking::Client::new();
    let res = client
        .post("https://github.com/login/device/code")
        .header("Accept", "application/json")
        .form(&[
            ("client_id", client_id.as_str()),
            ("scope", "repo read:user"),
        ])
        .send()
        .map_err(|e| e.to_string())?;

    if !res.status().is_success() {
        return Err(format!("Device code request failed: {}", res.status()));
    }

    let body: DeviceCodeApi = res.json().map_err(|e| e.to_string())?;
    Ok(DeviceCodeResponse {
        device_code: body.device_code,
        user_code: body.user_code,
        verification_uri: body.verification_uri,
        expires_in: body.expires_in,
        interval: body.interval.max(1),
    })
}

pub fn poll_device_flow(device_code: &str) -> Result<Option<GitHubAuth>, String> {
    let client_id = require_client_id()?;
    let client = reqwest::blocking::Client::new();
    let res = client
        .post("https://github.com/login/oauth/access_token")
        .header("Accept", "application/json")
        .form(&[
            ("client_id", client_id.as_str()),
            ("device_code", device_code),
            ("grant_type", "urn:ietf:params:oauth:grant-type:device_code"),
        ])
        .send()
        .map_err(|e| e.to_string())?;

    let status = res.status();
    let text = res.text().map_err(|e| e.to_string())?;

    if let Ok(err) = serde_json::from_str::<TokenApiErr>(&text) {
        match err.error.as_str() {
            "authorization_pending" | "slow_down" => return Ok(None),
            "expired_token" => return Err("Device code expired. Start login again.".into()),
            "access_denied" => return Err("Access denied.".into()),
            other => {
                return Err(err
                    .error_description
                    .unwrap_or_else(|| other.to_string()));
            }
        }
    }

    if !status.is_success() {
        return Err(format!("Token poll failed ({status}): {text}"));
    }

    let ok: TokenApiOk = serde_json::from_str(&text).map_err(|e| format!("{e}: {text}"))?;
    let mut auth = GitHubAuth {
        access_token: ok.access_token,
        login: None,
        token_type: ok.token_type,
        scope: ok.scope,
    };

    if let Ok(login) = crate::github::api::fetch_login(&auth.access_token) {
        auth.login = Some(login);
    }
    save_auth(&auth)?;
    Ok(Some(auth))
}

/// Poll until authorized, expired, or timeout (uses interval from device response).
pub fn wait_device_flow(
    device_code: &str,
    interval_secs: u64,
    expires_in: u64,
) -> Result<GitHubAuth, String> {
    let deadline = Instant::now() + Duration::from_secs(expires_in);
    let mut interval = Duration::from_secs(interval_secs.max(1));

    while Instant::now() < deadline {
        std::thread::sleep(interval);
        match poll_device_flow(device_code)? {
            Some(auth) => return Ok(auth),
            None => {
                // keep waiting; GitHub may ask for slow_down via error — handled as None
                interval = Duration::from_secs(interval_secs.max(1));
            }
        }
    }
    Err("Device login timed out".into())
}
