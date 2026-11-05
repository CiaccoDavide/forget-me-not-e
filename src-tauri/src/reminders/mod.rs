pub mod agent;
pub mod parse;

#[cfg(target_os = "macos")]
mod launchagent;
#[cfg(target_os = "windows")]
mod windows_task;
#[cfg(target_os = "linux")]
mod systemd;

/// Install the OS scheduler for headless `--reminders-agent` runs.
pub fn install() -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        return launchagent::install();
    }
    #[cfg(target_os = "windows")]
    {
        return windows_task::install();
    }
    #[cfg(target_os = "linux")]
    {
        return systemd::install();
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
    {
        Err("Headless reminders are not supported on this platform".into())
    }
}

pub fn uninstall() -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        return launchagent::uninstall();
    }
    #[cfg(target_os = "windows")]
    {
        return windows_task::uninstall();
    }
    #[cfg(target_os = "linux")]
    {
        return systemd::uninstall();
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
    {
        Ok(())
    }
}

pub fn is_installed() -> bool {
    #[cfg(target_os = "macos")]
    {
        return launchagent::is_installed();
    }
    #[cfg(target_os = "windows")]
    {
        return windows_task::is_installed();
    }
    #[cfg(target_os = "linux")]
    {
        return systemd::is_installed();
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
    {
        false
    }
}
