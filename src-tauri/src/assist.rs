//! On-device Assist chat: cactus-engine (default) + optional llama.cpp GGUF.

use crate::github::{app_data_dir, load_config, save_config};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use tauri::{Emitter, Manager};

pub const DEFAULT_CACTUS_MODEL: &str = "LiquidAI/LFM2-VL-450M";
pub const DEFAULT_LLAMA_MODEL: &str = "smollm2-360m-instruct-q4_k_m.gguf";
const LLAMA_GGUF_URL: &str =
    "https://huggingface.co/HuggingFaceTB/SmolLM2-360M-Instruct-GGUF/resolve/main/smollm2-360m-instruct-q4_k_m.gguf";
const LLAMA_GGUF_MIN: u64 = 200_000_000;
const LLAMA_GGUF_MAX: u64 = 400_000_000;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AssistStatus {
    pub ready: bool,
    pub backend: String,
    pub cactus_ready: bool,
    pub llama_ready: bool,
    pub llama_enabled: bool,
    pub model_id: String,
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

fn cactus_bundle_path(model_id: &str) -> Result<PathBuf, String> {
    let slug = model_id
        .rsplit('/')
        .next()
        .unwrap_or(model_id)
        .to_ascii_lowercase();
    let local = assist_dir()?.join("weights").join(format!("{slug}-cq4"));
    if bundle_ok(&local) {
        return Ok(local);
    }
    let home = std::env::var_os("HOME")
        .or_else(|| std::env::var_os("USERPROFILE"))
        .map(PathBuf::from)
        .ok_or_else(|| "Cannot resolve home directory".to_string())?;
    let cache = home
        .join(".cache")
        .join("cactus")
        .join("weights")
        .join(format!("{slug}-cq4"));
    Ok(if bundle_ok(&cache) { cache } else { local })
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
    let cfg = load_config().unwrap_or_default();
    let name = cfg
        .assist_llama_model
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or(DEFAULT_LLAMA_MODEL);
    Ok(llm_models_dir()?.join(name))
}

fn assist_backend() -> String {
    let cfg = load_config().unwrap_or_default();
    let llama_enabled = cfg.assist_llama_enabled.unwrap_or(false);
    match cfg.assist_backend.as_deref() {
        Some("llama") if llama_enabled => "llama".into(),
        _ => "cactus".into(),
    }
}

fn assist_model_id() -> String {
    let cfg = load_config().unwrap_or_default();
    match assist_backend().as_str() {
        "llama" => cfg
            .assist_llama_model
            .clone()
            .unwrap_or_else(|| DEFAULT_LLAMA_MODEL.into()),
        _ => cfg
            .assist_model_id
            .clone()
            .unwrap_or_else(|| DEFAULT_CACTUS_MODEL.into()),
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

fn run_assist_cli(runtime: &Path, request: &Value) -> Result<Value, String> {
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
    let output = child
        .wait_with_output()
        .map_err(|e| format!("assist_cli wait failed: {e}"))?;
    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    if stdout.is_empty() {
        return Err(if stderr.is_empty() {
            format!("assist_cli exited {}", output.status)
        } else {
            stderr
        });
    }
    let parsed: Value =
        serde_json::from_str(&stdout).map_err(|e| format!("assist_cli bad JSON: {e}; {stdout}"))?;
    if parsed.get("ok").and_then(|v| v.as_bool()) == Some(true) {
        return Ok(parsed.get("result").cloned().unwrap_or(Value::Null));
    }
    let err = parsed
        .get("error")
        .and_then(|v| v.as_str())
        .unwrap_or("assist_cli failed");
    Err(if stderr.is_empty() {
        err.to_string()
    } else {
        format!("{err} ({stderr})")
    })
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
    messages: &[AssistChatMessage],
    system: Option<&str>,
    max_tokens: u32,
) -> Result<AssistCompleteResult, String> {
    let runtime = assist_dir()?;
    let model_id = assist_model_id();
    let req = json!({
        "op": "chat",
        "model_id": model_id,
        "messages": messages.iter().map(|m| json!({
            "role": m.role,
            "content": m.content,
        })).collect::<Vec<_>>(),
        "system": system,
        "max_tokens": max_tokens,
    });
    let result = run_assist_cli(&runtime, &req)?;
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
    if !file_ok(&model, LLAMA_GGUF_MIN / 2, LLAMA_GGUF_MAX * 2) {
        return Err(format!(
            "GGUF model missing at {} — download from Settings → Assist → Advanced",
            model.display()
        ));
    }
    let prompt = format_chat_prompt(messages, system);
    let output = Command::new(&bin)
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
        .output()
        .map_err(|e| format!("Failed to spawn llama-cli: {e}"))?;
    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    if !output.status.success() && stdout.is_empty() {
        return Err(if stderr.is_empty() {
            format!("llama-cli exited {}", output.status)
        } else {
            stderr.chars().take(800).collect()
        });
    }
    // llama-cli often echoes the prompt; take text after the last "Assistant:" if present.
    let text = if let Some(idx) = stdout.rfind("Assistant:") {
        stdout[idx + "Assistant:".len()..].trim().to_string()
    } else {
        stdout
    };
    Ok(AssistCompleteResult {
        text,
        backend: "llama".into(),
        model_id: assist_model_id(),
        web_context: None,
    })
}

#[tauri::command]
pub fn assist_status(app: tauri::AppHandle) -> Result<AssistStatus, String> {
    let runtime = assist_dir()?;
    let model_id = assist_model_id();
    let backend = assist_backend();
    let bundle = cactus_bundle_path(DEFAULT_CACTUS_MODEL)?;
    let cactus_ready = python_bin(&runtime).exists() && bundle_ok(&bundle);
    let llama_path = llama_model_path()?;
    let llama_sidecar = find_llama_sidecar(&app).is_some();
    let llama_model_ok = file_ok(&llama_path, LLAMA_GGUF_MIN / 2, LLAMA_GGUF_MAX * 2);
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

#[tauri::command]
pub fn ensure_assist_cactus(app: tauri::AppHandle) -> Result<AssistStatus, String> {
    let status = assist_status(app.clone())?;
    if status.cactus_ready {
        return Ok(status);
    }
    let runtime = assist_dir()?;
    let _ = app.emit(
        "assist-runtime-progress",
        "Installing Assist cactus-engine runtime…",
    );
    if let Some(script) = find_fetch_assist_script() {
        let output = Command::new("bash")
            .arg(&script)
            .env("CACTUS_TELEMETRY", "0")
            .env("DO_NOT_TRACK", "1")
            .env("FORGETMENOTE_ASSIST_DIR", &runtime)
            .env("ASSIST_MODEL_ID", DEFAULT_CACTUS_MODEL)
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
    if cfg.assist_model_id.is_none() {
        cfg.assist_model_id = Some(DEFAULT_CACTUS_MODEL.into());
        let _ = save_config(&cfg);
    }
    assist_status(app)
}

#[tauri::command]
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
    let model = llama_model_path()?;
    if !file_ok(&model, LLAMA_GGUF_MIN / 2, LLAMA_GGUF_MAX * 2) {
        download_file(LLAMA_GGUF_URL, &model, &app, DEFAULT_LLAMA_MODEL)?;
        if !file_ok(&model, LLAMA_GGUF_MIN / 2, LLAMA_GGUF_MAX * 2) {
            return Err("Downloaded GGUF failed size check".into());
        }
    }
    let mut cfg = load_config().unwrap_or_default();
    cfg.assist_llama_model = Some(DEFAULT_LLAMA_MODEL.into());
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
            cfg.assist_model_id = Some(m);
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
            cfg.assist_llama_model = Some(lm);
        }
    }
    save_config(&cfg)?;
    assist_status(app)
}

#[tauri::command]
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
    let system = request.system.as_deref();
    let mut result = match assist_backend().as_str() {
        "llama" => complete_llama(&app, &messages, system, max_tokens)?,
        _ => complete_cactus(&messages, system, max_tokens)?,
    };
    result.web_context = web_context;
    Ok(result)
}
