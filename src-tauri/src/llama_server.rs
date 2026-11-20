//! llama.cpp `llama-server` as a persistent Assist engine (#72).
//!
//! One server process per loaded model, started lazily on 127.0.0.1 with a
//! random port and API key, kept alive between messages (no model reload),
//! restarted if it dies, and stopped after [`IDLE_STOP`] without use or on
//! app exit. Chats stream from the OpenAI-compatible
//! `/v1/chat/completions` endpoint; `--jinja` makes the server apply the
//! GGUF's own chat template.
//!
//! A second, independent [`EMBED`] instance serves `/v1/embeddings` for the
//! semantic vault index (#110, ADR-0014): started on demand, stopped after a
//! short idle, never swapped with the chat model.

use parking_lot::Mutex;
use sha2::{Digest, Sha256};
use std::io::{BufRead, BufReader, Read};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

/// Stop the chat server (and free the model's RAM) after this long unused.
const IDLE_STOP: Duration = Duration::from_secs(10 * 60);
/// The embedding server only runs while indexing or answering a query.
const EMBED_IDLE_STOP: Duration = Duration::from_secs(3 * 60);
/// Loading a 20 GB model from disk can take a while.
const LOAD_TIMEOUT: Duration = Duration::from_secs(180);
/// Default context window (#75 will make this smarter).
pub const DEFAULT_CTX: u32 = 8192;

struct Running {
    child: Child,
    port: u16,
    api_key: String,
    model: PathBuf,
    ctx: u32,
    last_used: Instant,
    stderr_tail: Arc<Mutex<String>>,
}

/// One llama-server process slot: its own PID file and idle timeout.
pub struct Slot {
    running: Mutex<Option<Running>>,
    pid_name: &'static str,
    idle_stop: Duration,
    stale_checked: AtomicBool,
    idle_watcher: AtomicBool,
}

impl Slot {
    const fn new(pid_name: &'static str, idle_stop: Duration) -> Self {
        Self {
            running: Mutex::new(None),
            pid_name,
            idle_stop,
            stale_checked: AtomicBool::new(false),
            idle_watcher: AtomicBool::new(false),
        }
    }
}

/// Assist chat.
static SERVER: Slot = Slot::new("llama-server.pid", IDLE_STOP);
/// Semantic index embeddings (#110).
pub static EMBED: Slot = Slot::new("llama-embed.pid", EMBED_IDLE_STOP);

/// PID of the server we started, so a crash of the app can't leave an
/// orphaned llama-server (with a multi-GB model in RAM) running forever.
fn pid_file(name: &str) -> Option<PathBuf> {
    crate::github::app_data_dir().ok().map(|d| d.join(name))
}

/// Kill a llama-server left over from a previous app run (unix).
fn kill_stale_server(slot: &Slot) {
    if slot.stale_checked.swap(true, Ordering::SeqCst) {
        return;
    }
    let Some(path) = pid_file(slot.pid_name) else {
        return;
    };
    let Some(pid) = std::fs::read_to_string(&path)
        .ok()
        .and_then(|s| s.trim().parse::<i32>().ok())
    else {
        return;
    };
    let _ = std::fs::remove_file(&path);
    #[cfg(unix)]
    {
        // Only if that PID is still a llama-server (PIDs get reused).
        let is_llama = Command::new("ps")
            .args(["-p", &pid.to_string(), "-o", "comm="])
            .output()
            .map(|o| String::from_utf8_lossy(&o.stdout).contains("llama-server"))
            .unwrap_or(false);
        if is_llama {
            // SAFETY: plain kill(2) on a PID we verified is a llama-server.
            unsafe {
                libc::kill(pid, libc::SIGKILL);
            }
        }
    }
}
/// Set by `assist_cancel`; checked between streamed chunks.
pub static CANCEL: AtomicBool = AtomicBool::new(false);

#[derive(Debug, Clone, PartialEq)]
pub enum SseEvent {
    Token(String),
    Done,
    Other,
}

/// Parse one `text/event-stream` line from `/v1/chat/completions`.
pub fn parse_sse_line(line: &str) -> SseEvent {
    let Some(data) = line.trim_end().strip_prefix("data:") else {
        return SseEvent::Other;
    };
    let data = data.trim();
    if data == "[DONE]" {
        return SseEvent::Done;
    }
    let Ok(v) = serde_json::from_str::<serde_json::Value>(data) else {
        return SseEvent::Other;
    };
    match v
        .pointer("/choices/0/delta/content")
        .and_then(|c| c.as_str())
    {
        Some(s) if !s.is_empty() => SseEvent::Token(s.to_string()),
        _ => {
            if v.pointer("/choices/0/finish_reason")
                .and_then(|f| f.as_str())
                .is_some()
            {
                SseEvent::Done
            } else {
                SseEvent::Other
            }
        }
    }
}

