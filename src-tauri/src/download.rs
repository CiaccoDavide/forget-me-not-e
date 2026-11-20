//! Shared model downloader (#71): resumable, verified, cancellable.
//!
//! Large files (3–21 GB GGUF models, Whisper weights) are fetched in HTTP
//! `Range` chunks into `<dest>.partial`, so a dropped connection or an app
//! restart resumes where it stopped, and each chunk gets its own timeout
//! instead of one total timeout for the whole file. The finished file is
//! checked against an expected SHA-256 (e.g. the Hugging Face LFS oid) and
//! size, then renamed into place.

use parking_lot::Mutex;
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs::{self, OpenOptions};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

/// Bytes per ranged request.
const CHUNK: u64 = 64 * 1024 * 1024;
/// Per-request timeout (a 64 MB chunk at ~120 KB/s still fits).
const CHUNK_TIMEOUT: Duration = Duration::from_secs(10 * 60);
/// Leave this much free space after the download.
const DISK_HEADROOM: u64 = 512 * 1024 * 1024;

#[derive(Debug, Clone)]
pub struct DownloadSpec {
    pub url: String,
    pub dest: PathBuf,
    /// Lowercase hex SHA-256 of the whole file, when known.
    pub sha256: Option<String>,
    /// Exact size in bytes, when known (used for the disk check and progress).
    pub size: Option<u64>,
    /// Bearer token for gated Hugging Face repos (#74); only sent to huggingface.co.
    pub bearer: Option<String>,
}

#[derive(Debug, Clone, Copy, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Progress {
    pub done: u64,
    pub total: Option<u64>,
    pub bytes_per_sec: u64,
}

static CANCEL: Mutex<Option<HashMap<String, Arc<AtomicBool>>>> = Mutex::new(None);

/// Register a cancellable download; returns its cancel flag.
pub fn register(id: &str) -> Arc<AtomicBool> {
    let flag = Arc::new(AtomicBool::new(false));
    CANCEL
        .lock()
        .get_or_insert_with(HashMap::new)
        .insert(id.to_string(), flag.clone());
    flag
}

pub fn unregister(id: &str) {
    if let Some(map) = CANCEL.lock().as_mut() {
        map.remove(id);
    }
}

/// UI: cancel a running download (keeps the `.partial` for resuming later).
#[tauri::command]
pub fn cancel_model_download(id: String) -> bool {
    CANCEL
        .lock()
        .as_ref()
        .and_then(|m| m.get(&id))
        .map(|f| {
            f.store(true, Ordering::SeqCst);
            true
        })
        .unwrap_or(false)
}

pub fn partial_path(dest: &Path) -> PathBuf {
    let name = dest
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    dest.with_file_name(format!("{name}.partial"))
}

/// Free bytes on the volume holding `dir` (None where unsupported).
fn free_space(dir: &Path) -> Option<u64> {
    #[cfg(unix)]
    {
        use std::ffi::CString;
        use std::os::unix::ffi::OsStrExt;
        let c = CString::new(dir.as_os_str().as_bytes()).ok()?;
        let mut st: libc::statvfs = unsafe { std::mem::zeroed() };
        // SAFETY: `c` is a valid NUL-terminated path and `st` a valid out-pointer.
        if unsafe { libc::statvfs(c.as_ptr(), &mut st) } != 0 {
            return None;
        }
        Some(st.f_bavail as u64 * st.f_frsize as u64)
    }
    #[cfg(not(unix))]
    {
        let _ = dir;
        None
    }
}

fn hash_existing(path: &Path, hasher: &mut Sha256) -> Result<u64, String> {
    let mut f = fs::File::open(path).map_err(|e| e.to_string())?;
    let mut buf = vec![0u8; 1024 * 1024];
    let mut n_total = 0u64;
    loop {
        let n = f.read(&mut buf).map_err(|e| e.to_string())?;
        if n == 0 {
            return Ok(n_total);
        }
        hasher.update(&buf[..n]);
        n_total += n as u64;
    }
}

