use std::process::Command;

pub const TASK_NAME: &str = "ForgetMeNoteReminders";

fn exe_path() -> Result<String, String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let canonical = exe.canonicalize().unwrap_or(exe);
    Ok(canonical.to_string_lossy().to_string())
}

fn schtasks(args: &[&str]) -> Result<std::process::Output, String> {
    Command::new("schtasks")
        .args(args)
        .output()
        .map_err(|e| format!("schtasks failed: {e}"))
}

pub fn is_installed() -> bool {
    schtasks(&["/Query", "/TN", TASK_NAME])
        .map(|o| o.status.success())
        .unwrap_or(false)
}

pub fn install() -> Result<(), String> {
    let exe = exe_path()?;
    // Quote the full command so paths with spaces work.
    let tr = format!("\"{exe}\" --reminders-agent");
    let _ = uninstall();
    let output = schtasks(&[
        "/Create",
        "/TN",
        TASK_NAME,
        "/TR",
        &tr,
        "/SC",
        "MINUTE",
        "/MO",
        "15",
        "/F",
    ])?;
    if output.status.success() {
        return Ok(());
    }
    let stderr = String::from_utf8_lossy(&output.stderr);
    let stdout = String::from_utf8_lossy(&output.stdout);
    Err(format!(
        "Failed to create scheduled task: {} {}",
        stdout.trim(),
        stderr.trim()
    )
    .trim()
    .to_string())
}

pub fn uninstall() -> Result<(), String> {
    let output = schtasks(&["/Delete", "/TN", TASK_NAME, "/F"])?;
    if output.status.success() || !is_installed() {
        return Ok(());
    }
    let stderr = String::from_utf8_lossy(&output.stderr);
    Err(format!(
        "Failed to delete scheduled task: {}",
        stderr.trim()
    ))
}