/// Stream a chat completion from `base_url`. Returns the full text (partial
/// if cancelled). Dropping the response on cancel makes the server stop.
pub fn stream_chat(
    base_url: &str,
    api_key: &str,
    body: &serde_json::Value,
    cancel: &AtomicBool,
    mut on_token: impl FnMut(&str),
) -> Result<(String, bool), String> {
    let client = reqwest::blocking::Client::builder()
        .connect_timeout(Duration::from_secs(10))
        .timeout(None)
        .build()
        .map_err(|e| e.to_string())?;
    let resp = client
        .post(format!("{base_url}/v1/chat/completions"))
        .bearer_auth(api_key)
        .json(body)
        .send()
        .map_err(|e| format!("llama-server request failed: {e}"))?;
    if !resp.status().is_success() {
        let status = resp.status();
        let text = resp.text().unwrap_or_default();
        return Err(format!(
            "llama-server HTTP {status}: {}",
            text.chars().take(400).collect::<String>()
        ));
    }
    let mut reader = BufReader::new(resp);
    let mut out = String::new();
    let mut line = String::new();
    loop {
        if cancel.load(Ordering::SeqCst) {
            return Ok((out, true));
        }
        line.clear();
        let n = reader
            .read_line(&mut line)
            .map_err(|e| format!("llama-server stream interrupted: {e}"))?;
        if n == 0 {
            break;
        }
        match parse_sse_line(&line) {
            SseEvent::Token(t) => {
                on_token(&t);
                out.push_str(&t);
            }
            SseEvent::Done => break,
            SseEvent::Other => {}
        }
    }
    Ok((out, false))
}

fn random_key() -> String {
    let seed = format!(
        "{}-{:?}-{:?}",
        std::process::id(),
        std::time::SystemTime::now(),
        Instant::now()
    );
    Sha256::digest(seed.as_bytes())
        .iter()
        .take(16)
        .map(|b| format!("{b:02x}"))
        .collect()
}

fn free_port() -> Result<u16, String> {
    let l = std::net::TcpListener::bind("127.0.0.1:0").map_err(|e| e.to_string())?;
    Ok(l.local_addr().map_err(|e| e.to_string())?.port())
}

fn health_ok(port: u16) -> bool {
    reqwest::blocking::Client::builder()
        .timeout(Duration::from_secs(3))
        .build()
        .ok()
        .and_then(|c| c.get(format!("http://127.0.0.1:{port}/health")).send().ok())
        .map(|r| r.status().is_success())
        .unwrap_or(false)
}

fn spawn(
    slot: &Slot,
    bin: &Path,
    model: &Path,
    ctx: u32,
    extra: &[&str],
) -> Result<Running, String> {
    kill_stale_server(slot);
    let port = free_port()?;
    let api_key = random_key();
    let threads = std::thread::available_parallelism()
        .map(|n| n.get().saturating_sub(1).max(1))
        .unwrap_or(4);
    let mut child = Command::new(bin)
        .args(["-m", &model.to_string_lossy()])
        .args(["--host", "127.0.0.1", "--port", &port.to_string()])
        .args(["--api-key", &api_key])
        .args([
            "-c",
            &ctx.to_string(),
            "-t",
            &threads.to_string(),
            "-ngl",
            "99",
        ])
        .args(["--no-webui"])
        .args(extra)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Failed to start llama-server: {e}"))?;
    // Keep the last part of stderr for error messages; draining it also keeps
    // the pipe from filling up (#44).
    let stderr_tail = Arc::new(Mutex::new(String::new()));
    if let Some(mut err) = child.stderr.take() {
        let tail = stderr_tail.clone();
        std::thread::spawn(move || {
            let mut buf = [0u8; 8192];
            while let Ok(n) = err.read(&mut buf) {
                if n == 0 {
                    break;
                }
                let mut t = tail.lock();
                t.push_str(&String::from_utf8_lossy(&buf[..n]));
                if t.len() > 16_384 {
                    let cut = t.len() - 8_192;
                    let cut = (cut..t.len())
                        .find(|&i| t.is_char_boundary(i))
                        .unwrap_or(cut);
                    t.drain(..cut);
                }
            }
        });
    }
    if let Some(path) = pid_file(slot.pid_name) {
        let _ = std::fs::write(path, child.id().to_string());
    }
    let started = Instant::now();
    loop {
        if let Ok(Some(status)) = child.try_wait() {
            let tail = stderr_tail.lock().clone();
            let last: Vec<&str> = tail.lines().rev().take(6).collect();
            return Err(format!(
                "llama-server exited while loading the model ({status}): {}",
                last.into_iter().rev().collect::<Vec<_>>().join(" | ")
            ));
        }
        if health_ok(port) {
            break;
        }
        if started.elapsed() > LOAD_TIMEOUT {
            let _ = child.kill();
            let _ = child.wait();
            return Err("llama-server did not become ready in time".into());
        }
        std::thread::sleep(Duration::from_millis(250));
    }
    Ok(Running {
        child,
        port,
        api_key,
        model: model.to_path_buf(),
        ctx,
        last_used: Instant::now(),
        stderr_tail,
    })
}

