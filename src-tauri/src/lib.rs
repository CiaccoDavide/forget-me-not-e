mod alarms;
mod assist;
#[cfg(any(test, target_os = "android"))]
mod assist_phone;
mod atomic;
mod capture_queue;
mod clip;
mod cloud_folder;
mod commands;
mod config_commands;
mod context_fit;
mod crash;
mod dictation;
mod download;
mod embeddings;
mod github;
mod global_hotkey;
mod hf;
mod i18n;
mod llama_server;
mod managed_vaults;
mod media_remote;
mod model_catalog;
mod needle;
mod news;
mod platform;
mod proc;
mod profile;
mod quit;
mod reminders;
#[cfg(any(test, target_os = "android"))]
mod sherpa_android;
mod state;
mod sync;
mod tray;
mod tts;
mod tts_oov;
mod userfiles;
mod vault;
mod weather;
mod weather_map;

use state::AppState;
use tauri::webview::{PermissionKind, PermissionResponse};
use tauri::Manager;

/// Headless due-task / alarm scan used by OS schedulers (`--reminders-agent`).
pub fn run_reminders_agent() {
    reminders::agent::run();
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Before anything else: every panic writes app-data logs/crash-*.log (#91).
    crash::install_panic_hook();
    #[allow(unused_mut)] // single-instance only on desktop
    let mut builder = tauri::Builder::default();
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        // First, so a second launch (e.g. a clip link on Windows/Linux) hands
        // its URL to the running app instead of opening another window (#33).
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            tray::show_main_window(app);
        }));
    }
    builder = builder.plugin(tauri_plugin_deep_link::init());
    builder
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_shell::init())
        .manage(AppState::new())
        // Grant WebView media capture so getUserMedia is not auto-denied.
        .on_permission_request(|_webview, kind| match kind {
            PermissionKind::Microphone | PermissionKind::Camera => PermissionResponse::Allow,
            _ => PermissionResponse::Default,
        })
        .setup(|app| {
            // Point app_data_dir() at the OS sandbox before any command runs (#136).
            if let Ok(dir) = app.path().app_data_dir() {
                github::set_app_data_dir_override(dir);
            }
            tray::setup_tray(app.handle())?;
            {
                // Deep links: desktop clips (#33); Android also queues to disk (#144).
                use tauri_plugin_deep_link::DeepLinkExt;
                let handle = app.handle().clone();
                app.deep_link().on_open_url(move |event| {
                    let links = event.urls().iter().map(|u| u.to_string()).collect();
                    capture_queue::handle_incoming_links(&handle, links);
                });
                if let Ok(Some(urls)) = app.deep_link().get_current() {
                    capture_queue::handle_incoming_links(
                        app.handle(),
                        urls.iter().map(|u| u.to_string()).collect(),
                    );
                }
                #[cfg(any(target_os = "linux", windows))]
                let _ = app.deep_link().register_all();
            }
            #[cfg(not(any(target_os = "android", target_os = "ios")))]
            {
                // Plugin only — do not grab ⌘⇧N globally by default (#96).
                // Opt-in via Settings → Background → global Quick capture.
                use tauri_plugin_global_shortcut::Builder;
                if let Err(e) = app.handle().plugin(Builder::new().build()) {
                    eprintln!("global-shortcut plugin failed: {e}");
                } else if global_hotkey::global_quick_capture_enabled() {
                    if let Err(e) = global_hotkey::apply_quick_capture_hotkey(app.handle(), true) {
                        eprintln!("{e}");
                    }
                }
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            tray::handle_window_event(window, event);
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_platform,
            platform::get_capabilities,
            managed_vaults::list_managed_vaults,
            managed_vaults::create_managed_vault,
            managed_vaults::open_managed_vault,
            managed_vaults::import_managed_vault_zip,
            managed_vaults::delete_managed_vault,
            commands::start_os_dictation,
            commands::open_microphone_settings,
            dictation::whisper_status,
            dictation::ensure_whisper_model,
            dictation::transcribe_dictation,
            dictation::transcribe_media_path,
            dictation::transcribe_media_timed,
            dictation::cancel_whisper_transcribe,
            needle::needle_status,
            needle::ensure_needle_runtime,
            needle::needle_transcribe,
            needle::needle_complete,
            quit::app_flush_done,
            atomic::recovered_files,
            crash::take_pending_crash,
            crash::read_crash_log,
            #[cfg(debug_assertions)]
            crash::debug_trigger_panic,
            tts::tts_status,
            tts::tts_voice_download,
            tts::tts_voice_delete,
            tts::tts_synthesize,
            tts::tts_read_wav,
            tts::tts_cancel,
            userfiles::pick_save_path,
            userfiles::pick_open_path,
            userfiles::pick_folder_path,
            download::cancel_model_download,
            llama_server::assist_cancel,
            model_catalog::assist_hardware,
            embeddings::semantic_index_status,
            embeddings::semantic_index_download,
            embeddings::semantic_index_sync,
            embeddings::semantic_index_cancel,
            embeddings::semantic_index_query,
            embeddings::semantic_index_similar_notes,
            embeddings::semantic_index_clear,
            embeddings::semantic_index_delete_model,
            hf::hf_list_ggufs,
            hf::hf_download_gguf,
            hf::assist_installed_models,
            hf::assist_delete_model,
            hf::hf_token_status,
            hf::hf_set_token,
            clip::clip_fetch,
            clip::clip_take_pending,
            clip::clip_clipboard_url,
            clip::clip_save,
            capture_queue::capture_enqueue,
            capture_queue::capture_list_pending,
            capture_queue::capture_take_pending,
            capture_queue::capture_enqueue_item,
            capture_queue::capture_ingest_clip_links,
            cloud_folder::cloud_status,
            cloud_folder::cloud_resolve_conflict,
            cloud_folder::cloud_download,
            news::news_get,
            news::news_set_config,
            news::news_refresh,
            news::news_mark_read,
            news::news_starter_pack,
            news::news_import_opml,
            news::news_export_opml,
            weather::weather_geocode,
            weather::weather_forecast,
            weather::set_weather_prefs,
            weather_map::weather_map_index,
            weather_map::weather_map_tile,
            weather_map::weather_map_grid,
            weather_map::set_weather_map_enabled,
            global_hotkey::set_global_quick_capture,
            profile::profile_read,
            profile::profile_write,
            profile::profile_learning_read,
            profile::profile_learning_write,
            assist::assist_status,
            assist::assist_catalog,
            assist::ensure_assist_cactus,
            assist::ensure_assist_llama,
            assist::assist_set_prefs,
            assist::assist_complete,
            assist::assist_unload,
            commands::get_vault_path,
            commands::open_vault,
            commands::create_vault,
            commands::close_vault,
            commands::list_notes,
            commands::list_folders,
            commands::read_note,
            commands::write_note,
            commands::create_note,
            commands::list_note_history,
            commands::read_note_history,
            commands::restore_note_history,
            commands::quick_capture,
            commands::create_folder,
            commands::delete_note,
            commands::trash_path,
            commands::list_trash,
            commands::restore_note,
            commands::purge_trash_note,
            commands::empty_trash,
            commands::rename_note,
            commands::duplicate_note,
            commands::import_media,
            commands::list_media,
            commands::import_media_path,
            commands::delete_media,
            commands::export_vault_zip,
            commands::export_notes_html_zip,
            commands::publish_static_site,
            commands::media_remote_status,
            commands::upload_media_to_s3,
            commands::list_media_with_remote,
            commands::write_text_file,
            commands::write_binary_file,
            commands::read_text_file,
            commands::resolve_media_path,
            commands::read_settings,
            commands::write_settings,
            commands::read_notes,
            commands::patch_settings,
            commands::get_last_vault,
            commands::set_last_vault,
            commands::get_recent_vaults,
            commands::remove_recent_vault,
            config_commands::get_app_config,
            config_commands::set_run_in_background,
            config_commands::set_launch_agent_reminders,
            config_commands::set_notification_prefs,
            config_commands::set_theme,
            config_commands::set_theme_policy,
            config_commands::set_appearance,
            config_commands::set_stt_language,
            config_commands::set_stt_whisper_size,
            config_commands::set_ui_locale,
            config_commands::set_focus_prefs,
            config_commands::set_focus_session_log,
            config_commands::set_focus_mark_task_done,
            config_commands::set_insight_map_prefs,
            config_commands::set_focus_sound_prefs,
            config_commands::set_ui_density,
            config_commands::set_custom_css_path,
            config_commands::set_last_seen_version,
            config_commands::set_editor_spellcheck,
            config_commands::set_wiki_peek_enabled,
            config_commands::set_models_wifi_only,
            config_commands::set_heavy_recipes_charging_only,
            config_commands::set_github_releases_repo,
            config_commands::set_brief_prefs,
            config_commands::set_pinned_modes,
            config_commands::set_rollover_prefs,
            config_commands::set_needle_auto_allow,
            config_commands::set_assist_actions_enabled,
            config_commands::set_backup_prefs,
            commands::check_github_release,
            commands::run_vault_backup,
            commands::list_notes_at,
            commands::list_files_under,
            commands::read_note_at,
            commands::append_focus_session,
            commands::list_focus_sessions,
            commands::set_focus_end,
            commands::clear_focus_end,
            commands::read_assist_current,
            commands::write_assist_current,
            commands::list_assist_threads,
            commands::read_assist_thread,
            commands::archive_assist_current,
            commands::delete_assist_thread,
            commands::read_assist_recipes,
            commands::write_assist_recipes,
            commands::append_assist_action_log,
            commands::read_task_board,
            commands::write_task_board,
            commands::read_srs,
            commands::write_srs,
            commands::append_review_log,
            commands::read_review_log,
            commands::read_relax_state,
            commands::write_relax_state,
            commands::read_assist_note_memory,
            commands::write_assist_note_memory,
            commands::clear_assist_note_memory,
            commands::set_tray_tooltip,
            commands::list_alarms,
            commands::upsert_alarm,
            commands::delete_alarm,
            commands::mark_alarm_fired,
            commands::due_alarms,
            github::commands::github_get_status,
            github::commands::github_set_client_id,
            github::commands::github_start_device_login,
            github::commands::github_poll_device_login,
            github::commands::github_wait_device_login,
            github::commands::github_logout,
            github::commands::github_set_remote,
            github::commands::github_create_repo,
            github::commands::github_sync,
            github::commands::github_conflict_state,
            github::commands::github_conflict_checkout,
            github::commands::github_show_stage,
            github::commands::github_rebase_continue,
            github::commands::github_rebase_abort,
            github::commands::github_add_path,
            github::commands::get_sync_ignore_extras,
            github::commands::set_sync_ignore_extras,
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| {
            match &event {
                tauri::RunEvent::ExitRequested { code, api, .. } => {
                    quit::on_exit_requested(app, *code, api);
                }
                // Don't leave llama-server (and its loaded model) running (#72).
                tauri::RunEvent::Exit => llama_server::shutdown(),
                _ => {}
            }
        });
}
