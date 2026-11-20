//! Platform gates and capability switchboard (#136 / #137).
//!
//! Compile-time + one runtime command tell the UI what this build can do.
//! Gated commands return [`UNAVAILABLE`] so invoke names stay registered.

use serde::Serialize;

/// Typed error string for stubbed desktop-only commands on mobile.
/// Mapped in the UI via `errors.unsupported` (#137).
#[cfg_attr(not(any(target_os = "android", target_os = "ios")), allow(dead_code))]
pub const UNAVAILABLE: &str = "not available on this platform";

#[cfg_attr(not(any(target_os = "android", target_os = "ios")), allow(dead_code))]
#[inline]
pub fn unavailable<T>() -> Result<T, String> {
    Err(UNAVAILABLE.into())
}

#[allow(dead_code)]
#[inline]
pub const fn is_mobile() -> bool {
    cfg!(any(target_os = "android", target_os = "ios"))
}

/// What this build exposes to the frontend (#137).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Capabilities {
    pub tray: bool,
    pub global_shortcut: bool,
    pub background_agent: bool,
    pub sidecars: bool,
    pub assist: bool,
    pub dictation: bool,
    pub read_aloud: bool,
    pub needle: bool,
    pub git_sync: bool,
    pub s3_media: bool,
    pub reveal_in_file_manager: bool,
    pub multi_window: bool,
    pub folder_picker: bool,
    pub print_to_pdf: bool,
    pub hover: bool,
    pub physical_keyboard: bool,
    pub share_target: bool,
    pub scheduled_notifications: bool,
}

impl Capabilities {
    /// Desktop today: everything we already ship is on; share-target is mobile-only.
    pub fn desktop() -> Self {
        Self {
            tray: true,
            global_shortcut: true,
            background_agent: true,
            sidecars: true,
            assist: true,
            dictation: true,
            read_aloud: true,
            needle: true,
            git_sync: true,
            s3_media: true,
            reveal_in_file_manager: true,
            multi_window: true,
            folder_picker: true,
            print_to_pdf: true,
            hover: true,
            physical_keyboard: true,
            share_target: false,
            scheduled_notifications: true,
        }
    }

    /// Mobile until later issues land engines / sync / shell.
    pub fn mobile() -> Self {
        Self {
            tray: false,
            global_shortcut: false,
            background_agent: false,
            sidecars: false,
            // On-device AI: ADR-0013 (benchmarked in #146). Engines work in-process on
            // phones; each flag turns on when #147 (dictation, readAloud) or #148
            // (assist; needle stays false) wires its engine into the app.
            assist: false,
            dictation: false,
            read_aloud: false,
            needle: false,
            // In-process LibGit (ADR-0012 / #142).
            git_sync: true,
            s3_media: false,
            reveal_in_file_manager: false,
            multi_window: false,
            folder_picker: false,
            print_to_pdf: true,
            hover: false,
            physical_keyboard: false,
            // Capture entry (#144 first lap): deep links + Quick capture; ACTION_SEND later.
            share_target: true,
            // OS schedule API (#143 first lap); Focus FGS / boot receiver later.
            scheduled_notifications: true,
        }
    }

    pub fn current() -> Self {
        if is_mobile() {
            Self::mobile()
        } else {
            Self::desktop()
        }
    }
}

#[tauri::command]
pub fn get_capabilities() -> Capabilities {
    Capabilities::current()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn desktop_keeps_shipped_features_on() {
        let c = Capabilities::desktop();
        assert!(c.tray && c.assist && c.git_sync && c.folder_picker);
        assert!(!c.share_target);
    }

    #[test]
    fn mobile_gates_desktop_shell_and_sidecars() {
        let c = Capabilities::mobile();
        assert!(!c.tray && !c.sidecars && !c.folder_picker);
        assert!(c.git_sync);
        assert!(c.print_to_pdf);
        assert!(c.scheduled_notifications);
        assert!(c.share_target);
    }
}
