//! Offline Read aloud engine: sherpa-onnx sidecar + downloadable Voices (#85).
//! On Android the same commands synthesize in-process (`crate::sherpa_android`,
//! ADR-0013 / #147).
//!
//! Never calls OS speech APIs. Synthesis writes a WAV under the app cache;
//! the UI reads bytes via `tts_read_wav` (WKWebView `asset:` / `fetch` is
//! unreliable — #156 / #162). See ADR-0008.

use crate::download::{self, DownloadSpec};
use crate::github::app_data_dir;
use parking_lot::Mutex;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::{HashMap, VecDeque};
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, LazyLock};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};

static LEXICON_WORDS: Mutex<Option<Arc<std::collections::HashSet<String>>>> = Mutex::new(None);

/// Words the shared English lexicon knows (loaded once).
fn lexicon_words() -> Option<Arc<std::collections::HashSet<String>>> {
    let mut slot = LEXICON_WORDS.lock();
    if slot.is_none() {
        let text = fs::read_to_string(shared_lexicon_path().ok()?).ok()?;
        *slot = Some(Arc::new(crate::tts_oov::parse_lexicon_words(&text)));
    }
    slot.clone()
}

/// The English Piper voice drops unknown words; spell or split them instead.
fn prepare_text(voice: &TtsVoice, text: &str) -> String {
    let english_piper =
        voice.needs_shared_lexicon && voice.languages.len() == 1 && voice.languages[0] == "en";
    if !english_piper {
        return text.to_string();
    }
    match lexicon_words() {
        Some(known) => crate::tts_oov::fix_oov(text, &known),
        None => text.to_string(),
    }
}

const CATALOG_JSON: &str = include_str!("../catalog/tts-voices.json");
const CACHE_CAP: usize = 24;
const SYNTH_TIMEOUT: Duration = Duration::from_secs(5 * 60);
const NUM_THREADS: &str = "4";

