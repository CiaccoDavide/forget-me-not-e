use std::fs;
use std::path::PathBuf;
use std::process::Command;

const SERVICE_NAME: &str = "forgetmenote-reminders.service";
const TIMER_NAME: &str = "forgetmenote-reminders.timer";

fn exe_path() -> Result<String, String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let canonical = exe.canonicalize().unwrap_or(exe);
    Ok(canonical.to_string_lossy().to_string())
}

fn user_unit_dir() -> Result<PathBuf, String> {
    let home = std::env::var_os("HOME").ok_or_else(|| "HOME not set".to_string())?;
    Ok(PathBuf::from(home)
        .join(".config")
        .join("systemd")
        .join("user"))
}

fn service_path() -> Result<PathBuf, String> {
    Ok(user_unit_dir()?.join(SERVICE_NAME))
}

fn timer_path() -> Result<PathBuf, String> {
    Ok(user_unit_dir()?.join(TIMER_NAME))
}

fn escape_systemd(s: &str) -> String {
    // Quote if needed; escape embedded quotes/backslashes for ExecStart.
    if s.chars()
        .any(|c| c.is_whitespace() || c == '"' || c == '\\')
    {
        format!(
            "\"{}\"",
            s.replace('\\', "\\\\").replace('"', "\\\"")
        )
    } else {
        s.to_string()
    }
}

fn service_contents(exe: &str) -> String {
    format!(
        r#"[Unit]
Description=Forget me not(e) reminders agent

[Service]
Type=oneshot
ExecStart={exe} --reminders-agent
"#
    )
}

fn timer_contents() -> String {
    format!(
        r#"[Unit]
Description=Forget me not(e) reminders timer

[Timer]
OnBootSec=1min
OnUnitActiveSec=15min
Persistent=true
Unit={SERVICE_NAME}

[Install]
WantedBy=timers.target
"#
    )
}

fn systemctl(args: &[&str]) -> Result<std::process::Output, String> {
    Command::new("systemctl")
        .arg("--user")
        .args(args)
        .output()
        .map_err(|e| format!("systemctl --user failed: {e}"))
}

pub fn is_installed() -> bool {
    timer_path().map(|p| p.exists()).unwrap_or(false)
        && systemctl(&["is-enabled", TIMER_NAME])
            .map(|o| o.status.success())
            .unwrap_or(false)
}

pub fn install() -> Result<(), String> {
    let exe = escape_systemd(&exe_path()?);
    let dir = user_unit_dir()?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let _ = uninstall();
    fs::write(service_path()?, service_contents(&exe)).map_err(|e| e.to_string())?;
    fs::write(timer_path()?, timer_contents()).map_err(|e| e.to_string())?;

    let reload = systemctl(&["daemon-reload"])?;
    if !reload.status.success() {
        let err = String::from_utf8_lossy(&reload.stderr);
        return Err(format!("systemctl daemon-reload failed: {}", err.trim()));
    }
    let enable = systemctl(&["enable", "--now", TIMER_NAME])?;
    if !enable.status.success() {
        let err = String::from_utf8_lossy(&enable.stderr);
        return Err(format!(
            "systemctl enable --now {TIMER_NAME} failed: {}",
            err.trim()
        ));
    }
    Ok(())
}

pub fn uninstall() -> Result<(), String> {
    let _ = systemctl(&["disable", "--now", TIMER_NAME]);
    if let Ok(path) = timer_path() {
        if path.exists() {
            let _ = fs::remove_file(&path);
        }
    }
    if let Ok(path) = service_path() {
        if path.exists() {
            let _ = fs::remove_file(&path);
        }
    }
    let _ = systemctl(&["daemon-reload"]);
    Ok(())
}
