use serde::{Deserialize, Serialize};
use serde_json::json;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreatedRepo {
    pub html_url: String,
    pub clone_url: String,
    pub full_name: String,
    pub private: bool,
}

#[derive(Debug, Deserialize)]
struct UserApi {
    login: String,
}

#[derive(Debug, Deserialize)]
struct RepoApi {
    html_url: String,
    clone_url: String,
    full_name: String,
    private: bool,
}

fn client() -> Result<reqwest::blocking::Client, String> {
    reqwest::blocking::Client::builder()
        .user_agent("forget-me-note")
        .build()
        .map_err(|e| e.to_string())
}

pub fn fetch_login(token: &str) -> Result<String, String> {
    let res = client()?
        .get("https://api.github.com/user")
        .header("Accept", "application/vnd.github+json")
        .header("Authorization", format!("Bearer {token}"))
        .header("X-GitHub-Api-Version", "2022-11-28")
        .send()
        .map_err(|e| e.to_string())?;

    if !res.status().is_success() {
        return Err(format!("GitHub user lookup failed: {}", res.status()));
    }
    let user: UserApi = res.json().map_err(|e| e.to_string())?;
    Ok(user.login)
}

pub fn create_repo(token: &str, name: &str, private: bool) -> Result<CreatedRepo, String> {
    let res = client()?
        .post("https://api.github.com/user/repos")
        .header("Accept", "application/vnd.github+json")
        .header("Authorization", format!("Bearer {token}"))
        .header("X-GitHub-Api-Version", "2022-11-28")
        .json(&json!({
            "name": name,
            "private": private,
            "auto_init": false,
            "description": "Forget me not(e) vault"
        }))
        .send()
        .map_err(|e| e.to_string())?;

    let status = res.status();
    let text = res.text().map_err(|e| e.to_string())?;
    if !status.is_success() {
        return Err(format!("Create repo failed ({status}): {text}"));
    }
    let repo: RepoApi = serde_json::from_str(&text).map_err(|e| e.to_string())?;
    Ok(CreatedRepo {
        html_url: repo.html_url,
        clone_url: repo.clone_url,
        full_name: repo.full_name,
        private: repo.private,
    })
}
