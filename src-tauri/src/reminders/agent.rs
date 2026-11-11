use super::parse::{notify_key, parse_due_tasks, DueUrgency};
use crate::alarms::{due_alarms_now, is_quiet_hours_now, mark_alarm_fired};
use crate::github::{app_data_dir, get_recent_vaults, load_config};
use crate::i18n;
use crate::vault;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::fs;
use std::path::Path;
#[cfg(any(target_os = "macos", target_os = "linux", target_os = "windows"))]
use std::process::Command;

#[derive(Debug, Default, Serialize, Deserialize)]
struct DedupeState {
    keys: Vec<String>,
}

fn dedupe_path() -> Result<std::path::PathBuf, String> {
    Ok(app_data_dir()?.join("reminder-dedupe.json"))
}

fn load_dedupe() -> HashSet<String> {
    let Ok(path) = dedupe_path() else {
        return HashSet::new();
    };
    let Ok(raw) = fs::read_to_string(path) else {
        return HashSet::new();
    };
    serde_json::from_str::<DedupeState>(&raw)
        .map(|s| s.keys.into_iter().collect())
        .unwrap_or_default()
}

fn save_dedupe(keys: &HashSet<String>) {
    let Ok(path) = dedupe_path() else {
        return;
    };
    let mut list: Vec<String> = keys.iter().cloned().collect();
    list.sort();
    if list.len() > 500 {
        let skip = list.len() - 500;
        list = list.into_iter().skip(skip).collect();
    }
    let state = DedupeState { keys: list };
    if let Ok(raw) = serde_json::to_string_pretty(&state) {
        let _ = crate::atomic::write_atomic(path, raw);
    }
}

#[cfg(target_os = "macos")]
fn escape_applescript(s: &str) -> String {
    s.replace('\\', "\\\\").replace('"', "\\\"")
}

#[cfg(target_os = "windows")]
fn escape_xml(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&apos;")
}

fn send_notification(title: &str, body: &str) {
    #[cfg(target_os = "macos")]
    {
        let script = format!(
            "display notification \"{}\" with title \"{}\"",
            escape_applescript(body),
            escape_applescript(title)
        );
        let status = Command::new("osascript").arg("-e").arg(script).status();
        if status.map(|s| !s.success()).unwrap_or(true) {
            eprintln!("reminders-agent: osascript notification failed");
        }
    }

    #[cfg(target_os = "linux")]
    {
        let status = Command::new("notify-send")
            .arg("--app-name=Forget me not(e)")
            .arg(title)
            .arg(body)
            .status();
        match status {
            Ok(s) if s.success() => {}
            Ok(_) | Err(_) => {
                eprintln!("reminders-agent: notify-send unavailable or failed (title={title})");
            }
        }
        return;
    }

    #[cfg(target_os = "windows")]
    {
        use base64::Engine;
        // WinRT toast via PowerShell (user session).
        let xml = format!(
            "<toast><visual><binding template=\"ToastGeneric\"><text>{}</text><text>{}</text></binding></visual></toast>",
            escape_xml(title),
            escape_xml(body)
        );
        let script = format!(
            "$ErrorActionPreference='Stop'; \
             [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType=WindowsRuntime]|Out-Null; \
             [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom, ContentType=WindowsRuntime]|Out-Null; \
             $xml=New-Object Windows.Data.Xml.Dom.XmlDocument; \
             $xml.LoadXml('{xml}'); \
             $toast=[Windows.UI.Notifications.ToastNotification]::new($xml); \
             [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('Forget.me.not.e').Show($toast)",
            xml = xml.replace('\'', "''")
        );
        let utf16: Vec<u8> = script
            .encode_utf16()
            .flat_map(|u| u.to_le_bytes())
            .collect();
        let encoded = base64::engine::general_purpose::STANDARD.encode(utf16);
        let status = Command::new("powershell")
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-ExecutionPolicy",
                "Bypass",
                "-EncodedCommand",
                &encoded,
            ])
            .status();
        if status.map(|s| !s.success()).unwrap_or(true) {
            eprintln!("reminders-agent: PowerShell toast notification failed");
        }
        return;
    }

    #[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
    {
        let _ = (title, body);
        eprintln!("reminders-agent: notifications unsupported on this platform");
    }
}

/// Headless scan of recent vaults; send OS notifications for overdue / due-soon tasks.
pub fn run() {
    let config = load_config().unwrap_or_default();
    let quiet = is_quiet_hours_now(
        config.quiet_hours_start.as_deref(),
        config.quiet_hours_end.as_deref(),
    );

    // One-shot alarms (app-global), even when no recent vaults.
    if !quiet {
        if let Ok(due) = due_alarms_now() {
            for alarm in due {
                send_notification(
                    &i18n::t("notifications.alarm"),
                    &format!("{} · {}", alarm.label, alarm.at),
                );
                let _ = mark_alarm_fired(&alarm.id);
            }
        }
    }

    let vaults = get_recent_vaults().unwrap_or_default();
    if vaults.is_empty() {
        return;
    }
    if quiet {
        return;
    }

    let mut dedupe = load_dedupe();
    let mut changed = false;

    let now_ms = chrono::Local::now().timestamp_millis();

    for vault_path in vaults {
        let vault = Path::new(&vault_path);
        if !vault.is_dir() {
            continue;
        }

        if let Ok(Some(marker)) = vault::read_focus_end(vault) {
            if marker.end_at_ms <= now_ms {
                let key = format!("focus-end|{}|{}", vault_path, marker.end_at_ms);
                if !dedupe.contains(&key) {
                    let body = if let Some(path) = marker.note_path.as_deref() {
                        format!("{} ({path})", marker.label)
                    } else {
                        marker.label.clone()
                    };
                    send_notification(&i18n::t("notifications.focusComplete"), &body);
                    dedupe.insert(key);
                    changed = true;
                }
                let _ = vault::clear_focus_end(vault);
            }
        }

        let notes = match vault::list_notes(vault) {
            Ok(n) => n,
            Err(_) => continue,
        };
        for note in notes {
            let markdown = match vault::read_note(vault, &note.path) {
                Ok(t) => t,
                Err(_) => continue,
            };
            for task in parse_due_tasks(&markdown, &note.path) {
                let key = notify_key(&task);
                if dedupe.contains(&key) {
                    continue;
                }
                let title = match task.urgency {
                    DueUrgency::Overdue => i18n::t("notifications.overdueTask"),
                    DueUrgency::Soon => i18n::t("notifications.taskDueSoon"),
                    DueUrgency::Later => continue,
                };
                let untitled = i18n::t("notifications.untitledTask");
                let label = if task.label.is_empty() {
                    untitled.as_str()
                } else {
                    task.label.as_str()
                };
                let body = format!("{label} · {} ({})", task.due_iso, task.note_path);
                send_notification(&title, &body);
                dedupe.insert(key);
                changed = true;
            }
        }
    }

    if changed {
        save_dedupe(&dedupe);
    }
}