/// Download `spec` with resume + verification. `progress` is throttled (~4/s).
/// Run blocking download / extract work on the blocking pool (#209).
/// Async commands run on a Tokio worker, where a `reqwest::blocking`
/// client panics when dropped ("Cannot drop a runtime…").
pub async fn off_runtime<T: Send + 'static>(
    work: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|e| e.to_string())?
}

pub fn download(
    spec: &DownloadSpec,
    cancel: &AtomicBool,
    mut progress: impl FnMut(Progress),
) -> Result<PathBuf, String> {
    let dir = spec
        .dest
        .parent()
        .ok_or_else(|| "Download destination has no folder".to_string())?;
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let partial = partial_path(&spec.dest);

    let client = reqwest::blocking::Client::builder()
        .connect_timeout(Duration::from_secs(30))
        .timeout(CHUNK_TIMEOUT)
        .user_agent("ForgetMeNote-Models/1")
        .build()
        .map_err(|e| e.to_string())?;

    let mut hasher = Sha256::new();
    let mut done = if partial.exists() {
        hash_existing(&partial, &mut hasher)?
    } else {
        0
    };
    if let (Some(size), true) = (spec.size, done > 0) {
        if done > size {
            // Corrupt partial (bigger than the file): start over.
            fs::remove_file(&partial).map_err(|e| e.to_string())?;
            hasher = Sha256::new();
            done = 0;
        }
    }
    if let (Some(size), Some(free)) = (spec.size, free_space(dir)) {
        let need = size.saturating_sub(done) + DISK_HEADROOM;
        if free < need {
            return Err(format!(
                "Not enough disk space: need {} MB, {} MB free",
                need / 1_048_576,
                free / 1_048_576
            ));
        }
    }

    let mut file = OpenOptions::new()
        .create(true)
        .append(true)
        .open(&partial)
        .map_err(|e| e.to_string())?;
    let mut total = spec.size;
    let started = Instant::now();
    let start_done = done;
    let mut last_emit = Instant::now() - Duration::from_secs(1);
    let mut buf = vec![0u8; 1024 * 1024];

    loop {
        if total.is_some_and(|t| done >= t) {
            break;
        }
        let end = done + CHUNK - 1;
        let mut req = client
            .get(&spec.url)
            .header(reqwest::header::RANGE, format!("bytes={done}-{end}"));
        if let Some(token) = spec.bearer.as_deref() {
            if spec.url.starts_with("https://huggingface.co/") {
                req = req.bearer_auth(token);
            }
        }
        let resp = req.send().map_err(|e| format!("Download failed: {e}"))?;
        let status = resp.status();
        if status == reqwest::StatusCode::RANGE_NOT_SATISFIABLE && done > 0 {
            break; // partial already complete
        }
        if !status.is_success() {
            return Err(format!("Download failed: HTTP {status}"));
        }
        let ranged = status == reqwest::StatusCode::PARTIAL_CONTENT;
        if !ranged && done > 0 {
            // Server ignored Range: restart from scratch with a plain GET.
            drop(file);
            fs::remove_file(&partial).map_err(|e| e.to_string())?;
            file = OpenOptions::new()
                .create(true)
                .append(true)
                .open(&partial)
                .map_err(|e| e.to_string())?;
            hasher = Sha256::new();
            done = 0;
        }
        if total.is_none() {
            total = if ranged {
                resp.headers()
                    .get(reqwest::header::CONTENT_RANGE)
                    .and_then(|v| v.to_str().ok())
                    .and_then(|v| v.rsplit('/').next())
                    .and_then(|v| v.parse().ok())
            } else {
                resp.content_length()
            };
        }
        let mut body = resp;
        let mut got = 0u64;
        loop {
            if cancel.load(Ordering::SeqCst) {
                file.flush().ok();
                return Err("Download cancelled".into());
            }
            let n = body
                .read(&mut buf)
                .map_err(|e| format!("Download interrupted: {e}"))?;
            if n == 0 {
                break;
            }
            file.write_all(&buf[..n]).map_err(|e| e.to_string())?;
            hasher.update(&buf[..n]);
            done += n as u64;
            got += n as u64;
            if last_emit.elapsed() >= Duration::from_millis(250) {
                last_emit = Instant::now();
                let secs = started.elapsed().as_secs_f64().max(0.001);
                progress(Progress {
                    done,
                    total,
                    bytes_per_sec: ((done - start_done) as f64 / secs) as u64,
                });
            }
        }
        if !ranged || got == 0 || total.is_none() {
            break; // whole body in one response, or nothing more to read
        }
    }
    file.sync_all().map_err(|e| e.to_string())?;
    drop(file);

    let len = fs::metadata(&partial).map_err(|e| e.to_string())?.len();
    if let Some(t) = total {
        if len != t {
            return Err(format!(
                "Download incomplete: {len} of {t} bytes (will resume)"
            ));
        }
    }
    if let Some(expected) = &spec.sha256 {
        let actual = hex_lower(&hasher.finalize());
        if !actual.eq_ignore_ascii_case(expected) {
            let _ = fs::remove_file(&partial);
            return Err("Downloaded file is corrupted (checksum mismatch); please retry".into());
        }
    }
    fs::rename(&partial, &spec.dest).map_err(|e| format!("Could not finalize download: {e}"))?;
    progress(Progress {
        done: len,
        total: Some(len),
        bytes_per_sec: 0,
    });
    Ok(spec.dest.clone())
}

