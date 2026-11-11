//! Platform gates for desktop vs Android/iOS (#136).
//!
//! Commands that cannot work on mobile return [`UNAVAILABLE`] so the UI can
//! react without the invoke name disappearing from the handler list.

/// Typed error string for stubbed desktop-only commands on mobile.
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
