//! Disk-backed capture queue (#144) — survives cold start before a vault is open.
//!
//! File: `{app_data_dir}/capture-queue.jsonl` (one JSON object per line).

use crate::github::app_data_dir;
use serde::{Deserialize, Serialize};
use std::fs;
use std::io::{BufRead, BufReader, Write};
#[cfg(any(target_os = "android", target_os = "ios"))]
use tauri::Emitter;
use tauri::{AppHandle, Runtime};
use uuid::Uuid;

const QUEUE_FILE: &str = "capture-queue.jsonl";
const MAX_BODY: usize = 200_000;
const MAX_ITEMS: usize = 200;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CaptureQueued {
    pub id: String,
    pub kind: String,
    pub body: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    pub created_at: String,
}

fn queue_path() -> Result<std::path::PathBuf, String> {
    Ok(app_data_dir()?.join(QUEUE_FILE))
}

fn read_all() -> Result<Vec<CaptureQueued>, String> {
    let path = queue_path()?;
    if !path.exists() {
        return Ok(Vec::new());
    }
    let file = fs::File::open(&path).map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for line in BufReader::new(file).lines() {
        let line = line.map_err(|e| e.to_string())?;
        let line = line.trim();
        if line.is_empty() {
            continue;
        }
        match serde_json::from_str::<CaptureQueued>(line) {
            Ok(item) => out.push(item),
            Err(_) => continue,
        }
    }
    Ok(out)
}

fn write_all(items: &[CaptureQueued]) -> Result<(), String> {
    let path = queue_path()?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let mut tmp = path.clone();
    tmp.set_extension("jsonl.tmp");
    {
        let mut f = fs::File::create(&tmp).map_err(|e| e.to_string())?;
        for item in items {
            let line = serde_json::to_string(item).map_err(|e| e.to_string())?;
            writeln!(f, "{line}").map_err(|e| e.to_string())?;
        }
        f.sync_all().map_err(|e| e.to_string())?;
    }
    fs::rename(&tmp, &path).map_err(|e| e.to_string())?;
    Ok(())
}

/// Classify a raw deep-link or share string (mirrors TS `classifyCaptureInput`).
pub fn classify(raw: &str) -> Result<CaptureQueued, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.len() > MAX_BODY {
        return Err("Capture payload empty or too large.".into());
    }
    let created_at = chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true);
    let id = format!("c-{}", Uuid::new_v4());

    if let Some(rest) = trimmed.strip_prefix("forgetmenote://") {
        let (host, query) = match rest.split_once('?') {
            Some((h, q)) => (h, Some(q)),
            None => (rest.split('/').next().unwrap_or(rest), None),
        };
        let host = host.trim_end_matches('/').to_ascii_lowercase();
        match host.as_str() {
            "clip" => Ok(CaptureQueued {
                id,
                kind: "clipLink".into(),
                body: trimmed.to_string(),
                title: None,
                created_at,
            }),
            "capture" => {
                let mut text = None;
                let mut title = None;
                if let Some(q) = query {
                    for pair in q.split('&') {
                        let mut it = pair.splitn(2, '=');
                        let k = it.next().unwrap_or("");
                        let v = it.next().unwrap_or("");
                        let decoded = urlencoding::decode(v)
                            .map(|c| c.into_owned())
                            .unwrap_or_else(|_| v.to_string());
                        match k {
                            "text" => text = Some(decoded),
                            "title" => title = Some(decoded),
                            _ => {}
                        }
                    }
                }
                let text = text
                    .map(|t| t.trim().to_string())
                    .filter(|t| !t.is_empty())
                    .ok_or_else(|| "Capture link has no text.".to_string())?;
                if text.len() > MAX_BODY {
                    return Err("Capture text is too large.".into());
                }
                Ok(CaptureQueued {
                    id,
                    kind: "text".into(),
                    body: text,
                    title: title.map(|t| t.chars().take(300).collect()),
                    created_at,
                })
            }
            _ => Err("Unknown forgetmenote link.".into()),
        }
    } else if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
        if trimmed.chars().any(char::is_whitespace) {
            return Err("URL must not contain whitespace.".into());
        }
        Ok(CaptureQueued {
            id,
            kind: "url".into(),
            body: trimmed.to_string(),
            title: None,
            created_at,
        })
    } else {
        Ok(CaptureQueued {
            id,
            kind: "text".into(),
            body: trimmed.to_string(),
            title: None,
            created_at,
        })
    }
}

