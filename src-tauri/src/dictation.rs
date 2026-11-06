//! On-device dictation via whisper.cpp sidecar (no cloud STT).

use crate::github::app_data_dir;
use serde::Serialize;
use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{Emitter, Manager};

/// Hugging Face ggml weights (~142–148 MB).
const MODEL_URL_EN: &str =
    "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.en.bin";
const MODEL_URL_MULTI: &str =
    "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin";
const MODEL_NAME_EN: &str = "ggml-base.en.bin";
const MODEL_NAME_MULTI: &str = "ggml-base.bin";
/// Accept downloads in this approximate range (bytes).
const MODEL_MIN_BYTES: u64 = 100_000_000;
const MODEL_MAX_BYTES: u64 = 200_000_000;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WhisperStatus {
    pub ready: bool,
    pub model_path: Option<String>,
    pub sidecar_present: bool,
    pub model_present: bool,
    /// Normalized STT language: en | it | auto.
    pub language: String,
    /// Filename of the model required for the current language.
    pub model_name: String,
}

fn stt_language() -> String {
    crate::github::get_stt_language()
}

fn model_spec(language: &str) -> (&'static str, &'static str, &'static str) {
    // (filename, download URL, whisper -l flag)
    match language {
        "it" => (MODEL_NAME_MULTI, MODEL_URL_MULTI, "it"),
        "auto" => (MODEL_NAME_MULTI, MODEL_URL_MULTI, "auto"),
        _ => (MODEL_NAME_EN, MODEL_URL_EN, "en"),
    }
}

fn models_dir() -> Result<PathBuf, String> {
    let dir = app_data_dir()?.join("models");
    fs::create_dir_all(&dir).map_err(|e| format!("Could not create models dir: {e}"))?;
    Ok(dir)
}

fn tmp_dir() -> Result<PathBuf, String> {
    let dir = app_data_dir()?.join("tmp");
    fs::create_dir_all(&dir).map_err(|e| format!("Could not create tmp dir: {e}"))?;
    Ok(dir)
}

fn model_path_for(language: &str) -> Result<PathBuf, String> {
    let (name, _, _) = model_spec(language);
    Ok(models_dir()?.join(name))
}

fn model_ready(path: &Path) -> bool {
    match fs::metadata(path) {
        Ok(meta) => {
            let len = meta.len();
            len >= MODEL_MIN_BYTES && len <= MODEL_MAX_BYTES
        }
        Err(_) => false,
    }
}

fn sidecar_candidates(app: &tauri::AppHandle) -> Vec<PathBuf> {
    let mut out = Vec::new();
    let exe_name = if cfg!(windows) {
        "whisper-cli.exe"
    } else {
        "whisper-cli"
    };

    if let Ok(res) = app.path().resource_dir() {
        out.push(res.join(exe_name));
        // Some bundles nest external bins under binaries/
        out.push(res.join("binaries").join(exe_name));
    }

    if let Ok(exe) = std::env::current_exe() {
        if let Some(parent) = exe.parent() {
            out.push(parent.join(exe_name));
            // macOS .app: Contents/MacOS → look next to Frameworks/resources
            if let Some(contents) = parent.parent() {
                out.push(contents.join("Resources").join(exe_name));
                out.push(
                    contents
                        .join("Resources")
                        .join("binaries")
                        .join(exe_name),
                );
            }
        }
    }

    // Dev: src-tauri/binaries/whisper-cli-<triple>
    let triple = current_target_triple();
    let dev = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("binaries");
    let mut named = format!("whisper-cli-{triple}");
    if cfg!(windows) {
        named.push_str(".exe");
    }
    out.push(dev.join(&named));
    out.push(dev.join(exe_name));

    out
}

fn current_target_triple() -> String {
    if let Some(t) = option_env!("TARGET") {
        return t.to_string();
    }
    #[cfg(all(target_os = "macos", target_arch = "aarch64"))]
    {
        return "aarch64-apple-darwin".into();
    }
    #[cfg(all(target_os = "macos", target_arch = "x86_64"))]
    {
        return "x86_64-apple-darwin".into();
    }
    #[cfg(all(target_os = "linux", target_arch = "x86_64"))]
    {
        return "x86_64-unknown-linux-gnu".into();
    }
    #[cfg(all(target_os = "linux", target_arch = "aarch64"))]
    {
        return "aarch64-unknown-linux-gnu".into();
    }
    #[cfg(all(target_os = "windows", target_arch = "x86_64"))]
    {
        return "x86_64-pc-windows-msvc".into();
    }
    #[allow(unreachable_code)]
    "unknown".into()
}

