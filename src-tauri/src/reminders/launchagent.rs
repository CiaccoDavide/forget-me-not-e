use std::fs;
use std::path::PathBuf;
use std::process::Command;

pub const LABEL: &str = "com.forgetmenote.reminders";
const LEGACY_LABEL: &str = "com.takemenote.reminders";

pub fn plist_path() -> Result<PathBuf, String> {
    let home = std::env::var_os("HOME").ok_or_else(|| "HOME not set".to_string())?;
    Ok(PathBuf::from(home)
        .join("Library")
        .join("LaunchAgents")
        .join(format!("{LABEL}.plist")))
}

fn legacy_plist_path() -> Result<PathBuf, String> {
    let home = std::env::var_os("HOME").ok_or_else(|| "HOME not set".to_string())?;
    Ok(PathBuf::from(home)
        .join("Library")
        .join("LaunchAgents")
        .join(format!("{LEGACY_LABEL}.plist")))
}

fn exe_path() -> Result<String, String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let canonical = exe.canonicalize().unwrap_or(exe);
    Ok(canonical.to_string_lossy().to_string())
}

fn uid() -> String {
    Command::new("id")
        .arg("-u")
        .output()
        .ok()
        .and_then(|o| String::from_utf8(o.stdout).ok())
        .map(|s| s.trim().to_string())
        .unwrap_or_else(|| "501".into())
}

fn domain_target() -> String {
    format!("gui/{}", uid())
}

fn plist_contents(exe: &str) -> String {
    format!(
        r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>{LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>{exe}</string>
    <string>--reminders-agent</string>
  </array>
  <key>StartInterval</key>
  <integer>900</integer>
  <key>RunAtLoad</key>
  <true/>
  <key>StandardOutPath</key>
  <string>/tmp/forgetmenote-reminders.log</string>
  <key>StandardErrorPath</key>
  <string>/tmp/forgetmenote-reminders.err</string>
</dict>
</plist>
"#
    )
}

fn escape_xml(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

pub fn is_installed() -> bool {
    plist_path().map(|p| p.exists()).unwrap_or(false)
}

pub fn install() -> Result<(), String> {
    let exe = escape_xml(&exe_path()?);
    let path = plist_path()?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    // Unload previous (new + legacy) if any
    let _ = uninstall_launchctl();
    let _ = uninstall_legacy_launchctl();
    fs::write(&path, plist_contents(&exe)).map_err(|e| e.to_string())?;
    bootstrap_launchctl(&path)?;
    Ok(())
}

pub fn uninstall() -> Result<(), String> {
    uninstall_launchctl()?;
    uninstall_legacy_launchctl()?;
    if let Ok(path) = plist_path() {
        if path.exists() {
            fs::remove_file(&path).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

fn bootstrap_launchctl(plist: &PathBuf) -> Result<(), String> {
    let domain = domain_target();
    let status = Command::new("launchctl")
        .args(["bootstrap", &domain])
        .arg(plist)
        .status()
        .map_err(|e| e.to_string())?;
    if status.success() {
        return Ok(());
    }
    // Fallback for older macOS
    let status = Command::new("launchctl")
        .arg("load")
        .arg(plist)
        .status()
        .map_err(|e| e.to_string())?;
    if status.success() {
        Ok(())
    } else {
        Err("launchctl failed to load LaunchAgent".into())
    }
}

fn uninstall_launchctl() -> Result<(), String> {
    let domain = domain_target();
    let service = format!("{domain}/{LABEL}");
    let _ = Command::new("launchctl")
        .args(["bootout", &service])
        .status();
    if let Ok(path) = plist_path() {
        let _ = Command::new("launchctl").arg("unload").arg(&path).status();
    }
    Ok(())
}

fn uninstall_legacy_launchctl() -> Result<(), String> {
    let domain = domain_target();
    let service = format!("{domain}/{LEGACY_LABEL}");
    let _ = Command::new("launchctl")
        .args(["bootout", &service])
        .status();
    if let Ok(path) = legacy_plist_path() {
        let _ = Command::new("launchctl").arg("unload").arg(&path).status();
        if path.exists() {
            let _ = fs::remove_file(&path);
        }
    }
    Ok(())
}