fn stop_locked(pid_name: &str, running: &mut Option<Running>) {
    if let Some(mut r) = running.take() {
        let _ = r.child.kill();
        let _ = r.child.wait();
        if let Some(path) = pid_file(pid_name) {
            let _ = std::fs::remove_file(path);
        }
    }
}

impl Slot {
    /// Stop this server (app exit, model change, idle).
    pub fn stop(&self) {
        stop_locked(self.pid_name, &mut self.running.lock());
    }

    fn start_idle_watcher(&'static self) {
        if self.idle_watcher.swap(true, Ordering::SeqCst) {
            return;
        }
        std::thread::spawn(move || loop {
            std::thread::sleep(Duration::from_secs(30));
            let mut running = self.running.lock();
            if running
                .as_ref()
                .is_some_and(|r| r.last_used.elapsed() > self.idle_stop)
            {
                stop_locked(self.pid_name, &mut running);
            }
        });
    }
}

/// Stop every server (app exit; also before a model file is deleted).
pub fn shutdown() {
    SERVER.stop();
    EMBED.stop();
}

/// Base URL + key of a healthy chat server for `model`, starting one if needed.
fn ensure(bin: &Path, model: &Path, ctx: u32) -> Result<(String, String), String> {
    ensure_in(&SERVER, bin, model, ctx, &["--jinja"])
}

/// Base URL + key of a healthy server in `slot`, starting one if needed.
pub(crate) fn ensure_in(
    slot: &'static Slot,
    bin: &Path,
    model: &Path,
    ctx: u32,
    extra: &[&str],
) -> Result<(String, String), String> {
    let mut running = slot.running.lock();
    let reusable = match running.as_mut() {
        Some(r) => {
            r.model == model
                && r.ctx == ctx
                && matches!(r.child.try_wait(), Ok(None))
                && health_ok(r.port)
        }
        None => false,
    };
    if !reusable {
        stop_locked(slot.pid_name, &mut running);
        *running = Some(spawn(slot, bin, model, ctx, extra)?);
        slot.start_idle_watcher();
    }
    let r = running.as_mut().expect("server running");
    r.last_used = Instant::now();
    Ok((format!("http://127.0.0.1:{}", r.port), r.api_key.clone()))
}

/// Token counts from the server's own tokenizer (#75).
fn token_counts(url: &str, key: &str, texts: &[&str]) -> Result<Vec<usize>, String> {
    let client = reqwest::blocking::Client::builder()
        .timeout(Duration::from_secs(30))
        .build()
        .map_err(|e| e.to_string())?;
    texts
        .iter()
        .map(|text| {
            let v: serde_json::Value = client
                .post(format!("{url}/tokenize"))
                .bearer_auth(key)
                .json(&serde_json::json!({ "content": text }))
                .send()
                .and_then(|r| r.json())
                .map_err(|e| format!("tokenize failed: {e}"))?;
            Ok(v["tokens"].as_array().map(|a| a.len()).unwrap_or(0))
        })
        .collect()
}

/// Result of a chat turn.
pub struct ChatOutcome {
    pub text: String,
    pub cancelled: bool,
    /// Older turns were left out to fit the context window (#75).
    pub trimmed: bool,
}

