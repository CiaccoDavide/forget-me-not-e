//! On-device Assist chat: cactus-engine (default) + optional llama.cpp GGUF.

use crate::github::{app_data_dir, load_config, save_config};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fs;
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};

pub const DEFAULT_CACTUS_MODEL: &str = "LiquidAI/LFM2-VL-450M";
pub const DEFAULT_LLAMA_MODEL: &str = "Qwen3.5-0.8B-Q4_K_M.gguf";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AssistCatalogEntry {
    pub id: String,
    pub backend: String,
    pub label: String,
    pub description: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub min_bytes: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub max_bytes: Option<u64>,
    /// Hugging Face LFS sha256, verified by the downloader (#71).
    #[serde(skip)]
    pub sha256: Option<String>,
    /// GGUF file size, RAM needed and license, for the model picker (#73).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub size_bytes: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub min_ram_gb: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub license: Option<String>,
    /// Expected to run on this machine (unknown RAM → true).
    pub fits: bool,
    /// The suggested model for this machine.
    pub recommended: bool,
}

fn assist_catalog_entries() -> Vec<AssistCatalogEntry> {
    let mut out = assist_catalog_all();
    // Android: llama.cpp in-process only, small models (ADR-0013 phone tier, #148).
    if cfg!(target_os = "android") {
        let ram_gb = crate::model_catalog::hardware().ram_gb;
        out.retain(|e| e.backend == "llama" && phone_tier(e.size_bytes, ram_gb));
    }
    out
}

/// 2B needs a 6 GB phone (ADR-0013, #186).
#[cfg(target_os = "android")]
fn phone_tier(size: Option<u64>, ram_gb: Option<u32>) -> bool {
    crate::assist_phone::phone_model_allowed(size, ram_gb)
}
#[cfg(not(target_os = "android"))]
fn phone_tier(_size: Option<u64>, _ram_gb: Option<u32>) -> bool {
    true
}

fn assist_catalog_all() -> Vec<AssistCatalogEntry> {
    let mut out = vec![
        AssistCatalogEntry {
            id: DEFAULT_CACTUS_MODEL.into(),
            backend: "cactus".into(),
            label: "LFM2-VL 450M".into(),
            description: "Default tiny cactus chat model (phone-scale)".into(),
            url: None,
            min_bytes: None,
            max_bytes: None,
            sha256: None,
            size_bytes: None,
            min_ram_gb: None,
            license: None,
            fits: true,
            recommended: false,
        },
        AssistCatalogEntry {
            id: "Qwen/Qwen3-0.6B".into(),
            backend: "cactus".into(),
            label: "Qwen3 0.6B".into(),
            description: "Compact cactus cq chat model".into(),
            url: None,
            min_bytes: None,
            max_bytes: None,
            sha256: None,
            size_bytes: None,
            min_ram_gb: None,
            license: None,
            fits: true,
            recommended: false,
        },
    ];
    // llama.cpp GGUF models come from the data catalog (#73).
    let hw = crate::model_catalog::hardware();
    out.extend(crate::model_catalog::models().into_iter().map(|m| {
        AssistCatalogEntry {
            id: m.id.clone(),
            backend: "llama".into(),
            label: format!("{} · {}", m.label, m.quant),
            description: m.note.clone(),
            url: Some(m.url()),
            min_bytes: Some(m.size_bytes),
            max_bytes: Some(m.size_bytes),
            sha256: Some(m.sha256.clone()),
            size_bytes: Some(m.size_bytes),
            min_ram_gb: Some(m.min_ram_gb),
            license: Some(m.license.clone()),
            fits: hw
                .ram_gb
                .is_none_or(|gb| crate::model_catalog::fits(&m, gb)),
            recommended: m.id == hw.recommended_model,
        }
    }));
    // Models added from Hugging Face (#74).
    if let Ok(dir) = llm_models_dir() {
        for c in crate::hf::registry(&dir) {
            if out.iter().any(|e| e.id == c.id) {
                continue;
            }
            let min_ram = crate::hf::estimate_min_ram_gb(c.size_bytes);
            out.push(AssistCatalogEntry {
                id: c.id.clone(),
                backend: "llama".into(),
                label: format!(
                    "{} · {} (Hugging Face)",
                    c.id.trim_end_matches(".gguf"),
                    c.quant
                ),
                description: c.repo.clone(),
                url: None,
                min_bytes: Some(c.first_part_bytes),
                max_bytes: Some(c.first_part_bytes),
                sha256: None,
                size_bytes: Some(c.size_bytes),
                min_ram_gb: Some(min_ram),
                license: None,
                fits: hw.ram_gb.is_none_or(|gb| gb >= min_ram),
                recommended: false,
            });
        }
    }
    out
}

