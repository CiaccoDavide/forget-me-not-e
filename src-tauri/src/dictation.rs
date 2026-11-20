//! On-device dictation via whisper.cpp sidecar (no cloud STT).
//!
//! On Android the same commands run sherpa-onnx Whisper in-process instead
//! (`crate::sherpa_android`, ADR-0013 / #147); the UI doesn't branch.

use crate::github::app_data_dir;
use parking_lot::Mutex;
use serde::Serialize;
use std::fs;
use std::io::{Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{Emitter, Manager};

/// WAV chunk length for long meeting transcription progress/cancel (#118).
const MEETING_CHUNK_SECS: u64 = 300;

static TRANSCRIBE_CANCEL: Mutex<Option<Arc<AtomicBool>>> = Mutex::new(None);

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
fn model_spec(language: &str, size: &str) -> (String, String, &'static str, u64, u64) {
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
                out.push(contents.join("Resources").join("binaries").join(exe_name));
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
    sidecar_candidates(app).into_iter().find(|p| p.is_file())
}

fn resolve_sidecar(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    find_sidecar(app).ok_or_else(|| crate::i18n::t("dictation.sidecarMissing"))
}

#[tauri::command]
pub fn whisper_status(app: tauri::AppHandle) -> Result<WhisperStatus, String> {
    let language = stt_language();
    let size = stt_size();
    #[cfg(target_os = "android")]
    {
        let _ = &app;
        let models = models_dir()?;
        let size = crate::sherpa_android::whisper_size(&size).to_string();
        let present = crate::sherpa_android::whisper_installed(&models, &size);
        return Ok(WhisperStatus {
            ready: present,
            model_path: present.then(|| {
                crate::sherpa_android::whisper_dir(&models, &size)
                    .to_string_lossy()
                    .to_string()
            }),
            sidecar_present: true, // engine is linked in
            model_present: present,
            model_name: format!("sherpa-onnx-whisper-{size} (int8)"),
            language,
            size,
        });
    }
    #[allow(unreachable_code)]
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

/// Downloads run off the async runtime (#209).
#[tauri::command]
pub async fn ensure_whisper_model(app: tauri::AppHandle) -> Result<WhisperStatus, String> {
    crate::download::off_runtime(move || ensure_whisper_model_blocking(app)).await
}

fn ensure_whisper_model_blocking(app: tauri::AppHandle) -> Result<WhisperStatus, String> {
    #[cfg(target_os = "android")]
    {
        ensure_sherpa_model(&app)?;
        return whisper_status(app);
    }
    #[allow(unreachable_code)]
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
        crate::i18n::t_vars("dictation.downloadingModel", &[("name", &model_name)]),
    );

    // Shared resumable downloader (#71): resumes after drops/restarts,
    // per-chunk timeouts instead of a 10-minute total, cancellable.
    // max_bytes is the catalog upper bound — enough for a determinate bar (#168).
    let spec = crate::download::DownloadSpec {
        url: model_url.clone(),
        dest: path.clone(),
        sha256: None,
        size: Some(max_bytes),
        bearer: None,
    };
    let cancel = crate::download::register("whisper-model");
    let result = crate::download::download(&spec, &cancel, |p| {
        let total = p.total.unwrap_or(max_bytes).max(1);
        let done_mb = format!("{:.0}", p.done as f64 / (1024.0 * 1024.0));
        let total_mb = format!("{:.0}", total as f64 / (1024.0 * 1024.0));
        let _ = app.emit(
            "whisper-model-progress",
            crate::i18n::t_vars(
                "dictation.downloadingProgress",
                &[("done", &done_mb), ("total", &total_mb)],
            ),
        );
    });
    crate::download::unregister("whisper-model");
    result?;

    let len = fs::metadata(&path)
        .map_err(|e| format!("Could not stat download: {e}"))?
        .len();
    if len < min_bytes || len > max_bytes {
        let _ = fs::remove_file(&path);
        return Err(format!(
            "Downloaded model has unexpected size ({len} bytes)"
        ));
    }

    let _ = app.emit(
        "whisper-model-progress",
        crate::i18n::t("dictation.modelReady"),
    );
    whisper_status(app)
}

/// Android: download the three sherpa Whisper files for the configured size.
#[cfg(target_os = "android")]
fn ensure_sherpa_model(app: &tauri::AppHandle) -> Result<(), String> {
    let models = models_dir()?;
    let size = crate::sherpa_android::whisper_size(&stt_size()).to_string();
    if crate::sherpa_android::whisper_installed(&models, &size) {
        return Ok(());
    }
    let dir = crate::sherpa_android::whisper_dir(&models, &size);
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let files = crate::sherpa_android::whisper_files(&size);
    let total: u64 = files.iter().map(|f| f.size).sum();
    let name = format!("sherpa-onnx-whisper-{size}");
    let _ = app.emit(
        "whisper-model-progress",
        crate::i18n::t_vars("dictation.downloadingModel", &[("name", &name)]),
    );
    let mut before = 0u64;
    for f in &files {
        let dest = dir.join(&f.name);
        if fs::metadata(&dest)
            .map(|m| m.len() == f.size)
            .unwrap_or(false)
        {
            before += f.size;
            continue;
        }
        let spec = crate::download::DownloadSpec {
            url: f.url.clone(),
            dest,
            sha256: f.sha256.map(str::to_string),
            size: Some(f.size),
            bearer: None,
        };
        let cancel = crate::download::register("whisper-model");
        let result = crate::download::download(&spec, &cancel, |p| {
            let done_mb = format!("{:.0}", (before + p.done) as f64 / 1_048_576.0);
            let total_mb = format!("{:.0}", total as f64 / 1_048_576.0);
            let _ = app.emit(
                "whisper-model-progress",
                crate::i18n::t_vars(
                    "dictation.downloadingProgress",
                    &[("done", &done_mb), ("total", &total_mb)],
                ),
            );
        });
        crate::download::unregister("whisper-model");
        result?;
        before += f.size;
    }
    if !crate::sherpa_android::whisper_installed(&models, &size) {
        return Err("Downloaded dictation model is incomplete".into());
    }
    let _ = app.emit(
        "whisper-model-progress",
        crate::i18n::t("dictation.modelReady"),
    );
    Ok(())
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
    timestamps: bool,
    cancel: Option<Arc<AtomicBool>>,
) -> Result<String, String> {
    #[cfg(target_os = "android")]
    {
        let _ = (app, model, timestamps, cancel);
        return crate::sherpa_android::transcribe_wav(
            &models_dir()?,
            &stt_size(),
            &stt_language(),
            wav,
        );
    }
    #[allow(unreachable_code)]
    let bin = resolve_sidecar(app)?;
    let language = stt_language();
    let size = stt_size();
    let (_, _, lang_flag, _, _) = model_spec(&language, &size);
    let mut cmd = Command::new(&bin);
    let mut args = vec![
        "-m".to_string(),
        model.to_string_lossy().to_string(),
        "-f".to_string(),
        wav.to_string_lossy().to_string(),
        "-np".to_string(),
        "-l".to_string(),
        lang_flag.to_string(),
    ];
    if !timestamps {
        args.push("-nt".to_string());
    }
    cmd.args(&args);
    // Long recordings on the large model can take minutes; cap it (#44).
    let output = crate::proc::output_with_timeout_cancel(
        &mut cmd,
        None,
        Duration::from_secs(20 * 60),
        cancel,
    )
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
    #[cfg(target_os = "android")]
    {
        let _ = app;
        let models = models_dir()?;
        let size = stt_size();
        if !crate::sherpa_android::whisper_installed(&models, &size) {
            return Err(crate::i18n::t("dictation.modelNotInstalled"));
        }
        return Ok(crate::sherpa_android::whisper_dir(&models, &size));
    }
    #[allow(unreachable_code)]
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
    // Android has no decoder for compressed audio yet: WAV only.
    if cfg!(target_os = "android") {
        return path
            .extension()
            .and_then(|e| e.to_str())
            .is_some_and(|e| e.eq_ignore_ascii_case("wav"));
    }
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
pub fn transcribe_dictation(app: tauri::AppHandle, wav_base64: String) -> Result<String, String> {
    crate::crash::catch_panic(std::panic::AssertUnwindSafe(|| {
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

        let result = run_whisper(&app, &model, &wav_path, false, None);
        let _ = fs::remove_file(&wav_path);

        let raw = result?;
        let text = clean_transcript(&raw);
        if text.is_empty() {
            return Err(crate::i18n::t("dictation.noSpeech"));
        }
        Ok(text)
    }))
}

/// Transcribe an existing vault media file (wav/mp3/ogg/flac only). Local sidecar only.
#[tauri::command(async)]
pub fn transcribe_media_path(
    app: tauri::AppHandle,
    relative: String,
    state: tauri::State<'_, crate::state::AppState>,
) -> Result<String, String> {
    let vault = state
        .vault_path
        .lock()
        .clone()
        .ok_or_else(|| "No vault open".to_string())?;
    crate::crash::catch_panic(std::panic::AssertUnwindSafe(|| {
        let model = prepare_model(&app)?;
        let cleaned = relative.trim_start_matches("./").replace('\\', "/");
        if !cleaned.starts_with("media/") {
            return Err("Can only transcribe files under media/".into());
        }

        let full = crate::vault::resolve_vault_file(&vault, &cleaned).map_err(|e| e.to_string())?;
        if !full.is_file() {
            return Err(format!("Media not found: {cleaned}"));
        }
        if !is_whisper_audio_ext(&full) {
            return Err(
                "Unsupported audio type — use wav, mp3, ogg, or flac for local transcription"
                    .into(),
            );
        }

        let raw = run_whisper(&app, &model, &full, false, None)?;
        let text = clean_transcript(&raw);
        if text.is_empty() {
            return Err(crate::i18n::t("dictation.noSpeech"));
        }
        Ok(text)
    }))
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TranscriptSegment {
    pub start_ms: u64,
    pub end_ms: u64,
    pub text: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TimedTranscript {
    pub segments: Vec<TranscriptSegment>,
    pub text: String,
    pub cancelled: bool,
}

fn parse_ts_hms(raw: &str) -> Option<u64> {
    let parts: Vec<&str> = raw.trim().split(':').collect();
    if parts.len() != 3 {
        return None;
    }
    let h: u64 = parts[0].parse().ok()?;
    let m: u64 = parts[1].parse().ok()?;
    let s_parts: Vec<&str> = parts[2].split('.').collect();
    let s: u64 = s_parts.first()?.parse().ok()?;
    let ms: u64 = if s_parts.len() > 1 {
        let frac = s_parts[1];
        let padded = format!("{:0<3}", &frac[..frac.len().min(3)]);
        padded.parse().unwrap_or(0)
    } else {
        0
    };
    Some(h * 3_600_000 + m * 60_000 + s * 1_000 + ms)
}

/// Parse whisper.cpp timestamp lines: `[00:00:00.000 --> 00:00:04.000]  text`
fn parse_whisper_segments(raw: &str, offset_ms: u64) -> Vec<TranscriptSegment> {
    let mut out = Vec::new();
    for line in raw.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty()
            || trimmed.starts_with("whisper_")
            || trimmed.starts_with("system_info")
            || trimmed.starts_with("main:")
            || trimmed.starts_with("ggml_")
            || trimmed.contains("processing")
            || trimmed.contains("load time")
            || trimmed.contains("total time")
        {
            continue;
        }
        if !(trimmed.starts_with('[') && trimmed.contains("-->")) {
            continue;
        }
        let Some(end_bracket) = trimmed.find(']') else {
            continue;
        };
        let stamp = &trimmed[1..end_bracket];
        let mut ends = stamp.split("-->");
        let Some(start_raw) = ends.next() else {
            continue;
        };
        let Some(end_raw) = ends.next() else {
            continue;
        };
        let Some(start_base) = parse_ts_hms(start_raw.trim()) else {
            continue;
        };
        let start_ms = start_base + offset_ms;
        let end_ms = parse_ts_hms(end_raw.trim())
            .map(|v| v + offset_ms)
            .unwrap_or(start_ms);
        let text = trimmed[end_bracket + 1..].trim();
        if text.is_empty() {
            continue;
        }
        out.push(TranscriptSegment {
            start_ms,
            end_ms,
            text: text.to_string(),
        });
    }
    out
}

struct WavInfo {
    channels: u16,
    sample_rate: u32,
    bits_per_sample: u16,
    data_offset: u64,
    data_bytes: u64,
}

fn read_wav_info(path: &Path) -> Result<WavInfo, String> {
    let mut f = fs::File::open(path).map_err(|e| format!("open wav: {e}"))?;
    let mut header = [0u8; 12];
    f.read_exact(&mut header)
        .map_err(|e| format!("read wav header: {e}"))?;
    if &header[0..4] != b"RIFF" || &header[8..12] != b"WAVE" {
        return Err("Not a RIFF/WAVE file".into());
    }
    let mut channels = 0u16;
    let mut sample_rate = 0u32;
    let mut bits_per_sample = 0u16;
    let mut data_offset = 0u64;
    let mut data_bytes = 0u64;
    loop {
        let mut chunk_hdr = [0u8; 8];
        if f.read_exact(&mut chunk_hdr).is_err() {
            break;
        }
        let id = &chunk_hdr[0..4];
        let size =
            u32::from_le_bytes([chunk_hdr[4], chunk_hdr[5], chunk_hdr[6], chunk_hdr[7]]) as u64;
        let pos = f.stream_position().map_err(|e| e.to_string())?;
        if id == b"fmt " {
            let mut fmt = vec![0u8; size as usize];
            f.read_exact(&mut fmt)
                .map_err(|e| format!("read fmt: {e}"))?;
            if fmt.len() < 16 {
                return Err("Malformed WAV fmt chunk".into());
            }
            let format = u16::from_le_bytes([fmt[0], fmt[1]]);
            if format != 1 {
                return Err("Only PCM WAV can be chunked for meeting capture".into());
            }
            channels = u16::from_le_bytes([fmt[2], fmt[3]]);
            sample_rate = u32::from_le_bytes([fmt[4], fmt[5], fmt[6], fmt[7]]);
            bits_per_sample = u16::from_le_bytes([fmt[14], fmt[15]]);
        } else if id == b"data" {
            data_offset = pos;
            data_bytes = size;
            break;
        } else {
            f.seek(SeekFrom::Current(size as i64))
                .map_err(|e| e.to_string())?;
        }
        // WAV chunks are word-aligned
        if size % 2 == 1 {
            let _ = f.seek(SeekFrom::Current(1));
        }
    }
    if sample_rate == 0 || channels == 0 || bits_per_sample == 0 || data_bytes == 0 {
        return Err("Incomplete WAV header".into());
    }
    Ok(WavInfo {
        channels,
        sample_rate,
        bits_per_sample,
        data_offset,
        data_bytes,
    })
}

fn write_wav_chunk(
    src: &Path,
    info: &WavInfo,
    start_byte: u64,
    byte_len: u64,
    dest: &Path,
) -> Result<(), String> {
    let mut input = fs::File::open(src).map_err(|e| e.to_string())?;
    input
        .seek(SeekFrom::Start(info.data_offset + start_byte))
        .map_err(|e| e.to_string())?;
    let mut pcm = vec![0u8; byte_len as usize];
    input.read_exact(&mut pcm).map_err(|e| e.to_string())?;

    let block_align = (info.channels as u32 * info.bits_per_sample as u32) / 8;
    let byte_rate = info.sample_rate * block_align;
    let mut out = fs::File::create(dest).map_err(|e| e.to_string())?;
    let data_size = pcm.len() as u32;
    let mut hdr = Vec::with_capacity(44);
    hdr.extend_from_slice(b"RIFF");
    hdr.extend_from_slice(&(36 + data_size).to_le_bytes());
    hdr.extend_from_slice(b"WAVE");
    hdr.extend_from_slice(b"fmt ");
    hdr.extend_from_slice(&16u32.to_le_bytes());
    hdr.extend_from_slice(&1u16.to_le_bytes());
    hdr.extend_from_slice(&info.channels.to_le_bytes());
    hdr.extend_from_slice(&info.sample_rate.to_le_bytes());
    hdr.extend_from_slice(&byte_rate.to_le_bytes());
    hdr.extend_from_slice(&(block_align as u16).to_le_bytes());
    hdr.extend_from_slice(&info.bits_per_sample.to_le_bytes());
    hdr.extend_from_slice(b"data");
    hdr.extend_from_slice(&data_size.to_le_bytes());
    out.write_all(&hdr).map_err(|e| e.to_string())?;
    out.write_all(&pcm).map_err(|e| e.to_string())?;
    Ok(())
}

fn emit_tx_progress(app: &tauri::AppHandle, message: &str) {
    let _ = app.emit("whisper-transcribe-progress", message);
}

fn begin_transcribe_cancel() -> Arc<AtomicBool> {
    let flag = Arc::new(AtomicBool::new(false));
    *TRANSCRIBE_CANCEL.lock() = Some(flag.clone());
    flag
}

fn end_transcribe_cancel() {
    *TRANSCRIBE_CANCEL.lock() = None;
}

/// Cancel a running timed / chunked transcription (#118).
#[tauri::command]
pub fn cancel_whisper_transcribe() -> bool {
    TRANSCRIBE_CANCEL
        .lock()
        .as_ref()
        .map(|f| {
            f.store(true, Ordering::SeqCst);
            true
        })
        .unwrap_or(false)
}

fn join_segment_text(segments: &[TranscriptSegment]) -> String {
    segments
        .iter()
        .map(|s| s.text.as_str())
        .filter(|t| !t.is_empty())
        .collect::<Vec<_>>()
        .join(" ")
}

fn transcribe_file_timed(
    app: &tauri::AppHandle,
    model: &Path,
    full: &Path,
) -> Result<TimedTranscript, String> {
    let cancel = begin_transcribe_cancel();
    let result = (|| {
        let ext = full
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("")
            .to_ascii_lowercase();

        // PCM WAV → chunk for progress/cancel on long meetings.
        if ext == "wav" {
            if let Ok(info) = read_wav_info(full) {
                let frame_bytes = (info.channels as u64) * (info.bits_per_sample as u64 / 8).max(1);
                let chunk_frames = (info.sample_rate as u64) * MEETING_CHUNK_SECS;
                let chunk_bytes = chunk_frames * frame_bytes;
                if chunk_bytes > 0 && info.data_bytes > chunk_bytes {
                    let total_chunks = info.data_bytes.div_ceil(chunk_bytes).max(1);
                    let mut all = Vec::new();
                    let mut index = 0u64;
                    let mut offset_bytes = 0u64;
                    while offset_bytes < info.data_bytes {
                        if cancel.load(Ordering::SeqCst) {
                            return Ok(TimedTranscript {
                                text: join_segment_text(&all),
                                segments: all,
                                cancelled: true,
                            });
                        }
                        index += 1;
                        let take = (info.data_bytes - offset_bytes).min(chunk_bytes);
                        // Align to frame
                        let take = take - (take % frame_bytes.max(1));
                        if take == 0 {
                            break;
                        }
                        emit_tx_progress(
                            app,
                            &format!("Transcribing chunk {index}/{total_chunks}…"),
                        );
                        let tmp = tmp_dir()?.join(format!(
                            "meeting-chunk-{}-{}.wav",
                            SystemTime::now()
                                .duration_since(UNIX_EPOCH)
                                .map(|d| d.as_nanos())
                                .unwrap_or(0),
                            index
                        ));
                        write_wav_chunk(full, &info, offset_bytes, take, &tmp)?;
                        let offset_ms = (offset_bytes / frame_bytes.max(1)) * 1000
                            / info.sample_rate.max(1) as u64;
                        let raw = match run_whisper(app, model, &tmp, true, Some(cancel.clone())) {
                            Ok(r) => r,
                            Err(e) if e.contains("cancelled") => {
                                let _ = fs::remove_file(&tmp);
                                return Ok(TimedTranscript {
                                    text: join_segment_text(&all),
                                    segments: all,
                                    cancelled: true,
                                });
                            }
                            Err(e) => {
                                let _ = fs::remove_file(&tmp);
                                return Err(e);
                            }
                        };
                        let _ = fs::remove_file(&tmp);
                        all.extend(parse_whisper_segments(&raw, offset_ms));
                        offset_bytes += take;
                    }
                    if all.is_empty() && !cancel.load(Ordering::SeqCst) {
                        return Err(crate::i18n::t("dictation.noSpeech"));
                    }
                    return Ok(TimedTranscript {
                        text: join_segment_text(&all),
                        segments: all,
                        cancelled: cancel.load(Ordering::SeqCst),
                    });
                }
            }
        }

        emit_tx_progress(app, "Transcribing…");
        let raw = match run_whisper(app, model, full, true, Some(cancel.clone())) {
            Ok(r) => r,
            Err(e) if e.contains("cancelled") => {
                return Ok(TimedTranscript {
                    segments: vec![],
                    text: String::new(),
                    cancelled: true,
                });
            }
            Err(e) => return Err(e),
        };
        let segments = parse_whisper_segments(&raw, 0);
        if segments.is_empty() {
            // Fallback: no timestamps in output — treat as one block.
            let text = clean_transcript(&raw);
            if text.is_empty() {
                return Err(crate::i18n::t("dictation.noSpeech"));
            }
            return Ok(TimedTranscript {
                segments: vec![TranscriptSegment {
                    start_ms: 0,
                    end_ms: 0,
                    text: text.clone(),
                }],
                text,
                cancelled: false,
            });
        }
        Ok(TimedTranscript {
            text: join_segment_text(&segments),
            segments,
            cancelled: false,
        })
    })();
    end_transcribe_cancel();
    result
}

/// Timed / chunked transcription for meeting capture (#118). Emits
/// `whisper-transcribe-progress`; cancel via `cancel_whisper_transcribe`.
#[tauri::command(async)]
pub fn transcribe_media_timed(
    app: tauri::AppHandle,
    relative: String,
    state: tauri::State<'_, crate::state::AppState>,
) -> Result<TimedTranscript, String> {
    let vault = state
        .vault_path
        .lock()
        .clone()
        .ok_or_else(|| "No vault open".to_string())?;
    if cfg!(target_os = "android") {
        // Timestamped meeting transcripts need segment timestamps from the
        // in-process engine; not wired yet (#147 scope: dictation + read aloud).
        return Err("Timed transcription isn't available on Android yet".into());
    }
    crate::crash::catch_panic(std::panic::AssertUnwindSafe(|| {
        let model = prepare_model(&app)?;
        let cleaned = relative.trim_start_matches("./").replace('\\', "/");
        if !cleaned.starts_with("media/") {
            return Err("Can only transcribe files under media/".into());
        }
        let full = crate::vault::resolve_vault_file(&vault, &cleaned).map_err(|e| e.to_string())?;
        if !full.is_file() {
            return Err(format!("Media not found: {cleaned}"));
        }
        if !is_whisper_audio_ext(&full) {
            return Err(
                "Unsupported audio type — use wav, mp3, ogg, or flac for local transcription"
                    .into(),
            );
        }
        transcribe_file_timed(&app, &model, &full)
    }))
}

#[cfg(test)]
mod timed_tests {
    use super::*;

    #[test]
    fn parses_whisper_timestamp_line() {
        let raw = "[00:00:01.500 --> 00:00:04.000]  Hello there\nmain: stuff\n";
        let segs = parse_whisper_segments(raw, 60_000);
        assert_eq!(segs.len(), 1);
        assert_eq!(segs[0].start_ms, 61_500);
        assert_eq!(segs[0].end_ms, 64_000);
        assert_eq!(segs[0].text, "Hello there");
    }

    #[test]
    fn parse_ts_hms_basic() {
        assert_eq!(parse_ts_hms("00:01:30.000"), Some(90_000));
        assert_eq!(parse_ts_hms("1:00:00.5"), Some(3_600_500));
    }
}