/// Chat with `model` through a (possibly already running) llama-server.
/// History is fitted to the context window first (system prompt and newest
/// message pinned). Retries once with a fresh server if the connection fails.
pub fn chat(
    bin: &Path,
    model: &Path,
    ctx: u32,
    messages: &[(String, String)],
    max_tokens: u32,
    mut on_token: impl FnMut(&str),
) -> Result<ChatOutcome, String> {
    CANCEL.store(false, Ordering::SeqCst);
    let (url, key) = ensure(bin, model, ctx)?;
    let texts: Vec<&str> = messages.iter().map(|(_, c)| c.as_str()).collect();
    let counts = token_counts(&url, &key, &texts).unwrap_or_else(|_| {
        texts
            .iter()
            .map(|t| crate::context_fit::estimate_tokens(t))
            .collect()
    });
    let pinned = usize::from(messages.first().is_some_and(|(r, _)| r == "system"));
    let (keep, trimmed) =
        crate::context_fit::fit(&counts, pinned, ctx as usize, max_tokens as usize);
    let messages: Vec<&(String, String)> = keep.iter().map(|&i| &messages[i]).collect();
    let body = serde_json::json!({
        "messages": messages.iter().map(|(role, content)| serde_json::json!({"role": role, "content": content})).collect::<Vec<_>>(),
        "stream": true,
        "max_tokens": max_tokens,
        "temperature": 0.7,
        // Reasoning models (Qwen3.x, …) would otherwise spend the budget on
        // hidden `reasoning_content`; Assist wants the answer. Templates
        // without this switch ignore it.
        "chat_template_kwargs": { "enable_thinking": false },
    });
    let (text, cancelled) = match stream_chat(&url, &key, &body, &CANCEL, &mut on_token) {
        Ok(r) => r,
        Err(e) if e.contains("request failed") => {
            SERVER.stop();
            let (url, key) = ensure(bin, model, ctx)?;
            stream_chat(&url, &key, &body, &CANCEL, &mut on_token)?
        }
        Err(e) => return Err(e),
    };
    Ok(ChatOutcome {
        text,
        cancelled,
        trimmed,
    })
}

/// Last lines the server printed (for diagnostics in error messages).
#[allow(dead_code)]
pub fn stderr_tail() -> String {
    SERVER
        .running
        .lock()
        .as_ref()
        .map(|r| r.stderr_tail.lock().clone())
        .unwrap_or_default()
}