fn find_sidecar(app: &tauri::AppHandle) -> Option<PathBuf> {
    sidecar_candidates(app)
        .into_iter()
        .find(|p| p.is_file())
}

fn resolve_sidecar(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    find_sidecar(app).ok_or_else(|| {
        crate::i18n::t("dictation.sidecarMissing")
    })
}

#[tauri::command]
pub fn whisper_status(app: tauri::AppHandle) -> Result<WhisperStatus, String> {
    let language = stt_language();
    let (model_name, _, _) = model_spec(&language);
    let path = model_path_for(&language)?;
    let model_present = model_ready(&path);
    let sidecar_present = find_sidecar(&app).is_some();
    Ok(WhisperStatus {
        ready: model_present && sidecar_present,
        model_path: model_present.then(|| path.to_string_lossy().to_string()),
        sidecar_present,
        model_present,
        language,
        model_name: model_name.to_string(),
    })
}

#[tauri::command]
pub fn ensure_whisper_model(app: tauri::AppHandle) -> Result<WhisperStatus, String> {
    let _ = resolve_sidecar(&app)?;
    let language = stt_language();
    let (model_name, model_url, _) = model_spec(&language);
    let path = model_path_for(&language)?;
    if model_ready(&path) {
        return whisper_status(app);
    }

    let _ = app.emit(
        "whisper-model-progress",
        crate::i18n::t_vars(
            "dictation.downloadingModel",
            &[("name", model_name)],
        ),
    );

    let client = reqwest::blocking::Client::builder()
        .timeout(std::time::Duration::from_secs(600))
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))?;

    let mut response = client
        .get(model_url)
        .header("User-Agent", "forget-me-note/0.1")
        .send()
        .map_err(|e| format!("Model download failed: {e}"))?;

    if !response.status().is_success() {
        return Err(format!(
            "Model download failed: HTTP {}",
            response.status()
        ));
    }

    let partial = path.with_extension("bin.partial");
    if partial.exists() {
        let _ = fs::remove_file(&partial);
    }

    let mut file = fs::File::create(&partial)
        .map_err(|e| format!("Could not create model file: {e}"))?;

    let mut downloaded: u64 = 0;
    let mut last_emit = 0u64;
    let mut buf = [0u8; 64 * 1024];
    loop {
        let n = response
            .read(&mut buf)
            .map_err(|e| format!("Download read error: {e}"))?;
        if n == 0 {
            break;
        }
        file.write_all(&buf[..n])
            .map_err(|e| format!("Download write error: {e}"))?;
        downloaded += n as u64;
        // Emit every ~8 MB
        if downloaded.saturating_sub(last_emit) >= 8 * 1024 * 1024 {
            last_emit = downloaded;
            let mb = downloaded as f64 / (1024.0 * 1024.0);
            let mb_s = format!("{mb:.0}");
            let _ = app.emit(
                "whisper-model-progress",
                crate::i18n::t_vars("dictation.downloadingProgress", &[("mb", &mb_s)]),
            );
        }
    }
    file.flush().map_err(|e| format!("Flush failed: {e}"))?;
    drop(file);

    let len = fs::metadata(&partial)
        .map_err(|e| format!("Could not stat download: {e}"))?
        .len();
    if len < MODEL_MIN_BYTES || len > MODEL_MAX_BYTES {
        let _ = fs::remove_file(&partial);
        return Err(format!(
            "Downloaded model has unexpected size ({len} bytes)"
        ));
    }

    if path.exists() {
        let _ = fs::remove_file(&path);
    }
    fs::rename(&partial, &path).map_err(|e| format!("Could not finalize model: {e}"))?;

    let _ = app.emit("whisper-model-progress", crate::i18n::t("dictation.modelReady"));
    whisper_status(app)
}

fn unique_tmp_wav() -> Result<PathBuf, String> {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    Ok(tmp_dir()?.join(format!("dictate-{nanos}.wav")))
}

