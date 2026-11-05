// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    if std::env::args().any(|a| a == "--reminders-agent") {
        forget_me_note_lib::run_reminders_agent();
        return;
    }
    forget_me_note_lib::run()
}