/// UI: stop the current generation (#72).
#[tauri::command]
pub fn assist_cancel() {
    CANCEL.store(true, Ordering::SeqCst);
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use std::net::TcpListener;

    /// Real binary + model (opt-in): FMN_LLAMA_BIN=… FMN_LLAMA_MODEL=… cargo test -- --ignored real_
    #[test]
    #[ignore]
    fn real_server_reuses_the_loaded_model_and_cancels() {
        let (Ok(bin), Ok(model)) = (
            std::env::var("FMN_LLAMA_BIN"),
            std::env::var("FMN_LLAMA_MODEL"),
        ) else {
            eprintln!("set FMN_LLAMA_BIN and FMN_LLAMA_MODEL");
            return;
        };
        let (bin, model) = (PathBuf::from(bin), PathBuf::from(model));
        let msgs = vec![
            (
                "system".to_string(),
                "Answer in one short sentence.".to_string(),
            ),
            (
                "user".to_string(),
                "What colour is the sky on a clear day?".to_string(),
            ),
        ];
        let t0 = Instant::now();
        let first = chat(&bin, &model, 2048, &msgs, 48, |_| {})
            .expect("first chat")
            .text;
        let cold = t0.elapsed();
        assert!(!first.trim().is_empty(), "got text");
        assert!(
            !first.contains("<|im_start|>"),
            "chat template applied by the server: {first}"
        );

        let t1 = Instant::now();
        let mut first_token: Option<Duration> = None;
        let second = chat(&bin, &model, 2048, &msgs, 48, |_| {
            first_token.get_or_insert(t1.elapsed());
        })
        .expect("second chat")
        .text;
        assert!(!second.trim().is_empty());
        let warm_first_token = first_token.expect("streamed");
        eprintln!("cold full reply {cold:?}, warm first token {warm_first_token:?}");
        assert!(
            warm_first_token < Duration::from_secs(2),
            "model stayed loaded: {warm_first_token:?}"
        );

        // Cancel mid-generation.
        std::thread::spawn(|| {
            std::thread::sleep(Duration::from_millis(300));
            CANCEL.store(true, Ordering::SeqCst);
        });
        let long = vec![(
            "user".to_string(),
            "Count from 1 to 500, one number per line.".to_string(),
        )];
        let t2 = Instant::now();
        let cancelled = chat(&bin, &model, 2048, &long, 2000, |_| {})
            .expect("long chat")
            .cancelled;
        assert!(
            cancelled && t2.elapsed() < Duration::from_secs(3),
            "cancel within ~1s: {:?}",
            t2.elapsed()
        );

        // Server survives a crash: kill it, next chat starts a new one.
        if let Some(r) = SERVER.running.lock().as_mut() {
            let _ = r.child.kill();
        }
        let again = chat(&bin, &model, 2048, &msgs, 24, |_| {})
            .expect("restart after crash")
            .text;

        // A history far longer than the 2048-token window is trimmed, not rejected (#75).
        let mut huge = vec![("system".to_string(), "Be brief.".to_string())];
        for i in 0..40 {
            huge.push((
                "user".to_string(),
                format!("Message {i}: {}", "lorem ipsum dolor sit amet ".repeat(30)),
            ));
            huge.push(("assistant".to_string(), "Noted.".to_string()));
        }
        huge.push(("user".to_string(), "Reply with the word OK.".to_string()));
        let out = chat(&bin, &model, 2048, &huge, 16, |_| {}).expect("long history fits");
        assert!(out.trimmed, "history was trimmed");
        assert!(!out.text.trim().is_empty());
        assert!(!again.trim().is_empty());
        shutdown();
    }

    #[test]
    fn parses_sse_lines() {
        assert_eq!(
            parse_sse_line(r#"data: {"choices":[{"delta":{"content":"Hi"}}]}"#),
            SseEvent::Token("Hi".into())
        );
        assert_eq!(parse_sse_line("data: [DONE]"), SseEvent::Done);
        assert_eq!(
            parse_sse_line(r#"data: {"choices":[{"delta":{},"finish_reason":"stop"}]}"#),
            SseEvent::Done
        );
        assert_eq!(parse_sse_line(": ping"), SseEvent::Other);
        assert_eq!(parse_sse_line("data: not json"), SseEvent::Other);
    }

    fn fake_server(chunks: Vec<&'static str>, delay_ms: u64) -> String {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}", l.local_addr().unwrap());
        std::thread::spawn(move || {
            if let Ok((mut s, _)) = l.accept() {
                let mut r = BufReader::new(s.try_clone().unwrap());
                let mut len = 0usize;
                loop {
                    let mut line = String::new();
                    r.read_line(&mut line).unwrap();
                    if let Some(v) = line.to_ascii_lowercase().strip_prefix("content-length:") {
                        len = v.trim().parse().unwrap();
                    }
                    if line == "\r\n" {
                        break;
                    }
                }
                let mut body = vec![0u8; len];
                r.read_exact(&mut body).unwrap();
                let req: serde_json::Value = serde_json::from_slice(&body).unwrap();
                assert_eq!(req["stream"], true);
                let _ = s.write_all(b"HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\n\r\n");
                for c in chunks {
                    if s.write_all(c.as_bytes()).is_err() {
                        return;
                    }
                    let _ = s.flush();
                    std::thread::sleep(Duration::from_millis(delay_ms));
                }
            }
        });
        url
    }

    #[test]
    fn streams_tokens_until_done() {
        let url = fake_server(
            vec![
                "data: {\"choices\":[{\"delta\":{\"content\":\"Hel\"}}]}\n\n",
                "data: {\"choices\":[{\"delta\":{\"content\":\"lo\"}}]}\n\n",
                "data: [DONE]\n\n",
            ],
            5,
        );
        let mut seen = Vec::new();
        let (text, cancelled) = stream_chat(
            &url,
            "k",
            &serde_json::json!({"stream": true}),
            &AtomicBool::new(false),
            |t| seen.push(t.to_string()),
        )
        .unwrap();
        assert_eq!(text, "Hello");
        assert_eq!(seen, vec!["Hel", "lo"]);
        assert!(!cancelled);
    }

    #[test]
    fn cancel_stops_quickly_with_partial_text() {
        let chunks: Vec<&'static str> = std::iter::repeat_n(
            "data: {\"choices\":[{\"delta\":{\"content\":\"x\"}}]}\n\n",
            200,
        )
        .collect();
        let url = fake_server(chunks, 20);
        let cancel = Arc::new(AtomicBool::new(false));
        let c2 = cancel.clone();
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(150));
            c2.store(true, Ordering::SeqCst);
        });
        let started = Instant::now();
        let (text, cancelled) = stream_chat(
            &url,
            "k",
            &serde_json::json!({"stream": true}),
            &cancel,
            |_| {},
        )
        .unwrap();
        assert!(cancelled);
        assert!(
            !text.is_empty() && text.len() < 200,
            "partial text: {}",
            text.len()
        );
        assert!(
            started.elapsed() < Duration::from_secs(1),
            "{:?}",
            started.elapsed()
        );
    }
}