fn hex_lower(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{BufRead, BufReader};
    use std::net::TcpListener;
    use std::sync::atomic::AtomicUsize;

    static N: AtomicUsize = AtomicUsize::new(0);

    fn tmp() -> PathBuf {
        let d = std::env::temp_dir().join(format!(
            "fmn-dl-{}-{}",
            std::process::id(),
            N.fetch_add(1, Ordering::SeqCst)
        ));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    /// Minimal HTTP server: serves `body`, honours Range if `ranges`, counts requests.
    fn serve(body: Vec<u8>, ranges: bool) -> (String, Arc<AtomicUsize>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/model.gguf", listener.local_addr().unwrap());
        let hits = Arc::new(AtomicUsize::new(0));
        let h = hits.clone();
        std::thread::spawn(move || {
            for stream in listener.incoming() {
                let Ok(mut stream) = stream else { continue };
                h.fetch_add(1, Ordering::SeqCst);
                let mut reader = BufReader::new(stream.try_clone().unwrap());
                let mut range: Option<(u64, u64)> = None;
                loop {
                    let mut line = String::new();
                    if reader.read_line(&mut line).unwrap_or(0) == 0 || line == "\r\n" {
                        break;
                    }
                    let lower = line.to_ascii_lowercase();
                    if let Some(v) = lower.strip_prefix("range: bytes=") {
                        let v = v.trim();
                        let (a, b) = v.split_once('-').unwrap();
                        let a: u64 = a.parse().unwrap();
                        let b: u64 = b.parse().unwrap_or(u64::MAX);
                        range = Some((a, b));
                    }
                }
                let len = body.len() as u64;
                let resp = match range {
                    Some((a, _)) if ranges && a >= len => {
                        "HTTP/1.1 416 Range Not Satisfiable\r\nContent-Length: 0\r\n\r\n"
                            .as_bytes()
                            .to_vec()
                    }
                    Some((a, b)) if ranges => {
                        let b = b.min(len - 1);
                        let mut r = format!(
                            "HTTP/1.1 206 Partial Content\r\nContent-Range: bytes {a}-{b}/{len}\r\nContent-Length: {}\r\n\r\n",
                            b - a + 1
                        )
                        .into_bytes();
                        r.extend_from_slice(&body[a as usize..=b as usize]);
                        r
                    }
                    _ => {
                        let mut r = format!("HTTP/1.1 200 OK\r\nContent-Length: {len}\r\n\r\n")
                            .into_bytes();
                        r.extend_from_slice(&body);
                        r
                    }
                };
                let _ = stream.write_all(&resp);
            }
        });
        (url, hits)
    }

    fn body(n: usize) -> Vec<u8> {
        (0..n).map(|i| (i % 251) as u8).collect()
    }

    fn sha(b: &[u8]) -> String {
        hex_lower(&Sha256::digest(b))
    }

    #[test]
    fn downloads_and_verifies() {
        let data = body(300_000);
        let (url, _) = serve(data.clone(), true);
        let dest = tmp().join("m.gguf");
        let spec = DownloadSpec {
            url,
            dest: dest.clone(),
            sha256: Some(sha(&data)),
            size: Some(data.len() as u64),
            bearer: None,
        };
        download(&spec, &AtomicBool::new(false), |_| {}).unwrap();
        assert_eq!(fs::read(&dest).unwrap(), data);
        assert!(!partial_path(&dest).exists());
    }

    /// #209: commands run inside an async runtime; calling `download`
    /// there directly panics ("Cannot drop a runtime…"). `off_runtime` works.
    #[test]
    fn downloads_from_inside_an_async_runtime() {
        let data = body(10_000);
        let (url, _) = serve(data.clone(), true);
        let dest = tmp().join("r.gguf");
        let spec = DownloadSpec {
            url,
            dest: dest.clone(),
            sha256: Some(sha(&data)),
            size: None,
            bearer: None,
        };
        tauri::async_runtime::block_on(off_runtime(move || {
            download(&spec, &AtomicBool::new(false), |_| {}).map(|_| ())
        }))
        .unwrap();
        assert_eq!(fs::read(&dest).unwrap(), data);
    }

    #[test]
    fn resumes_from_a_partial_file() {
        let data = body(500_000);
        let (url, _) = serve(data.clone(), true);
        let dest = tmp().join("m.gguf");
        fs::write(partial_path(&dest), &data[..200_000]).unwrap();
        let spec = DownloadSpec {
            url,
            dest: dest.clone(),
            sha256: Some(sha(&data)),
            size: None,
            bearer: None,
        };
        download(&spec, &AtomicBool::new(false), |_| {}).unwrap();
        assert_eq!(
            fs::read(&dest).unwrap(),
            data,
            "resumed file is byte-identical"
        );
    }

    #[test]
    fn server_without_range_support_restarts_cleanly() {
        let data = body(120_000);
        let (url, _) = serve(data.clone(), false);
        let dest = tmp().join("m.gguf");
        fs::write(partial_path(&dest), b"garbage-from-elsewhere").unwrap();
        let spec = DownloadSpec {
            url,
            dest: dest.clone(),
            sha256: Some(sha(&data)),
            size: None,
            bearer: None,
        };
        download(&spec, &AtomicBool::new(false), |_| {}).unwrap();
        assert_eq!(fs::read(&dest).unwrap(), data);
    }

    #[test]
    fn checksum_mismatch_is_rejected_and_partial_removed() {
        let data = body(50_000);
        let (url, _) = serve(data, true);
        let dest = tmp().join("m.gguf");
        let spec = DownloadSpec {
            url,
            dest: dest.clone(),
            sha256: Some("00".repeat(32)),
            size: None,
            bearer: None,
        };
        let err = download(&spec, &AtomicBool::new(false), |_| {}).unwrap_err();
        assert!(err.contains("checksum"), "{err}");
        assert!(!dest.exists() && !partial_path(&dest).exists());
    }

    #[test]
    fn cancel_keeps_the_partial_for_later() {
        let data = body(3_000_000);
        let (url, _) = serve(data, true);
        let dest = tmp().join("m.gguf");
        let spec = DownloadSpec {
            url,
            dest: dest.clone(),
            sha256: None,
            size: None,
            bearer: None,
        };
        let cancel = AtomicBool::new(true);
        let err = download(&spec, &cancel, |_| {}).unwrap_err();
        assert!(err.contains("cancelled"), "{err}");
        assert!(!dest.exists());
        assert!(partial_path(&dest).exists(), "partial kept for resume");
    }

    #[test]
    fn refuses_when_the_disk_is_too_small() {
        let dest = tmp().join("m.gguf");
        let spec = DownloadSpec {
            url: "http://127.0.0.1:9/never".into(),
            dest,
            sha256: None,
            size: Some(u64::MAX / 4),
            bearer: None,
        };
        let err = download(&spec, &AtomicBool::new(false), |_| {}).unwrap_err();
        assert!(err.contains("disk space"), "{err}");
    }
}
