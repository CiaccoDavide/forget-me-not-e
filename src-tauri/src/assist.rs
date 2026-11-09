//! On-device Assist chat: cactus-engine (default) + optional llama.cpp GGUF.

use crate::github::{app_data_dir, load_config, save_config};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fs;
use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::thread;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};

pub const DEFAULT_CACTUS_MODEL: &str = "LiquidAI/LFM2-VL-450M";
pub const DEFAULT_LLAMA_MODEL: &str = "smollm2-360m-instruct-q4_k_m.gguf";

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
}

fn assist_catalog_entries() -> Vec<AssistCatalogEntry> {
    vec![
        AssistCatalogEntry {
            id: DEFAULT_CACTUS_MODEL.into(),
            backend: "cactus".into(),
            label: "LFM2-VL 450M".into(),
            description: "Default tiny cactus chat model (phone-scale)".into(),
            url: None,
            min_bytes: None,
            max_bytes: None,
        },
        AssistCatalogEntry {
            id: "Qwen/Qwen3-0.6B".into(),
            backend: "cactus".into(),
            label: "Qwen3 0.6B".into(),
            description: "Compact cactus cq chat model".into(),
            url: None,
            min_bytes: None,
            max_bytes: None,
        },
        AssistCatalogEntry {
            id: DEFAULT_LLAMA_MODEL.into(),
            backend: "llama".into(),
            label: "SmolLM2 360M Instruct".into(),
            description: "Default llama.cpp GGUF (Q4_K_M)".into(),
            url: Some(
                "https://huggingface.co/HuggingFaceTB/SmolLM2-360M-Instruct-GGUF/resolve/main/smollm2-360m-instruct-q4_k_m.gguf"
                    .into(),
            ),
            min_bytes: Some(100_000_000),
            max_bytes: Some(800_000_000),
        },
        AssistCatalogEntry {
            id: "smollm2-135m-instruct-q4_k_m.gguf".into(),
            backend: "llama".into(),
            label: "SmolLM2 135M Instruct".into(),
            description: "Smaller llama.cpp GGUF for lighter devices".into(),
            url: Some(
                "https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct-GGUF/resolve/main/smollm2-135m-instruct-q4_k_m.gguf"
                    .into(),
            ),
            min_bytes: Some(40_000_000),
            max_bytes: Some(250_000_000),
        },
    ]
}

fn catalog_entry(id: &str) -> Option<AssistCatalogEntry> {
    assist_catalog_entries()
        .into_iter()
        .find(|e| e.id.eq_ignore_ascii_case(id.trim()))
}

