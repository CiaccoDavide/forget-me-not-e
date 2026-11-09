//! On-device dictation via whisper.cpp sidecar (no cloud STT).

use crate::github::app_data_dir;
use serde::Serialize;
use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{Emitter, Manager};

const HF_BASE: &str = "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/";

#[derive(Debug, Clone, Copy)]
struct ModelVariant {
    filename: &'static str,
    min_bytes: u64,
    max_bytes: u64,
}

/// Per-size HF ggml bounds (generous around published sizes).
fn variant_for(size: &str, english_only: bool) -> ModelVariant {
    match (size, english_only) {
        ("tiny", true) => ModelVariant {
            filename: "ggml-tiny.en.bin",
            min_bytes: 40_000_000,
            max_bytes: 120_000_000,
        },
        ("tiny", false) => ModelVariant {
            filename: "ggml-tiny.bin",
            min_bytes: 40_000_000,
            max_bytes: 120_000_000,
        },
        ("small", true) => ModelVariant {
            filename: "ggml-small.en.bin",
            min_bytes: 300_000_000,
            max_bytes: 600_000_000,
        },
        ("small", false) => ModelVariant {
            filename: "ggml-small.bin",
            min_bytes: 300_000_000,
            max_bytes: 600_000_000,
        },
        (_, true) => ModelVariant {
            filename: "ggml-base.en.bin",
            min_bytes: 100_000_000,
            max_bytes: 200_000_000,
        },
        (_, false) => ModelVariant {
            filename: "ggml-base.bin",
            min_bytes: 100_000_000,
            max_bytes: 200_000_000,
        },
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WhisperStatus {
    pub ready: bool,
    pub model_path: Option<String>,
    pub sidecar_present: bool,
    pub model_present: bool,
    /// Normalized STT language (en, it, es, …, auto).
    pub language: String,
    /// Normalized Whisper size: tiny | base | small.
    pub size: String,
    /// Filename of the model required for the current language + size.
    pub model_name: String,
}

fn stt_language() -> String {
    crate::github::get_stt_language()
}

fn stt_size() -> String {
    crate::github::get_stt_whisper_size()
}

/// (filename, download URL, whisper -l flag, min_bytes, max_bytes)
fn model_spec(
    language: &str,
    size: &str,
) -> (String, String, &'static str, u64, u64) {
    let english_only = language == "en";
    let lang_flag: &'static str = match language {
        "it" => "it",
        "es" => "es",
        "fr" => "fr",
        "de" => "de",
        "pt" => "pt",
        "nl" => "nl",
        "pl" => "pl",
        "ja" => "ja",
        "ko" => "ko",
        "zh" => "zh",
        "ar" => "ar",
        "auto" => "auto",
        _ => "en",
    };
    let v = variant_for(size, english_only);
    let url = format!("{HF_BASE}{}", v.filename);
    (
        v.filename.to_string(),
        url,
        lang_flag,
        v.min_bytes,
        v.max_bytes,
    )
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

fn model_path_for(language: &str, size: &str) -> Result<PathBuf, String> {
    let (name, _, _, _, _) = model_spec(language, size);
    Ok(models_dir()?.join(name))
}

fn model_ready(path: &Path, min_bytes: u64, max_bytes: u64) -> bool {
    match fs::metadata(path) {
        Ok(meta) => {
            let len = meta.len();
            len >= min_bytes && len <= max_bytes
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
    let size = stt_size();
    let (model_name, _, _, min_bytes, max_bytes) = model_spec(&language, &size);
    let path = model_path_for(&language, &size)?;
    let model_present = model_ready(&path, min_bytes, max_bytes);
    let sidecar_present = find_sidecar(&app).is_some();
    Ok(WhisperStatus {
        ready: model_present && sidecar_present,
        model_path: model_present.then(|| path.to_string_lossy().to_string()),
        sidecar_present,
        model_present,
        language,
        size,
        model_name,
    })
}

#[tauri::command(async)]
pub fn ensure_whisper_model(app: tauri::AppHandle) -> Result<WhisperStatus, String> {
    let _ = resolve_sidecar(&app)?;
    let language = stt_language();
    let size = stt_size();
    let (model_name, model_url, _, min_bytes, max_bytes) = model_spec(&language, &size);
    let path = model_path_for(&language, &size)?;
    if model_ready(&path, min_bytes, max_bytes) {
        return whisper_status(app);
    }

    let _ = app.emit(
        "whisper-model-progress",
        crate::i18n::t_vars(
            "dictation.downloadingModel",
            &[("name", &model_name)],
        ),
    );

    let client = reqwest::blocking::Client::builder()
        .timeout(std::time::Duration::from_secs(600))
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))?;

    let mut response = client
        .get(&model_url)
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
    if len < min_bytes || len > max_bytes {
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
    let size = stt_size();
    let (_, _, lang_flag, _, _) = model_spec(&language, &size);
    let mut cmd = Command::new(&bin);
    cmd.args([
            "-m",
            &model.to_string_lossy(),
            "-f",
            &wav.to_string_lossy(),
            "-nt",
            "-np",
            "-l",
            lang_flag,
        ]);
    // Long recordings on the large model can take minutes; cap it (#44).
    let output = crate::proc::output_with_timeout(&mut cmd, None, Duration::from_secs(20 * 60))
        .map_err(|e| format!("whisper-cli: {e}"))?;

    if !output.status.success() {
        return Err(format!(
            "whisper-cli exited {}: {}",
            output.status.code().unwrap_or(-1),
            output.stderr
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
    let size = stt_size();
    let (_, _, _, min_bytes, max_bytes) = model_spec(&language, &size);
    let model = model_path_for(&language, &size)?;
    if !model_ready(&model, min_bytes, max_bytes) {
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

#[tauri::command(async)]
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
#[tauri::command(async)]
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