fn run_whisper(
    app: &tauri::AppHandle,
    model: &Path,
    wav: &Path,
) -> Result<String, String> {
    let bin = resolve_sidecar(app)?;
    let language = stt_language();
    let (_, _, lang_flag) = model_spec(&language);
    let output = Command::new(&bin)
        .args([
            "-m",
            &model.to_string_lossy(),
            "-f",
            &wav.to_string_lossy(),
            "-nt",
            "-np",
            "-l",
            lang_flag,
        ])
        .output()
        .map_err(|e| format!("Failed to spawn whisper-cli: {e}"))?;

    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr);
        return Err(format!(
            "whisper-cli exited {}: {err}",
            output.status.code().unwrap_or(-1)
        ));
    }
    Ok(String::from_utf8_lossy(&output.stdout).to_string())
}

fn clean_transcript(raw: &str) -> String {
    let mut lines: Vec<&str> = raw
        .lines()
        .map(str::trim)
        .filter(|l| {
            !l.is_empty()
                && !l.starts_with("whisper_")
                && !l.starts_with("system_info")
                && !l.starts_with("main:")
                && !l.starts_with("ggml_")
                && !l.contains("processing")
                && !l.contains("load time")
                && !l.contains("total time")
        })
        .collect();

    // whisper -np still sometimes prints a leading timestamp-less block;
    // join remaining text lines.
    if lines.len() > 1 {
        // Drop lines that look like "[00:00:00.000 --> ...]" if -nt failed
        lines.retain(|l| !(l.starts_with('[') && l.contains("-->")));
    }

    let text = lines.join(" ").trim().to_string();
    // Collapse whitespace
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn prepare_model(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let _ = resolve_sidecar(app)?;
    let language = stt_language();
    let model = model_path_for(&language)?;
    if !model_ready(&model) {
        return Err(crate::i18n::t("dictation.modelNotInstalled"));
    }
    Ok(model)
}

fn is_whisper_audio_ext(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|e| {
            matches!(
                e.to_ascii_lowercase().as_str(),
                "wav" | "mp3" | "ogg" | "flac"
            )
        })
        .unwrap_or(false)
}

#[tauri::command]
pub fn transcribe_dictation(
    app: tauri::AppHandle,
    wav_base64: String,
) -> Result<String, String> {
    let model = prepare_model(&app)?;

    use base64::Engine;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(wav_base64.trim())
        .map_err(|e| format!("Invalid WAV payload: {e}"))?;

    if bytes.len() < 44 {
        return Err(crate::i18n::t("dictation.audioTooShort"));
    }

    let wav_path = unique_tmp_wav()?;
    fs::write(&wav_path, &bytes).map_err(|e| format!("Could not write temp WAV: {e}"))?;

    let result = run_whisper(&app, &model, &wav_path);
    let _ = fs::remove_file(&wav_path);

    let raw = result?;
    let text = clean_transcript(&raw);
    if text.is_empty() {
        return Err(crate::i18n::t("dictation.noSpeech"));
    }
    Ok(text)
}

/// Transcribe an existing vault media file (wav/mp3/ogg/flac only). Local sidecar only.
#[tauri::command]
pub fn transcribe_media_path(
    app: tauri::AppHandle,
    relative: String,
    state: tauri::State<'_, crate::state::AppState>,
) -> Result<String, String> {
    let model = prepare_model(&app)?;
    let vault = state
        .vault_path
        .lock()
        .clone()
        .ok_or_else(|| "No vault open".to_string())?;

    let cleaned = relative.trim_start_matches("./").replace('\\', "/");
    if !cleaned.starts_with("media/") {
        return Err("Can only transcribe files under media/".into());
    }

    let full = crate::vault::resolve_vault_file(&vault, &cleaned)
        .map_err(|e| e.to_string())?;
    if !full.is_file() {
        return Err(format!("Media not found: {cleaned}"));
    }
    if !is_whisper_audio_ext(&full) {
        return Err(
            "Unsupported audio type — use wav, mp3, ogg, or flac for local transcription".into(),
        );
    }

    let raw = run_whisper(&app, &model, &full)?;
    let text = clean_transcript(&raw);
    if text.is_empty() {
        return Err(crate::i18n::t("dictation.noSpeech"));
    }
    Ok(text)
}
