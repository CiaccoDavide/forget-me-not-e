//! On-device Needle 3 tool-calling + Whistle STT via cactus-compute CLI bridge.

use crate::github::app_data_dir;
use base64::Engine;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::thread;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NeedleStatus {
    pub ready: bool,
    pub needle_present: bool,
    pub whistle_present: bool,
    pub runtime_dir: String,
    pub python_present: bool,
}

fn cactus_dir() -> Result<PathBuf, String> {
    if let Ok(override_dir) = std::env::var("FORGETMENOTE_CACTUS_DIR") {
        let p = PathBuf::from(override_dir);
        fs::create_dir_all(&p).map_err(|e| e.to_string())?;
        return Ok(p);
    }
    let dir = app_data_dir()?.join("cactus");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

fn python_bin(runtime: &Path) -> PathBuf {
    let unix = runtime.join("venv").join("bin").join("python");
    if unix.exists() {
        return unix;
    }
    runtime
        .join("venv")
        .join("Scripts")
        .join("python.exe")
}

fn cli_script(runtime: &Path) -> PathBuf {
    runtime.join("needle_cli.py")
}

fn needle_weights(runtime: &Path) -> PathBuf {
    runtime.join("needle3.cact")
}

fn whistle_weights(runtime: &Path) -> PathBuf {
    runtime.join("whistle.cact")
}

fn file_ok(path: &Path, min_bytes: u64) -> bool {
    match fs::metadata(path) {
        Ok(m) => m.is_file() && m.len() >= min_bytes,
        Err(_) => false,
    }
}

fn bundled_cli_source() -> Option<PathBuf> {
    // Dev: repo scripts/needle_cli.py next to the crate
    let candidates = [
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../scripts/needle_cli.py"),
        PathBuf::from("scripts/needle_cli.py"),
    ];
    candidates.into_iter().find(|p| p.is_file())
}

fn ensure_cli_script(runtime: &Path) -> Result<PathBuf, String> {
    let dest = cli_script(runtime);
    if !dest.is_file() {
        let src = bundled_cli_source()
            .ok_or_else(|| "needle_cli.py missing from app bundle / repo scripts".to_string())?;
        fs::copy(&src, &dest).map_err(|e| format!("Could not install needle_cli.py: {e}"))?;
    }
    Ok(dest)
}

fn start_progress_heartbeat(app: AppHandle, event: &'static str) -> (Arc<AtomicBool>, thread::JoinHandle<()>) {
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
            let _ = app.emit(event, format!("Still running… {secs}s"));
        }
    });
    (stop, handle)
}

fn run_cli(app: Option<&AppHandle>, runtime: &Path, request: &Value) -> Result<Value, String> {
    let py = python_bin(runtime);
    if !py.exists() {
        return Err(
            "Cactus runtime not installed — open Settings → Voice commands → Download runtime"
                .into(),
        );
    }
    let script = ensure_cli_script(runtime)?;
    let mut child = Command::new(&py)
        .arg(&script)
        .env("CACTUS_TELEMETRY", "0")
        .env("DO_NOT_TRACK", "1")
        .env("FORGETMENOTE_CACTUS_DIR", runtime)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Failed to spawn needle_cli: {e}"))?;

    let mut stdin = child
        .stdin
        .take()
        .ok_or_else(|| "Failed to open needle_cli stdin".to_string())?;
    let payload = serde_json::to_vec(request).map_err(|e| e.to_string())?;
    stdin
        .write_all(&payload)
        .map_err(|e| format!("Failed to write needle_cli stdin: {e}"))?;
    drop(stdin);

    let heartbeat = app.map(|a| start_progress_heartbeat(a.clone(), "needle-runtime-progress"));
    let output = child
        .wait_with_output()
        .map_err(|e| format!("needle_cli wait failed: {e}"))?;
    if let Some((stop, handle)) = heartbeat {
        stop.store(true, Ordering::Relaxed);
        let _ = handle.join();
    }
    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    if stdout.is_empty() {
        return Err(if stderr.is_empty() {
            format!("needle_cli exited {}", output.status)
        } else {
            stderr
        });
    }
    let parsed: Value =
        serde_json::from_str(&stdout).map_err(|e| format!("needle_cli bad JSON: {e}; {stdout}"))?;
    if parsed.get("ok").and_then(|v| v.as_bool()) == Some(true) {
        return Ok(parsed.get("result").cloned().unwrap_or(Value::Null));
    }
    let err = parsed
        .get("error")
        .and_then(|v| v.as_str())
        .unwrap_or("needle_cli failed");
    Err(if stderr.is_empty() {
        err.to_string()
    } else {
        format!("{err} ({stderr})")
    })
}

fn find_fetch_script() -> Option<PathBuf> {
    let candidates = [
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../scripts/fetch-cactus-runtime.sh"),
        PathBuf::from("scripts/fetch-cactus-runtime.sh"),
    ];
    candidates.into_iter().find(|p| p.is_file())
}

#[tauri::command]
pub fn needle_status() -> Result<NeedleStatus, String> {
    let runtime = cactus_dir()?;
    let py = python_bin(&runtime);
    let needle = needle_weights(&runtime);
    let whistle = whistle_weights(&runtime);
    let needle_present = file_ok(&needle, 1_000_000);
    let whistle_present = file_ok(&whistle, 500_000);
    Ok(NeedleStatus {
        ready: py.exists() && needle_present,
        needle_present,
        whistle_present,
        runtime_dir: runtime.to_string_lossy().to_string(),
        python_present: py.exists(),
    })
}