fn llama_catalog_entry(filename: &str) -> AssistCatalogEntry {
    catalog_entry(filename).unwrap_or_else(|| AssistCatalogEntry {
        id: DEFAULT_LLAMA_MODEL.into(),
        backend: "llama".into(),
        label: "SmolLM2 360M Instruct".into(),
        description: String::new(),
        url: Some(
            "https://huggingface.co/HuggingFaceTB/SmolLM2-360M-Instruct-GGUF/resolve/main/smollm2-360m-instruct-q4_k_m.gguf"
                .into(),
        ),
        min_bytes: Some(100_000_000),
        max_bytes: Some(800_000_000),
    })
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

fn llm_models_dir() -> Result<PathBuf, String> {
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
    let home = std::env::var_os("HOME")
        .or_else(|| std::env::var_os("USERPROFILE"))
        .map(PathBuf::from)
        .ok_or_else(|| "Cannot resolve home directory".to_string())?;
    let cache = home.join(".cache").join("cactus").join("weights");
    let suffixes = ["-cq4", "-cq", ""];
    let mut out = Vec::new();
    for suffix in suffixes {
        let name = if suffix.is_empty() {
            slug.clone()
        } else {
            format!("{slug}{suffix}")
        };
        out.push(weights.join(&name));
        out.push(cache.join(&name));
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
        "llama-cli.exe"
    } else {
        "llama-cli"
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
    let mut named = format!("llama-cli-{triple}");
    if cfg!(windows) {
        named.push_str(".exe");
    }
    let dev = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("binaries");
    out.push(dev.join(&named));
    out.push(dev.join(exe_name));
    out
}

fn find_llama_sidecar(app: &tauri::AppHandle) -> Option<PathBuf> {
    llama_sidecar_candidates(app)
        .into_iter()
        .find(|p| p.is_file())
}

fn llama_model_path() -> Result<PathBuf, String> {
    Ok(llm_models_dir()?.join(llama_model_filename()))
}

fn assist_backend() -> String {
    let cfg = load_config().unwrap_or_default();
    let llama_enabled = cfg.assist_llama_enabled.unwrap_or(false);
    match cfg.assist_backend.as_deref() {
        Some("llama") if llama_enabled => "llama".into(),
        _ => "cactus".into(),
    }
}

fn cactus_model_id() -> String {
    load_config()
        .ok()
        .and_then(|c| c.assist_model_id)
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| DEFAULT_CACTUS_MODEL.into())
}

fn llama_model_filename() -> String {
    load_config()
        .ok()
        .and_then(|c| c.assist_llama_model)
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| DEFAULT_LLAMA_MODEL.into())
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

fn llama_enabled() -> bool {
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

fn start_assist_heartbeat(app: AppHandle) -> (Arc<AtomicBool>, thread::JoinHandle<()>) {
    let stop = Arc::new(AtomicBool::new(false));
    let stop_flag = Arc::clone(&stop);
    let handle = thread::spawn(move || {
        let started = Instant::now();
        while !stop_flag.load(Ordering::Relaxed) {
            thread::sleep(Duration::from_secs(2));
            if stop_flag.load(Ordering::Relaxed) {
                break;
            }
            let secs = started.elapsed().as_secs();
            let _ = app.emit(
                "assist-runtime-progress",
                format!("Still running… {secs}s"),
            );
        }
    });
    (stop, handle)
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
    let mut child = Command::new(&py)
        .arg(&script)
        .env("CACTUS_TELEMETRY", "0")
        .env("DO_NOT_TRACK", "1")
        .env("FORGETMENOTE_ASSIST_DIR", runtime)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Failed to spawn assist_cli: {e}"))?;
    let mut stdin = child
        .stdin
        .take()
        .ok_or_else(|| "Failed to open assist_cli stdin".to_string())?;
    let payload = serde_json::to_vec(request).map_err(|e| e.to_string())?;
    stdin
        .write_all(&payload)
        .map_err(|e| format!("Failed to write assist_cli stdin: {e}"))?;
    drop(stdin);

    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| "Failed to open assist_cli stdout".to_string())?;
    let mut stderr_pipe = child.stderr.take();
    let mut reader = BufReader::new(stdout);
    let mut line = String::new();
    let mut last_result: Option<Value> = None;
    let mut last_error: Option<String> = None;
    let mut saw_stream = false;
    let heartbeat = app.map(|a| start_assist_heartbeat(a.clone()));
    let hb_stop = heartbeat.as_ref().map(|(s, _)| Arc::clone(s));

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
            if let Some(ref stop) = hb_stop {
                stop.store(true, Ordering::Relaxed);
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
            if let Some(ref stop) = hb_stop {
                stop.store(true, Ordering::Relaxed);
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

    if let Some((stop, handle)) = heartbeat {
        stop.store(true, Ordering::Relaxed);
        let _ = handle.join();
    }

    let status = child
        .wait()
        .map_err(|e| format!("assist_cli wait failed: {e}"))?;
    let stderr = {
        let mut err_buf = String::new();
        if let Some(ref mut err) = stderr_pipe {
            let _ = err.read_to_string(&mut err_buf);
        }
        err_buf.trim().to_string()
    };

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

/** Text after the last `Assistant:` marker (untrimmed). None until the marker appears. */
fn reply_after_assistant_marker(stdout: &str) -> Option<&str> {
    let idx = stdout.rfind("Assistant:")?;
    Some(&stdout[idx + "Assistant:".len()..])
}

fn strip_html(html: &str) -> String {
    let mut out = String::with_capacity(html.len().min(16_000));
    let mut in_tag = false;
    let mut in_script = false;
    let lower = html.to_ascii_lowercase();
    let bytes = html.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if !in_tag && lower[i..].starts_with("<script") {
            in_script = true;
        }
        if in_script && lower[i..].starts_with("</script>") {
            in_script = false;
            i += 9;
            continue;
        }
        let c = bytes[i] as char;
        if c == '<' {
            in_tag = true;
        } else if c == '>' {
            in_tag = false;
        } else if !in_tag && !in_script {
            out.push(c);
        }
        i += 1;
        if out.len() > 12_000 {
            break;
        }
    }
    out.split_whitespace().collect::<Vec<_>>().join(" ")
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
    Ok(format!("### Web context (DuckDuckGo snippets for: {q})\n{clipped}"))
}

fn download_file(url: &str, dest: &Path, app: &tauri::AppHandle, label: &str) -> Result<(), String> {
    if let Some(parent) = dest.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let partial = PathBuf::from(format!("{}.partial", dest.display()));
    let _ = app.emit("assist-model-progress", format!("Downloading {label}…"));
    let client = reqwest::blocking::Client::builder()
        .timeout(std::time::Duration::from_secs(600))
        .build()
        .map_err(|e| e.to_string())?;
    let mut resp = client
        .get(url)
        .send()
        .map_err(|e| format!("Download failed: {e}"))?
        .error_for_status()
        .map_err(|e| format!("Download HTTP: {e}"))?;
    let total = resp.content_length();
    let mut file = fs::File::create(&partial).map_err(|e| e.to_string())?;
    let mut buf = [0u8; 64 * 1024];
    let mut written: u64 = 0;
    loop {
        let n = resp.read(&mut buf).map_err(|e| e.to_string())?;
        if n == 0 {
            break;
        }
        file.write_all(&buf[..n]).map_err(|e| e.to_string())?;
        written += n as u64;
        if let Some(t) = total {
            let pct = (written as f64 / t as f64 * 100.0).round() as u64;
            let _ = app.emit(
                "assist-model-progress",
                format!("Downloading {label}… {pct}%"),
            );
        }
    }
    drop(file);
    fs::rename(&partial, dest).map_err(|e| format!("Could not finalize download: {e}"))?;
    Ok(())
}

fn complete_cactus(
    app: &tauri::AppHandle,
    messages: &[AssistChatMessage],
    system: Option<&str>,
    max_tokens: u32,
) -> Result<AssistCompleteResult, String> {
    let runtime = assist_dir()?;
    let model_id = cactus_model_id();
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
    })
}

fn format_chat_prompt(messages: &[AssistChatMessage], system: Option<&str>) -> String {
    let mut out = String::new();
    if let Some(sys) = system.filter(|s| !s.trim().is_empty()) {
        out.push_str("System: ");
        out.push_str(sys.trim());
        out.push_str("\n\n");
    }
    for m in messages {
        let role = match m.role.as_str() {
            "assistant" => "Assistant",
            "system" => "System",
            _ => "User",
        };
        out.push_str(role);
        out.push_str(": ");
        out.push_str(m.content.trim());
        out.push('\n');
    }
    out.push_str("Assistant:");
    out
}

fn complete_llama(
    app: &tauri::AppHandle,
    messages: &[AssistChatMessage],
    system: Option<&str>,
    max_tokens: u32,
) -> Result<AssistCompleteResult, String> {
    if !llama_enabled() {
        return Err("llama.cpp backend is locked — enable it in Settings → Assist → Advanced".into());
    }
    let bin = find_llama_sidecar(app)
        .ok_or_else(|| "llama-cli missing — enable Advanced Assist and download llama.cpp".to_string())?;
    let model = llama_model_path()?;
    let llama_entry = llama_catalog_entry(&llama_model_filename());
    if !gguf_size_ok(&model, &llama_entry) {
        return Err(format!(
            "GGUF model missing at {} — download from Settings → Assist → Advanced",
            model.display()
        ));
    }
    let prompt = format_chat_prompt(messages, system);
    let _ = app.emit("assist-runtime-progress", "Loading model…");
    let mut child = Command::new(&bin)
        .args([
            "-m",
            &model.to_string_lossy(),
            "-p",
            &prompt,
            "-n",
            &max_tokens.to_string(),
            "--temp",
            "0.7",
            "-no-cnv",
            "-ngl",
            "99",
        ])
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Failed to spawn llama-cli: {e}"))?;
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| "Failed to open llama-cli stdout".to_string())?;
    let mut stderr_pipe = child.stderr.take();
    let mut reader = BufReader::new(stdout);
    let mut buf = String::new();
    let mut chunk = [0u8; 512];
    let mut emitted_reply_len = 0usize;
    let (hb_stop, hb_handle) = start_assist_heartbeat(app.clone());
    loop {
        let n = reader
            .read(&mut chunk)
            .map_err(|e| format!("llama-cli read failed: {e}"))?;
        if n == 0 {
            break;
        }
        buf.push_str(&String::from_utf8_lossy(&chunk[..n]));
        if let Some(reply) = reply_after_assistant_marker(&buf) {
            if reply.len() > emitted_reply_len {
                hb_stop.store(true, Ordering::Relaxed);
                let delta = &reply[emitted_reply_len..];
                emit_assist_token(app, delta);
                emitted_reply_len = reply.len();
            }
        }
    }
    hb_stop.store(true, Ordering::Relaxed);
    let _ = hb_handle.join();
    let status = child
        .wait()
        .map_err(|e| format!("llama-cli wait failed: {e}"))?;
    let stderr = {
        let mut err_buf = String::new();
        if let Some(ref mut err) = stderr_pipe {
            let _ = err.read_to_string(&mut err_buf);
        }
        err_buf.trim().to_string()
    };
    let text = reply_after_assistant_marker(&buf)
        .unwrap_or(buf.as_str())
        .trim()
        .to_string();
    if !status.success() && text.is_empty() {
        return Err(if stderr.is_empty() {
            format!("llama-cli exited {status}")
        } else {
            stderr.chars().take(800).collect()
        });
    }
    Ok(AssistCompleteResult {
        text,
        backend: "llama".into(),
        model_id: assist_model_id(),
        web_context: None,
    })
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
    let llama_sidecar = find_llama_sidecar(&app).is_some();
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

#[tauri::command(async)]
pub fn ensure_assist_cactus(app: tauri::AppHandle) -> Result<AssistStatus, String> {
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

#[tauri::command(async)]
pub fn ensure_assist_llama(app: tauri::AppHandle) -> Result<AssistStatus, String> {
    if !llama_enabled() {
        return Err("Enable llama.cpp in Settings → Assist → Advanced first".into());
    }
    let _ = app.emit("assist-runtime-progress", "Preparing llama.cpp sidecar…");
    if find_llama_sidecar(&app).is_none() {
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
                    "llama-cli install failed: {} {}",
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
        .ok_or_else(|| format!("No download URL for GGUF {filename}"))?;
    let model = llama_model_path()?;
    if !gguf_size_ok(&model, &entry) {
        download_file(&url, &model, &app, &filename)?;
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
            if catalog_entry(&m).is_some_and(|e| e.backend == "cactus")
                || m.contains('/')
            {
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