fn catalog_entry(id: &str) -> Option<AssistCatalogEntry> {
    assist_catalog_entries()
        .into_iter()
        .find(|e| e.id.eq_ignore_ascii_case(id.trim()))
}

fn llama_catalog_entry(filename: &str) -> AssistCatalogEntry {
    catalog_entry(filename)
        .filter(|e| e.backend == "llama")
        .or_else(|| catalog_entry(DEFAULT_LLAMA_MODEL))
        .expect("default llama model is in the catalog")
}

fn gguf_size_ok(path: &Path, entry: &AssistCatalogEntry) -> bool {
    let min = entry.min_bytes.unwrap_or(40_000_000) / 2;
    let max = entry.max_bytes.unwrap_or(800_000_000).saturating_mul(2);
    file_ok(path, min, max)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AssistStatus {
    pub ready: bool,
    pub backend: String,
    pub cactus_ready: bool,
    pub llama_ready: bool,
    pub llama_enabled: bool,
    /// Active backend model id (cactus HF id or GGUF filename).
    pub model_id: String,
    /// Selected cactus HF model id (independent of active backend).
    pub cactus_model_id: String,
    /// Selected llama GGUF filename.
    pub llama_model: String,
    pub cactus_bundle: Option<String>,
    pub llama_model_path: Option<String>,
    pub llama_sidecar_present: bool,
    pub web_enabled: bool,
    pub assist_dir: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AssistChatMessage {
    pub role: String,
    pub content: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AssistCompleteRequest {
    pub messages: Vec<AssistChatMessage>,
    pub system: Option<String>,
    pub max_tokens: Option<u32>,
    pub use_web: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AssistCompleteResult {
    pub text: String,
    pub backend: String,
    pub model_id: String,
    pub web_context: Option<String>,
    /// Older messages were left out to fit the context window (#75).
    #[serde(default)]
    pub trimmed: bool,
    /// The user pressed Stop; `text` is the partial reply (#72).
    #[serde(default)]
    pub cancelled: bool,
}

fn assist_dir() -> Result<PathBuf, String> {
    if let Ok(override_dir) = std::env::var("FORGETMENOTE_ASSIST_DIR") {
        let p = PathBuf::from(override_dir);
        fs::create_dir_all(&p).map_err(|e| e.to_string())?;
        return Ok(p);
    }
    let dir = app_data_dir()?.join("assist");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

pub(crate) fn llm_models_dir() -> Result<PathBuf, String> {
    let dir = app_data_dir()?.join("models").join("llm");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

fn python_bin(runtime: &Path) -> PathBuf {
    let unix = runtime.join("venv").join("bin").join("python");
    if unix.exists() {
        return unix;
    }
    runtime.join("venv").join("Scripts").join("python.exe")
}

fn cli_script(runtime: &Path) -> PathBuf {
    runtime.join("assist_cli.py")
}

fn cactus_slug(model_id: &str) -> String {
    model_id
        .rsplit('/')
        .next()
        .unwrap_or(model_id)
        .to_ascii_lowercase()
        .replace(' ', "-")
}

fn cactus_bundle_candidates(model_id: &str) -> Result<Vec<PathBuf>, String> {
    let slug = cactus_slug(model_id);
    let weights = assist_dir()?.join("weights");
    // The ~/.cache copy is a desktop convenience; Android apps have no HOME,
    // which used to fail Assist status on phones (#187).
    let cache = std::env::var_os("HOME")
        .or_else(|| std::env::var_os("USERPROFILE"))
        .map(|home| {
            PathBuf::from(home)
                .join(".cache")
                .join("cactus")
                .join("weights")
        });
    let suffixes = ["-cq4", "-cq", ""];
    let mut out = Vec::new();
    for suffix in suffixes {
        let name = if suffix.is_empty() {
            slug.clone()
        } else {
            format!("{slug}{suffix}")
        };
        out.push(weights.join(&name));
        if let Some(cache) = &cache {
            out.push(cache.join(&name));
        }
    }
    Ok(out)
}

fn cactus_bundle_path(model_id: &str) -> Result<PathBuf, String> {
    let candidates = cactus_bundle_candidates(model_id)?;
    if let Some(found) = candidates.iter().find(|p| bundle_ok(p)) {
        return Ok(found.clone());
    }
    // Prefer local cq4 path for downloads that have not landed yet.
    Ok(assist_dir()?
        .join("weights")
        .join(format!("{}-cq4", cactus_slug(model_id))))
}

fn bundle_ok(path: &Path) -> bool {
    path.join("config.txt").is_file() || path.join("components").is_dir()
}

fn file_ok(path: &Path, min: u64, max: u64) -> bool {
    match fs::metadata(path) {
        Ok(m) => m.is_file() && m.len() >= min && m.len() <= max,
        Err(_) => false,
    }
}

fn bundled_cli_source() -> Option<PathBuf> {
    let candidates = [
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../scripts/assist_cli.py"),
        PathBuf::from("scripts/assist_cli.py"),
    ];
    candidates.into_iter().find(|p| p.is_file())
}

fn ensure_cli_script(runtime: &Path) -> Result<PathBuf, String> {
    let dest = cli_script(runtime);
    let src = bundled_cli_source()
        .ok_or_else(|| "assist_cli.py missing from app bundle / repo scripts".to_string())?;
    // Always refresh in dev so edits land without manual copy.
    fs::copy(&src, &dest).map_err(|e| format!("Could not install assist_cli.py: {e}"))?;
    Ok(dest)
}

fn find_fetch_assist_script() -> Option<PathBuf> {
    let candidates = [
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../scripts/fetch-assist-runtime.sh"),
        PathBuf::from("scripts/fetch-assist-runtime.sh"),
    ];
    candidates.into_iter().find(|p| p.is_file())
}

fn find_fetch_llama_script() -> Option<PathBuf> {
    let candidates = [
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../scripts/fetch-llama-sidecar.sh"),
        PathBuf::from("scripts/fetch-llama-sidecar.sh"),
    ];
    candidates.into_iter().find(|p| p.is_file())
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

fn llama_sidecar_candidates(app: &tauri::AppHandle) -> Vec<PathBuf> {
    let mut out = Vec::new();
    let exe_name = if cfg!(windows) {
        "llama-server.exe"
    } else {
        "llama-server"
    };
    if let Ok(res) = app.path().resource_dir() {
        out.push(res.join(exe_name));
        out.push(res.join("binaries").join(exe_name));
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(parent) = exe.parent() {
            out.push(parent.join(exe_name));
            if let Some(contents) = parent.parent() {
                out.push(contents.join("Resources").join(exe_name));
                out.push(contents.join("Resources").join("binaries").join(exe_name));
            }
        }
    }
    let triple = current_target_triple();
    let mut named = format!("llama-server-{triple}");
    if cfg!(windows) {
        named.push_str(".exe");
    }
    let dev = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("binaries");
    out.push(dev.join(&named));
    out.push(dev.join(exe_name));
    out
}

pub(crate) fn find_llama_sidecar(app: &tauri::AppHandle) -> Option<PathBuf> {
    llama_sidecar_candidates(app)
        .into_iter()
        .find(|p| p.is_file())
}

fn llama_model_path() -> Result<PathBuf, String> {
    Ok(llm_models_dir()?.join(llama_model_filename()))
}

/// Engine for Assist (#72): an explicit choice wins; otherwise llama-server
/// (the primary engine), falling back to cactus only when it is installed
/// and no GGUF model is present yet.
fn assist_backend() -> String {
    if cfg!(target_os = "android") {
        return "llama".into(); // no Python / cactus on a phone
    }
    let cfg = load_config().unwrap_or_default();
    match cfg.assist_backend.as_deref() {
        Some("cactus") => "cactus".into(),
        Some("llama") => "llama".into(),
        _ => {
            let llama_model = llama_model_path()
                .map(|p| gguf_size_ok(&p, &llama_catalog_entry(&llama_model_filename())))
                .unwrap_or(false);
            let cactus_ready = assist_dir()
                .map(|rt| {
                    python_bin(&rt).exists()
                        && cactus_bundle_path(&cactus_model_id())
                            .map(|b| bundle_ok(&b))
                            .unwrap_or(false)
                })
                .unwrap_or(false);
            if !llama_model && cactus_ready {
                "cactus".into()
            } else {
                "llama".into()
            }
        }
    }
}

fn cactus_model_id() -> String {
    load_config()
        .ok()
        .and_then(|c| c.assist_model_id)
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| DEFAULT_CACTUS_MODEL.into())
}

/// Configured GGUF; names no longer in the catalog fall back to the default.
fn llama_model_filename() -> String {
    load_config()
        .ok()
        .and_then(|c| c.assist_llama_model)
        .filter(|s| !s.trim().is_empty())
        .filter(|s| catalog_entry(s).is_some_and(|e| e.backend == "llama"))
        // Never picked one: the best model that fits this machine (#73).
        .unwrap_or_else(|| crate::model_catalog::hardware().recommended_model)
}

fn assist_model_id() -> String {
    match assist_backend().as_str() {
        "llama" => llama_model_filename(),
        _ => cactus_model_id(),
    }
}

fn web_enabled_default() -> bool {
    load_config()
        .ok()
        .and_then(|c| c.assist_web_enabled)
        .unwrap_or(false)
}

/// llama.cpp is no longer behind an Advanced switch (#72).
fn llama_enabled() -> bool {
    true
}

#[allow(dead_code)]
fn llama_enabled_legacy_flag() -> bool {
    load_config()
        .ok()
        .and_then(|c| c.assist_llama_enabled)
        .unwrap_or(false)
}

fn emit_assist_token(app: &tauri::AppHandle, text: &str) {
    if text.is_empty() {
        return;
    }
    let _ = app.emit("assist-token", text);
}

/// Generation can legitimately take minutes on slow machines; never forever (#44).
const ASSIST_RUN_TIMEOUT: Duration = Duration::from_secs(10 * 60);

/// "Still running… Ns" every 2 s until real output starts; stops on drop.
fn assist_heartbeat(app: AppHandle) -> crate::proc::Heartbeat {
    crate::proc::Heartbeat::start(Duration::from_secs(2), move |elapsed| {
        let _ = app.emit(
            "assist-runtime-progress",
            format!("Still running… {}s", elapsed.as_secs()),
        );
    })
}

/// Run assist_cli; for chat, read NDJSON token lines and emit `assist-token`.
fn run_assist_cli(
    app: Option<&tauri::AppHandle>,
    runtime: &Path,
    request: &Value,
) -> Result<Value, String> {
    let py = python_bin(runtime);
    if !py.exists() {
        return Err(
            "Assist cactus runtime not installed — open Settings → Assist → Download model".into(),
        );
    }
    let script = ensure_cli_script(runtime)?;
    let payload = serde_json::to_vec(request).map_err(|e| e.to_string())?;
    let mut cmd = Command::new(&py);
    cmd.arg(&script)
        .env("CACTUS_TELEMETRY", "0")
        .env("DO_NOT_TRACK", "1")
        .env("FORGETMENOTE_ASSIST_DIR", runtime);
    // Supervised: stderr drained on its own thread, killed on timeout or on
    // any early return below (#44).
    let (child, stdout) =
        crate::proc::Supervised::spawn(&mut cmd, Some(&payload), ASSIST_RUN_TIMEOUT)
            .map_err(|e| format!("Failed to spawn assist_cli: {e}"))?;
    let mut reader = BufReader::new(stdout);
    let mut line = String::new();
    let mut last_result: Option<Value> = None;
    let mut last_error: Option<String> = None;
    let mut saw_stream = false;
    let heartbeat = app.map(|a| assist_heartbeat(a.clone()));

    loop {
        line.clear();
        let n = reader
            .read_line(&mut line)
            .map_err(|e| format!("assist_cli read failed: {e}"))?;
        if n == 0 {
            break;
        }
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let parsed: Value = match serde_json::from_str(trimmed) {
            Ok(v) => v,
            Err(_) => {
                // Non-JSON noise — ignore for stream robustness
                continue;
            }
        };
        if parsed.get("t").and_then(|v| v.as_str()) == Some("tok") {
            saw_stream = true;
            if let Some(ref hb) = heartbeat {
                hb.stop();
            }
            if let Some(text) = parsed.get("text").and_then(|v| v.as_str()) {
                if let Some(app) = app {
                    emit_assist_token(app, text);
                }
            }
            continue;
        }
        if parsed.get("t").and_then(|v| v.as_str()) == Some("done") {
            saw_stream = true;
            if let Some(ref hb) = heartbeat {
                hb.stop();
            }
            if parsed.get("ok").and_then(|v| v.as_bool()) == Some(true) {
                last_result = Some(parsed.get("result").cloned().unwrap_or(Value::Null));
            } else {
                last_error = Some(
                    parsed
                        .get("error")
                        .and_then(|v| v.as_str())
                        .unwrap_or("assist_cli failed")
                        .to_string(),
                );
            }
            continue;
        }
        // Legacy single-object response (status / non-stream chat)
        if parsed.get("ok").and_then(|v| v.as_bool()) == Some(true) {
            last_result = Some(parsed.get("result").cloned().unwrap_or(Value::Null));
        } else if parsed.get("ok").and_then(|v| v.as_bool()) == Some(false) {
            last_error = Some(
                parsed
                    .get("error")
                    .and_then(|v| v.as_str())
                    .unwrap_or("assist_cli failed")
                    .to_string(),
            );
        }
    }

    drop(heartbeat);
    let done = child
        .finish()
        .map_err(|e| format!("assist_cli wait failed: {e}"))?;
    if done.timed_out {
        return Err(format!(
            "Assist stopped after {} minutes without finishing",
            ASSIST_RUN_TIMEOUT.as_secs() / 60
        ));
    }
    let status = done.status;
    let stderr = done.stderr;

    if let Some(err) = last_error {
        return Err(if stderr.is_empty() {
            err
        } else {
            format!("{err} ({stderr})")
        });
    }
    if let Some(result) = last_result {
        return Ok(result);
    }
    if !status.success() {
        return Err(if stderr.is_empty() {
            format!("assist_cli exited {status}")
        } else {
            stderr
        });
    }
    Err(if saw_stream {
        "assist_cli ended without a done result".into()
    } else if stderr.is_empty() {
        "assist_cli produced no JSON".into()
    } else {
        stderr
    })
}

/// Plain text from HTML for web-search snippets. Char-safe (no byte-index
/// into UTF-8); delegates to the shared News stripper (#90).
fn strip_html(html: &str) -> String {
    crate::news::to_text(html, 12_000)
}

fn web_search_context(query: &str) -> Result<String, String> {
    let q = query.trim();
    if q.is_empty() {
        return Ok(String::new());
    }
    let client = reqwest::blocking::Client::builder()
        .user_agent("ForgetMeNote-Assist/0.1 (+local; research snippets)")
        .timeout(std::time::Duration::from_secs(12))
        .build()
        .map_err(|e| e.to_string())?;

    // DuckDuckGo lite HTML (no JS) — extract a few result snippets.
    let url = format!(
        "https://lite.duckduckgo.com/lite/?q={}",
        urlencoding::encode(q)
    );
    let html = client
        .get(&url)
        .send()
        .map_err(|e| format!("web search failed: {e}"))?
        .error_for_status()
        .map_err(|e| format!("web search HTTP: {e}"))?
        .text()
        .map_err(|e| e.to_string())?;

    let text = strip_html(&html);
    let clipped: String = text.chars().take(3500).collect();
    if clipped.trim().is_empty() {
        return Ok(String::new());
    }
    Ok(format!(
        "### Web context (DuckDuckGo snippets for: {q})\n{clipped}"
    ))
}

fn download_file(
    url: &str,
    dest: &Path,
    app: &tauri::AppHandle,
    label: &str,
    sha256: Option<&str>,
    size: Option<u64>,
) -> Result<(), String> {
    let _ = app.emit("assist-model-progress", format!("Downloading {label}…"));
    // Shared resumable, cancellable downloader (#71).
    let spec = crate::download::DownloadSpec {
        url: url.to_string(),
        dest: dest.to_path_buf(),
        sha256: sha256.map(str::to_string),
        size,
        bearer: None,
    };
    let cancel = crate::download::register("assist-model");
    let result = crate::download::download(&spec, &cancel, |p| {
        let msg = match p.total {
            Some(t) if t > 0 => format!(
                "Downloading {label}… {}% ({:.1} MB/s)",
                p.done * 100 / t,
                p.bytes_per_sec as f64 / 1_048_576.0
            ),
            _ => format!("Downloading {label}… {} MB", p.done / 1_048_576),
        };
        let _ = app.emit("assist-model-progress", msg);
    });
    crate::download::unregister("assist-model");
    result.map(|_| ())
}

fn complete_cactus(
    app: &tauri::AppHandle,
    messages: &[AssistChatMessage],
    system: Option<&str>,
    max_tokens: u32,
) -> Result<AssistCompleteResult, String> {
    let runtime = assist_dir()?;
    let model_id = cactus_model_id();
    // Small cactus models: assume a 4k window and estimate tokens (#75).
    let mut counts = vec![system.map(crate::context_fit::estimate_tokens).unwrap_or(0)];
    counts.extend(
        messages
            .iter()
            .map(|m| crate::context_fit::estimate_tokens(&m.content)),
    );
    let (keep, trimmed) = crate::context_fit::fit(&counts, 1, 4096, max_tokens as usize);
    let messages: Vec<&AssistChatMessage> = keep
        .iter()
        .filter(|&&i| i > 0)
        .map(|&i| &messages[i - 1])
        .collect();
    let req = json!({
        "op": "chat",
        "stream": true,
        "model_id": model_id,
        "messages": messages.iter().map(|m| json!({
            "role": m.role,
            "content": m.content,
        })).collect::<Vec<_>>(),
        "system": system,
        "max_tokens": max_tokens,
    });
    let result = run_assist_cli(Some(app), &runtime, &req)?;
    let text = result
        .get("text")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    Ok(AssistCompleteResult {
        text,
        backend: "cactus".into(),
        model_id,
        web_context: None,
        trimmed,
        cancelled: false,
    })
}

fn complete_llama(
    app: &tauri::AppHandle,
    messages: &[AssistChatMessage],
    system: Option<&str>,
    max_tokens: u32,
) -> Result<AssistCompleteResult, String> {
    #[cfg(target_os = "android")]
    {
        return complete_llama_phone(app, messages, system, max_tokens);
    }
    #[allow(unreachable_code)]
    let bin = find_llama_sidecar(app).ok_or_else(|| {
        "llama-server is missing from this build — run scripts/fetch-llama-sidecar.sh (dev) or reinstall the app".to_string()
    })?;
    let model = llama_model_path()?;
    let llama_entry = llama_catalog_entry(&llama_model_filename());
    if !gguf_size_ok(&model, &llama_entry) {
        return Err(format!(
            "GGUF model missing at {} — download it in Settings → Assist",
            model.display()
        ));
    }
    // System prompt first; the server applies the GGUF's own chat template (#72).
    let mut chat: Vec<(String, String)> = Vec::new();
    if let Some(sys) = system.filter(|s| !s.trim().is_empty()) {
        chat.push(("system".into(), sys.to_string()));
    }
    chat.extend(messages.iter().map(|m| (m.role.clone(), m.content.clone())));
    let heartbeat = assist_heartbeat(app.clone());
    let _ = app.emit("assist-runtime-progress", "Loading model…");
    let result = crate::llama_server::chat(
        &bin,
        &model,
        crate::llama_server::DEFAULT_CTX,
        &chat,
        max_tokens,
        |tok| {
            heartbeat.stop();
            emit_assist_token(app, tok);
        },
    );
    drop(heartbeat);
    let out = result?;
    Ok(AssistCompleteResult {
        text: out.text.trim().to_string(),
        backend: "llama".into(),
        model_id: assist_model_id(),
        web_context: None,
        trimmed: out.trimmed,
        cancelled: out.cancelled,
    })
}

/// Android: one Assist turn through in-process llama.cpp, fitted to the
/// phone prompt budget (#148). Streams the same `assist-token` events.
#[cfg(target_os = "android")]
fn complete_llama_phone(
    app: &tauri::AppHandle,
    messages: &[AssistChatMessage],
    system: Option<&str>,
    max_tokens: u32,
) -> Result<AssistCompleteResult, String> {
    use std::sync::atomic::Ordering;
    let model = llama_model_path()?;
    let entry = llama_catalog_entry(&llama_model_filename());
    if !gguf_size_ok(&model, &entry) {
        return Err(
            "The Assist model isn't downloaded yet — download it in Settings → Assist".into(),
        );
    }
    let mut chat: Vec<(String, String)> = Vec::new();
    if let Some(sys) = system.filter(|s| !s.trim().is_empty()) {
        chat.push(("system".into(), sys.to_string()));
    }
    chat.extend(messages.iter().map(|m| (m.role.clone(), m.content.clone())));
    crate::llama_server::CANCEL.store(false, Ordering::SeqCst);
    let heartbeat = assist_heartbeat(app.clone());
    let out = crate::assist_phone::chat(
        &model,
        &chat,
        max_tokens,
        &crate::llama_server::CANCEL,
        |tok| {
            heartbeat.stop();
            emit_assist_token(app, tok);
        },
    );
    drop(heartbeat);
    let out = out?;
    Ok(AssistCompleteResult {
        text: out.text.trim().to_string(),
        backend: "llama".into(),
        model_id: assist_model_id(),
        web_context: None,
        trimmed: out.trimmed,
        cancelled: out.cancelled,
    })
}

/// Free the in-process Assist model (Android, app backgrounded). Desktop's
/// llama-server has its own idle stop, so this is a no-op there.
#[tauri::command]
pub fn assist_unload() {
    crate::llama_server::CANCEL.store(true, std::sync::atomic::Ordering::SeqCst);
    #[cfg(target_os = "android")]
    crate::assist_phone::unload();
}

#[tauri::command]
pub fn assist_catalog() -> Result<Vec<AssistCatalogEntry>, String> {
    Ok(assist_catalog_entries())
}

#[tauri::command]
pub fn assist_status(app: tauri::AppHandle) -> Result<AssistStatus, String> {
    let runtime = assist_dir()?;
    let cactus_id = cactus_model_id();
    let backend = assist_backend();
    let model_id = assist_model_id();
    let bundle = cactus_bundle_path(&cactus_id)?;
    let cactus_ready = python_bin(&runtime).exists() && bundle_ok(&bundle);
    let llama_path = llama_model_path()?;
    let llama_entry = llama_catalog_entry(&llama_model_filename());
    // Android links llama.cpp in-process (#148).
    let llama_sidecar = find_llama_sidecar(&app).is_some() || cfg!(target_os = "android");
    let llama_model_ok = gguf_size_ok(&llama_path, &llama_entry);
    let llama_ready = llama_enabled() && llama_sidecar && llama_model_ok;
    let ready = match backend.as_str() {
        "llama" => llama_ready,
        _ => cactus_ready,
    };
    Ok(AssistStatus {
        ready,
        backend,
        cactus_ready,
        llama_ready,
        llama_enabled: llama_enabled(),
        model_id,
        cactus_model_id: cactus_id,
        llama_model: llama_model_filename(),
        cactus_bundle: if bundle_ok(&bundle) {
            Some(bundle.to_string_lossy().to_string())
        } else {
            None
        },
        llama_model_path: if llama_model_ok {
            Some(llama_path.to_string_lossy().to_string())
        } else {
            None
        },
        llama_sidecar_present: llama_sidecar,
        web_enabled: web_enabled_default(),
        assist_dir: runtime.to_string_lossy().to_string(),
    })
}

/// Downloads run off the async runtime (#209).
#[tauri::command]
pub async fn ensure_assist_cactus(app: tauri::AppHandle) -> Result<AssistStatus, String> {
    crate::download::off_runtime(move || {
        crate::crash::catch_panic(std::panic::AssertUnwindSafe(|| {
            ensure_assist_cactus_inner(app)
        }))
    })
    .await
}

fn ensure_assist_cactus_inner(app: tauri::AppHandle) -> Result<AssistStatus, String> {
    let model_id = cactus_model_id();
    let status = assist_status(app.clone())?;
    if status.cactus_ready {
        return Ok(status);
    }
    let runtime = assist_dir()?;
    let _ = app.emit(
        "assist-runtime-progress",
        format!("Installing Assist model {model_id}…"),
    );
    if let Some(script) = find_fetch_assist_script() {
        let output = Command::new("bash")
            .arg(&script)
            .env("CACTUS_TELEMETRY", "0")
            .env("DO_NOT_TRACK", "1")
            .env("FORGETMENOTE_ASSIST_DIR", &runtime)
            .env("ASSIST_MODEL_ID", &model_id)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .output()
            .map_err(|e| format!("Failed to run fetch-assist-runtime.sh: {e}"))?;
        if !output.status.success() {
            let err = String::from_utf8_lossy(&output.stderr);
            let out = String::from_utf8_lossy(&output.stdout);
            return Err(format!(
                "Assist runtime install failed: {} {}",
                err.trim(),
                out.trim()
            ));
        }
    } else {
        return Err("fetch-assist-runtime.sh missing from bundle".into());
    }
    let mut cfg = load_config().unwrap_or_default();
    cfg.assist_model_id = Some(model_id);
    let _ = save_config(&cfg);
    assist_status(app)
}

/// Downloads run off the async runtime (#209).
#[tauri::command]
pub async fn ensure_assist_llama(app: tauri::AppHandle) -> Result<AssistStatus, String> {
    crate::download::off_runtime(move || {
        crate::crash::catch_panic(std::panic::AssertUnwindSafe(|| {
            ensure_assist_llama_inner(app)
        }))
    })
    .await
}

fn ensure_assist_llama_inner(app: tauri::AppHandle) -> Result<AssistStatus, String> {
    if !llama_enabled() {
        return Err("Enable llama.cpp in Settings → Assist → Advanced first".into());
    }
    let _ = app.emit("assist-runtime-progress", "Preparing llama.cpp sidecar…");
    if !cfg!(target_os = "android") && find_llama_sidecar(&app).is_none() {
        if let Some(script) = find_fetch_llama_script() {
            let output = Command::new("bash")
                .arg(&script)
                .stdout(Stdio::piped())
                .stderr(Stdio::piped())
                .output()
                .map_err(|e| format!("Failed to run fetch-llama-sidecar.sh: {e}"))?;
            if !output.status.success() {
                let err = String::from_utf8_lossy(&output.stderr);
                let out = String::from_utf8_lossy(&output.stdout);
                return Err(format!(
                    "llama-server build failed: {} {}",
                    err.trim(),
                    out.trim()
                ));
            }
        } else {
            return Err("fetch-llama-sidecar.sh missing — run it from the repo".into());
        }
    }
    let filename = llama_model_filename();
    let entry = llama_catalog_entry(&filename);
    let url = entry
        .url
        .clone()
        .ok_or_else(|| format!("{filename} isn't on disk any more — add it again from Hugging Face or pick another model"))?;
    let model = llama_model_path()?;
    if !gguf_size_ok(&model, &entry) {
        download_file(
            &url,
            &model,
            &app,
            &filename,
            entry.sha256.as_deref(),
            entry.max_bytes,
        )?;
        if !gguf_size_ok(&model, &entry) {
            return Err("Downloaded GGUF failed size check".into());
        }
    }
    let mut cfg = load_config().unwrap_or_default();
    cfg.assist_llama_model = Some(filename);
    let _ = save_config(&cfg);
    assist_status(app)
}

#[tauri::command]
pub fn assist_set_prefs(
    app: tauri::AppHandle,
    backend: Option<String>,
    model_id: Option<String>,
    web_enabled: Option<bool>,
    llama_enabled: Option<bool>,
    llama_model: Option<String>,
) -> Result<AssistStatus, String> {
    let mut cfg = load_config().unwrap_or_default();
    if let Some(b) = backend {
        let b = b.trim().to_ascii_lowercase();
        if b == "llama" || b == "cactus" {
            cfg.assist_backend = Some(b);
        }
    }
    if let Some(m) = model_id {
        let m = m.trim().to_string();
        if !m.is_empty() {
            if catalog_entry(&m).is_some_and(|e| e.backend == "cactus") || m.contains('/') {
                cfg.assist_model_id = Some(m);
            } else {
                return Err(format!("Unknown cactus model id: {m}"));
            }
        }
    }
    if let Some(w) = web_enabled {
        cfg.assist_web_enabled = Some(w);
    }
    if let Some(l) = llama_enabled {
        cfg.assist_llama_enabled = Some(l);
        if !l && cfg.assist_backend.as_deref() == Some("llama") {
            cfg.assist_backend = Some("cactus".into());
        }
    }
    if let Some(lm) = llama_model {
        let lm = lm.trim().to_string();
        if !lm.is_empty() {
            if catalog_entry(&lm).is_some_and(|e| e.backend == "llama") {
                cfg.assist_llama_model = Some(lm);
            } else {
                return Err(format!("Unknown llama GGUF: {lm}"));
            }
        }
    }
    save_config(&cfg)?;
    assist_status(app)
}

#[tauri::command(async)]
pub fn assist_complete(
    app: tauri::AppHandle,
    request: AssistCompleteRequest,
) -> Result<AssistCompleteResult, String> {
    // Survive panics in web search / model runners; return Err to the UI (#91).
    crate::crash::catch_panic(std::panic::AssertUnwindSafe(|| {
        assist_complete_inner(app, request)
    }))
}

fn assist_complete_inner(
    app: tauri::AppHandle,
    request: AssistCompleteRequest,
) -> Result<AssistCompleteResult, String> {
    if request.messages.is_empty() {
        return Err("messages required".into());
    }
    let use_web = request.use_web.unwrap_or_else(web_enabled_default);
    let max_tokens = request.max_tokens.unwrap_or(512).clamp(32, 2048);
    let mut messages = request.messages;
    let mut web_context = None;
    if use_web {
        let _ = app.emit("assist-runtime-progress", "Searching the web…");
        let last_user = messages
            .iter()
            .rev()
            .find(|m| m.role == "user")
            .map(|m| m.content.clone())
            .unwrap_or_default();
        match web_search_context(&last_user) {
            Ok(ctx) if !ctx.is_empty() => {
                web_context = Some(ctx.clone());
                if let Some(last) = messages.iter_mut().rev().find(|m| m.role == "user") {
                    last.content = format!("{ctx}\n\n### User question\n{}", last.content);
                }
            }
            Ok(_) => {}
            Err(e) => {
                // Soft-fail: continue without web, note in context.
                web_context = Some(format!("(web search unavailable: {e})"));
            }
        }
    }
    let _ = app.emit("assist-runtime-progress", "Loading model…");
    let system = request.system.as_deref();
    let mut result = match assist_backend().as_str() {
        "llama" => complete_llama(&app, &messages, system, max_tokens)?,
        _ => complete_cactus(&app, &messages, system, max_tokens)?,
    };
    result.web_context = web_context;
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::strip_html;

    #[test]
    fn strip_html_non_ascii_does_not_panic() {
        let text = strip_html("<td>Hello — l’été · 日本語</td>");
        assert_eq!(text, "Hello — l’été · 日本語");
    }

    #[test]
    fn strip_html_decodes_entities() {
        assert_eq!(strip_html("<p>a&amp;b&#39;c</p>"), "a&b'c");
    }
}