pub fn enqueue_item(item: CaptureQueued) -> Result<(), String> {
    let mut items = read_all()?;
    items.push(item);
    if items.len() > MAX_ITEMS {
        let drop = items.len() - MAX_ITEMS;
        items.drain(0..drop);
    }
    write_all(&items)
}

pub fn enqueue_raw(raw: &str) -> Result<CaptureQueued, String> {
    let item = classify(raw)?;
    enqueue_item(item.clone())?;
    Ok(item)
}

/// Mobile: persist every deep link to disk and notify the UI (drain when a vault is open).
/// Desktop: unchanged — clip links go straight to the in-memory preview path.
pub fn handle_incoming_links<R: Runtime>(app: &AppHandle<R>, links: Vec<String>) {
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        let mut any = false;
        for link in links {
            match enqueue_raw(&link) {
                Ok(_) => any = true,
                Err(e) => eprintln!("capture queue: skip link: {e}"),
            }
        }
        if any {
            let _ = app.emit("capture-queued", ());
        }
    }
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        crate::clip::handle_links(app, links);
    }
}

/// Re-run clip preview build for queued `clipLink` items (mobile drain).
#[tauri::command]
pub fn capture_ingest_clip_links(app: AppHandle, links: Vec<String>) -> Result<(), String> {
    crate::clip::handle_links(&app, links);
    Ok(())
}

#[tauri::command]
pub fn capture_enqueue(raw: String) -> Result<CaptureQueued, String> {
    enqueue_raw(&raw)
}

#[tauri::command]
pub fn capture_list_pending() -> Result<Vec<CaptureQueued>, String> {
    read_all()
}

#[tauri::command]
pub fn capture_take_pending() -> Result<Vec<CaptureQueued>, String> {
    let items = read_all()?;
    write_all(&[])?;
    Ok(items)
}

/// Append without going through classify — used when the frontend already shaped the item.
#[tauri::command]
pub fn capture_enqueue_item(item: CaptureQueued) -> Result<(), String> {
    if item.body.trim().is_empty() || item.body.len() > MAX_BODY {
        return Err("Capture payload empty or too large.".into());
    }
    let kind = item.kind.as_str();
    if !matches!(kind, "text" | "url" | "clipLink") {
        return Err("Unknown capture kind.".into());
    }
    enqueue_item(item)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn classifies_clip_and_capture_and_rejects_unknown() {
        let clip = classify("forgetmenote://clip?url=https%3A%2F%2Fex.com").unwrap();
        assert_eq!(clip.kind, "clipLink");
        let text = classify("forgetmenote://capture?text=hi%20there").unwrap();
        assert_eq!(text.kind, "text");
        assert_eq!(text.body, "hi there");
        assert!(classify("forgetmenote://other?x=1").is_err());
        let url = classify("https://ex.com/a").unwrap();
        assert_eq!(url.kind, "url");
    }

    #[test]
    fn queue_jsonl_roundtrip_without_global_override() {
        // Don't call set_app_data_dir_override — OnceLock would poison other tests.
        let dir = std::env::temp_dir().join(format!("fmn-capture-{}", Uuid::new_v4()));
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("capture-queue.jsonl");
        let item = classify("buy milk").unwrap();
        {
            let mut f = fs::File::create(&path).unwrap();
            use std::io::Write;
            writeln!(f, "{}", serde_json::to_string(&item).unwrap()).unwrap();
        }
        let mut out = Vec::new();
        for line in BufReader::new(fs::File::open(&path).unwrap()).lines() {
            let line = line.unwrap();
            if line.trim().is_empty() {
                continue;
            }
            out.push(serde_json::from_str::<CaptureQueued>(&line).unwrap());
        }
        assert_eq!(out.len(), 1);
        assert_eq!(out[0].body, "buy milk");
        let _ = fs::remove_dir_all(dir);
    }
}