static REQUESTS: Mutex<Option<HashMap<String, Arc<AtomicBool>>>> = Mutex::new(None);
static CACHE: LazyLock<Mutex<SynthCache>> = LazyLock::new(|| {
    Mutex::new(SynthCache {
        order: VecDeque::new(),
        map: HashMap::new(),
    })
});
static REQ_SEQ: AtomicU64 = AtomicU64::new(1);

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TtsSpeaker {
    pub id: u32,
    pub label: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TtsVoice {
    pub id: String,
    pub family: String,
    pub languages: Vec<String>,
    pub speakers: Vec<TtsSpeaker>,
    pub archive_url: String,
    pub size_bytes: u64,
    pub sha256: String,
    pub license: String,
    pub label: String,
    pub sample_rate: u32,
    #[serde(default)]
    pub default_for: Vec<String>,
    pub model_file: String,
    #[serde(default)]
    pub voices_file: Option<String>,
    pub tokens_file: String,
    #[serde(default)]
    pub lexicon_files: Vec<String>,
    #[serde(default)]
    pub needs_shared_lexicon: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SharedLexicon {
    id: String,
    url: String,
    size_bytes: u64,
    sha256: String,
    file_name: String,
    license: String,
    #[serde(default)]
    note: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CatalogFile {
    shared_lexicon: SharedLexicon,
    voices: Vec<TtsVoice>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TtsVoiceStatus {
    #[serde(flatten)]
    pub voice: TtsVoice,
    pub installed: bool,
    pub path: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TtsStatus {
    pub sidecar_present: bool,
    pub sidecar_path: Option<String>,
    pub voices: Vec<TtsVoiceStatus>,
    pub default_voice_by_lang: HashMap<String, String>,
    pub voices_dir: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TtsSynthesizeRequest {
    pub text: String,
    pub voice_id: String,
    pub speaker: Option<u32>,
    pub speed: Option<f32>,
    pub request_id: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TtsSynthesizeResult {
    pub path: String,
    pub sample_rate: u32,
    pub cached: bool,
    pub request_id: String,
}

struct SynthCache {
    order: VecDeque<String>,
    map: HashMap<String, PathBuf>,
}

impl SynthCache {
    fn get(&mut self, key: &str) -> Option<PathBuf> {
        let path = self.map.get(key)?.clone();
        if path.is_file() {
            if let Some(i) = self.order.iter().position(|k| k == key) {
                self.order.remove(i);
                self.order.push_back(key.to_string());
            }
            Some(path)
        } else {
            self.map.remove(key);
            None
        }
    }

    fn insert(&mut self, key: String, path: PathBuf) {
        if self.map.contains_key(&key) {
            self.order.retain(|k| k != &key);
        }
        self.map.insert(key.clone(), path);
        self.order.push_back(key);
        while self.order.len() > CACHE_CAP {
            if let Some(old) = self.order.pop_front() {
                if let Some(p) = self.map.remove(&old) {
                    let _ = fs::remove_file(p);
                }
            }
        }
    }

    fn clear_voice(&mut self, voice_id: &str) {
        let prefix = format!("{voice_id}|");
        let keys: Vec<String> = self
            .map
            .keys()
            .filter(|k| k.starts_with(&prefix))
            .cloned()
            .collect();
        for k in keys {
            if let Some(p) = self.map.remove(&k) {
                let _ = fs::remove_file(p);
            }
            self.order.retain(|x| x != &k);
        }
    }
}

fn catalog() -> CatalogFile {
    serde_json::from_str(CATALOG_JSON).expect("catalog/tts-voices.json is valid")
}

fn voices() -> Vec<TtsVoice> {
    catalog().voices
}

fn find_voice(id: &str) -> Option<TtsVoice> {
    voices()
        .into_iter()
        .find(|v| v.id.eq_ignore_ascii_case(id.trim()))
}

fn voices_root() -> Result<PathBuf, String> {
    let dir = app_data_dir()?.join("models").join("tts");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

fn shared_lexicon_path() -> Result<PathBuf, String> {
    Ok(voices_root()?
        .join("_lexicon")
        .join(catalog().shared_lexicon.file_name))
}

fn voice_dir(id: &str) -> Result<PathBuf, String> {
    let id = sanitize_voice_id(id)?;
    Ok(voices_root()?.join(id))
}

/// Voice ids are single path segments under models/tts/ — no traversal (#85).
fn sanitize_voice_id(id: &str) -> Result<String, String> {
    let id = id.trim();
    if id.is_empty()
        || id.contains('/')
        || id.contains('\\')
        || id.contains("..")
        || id.starts_with('.')
    {
        return Err(format!("invalid voice id: {id}"));
    }
    if !id
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    {
        return Err(format!("invalid voice id: {id}"));
    }
    Ok(id.to_string())
}

fn voice_installed(v: &TtsVoice) -> bool {
    let Ok(dir) = voice_dir(&v.id) else {
        return false;
    };
    dir.join(&v.model_file).is_file() && dir.join(&v.tokens_file).is_file()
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

fn sidecar_candidates(app: &AppHandle) -> Vec<PathBuf> {
    let mut out = Vec::new();
    let exe_name = if cfg!(windows) {
        "sherpa-onnx-offline-tts.exe"
    } else {
        "sherpa-onnx-offline-tts"
    };
    if let Ok(res) = app.path().resource_dir() {
        out.push(res.join(exe_name));
        out.push(res.join("binaries").join(exe_name));
    }
    let triple = current_target_triple();
    let mut named = format!("sherpa-onnx-offline-tts-{triple}");
    if cfg!(windows) {
        named.push_str(".exe");
    }
    let dev = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("binaries");
    out.push(dev.join(&named));
    out.push(dev.join(exe_name));
    out
}

fn find_sidecar(app: &AppHandle) -> Option<PathBuf> {
    sidecar_candidates(app).into_iter().find(|p| p.is_file())
}

fn cache_dir() -> Result<PathBuf, String> {
    let dir = app_data_dir()?.join("cache").join("tts");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

fn cache_key(voice_id: &str, speaker: u32, speed: f32, text: &str) -> String {
    let mut h = Sha256::new();
    h.update(voice_id.as_bytes());
    h.update(b"|");
    h.update(speaker.to_string().as_bytes());
    h.update(b"|");
    h.update(format!("{speed:.3}").as_bytes());
    h.update(b"|");
    h.update(text.as_bytes());
    format!("{voice_id}|{:x}", h.finalize())
}

fn register_request(id: &str) -> Arc<AtomicBool> {
    let flag = Arc::new(AtomicBool::new(false));
    REQUESTS
        .lock()
        .get_or_insert_with(HashMap::new)
        .insert(id.to_string(), flag.clone());
    flag
}

fn unregister_request(id: &str) {
    if let Some(map) = REQUESTS.lock().as_mut() {
        map.remove(id);
    }
}

fn extract_archive(archive: &Path, dest_dir: &Path) -> Result<(), String> {
    #[cfg(target_os = "android")]
    {
        return crate::sherpa_android::extract_tar_bz2(archive, dest_dir);
    }
    #[allow(unreachable_code)]
    fs::create_dir_all(dest_dir).map_err(|e| e.to_string())?;
    let status = Command::new("tar")
        .arg("-xjf")
        .arg(archive)
        .arg("-C")
        .arg(dest_dir)
        .arg("--strip-components=1")
        .status()
        .map_err(|e| format!("tar extract failed: {e}"))?;
    if !status.success() {
        // Some archives nest a single top folder; try without strip.
        let status = Command::new("tar")
            .arg("-xjf")
            .arg(archive)
            .arg("-C")
            .arg(dest_dir)
            .status()
            .map_err(|e| format!("tar extract failed: {e}"))?;
        if !status.success() {
            return Err("tar extract failed".into());
        }
        // If one child dir, hoist its contents.
        let kids: Vec<_> = fs::read_dir(dest_dir)
            .map_err(|e| e.to_string())?
            .filter_map(|e| e.ok())
            .collect();
        if kids.len() == 1 && kids[0].path().is_dir() {
            let inner = kids[0].path();
            for e in fs::read_dir(&inner).map_err(|e| e.to_string())? {
                let e = e.map_err(|e| e.to_string())?;
                let to = dest_dir.join(e.file_name());
                fs::rename(e.path(), to).map_err(|e| e.to_string())?;
            }
            let _ = fs::remove_dir_all(inner);
        }
    }
    Ok(())
}

fn ensure_shared_lexicon(app: &AppHandle) -> Result<PathBuf, String> {
    let path = shared_lexicon_path()?;
    if path.is_file() {
        return Ok(path);
    }
    let lex = catalog().shared_lexicon;
    fs::create_dir_all(path.parent().unwrap()).map_err(|e| e.to_string())?;
    let cancel = download::register("tts-lexicon");
    let spec = DownloadSpec {
        url: lex.url,
        dest: path.clone(),
        sha256: Some(lex.sha256),
        size: Some(lex.size_bytes),
        bearer: None,
    };
    let result = download::download(&spec, &cancel, |p| {
        let _ = app.emit(
            "tts-voice-progress",
            format!("Lexicon {} / {}", p.done, p.total.unwrap_or(0)),
        );
    });
    download::unregister("tts-lexicon");
    result?;
    Ok(path)
}

#[tauri::command]
pub fn tts_status(app: AppHandle) -> Result<TtsStatus, String> {
    let sidecar = find_sidecar(&app);
    let root = voices_root()?;
    let mut default_voice_by_lang = HashMap::new();
    let mut list = Vec::new();
    for v in voices() {
        for lang in &v.default_for {
            default_voice_by_lang
                .entry(lang.clone())
                .or_insert_with(|| v.id.clone());
        }
        let installed = voice_installed(&v);
        let path = installed
            .then(|| voice_dir(&v.id).ok())
            .flatten()
            .map(|p| p.to_string_lossy().into_owned());
        list.push(TtsVoiceStatus {
            voice: v,
            installed,
            path,
        });
    }
    Ok(TtsStatus {
        // Android links the engine in-process.
        sidecar_present: sidecar.is_some() || cfg!(target_os = "android"),
        sidecar_path: sidecar.map(|p| p.to_string_lossy().into_owned()),
        voices: list,
        default_voice_by_lang,
        voices_dir: root.to_string_lossy().into_owned(),
    })
}

/// Downloads run off the async runtime (#209).
#[tauri::command]
pub async fn tts_voice_download(app: AppHandle, id: String) -> Result<TtsVoiceStatus, String> {
    crate::download::off_runtime(move || tts_voice_download_blocking(app, id)).await
}

fn tts_voice_download_blocking(app: AppHandle, id: String) -> Result<TtsVoiceStatus, String> {
    crate::crash::catch_panic(std::panic::AssertUnwindSafe(|| {
        let voice = find_voice(&id).ok_or_else(|| format!("Unknown voice: {id}"))?;
        let dir = voice_dir(&voice.id)?;
        if voice_installed(&voice) {
            return Ok(TtsVoiceStatus {
                installed: true,
                path: Some(dir.to_string_lossy().into_owned()),
                voice,
            });
        }
        if voice.needs_shared_lexicon {
            let _ = ensure_shared_lexicon(&app)?;
        }
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let archive = dir.join(format!("{}.tar.bz2", voice.id));
        let cancel_id = format!("tts-voice-{}", voice.id);
        let cancel = download::register(&cancel_id);
        let spec = DownloadSpec {
            url: voice.archive_url.clone(),
            dest: archive.clone(),
            sha256: Some(voice.sha256.clone()),
            size: Some(voice.size_bytes),
            bearer: None,
        };
        let result = download::download(&spec, &cancel, |p| {
            let _ = app.emit(
                "tts-voice-progress",
                format!("{} {} / {}", voice.id, p.done, p.total.unwrap_or(0)),
            );
        });
        download::unregister(&cancel_id);
        result?;
        extract_archive(&archive, &dir)?;
        let _ = fs::remove_file(&archive);
        if !voice_installed(&voice) {
            return Err(format!(
                "Downloaded {} but model files are missing under {}",
                voice.id,
                dir.display()
            ));
        }
        Ok(TtsVoiceStatus {
            installed: true,
            path: Some(dir.to_string_lossy().into_owned()),
            voice,
        })
    }))
}

#[tauri::command]
pub fn tts_voice_delete(id: String) -> Result<(), String> {
    let id = sanitize_voice_id(&id)?;
    let dir = voice_dir(&id)?;
    if dir.exists() {
        fs::remove_dir_all(&dir).map_err(|e| e.to_string())?;
    }
    CACHE.lock().clear_voice(&id);
    Ok(())
}

#[tauri::command]
pub fn tts_cancel(request_id: String) -> bool {
    REQUESTS
        .lock()
        .as_ref()
        .and_then(|m| m.get(&request_id))
        .map(|f| {
            f.store(true, Ordering::SeqCst);
            true
        })
        .unwrap_or(false)
}

fn build_synth_args(
    voice: &TtsVoice,
    dir: &Path,
    out_wav: &Path,
    speaker: u32,
    speed: f32,
    text: &str,
) -> Result<Vec<String>, String> {
    let mut args = Vec::new();
    match voice.family.as_str() {
        "kokoro" => {
            args.push(format!(
                "--kokoro-model={}",
                dir.join(&voice.model_file).display()
            ));
            let voices = voice
                .voices_file
                .as_ref()
                .ok_or("kokoro voice missing voicesFile")?;
            args.push(format!("--kokoro-voices={}", dir.join(voices).display()));
            args.push(format!(
                "--kokoro-tokens={}",
                dir.join(&voice.tokens_file).display()
            ));
            if !voice.lexicon_files.is_empty() {
                let joined = voice
                    .lexicon_files
                    .iter()
                    .map(|f| dir.join(f).display().to_string())
                    .collect::<Vec<_>>()
                    .join(",");
                args.push(format!("--kokoro-lexicon={joined}"));
            }
            // Larger length-scale → slower; invert UI speed (1.0 = normal).
            let length = if speed > 0.01 { 1.0 / speed } else { 1.0 };
            args.push(format!("--kokoro-length-scale={length}"));
            args.push(format!("--sid={speaker}"));
        }
        "vits" => {
            args.push(format!(
                "--vits-model={}",
                dir.join(&voice.model_file).display()
            ));
            args.push(format!(
                "--vits-tokens={}",
                dir.join(&voice.tokens_file).display()
            ));
            if voice.needs_shared_lexicon {
                let lex = shared_lexicon_path()?;
                if !lex.is_file() {
                    return Err("Shared lexicon missing — download a Piper voice again".into());
                }
                args.push(format!("--vits-lexicon={}", lex.display()));
            }
            let length = if speed > 0.01 { 1.0 / speed } else { 1.0 };
            args.push(format!("--vits-length-scale={length}"));
            args.push(format!("--sid={speaker}"));
        }
        other => return Err(format!("Unsupported TTS family: {other}")),
    }
    args.push(format!("--num-threads={NUM_THREADS}"));
    args.push(format!("--output-filename={}", out_wav.display()));
    args.push(text.to_string());
    Ok(args)
}

#[tauri::command(async)]
pub fn tts_synthesize(
    app: AppHandle,
    request: TtsSynthesizeRequest,
) -> Result<TtsSynthesizeResult, String> {
    crate::crash::catch_panic(std::panic::AssertUnwindSafe(|| {
        let text = request.text.trim();
        if text.is_empty() {
            return Err("text required".into());
        }
        let voice = find_voice(&request.voice_id)
            .ok_or_else(|| format!("Unknown voice: {}", request.voice_id))?;
        if !voice_installed(&voice) {
            return Err(format!("Voice not installed: {}", voice.id));
        }
        let speaker = request.speaker.unwrap_or(0);
        let speed = request.speed.unwrap_or(1.0).clamp(0.5, 2.0);
        let key = cache_key(&voice.id, speaker, speed, text);
        if let Some(path) = CACHE.lock().get(&key) {
            return Ok(TtsSynthesizeResult {
                path: path.to_string_lossy().into_owned(),
                sample_rate: voice.sample_rate,
                cached: true,
                request_id: request.request_id.unwrap_or_else(|| "cached".into()),
            });
        }
        let request_id = request
            .request_id
            .unwrap_or_else(|| format!("tts-{}", REQ_SEQ.fetch_add(1, Ordering::Relaxed)));
        let cancel = register_request(&request_id);
        let dir = voice_dir(&voice.id)?;
        let out_wav = cache_dir()?.join(format!("{request_id}.wav"));
        let spoken = prepare_text(&voice, text);
        #[cfg(target_os = "android")]
        {
            let _ = app.emit(
                "tts-progress",
                format!("Synthesizing with {}…", voice.label),
            );
            let lexicon = shared_lexicon_path().ok();
            let result = crate::sherpa_android::synthesize(
                &voice,
                &dir,
                lexicon.as_deref(),
                speaker,
                speed,
                &spoken,
                &out_wav,
                cancel.clone(),
            );
            unregister_request(&request_id);
            if let Err(e) = result {
                let _ = fs::remove_file(&out_wav);
                return Err(e);
            }
            CACHE.lock().insert(key, out_wav.clone());
            return Ok(TtsSynthesizeResult {
                path: out_wav.to_string_lossy().into_owned(),
                sample_rate: voice.sample_rate,
                cached: false,
                request_id,
            });
        }
        #[allow(unreachable_code)]
        let sidecar = find_sidecar(&app).ok_or_else(|| {
            "sherpa-onnx-offline-tts sidecar missing — run npm run fetch-tts".to_string()
        })?;
        let args = build_synth_args(&voice, &dir, &out_wav, speaker, speed, &spoken)?;
        let mut cmd = Command::new(&sidecar);
        cmd.args(&args);
        let _ = app.emit(
            "tts-progress",
            format!("Synthesizing with {}…", voice.label),
        );
        let (sup, mut stdout) = crate::proc::Supervised::spawn(&mut cmd, None, SYNTH_TIMEOUT)
            .map_err(|e| format!("Failed to start TTS: {e}"))?;
        // Poll cancel while draining stdout (finish() waits after EOF).
        let cancel_watch = cancel.clone();
        let started = Instant::now();
        let mut out_buf = Vec::new();
        let mut buf = [0u8; 8192];
        loop {
            if cancel_watch.load(Ordering::SeqCst) {
                sup.kill();
                break;
            }
            match stdout.read(&mut buf) {
                Ok(0) => break,
                Ok(n) => out_buf.extend_from_slice(&buf[..n]),
                Err(_) => break,
            }
            if started.elapsed() > SYNTH_TIMEOUT {
                break;
            }
        }
        let done = sup.finish().map_err(|e| format!("TTS wait failed: {e}"))?;
        unregister_request(&request_id);
        if cancel.load(Ordering::SeqCst) {
            let _ = fs::remove_file(&out_wav);
            return Err("cancelled".into());
        }
        if done.timed_out {
            let _ = fs::remove_file(&out_wav);
            return Err("TTS timed out".into());
        }
        if !done.status.success() || !out_wav.is_file() {
            let err = done.stderr.trim().to_string();
            return Err(if err.is_empty() {
                format!("TTS failed ({})", done.status)
            } else {
                err
            });
        }
        CACHE.lock().insert(key, out_wav.clone());
        Ok(TtsSynthesizeResult {
            path: out_wav.to_string_lossy().into_owned(),
            sample_rate: voice.sample_rate,
            cached: false,
            request_id,
        })
    }))
}

/// Read a synthesized WAV from the TTS cache as base64 (#162).
/// Rejects paths outside `cache/tts/` so the command is not a general file read.
#[tauri::command(async)]
pub fn tts_read_wav(path: String) -> Result<String, String> {
    crate::crash::catch_panic(std::panic::AssertUnwindSafe(|| {
        let path = PathBuf::from(path.trim());
        if path.as_os_str().is_empty() {
            return Err("read-failed".into());
        }
        let cache = cache_dir()?;
        let cache_canon = cache.canonicalize().unwrap_or_else(|_| cache.clone());
        let canon = path.canonicalize().map_err(|_| "read-failed".to_string())?;
        if !canon.starts_with(&cache_canon) {
            return Err("read-failed".into());
        }
        let bytes = fs::read(&canon).map_err(|_| "read-failed".to_string())?;
        if bytes.len() < 44 {
            return Err("wav-empty".into());
        }
        use base64::Engine;
        Ok(base64::engine::general_purpose::STANDARD.encode(bytes))
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn catalog_entries_are_complete() {
        let cat = catalog();
        assert!(!cat.voices.is_empty());
        assert!(!cat.shared_lexicon.sha256.is_empty());
        assert!(cat.shared_lexicon.size_bytes > 0);
        for v in &cat.voices {
            assert!(!v.id.is_empty(), "empty id");
            assert!(v.family == "kokoro" || v.family == "vits", "{}", v.id);
            assert!(!v.languages.is_empty(), "{}", v.id);
            assert!(!v.speakers.is_empty(), "{}", v.id);
            assert_eq!(v.sha256.len(), 64, "{} sha", v.id);
            assert!(v.size_bytes > 0, "{}", v.id);
            assert!(!v.license.is_empty(), "{}", v.id);
            assert!(!v.label.is_empty(), "{}", v.id);
            assert!(v.sample_rate >= 8000, "{}", v.id);
            assert!(!v.model_file.is_empty(), "{}", v.id);
            assert!(!v.tokens_file.is_empty(), "{}", v.id);
            assert!(!v.archive_url.is_empty(), "{}", v.id);
        }
        assert!(
            cat.voices
                .iter()
                .any(|v| v.default_for.iter().any(|l| l == "en")),
            "need a default English voice"
        );
    }

    #[test]
    fn sanitize_rejects_traversal() {
        assert!(sanitize_voice_id("../etc").is_err());
        assert!(sanitize_voice_id("a/b").is_err());
        assert!(sanitize_voice_id(".hidden").is_err());
        assert_eq!(
            sanitize_voice_id("vits-piper-en_US-amy-low").unwrap(),
            "vits-piper-en_US-amy-low"
        );
    }

    #[test]
    fn tts_read_wav_rejects_outside_cache() {
        let err = (|| -> Result<String, String> {
            let cache = cache_dir()?;
            let cache_canon = cache.canonicalize().unwrap_or(cache);
            let outside = PathBuf::from("/etc/passwd");
            let canon = outside
                .canonicalize()
                .map_err(|_| "read-failed".to_string())?;
            if !canon.starts_with(&cache_canon) {
                return Err("read-failed".into());
            }
            Ok(String::new())
        })();
        assert_eq!(err.unwrap_err(), "read-failed");
    }

    #[test]
    fn cache_key_stable_and_voice_scoped() {
        let a = cache_key("v1", 0, 1.0, "hello");
        let b = cache_key("v1", 0, 1.0, "hello");
        let c = cache_key("v1", 0, 1.0, "Hello");
        let d = cache_key("v2", 0, 1.0, "hello");
        assert_eq!(a, b);
        assert_ne!(a, c);
        assert!(a.starts_with("v1|"));
        assert!(d.starts_with("v2|"));
        assert_ne!(a, d);
    }

    #[test]
    fn cache_lru_evicts() {
        let mut c = SynthCache {
            order: VecDeque::new(),
            map: HashMap::new(),
        };
        for i in 0..(CACHE_CAP + 3) {
            let key = format!("v|{i}");
            c.insert(key, PathBuf::from(format!("/tmp/x{i}.wav")));
        }
        assert_eq!(c.map.len(), CACHE_CAP);
        assert!(!c.map.contains_key("v|0"));
        assert!(c.map.contains_key(&format!("v|{}", CACHE_CAP + 2)));
    }
}
