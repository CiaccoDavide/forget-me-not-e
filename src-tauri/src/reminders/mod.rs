pub mod agent;
pub mod parse;

#[cfg(target_os = "macos")]
pub mod launchagent;

#[cfg(not(target_os = "macos"))]
pub mod launchagent {
    pub fn install() -> Result<(), String> {
        Err("LaunchAgent reminders are only available on macOS".into())
    }

    pub fn uninstall() -> Result<(), String> {
        Ok(())
    }

    pub fn is_installed() -> bool {
        false
    }
}
