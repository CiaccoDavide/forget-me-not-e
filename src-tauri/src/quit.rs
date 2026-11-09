//! Flush the frontend's pending saves before the app exits (#40).
//!
//! Every quit path (tray Quit, ⌘Q / `app.exit`, closing the main window when
//! not running in the background) goes through [`flush_and_exit`]: emit
//! `app-flush-request`, wait for the `app_flush_done` ack or a timeout, then
//! exit. The wait runs off the main thread so the webview can keep working.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc;
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Emitter, ExitRequestApi, Runtime};

/// Upper bound on how long quitting waits for the frontend.
const FLUSH_TIMEOUT: Duration = Duration::from_millis(2500);

static QUITTING: AtomicBool = AtomicBool::new(false);
static FLUSH_ACK: Mutex<Option<mpsc::Sender<()>>> = Mutex::new(None);

/// Ask the frontend to save, wait for its ack (bounded), then exit.
/// Safe to call more than once; only the first call starts the sequence.
pub fn flush_and_exit<R: Runtime>(app: &AppHandle<R>, code: i32) {
    if QUITTING.swap(true, Ordering::SeqCst) {
        return;
    }
    let app = app.clone();
    std::thread::spawn(move || {
        let (tx, rx) = mpsc::channel();
        if let Ok(mut slot) = FLUSH_ACK.lock() {
            *slot = Some(tx);
        }
        if app.emit("app-flush-request", ()).is_ok() {
            let _ = rx.recv_timeout(FLUSH_TIMEOUT);
        }
        // QUITTING is set, so the ExitRequested this raises is let through.
        app.exit(code);
    });
}

/// `RunEvent::ExitRequested`: hold the first request until saves are flushed.
pub fn on_exit_requested<R: Runtime>(app: &AppHandle<R>, code: Option<i32>, api: &ExitRequestApi) {
    if QUITTING.load(Ordering::SeqCst) {
        return;
    }
    api.prevent_exit();
    flush_and_exit(app, code.unwrap_or(0));
}

/// Frontend ack: pending saves are on disk (or failed and were reported).
#[tauri::command]
pub fn app_flush_done() {
    if let Ok(mut slot) = FLUSH_ACK.lock() {
        if let Some(tx) = slot.take() {
            let _ = tx.send(());
        }
    }
}
