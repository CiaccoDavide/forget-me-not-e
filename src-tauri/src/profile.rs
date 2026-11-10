//! User profile storage (#78): `.forgetmenote/profile.md` (plain markdown the
//! user can read and edit) and opt-in learning counters in
//! `.forgetmenote/profile-learning.json`. Per vault and local: app meta is
//! not synced (ADR-0003).

use crate::state::AppState;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use tauri::State;

const MAX_PROFILE_BYTES: usize = 16 * 1024;

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Learning {
    /// Off by default; suggestions are only proposals the user confirms.
    #[serde(default)]
    pub enabled: bool,
    #[serde(default)]
    pub counts: BTreeMap<String, u32>,
}

fn meta(vault: &Path) -> PathBuf {
    vault.join(".forgetmenote")
}

pub fn read_profile(vault: &Path) -> String {
    std::fs::read_to_string(meta(vault).join("profile.md")).unwrap_or_default()
}

pub fn write_profile(vault: &Path, text: &str) -> Result<(), String> {
    if text.len() > MAX_PROFILE_BYTES {
        return Err(format!(
            "Profile is too long (max {} KB)",
            MAX_PROFILE_BYTES / 1024
        ));
    }
    std::fs::create_dir_all(meta(vault)).map_err(|e| e.to_string())?;
    let path = meta(vault).join("profile.md");
    if text.trim().is_empty() {
        let _ = std::fs::remove_file(path);
        return Ok(());
    }
    crate::atomic::write_atomic(path, text).map_err(|e| e.to_string())
}

pub fn read_learning(vault: &Path) -> Learning {
    crate::atomic::read_json_or_recover(&meta(vault).join("profile-learning.json"))
        .unwrap_or_default()
}

pub fn write_learning(vault: &Path, l: &Learning) -> Result<(), String> {
    std::fs::create_dir_all(meta(vault)).map_err(|e| e.to_string())?;
    let mut l = l.clone();
    if l.counts.len() > 500 {
        let mut v: Vec<_> = l.counts.into_iter().collect();
        v.sort_by_key(|(_, n)| std::cmp::Reverse(*n));
        v.truncate(500);
        l.counts = v.into_iter().collect();
    }
    let raw = serde_json::to_string(&l).map_err(|e| e.to_string())?;
    crate::atomic::write_atomic(meta(vault).join("profile-learning.json"), raw)
        .map_err(|e| e.to_string())
}

fn vault_of(state: &State<'_, AppState>) -> Result<PathBuf, String> {
    state
        .vault_path
        .lock()
        .clone()
        .ok_or_else(|| "No vault open".to_string())
}

#[tauri::command]
pub fn profile_read(state: State<'_, AppState>) -> Result<String, String> {
    Ok(read_profile(&vault_of(&state)?))
}

#[tauri::command]
pub fn profile_write(text: String, state: State<'_, AppState>) -> Result<(), String> {
    write_profile(&vault_of(&state)?, &text)
}

#[tauri::command]
pub fn profile_learning_read(state: State<'_, AppState>) -> Result<Learning, String> {
    Ok(read_learning(&vault_of(&state)?))
}

#[tauri::command]
pub fn profile_learning_write(
    learning: Learning,
    state: State<'_, AppState>,
) -> Result<(), String> {
    write_learning(&vault_of(&state)?, &learning)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn vault(n: &str) -> PathBuf {
        let v = std::env::temp_dir().join(format!("fmn-profile-{}-{n}", std::process::id()));
        let _ = std::fs::remove_dir_all(&v);
        std::fs::create_dir_all(&v).unwrap();
        v
    }

    #[test]
    fn profile_round_trip_and_clear() {
        let v = vault("rt");
        assert_eq!(read_profile(&v), "");
        write_profile(&v, "# Profile\n\n## Interests\n- Rust\n").unwrap();
        assert!(read_profile(&v).contains("Rust"));
        write_profile(&v, "   ").unwrap();
        assert!(
            !v.join(".forgetmenote/profile.md").exists(),
            "clearing removes the file"
        );
        assert!(write_profile(&v, &"x".repeat(MAX_PROFILE_BYTES + 1)).is_err());
    }

    #[test]
    fn learning_is_off_by_default_and_capped() {
        let v = vault("learn");
        assert!(!read_learning(&v).enabled);
        let counts = (0..800).map(|i| (format!("w{i}"), i)).collect();
        write_learning(
            &v,
            &Learning {
                enabled: true,
                counts,
            },
        )
        .unwrap();
        let l = read_learning(&v);
        assert!(l.enabled);
        assert_eq!(l.counts.len(), 500);
        assert!(
            l.counts.contains_key("w799") && !l.counts.contains_key("w0"),
            "keeps the most frequent"
        );
    }
}