#[tauri::command(async)]
pub fn ensure_needle_runtime(app: tauri::AppHandle) -> Result<NeedleStatus, String> {
    let status = needle_status()?;
    if status.ready {
        return Ok(status);
    }
    let runtime = cactus_dir()?;
    let _ = app.emit("needle-runtime-progress", "Installing Cactus / Needle 3 runtime…");

    if let Some(script) = find_fetch_script() {
        let output = Command::new("bash")
            .arg(&script)
            .env("CACTUS_TELEMETRY", "0")
            .env("DO_NOT_TRACK", "1")
            .env("FORGETMENOTE_CACTUS_DIR", &runtime)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .output()
            .map_err(|e| format!("Failed to run fetch-cactus-runtime.sh: {e}"))?;
        if !output.status.success() {
            let err = String::from_utf8_lossy(&output.stderr);
            let out = String::from_utf8_lossy(&output.stdout);
            return Err(format!(
                "Runtime install failed: {} {}",
                err.trim(),
                out.trim()
            ));
        }
    } else {
        // Minimal inline bootstrap when script missing from bundle
        let venv = runtime.join("venv");
        if !python_bin(&runtime).exists() {
            let _ = app.emit("needle-runtime-progress", "Creating Python venv…");
            let st = Command::new("python3")
                .args(["-m", "venv"])
                .arg(&venv)
                .status()
                .map_err(|e| e.to_string())?;
            if !st.success() {
                return Err("python3 -m venv failed".into());
            }
        }
        let pip = if cfg!(windows) {
            venv.join("Scripts").join("pip.exe")
        } else {
            venv.join("bin").join("pip")
        };
        let _ = app.emit("needle-runtime-progress", "pip install cactus-compute…");
        let st = Command::new(&pip)
            .args(["install", "-q", "cactus-compute>=4.0.1"])
            .env("CACTUS_TELEMETRY", "0")
            .status()
            .map_err(|e| e.to_string())?;
        if !st.success() {
            return Err("pip install cactus-compute failed".into());
        }
        let cactus = if cfg!(windows) {
            venv.join("Scripts").join("cactus.exe")
        } else {
            venv.join("bin").join("cactus")
        };
        let _ = app.emit("needle-runtime-progress", "Downloading needle3.cact…");
        let st = Command::new(&cactus)
            .args(["download", "needle3", "--out"])
            .arg(&runtime)
            .status()
            .map_err(|e| e.to_string())?;
        if !st.success() {
            return Err("cactus download needle3 failed".into());
        }
        let _ = app.emit("needle-runtime-progress", "Downloading whistle.cact…");
        let st = Command::new(&cactus)
            .args(["download", "whistle", "--out"])
            .arg(&runtime)
            .status()
            .map_err(|e| e.to_string())?;
        if !st.success() {
            return Err("cactus download whistle failed".into());
        }
        let _ = ensure_cli_script(&runtime)?;
    }

    let _ = app.emit("needle-runtime-progress", "Runtime ready.");
    needle_status()
}

fn write_temp_wav(bytes: &[u8]) -> Result<PathBuf, String> {
    let dir = app_data_dir()?.join("tmp");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let path = dir.join(format!(
        "needle-{}.wav",
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0)
    ));
    fs::write(&path, bytes).map_err(|e| e.to_string())?;
    Ok(path)
}

#[tauri::command(async)]
pub fn needle_transcribe(
    app: AppHandle,
    audio_base64: String,
    language: Option<String>,
    keywords: Option<Vec<String>>,
) -> Result<Value, String> {
    let runtime = cactus_dir()?;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(audio_base64.trim())
        .map_err(|e| format!("Invalid audio base64: {e}"))?;
    let wav = write_temp_wav(&bytes)?;
    let req = json!({
        "op": "transcribe",
        "audio_path": wav.to_string_lossy(),
        "language": language,
        "keywords": keywords.unwrap_or_default(),
    });
    let result = run_cli(Some(&app), &runtime, &req);
    let _ = fs::remove_file(&wav);
    result
}

#[tauri::command(async)]
pub fn needle_complete(
    app: AppHandle,
    tools: Value,
    query: Option<String>,
    system: Option<String>,
    audio_base64: Option<String>,
    language: Option<String>,
    keywords: Option<Vec<String>>,
) -> Result<Value, String> {
    let _ = app.emit("needle-runtime-progress", "Loading Needle…");
    let runtime = cactus_dir()?;
    let mut req = json!({
        "op": "complete",
        "tools": tools,
        "query": query.unwrap_or_default(),
        "system": system,
        "language": language,
        "keywords": keywords.unwrap_or_default(),
    });
    let mut wav_path: Option<PathBuf> = None;
    if let Some(b64) = audio_base64 {
        if !b64.trim().is_empty() {
            let bytes = base64::engine::general_purpose::STANDARD
                .decode(b64.trim())
                .map_err(|e| format!("Invalid audio base64: {e}"))?;
            let wav = write_temp_wav(&bytes)?;
            req.as_object_mut()
                .unwrap()
                .insert("audio_path".into(), json!(wav.to_string_lossy()));
            wav_path = Some(wav);
        }
    }
    let result = run_cli(Some(&app), &runtime, &req);
    if let Some(p) = wav_path {
        let _ = fs::remove_file(p);
    }
    result
}
