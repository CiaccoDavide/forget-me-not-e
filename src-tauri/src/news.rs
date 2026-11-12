//! News feeds (#76): RSS 2.0 / Atom / RDF via `feed-rs`, fetched in Rust
//! (the webview CSP blocks external requests) with conditional GET and a
//! cache under `.forgetmenote/feeds/`. Off by default: nothing is fetched
//! until the user enables news (ADR-0001). Item HTML is reduced to plain
//! text, so remote images and scripts never reach the webview.
//!
//! # Thumbnails (#160)
//!
//! Supported remote image sources (first match wins), all HTTPS/HTTP only:
//! - Media RSS `media:thumbnail` (`entry.media[].thumbnails`)
//! - Media RSS `media:content` with an image MIME / dimensions / image path
//! - Atom/RSS enclosure / attachment `link` with `rel=enclosure` (or
//!   attachment) and an image MIME type, or a link whose `href` looks like
//!   an image path (`.jpg` / `.jpeg` / `.png` / `.webp` / `.gif`)
//! - First `<img src>` in Atom/RSS HTML `content` / `summary` / description
//!
//! Thumbnails are downloaded into `.forgetmenote/feeds/thumbs/` and shown
//! via `convertFileSrc` (`asset:`). Oversized enclosures (multi‑MB “orig”
//! JPEGs) are downscaled to a ~960px JPEG before storage. Remote images
//! larger than `NewsConfig::max_thumb_mb` are discarded before download.
//! Missing thumbs are fetched in parallel on refresh (progress events).
//! The webview never loads remote `https:` images directly.

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::{BTreeSet, HashMap, VecDeque};
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter};

const ITEMS_PER_FEED: usize = 100;
const READ_IDS_CAP: usize = 5000;
const SUMMARY_CHARS: usize = 400;
/// Skip re-encode when the remote file is already card-sized.
const THUMB_STORE_MAX_BYTES: usize = 512 * 1024;
/// Absolute safety cap (settings clamp cannot exceed this).
const THUMB_FETCH_HARD_MAX_BYTES: usize = 64 * 1024 * 1024;
/// Parallel thumb fetches per refresh (avoids stalling the progress bar on one huge JPEG).
const THUMB_FETCH_CONCURRENCY: usize = 6;
const THUMB_CONNECT_TIMEOUT: Duration = Duration::from_secs(5);
const THUMB_REQUEST_TIMEOUT: Duration = Duration::from_secs(12);
/// Long edge for downscaled card thumbs.
const THUMB_MAX_EDGE: u32 = 960;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FeedSource {
    pub url: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub topic: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct NewsConfig {
    /// Master switch; nothing touches the network while false.
    #[serde(default)]
    pub enabled: bool,
    #[serde(default = "default_refresh")]
    pub refresh_minutes: u32,
    #[serde(default)]
    pub feeds: Vec<FeedSource>,
    /// Show top headlines in the Morning brief (#77).
    #[serde(default = "default_true")]
    pub brief_headlines: bool,
    #[serde(default = "default_brief_count")]
    pub brief_count: u32,
    /// Discard remote thumbnails whose Content-Length / body exceeds this many MB
    /// (before downscale). Clamped to 1..=64.
    #[serde(default = "default_max_thumb_mb")]
    pub max_thumb_mb: u32,
}

fn default_refresh() -> u32 {
    60
}
fn default_true() -> bool {
    true
}
fn default_brief_count() -> u32 {
    5
}
fn default_max_thumb_mb() -> u32 {
    16
}

impl Default for NewsConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            refresh_minutes: default_refresh(),
            feeds: Vec::new(),
            brief_headlines: true,
            brief_count: default_brief_count(),
            max_thumb_mb: default_max_thumb_mb(),
        }
    }
}

fn thumb_fetch_max_bytes(cfg: &NewsConfig) -> usize {
    let mb = cfg.max_thumb_mb.clamp(1, 64) as usize;
    (mb * 1024 * 1024).min(THUMB_FETCH_HARD_MAX_BYTES)
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct NewsItem {
    pub id: String,
    pub feed_url: String,
    pub feed_title: String,
    pub title: String,
    pub link: Option<String>,
    pub summary: String,
    /// Unix seconds.
    pub published: Option<i64>,
    #[serde(default)]
    pub read: bool,
    /// Remote thumbnail URL from the feed (never loaded in the webview).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub image_url: Option<String>,
    /// Absolute path under the vault thumbs cache for `convertFileSrc`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub image_path: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct FeedCache {
    etag: Option<String>,
    last_modified: Option<String>,
    fetched_at: i64,
    title: String,
    items: Vec<NewsItem>,
    error: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct NewsState {
    feeds: HashMap<String, FeedCache>,
    read: BTreeSet<String>,
}

fn dir(vault: &Path) -> PathBuf {
    vault.join(".forgetmenote").join("feeds")
}

pub fn load_config(vault: &Path) -> NewsConfig {
    crate::atomic::read_json_or_recover(&dir(vault).join("config.json")).unwrap_or_default()
}

pub fn save_config(vault: &Path, cfg: &NewsConfig) -> Result<(), String> {
    std::fs::create_dir_all(dir(vault)).map_err(|e| e.to_string())?;
    let raw = serde_json::to_string_pretty(cfg).map_err(|e| e.to_string())?;
    crate::atomic::write_atomic(dir(vault).join("config.json"), raw).map_err(|e| e.to_string())
}

fn load_state(vault: &Path) -> NewsState {
    crate::atomic::read_json_or_recover(&dir(vault).join("state.json")).unwrap_or_default()
}

fn save_state(vault: &Path, st: &NewsState) -> Result<(), String> {
    std::fs::create_dir_all(dir(vault)).map_err(|e| e.to_string())?;
    let raw = serde_json::to_string(st).map_err(|e| e.to_string())?;
    crate::atomic::write_atomic(dir(vault).join("state.json"), raw).map_err(|e| e.to_string())
}

/// Plain text from feed HTML: tags removed, common entities decoded,
/// whitespace collapsed, truncated.
pub fn to_text(html: &str, max: usize) -> String {
    let mut out = String::with_capacity(html.len().min(max * 2));
    let mut in_tag = false;
    let mut skip_until: Option<&str> = None;
    let lower = html.to_ascii_lowercase();
    let mut i = 0;
    let bytes = html.as_bytes();
    while i < bytes.len() {
        if let Some(end) = skip_until {
            // Only slice at ASCII '<' — a char boundary — so non-ASCII inside
            // <script>/<style> cannot panic on mid-character indices (#90).
            if bytes[i] == b'<' && lower[i..].starts_with(end) {
                i += end.len();
                skip_until = None;
            } else {
                i += 1;
            }
            continue;
        }
        let c = bytes[i];
        if c == b'<' {
            if lower[i..].starts_with("<script") {
                skip_until = Some("</script>");
                continue;
            } else if lower[i..].starts_with("<style") {
                skip_until = Some("</style>");
                continue;
            }
            in_tag = true;
            out.push(' ');
            i += 1;
            continue;
        }
        if c == b'>' && in_tag {
            in_tag = false;
            i += 1;
            continue;
        }
        if !in_tag {
            let ch_len = html[i..].chars().next().map(char::len_utf8).unwrap_or(1);
            out.push_str(&html[i..i + ch_len]);
            i += ch_len;
        } else {
            i += 1;
        }
    }
    let decoded = out
        .replace("&nbsp;", " ")
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&#039;", "'")
        .replace("&apos;", "'");
    let collapsed = decoded.split_whitespace().collect::<Vec<_>>().join(" ");
    if collapsed.chars().count() > max {
        let mut s: String = collapsed.chars().take(max).collect();
        s.push('…');
        s
    } else {
        collapsed
    }
}

fn looks_like_image_url(url: &str) -> bool {
    let path = url.split('?').next().unwrap_or(url).to_ascii_lowercase();
    path.ends_with(".jpg")
        || path.ends_with(".jpeg")
        || path.ends_with(".png")
        || path.ends_with(".webp")
        || path.ends_with(".gif")
}

fn is_http_url(url: &str) -> bool {
    url.starts_with("https://") || url.starts_with("http://")
}

fn mime_is_image(mime: &str) -> bool {
    let m = mime.trim().to_ascii_lowercase();
    m.starts_with("image/")
}

/// File extension from image magic bytes. Avoids `.img` / wrong MIME so the
/// asset protocol can serve a real image Content-Type to the webview.
pub fn sniff_image_ext(bytes: &[u8]) -> Option<&'static str> {
    if bytes.len() >= 3 && bytes[0] == 0xff && bytes[1] == 0xd8 && bytes[2] == 0xff {
        return Some("jpg");
    }
    if bytes.len() >= 8
        && bytes[..8] == [0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a]
    {
        return Some("png");
    }
    if bytes.len() >= 6 && (bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a")) {
        return Some("gif");
    }
    if bytes.len() >= 12 && bytes.starts_with(b"RIFF") && &bytes[8..12] == b"WEBP" {
        return Some("webp");
    }
    None
}

fn media_content_is_image(content: &feed_rs::model::MediaContent, href: &str) -> bool {
    if let Some(t) = content.content_type.as_ref() {
        return mime_is_image(t.as_ref());
    }
    if looks_like_image_url(href) {
        return true;
    }
    // MediaRSS often omits type on stills but sets width/height (skip obvious A/V).
    let path = href.split('?').next().unwrap_or(href).to_ascii_lowercase();
    if path.ends_with(".mp4")
        || path.ends_with(".webm")
        || path.ends_with(".mov")
        || path.ends_with(".mp3")
        || path.ends_with(".m4a")
    {
        return false;
    }
    content.width.is_some() || content.height.is_some()
}

fn img_tag_is_tracker(tag_l: &str) -> bool {
    // Common 1×1 / spacer beacons in RSS descriptions.
    tag_l.contains("width=\"1\"")
        || tag_l.contains("width='1'")
        || tag_l.contains("height=\"1\"")
        || tag_l.contains("height='1'")
        || tag_l.contains("width=1 ")
        || tag_l.contains("height=1 ")
}

/// First http(s) `<img src>` in HTML (handles common entity escaping).
pub fn first_http_img_src(html: &str) -> Option<String> {
    let unescaped = html
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#34;", "\"")
        .replace("&#034;", "\"")
        .replace("&#038;", "&")
        .replace("&amp;", "&")
        .replace("&#39;", "'")
        .replace("&#039;", "'");
    let lower = unescaped.to_ascii_lowercase();
    let mut start = 0usize;
    while let Some(rel) = lower[start..].find("<img") {
        let i = start + rel;
        let Some(end_rel) = lower[i..].find('>') else {
            break;
        };
        let tag_end = i + end_rel;
        let tag = &unescaped[i..tag_end];
        let tag_l = &lower[i..tag_end];
        if img_tag_is_tracker(tag_l) {
            start = tag_end + 1;
            continue;
        }
        if let Some(src_rel) = tag_l.find("src=") {
            let after = tag[src_rel + 4..].trim_start();
            let quote = after.chars().next().unwrap_or('\0');
            if quote == '"' || quote == '\'' {
                if let Some(end) = after[1..].find(quote) {
                    let url = after[1..1 + end].trim();
                    let url_l = url.to_ascii_lowercase();
                    // Skip SVG and classic tracker/spacer filenames.
                    let path = url_l.split('?').next().unwrap_or(&url_l);
                    let tracker_name = path.ends_with("/x.gif")
                        || path.ends_with("/pixel.gif")
                        || path.ends_with("/1x1.gif")
                        || path.ends_with("/blank.gif");
                    if is_http_url(url) && !url_l.contains(".svg") && !tracker_name {
                        return Some(url.to_string());
                    }
                }
            }
        }
        start = tag_end + 1;
    }
    None
}

/// Pick a CSP-safe candidate thumbnail URL from a feed entry (see module docs).
pub fn entry_image_url(entry: &feed_rs::model::Entry) -> Option<String> {
    // Prefer explicit thumbnails over larger media:content / enclosures.
    for media in &entry.media {
        for thumb in &media.thumbnails {
            let uri = thumb.image.uri.trim();
            if is_http_url(uri) {
                return Some(uri.to_string());
            }
        }
    }
    // Among image media:content, prefer the narrowest (card-sized) candidate.
    let mut best: Option<(u32, String)> = None;
    for media in &entry.media {
        for content in &media.content {
            let Some(url) = content.url.as_ref() else {
                continue;
            };
            let href = url.as_str();
            if !is_http_url(href) || !media_content_is_image(content, href) {
                continue;
            }
            let w = content.width.unwrap_or(u32::MAX);
            match &best {
                None => best = Some((w, href.to_string())),
                Some((bw, _)) if w < *bw => best = Some((w, href.to_string())),
                _ => {}
            }
        }
    }
    if let Some((_, url)) = best {
        return Some(url);
    }
    for link in &entry.links {
        let rel = link.rel.as_deref().unwrap_or("").to_ascii_lowercase();
        let mime = link.media_type.as_deref().unwrap_or("");
        let enclosure = rel == "enclosure" || rel == "attachment" || rel.contains("enclosure");
        if enclosure
            && is_http_url(&link.href)
            && (mime_is_image(mime) || looks_like_image_url(&link.href))
        {
            return Some(link.href.clone());
        }
        if mime_is_image(mime) && is_http_url(&link.href) {
            return Some(link.href.clone());
        }
    }
    // HTML body / summary (Verge, NPR, NASA breaking news, Universe Today, …).
    if let Some(c) = entry.content.as_ref().and_then(|c| c.body.as_deref()) {
        if let Some(url) = first_http_img_src(c) {
            return Some(url);
        }
    }
    if let Some(s) = entry.summary.as_ref() {
        if let Some(url) = first_http_img_src(&s.content) {
            return Some(url);
        }
    }
    None
}

fn thumb_stem(url: &str) -> String {
    let digest = Sha256::digest(url.as_bytes());
    digest[..12].iter().map(|b| format!("{b:02x}")).collect()
}

fn thumbs_dir(vault: &Path) -> PathBuf {
    dir(vault).join("thumbs")
}

fn existing_thumb(vault: &Path, url: &str) -> Option<String> {
    let stem = thumb_stem(url);
    let dir = thumbs_dir(vault);
    for ext in ["jpg", "jpeg", "png", "webp", "gif", "img"] {
        let p = dir.join(format!("{stem}.{ext}"));
        if p.is_file() {
            return normalize_thumb_file(&p);
        }
    }
    None
}

/// Ensure a cached thumb has a real image extension (rename `.img` / wrong ext).
/// Drops non-image files so the next refresh can retry.
fn normalize_thumb_file(path: &Path) -> Option<String> {
    let bytes = std::fs::read(path).ok()?;
    let Some(real) = sniff_image_ext(&bytes) else {
        let _ = std::fs::remove_file(path);
        return None;
    };
    let cur = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    if cur == real || (cur == "jpeg" && real == "jpg") {
        return Some(path.to_string_lossy().into_owned());
    }
    let dest = path.with_extension(real);
    if dest == path {
        return Some(path.to_string_lossy().into_owned());
    }
    if dest.is_file() {
        let _ = std::fs::remove_file(path);
        return Some(dest.to_string_lossy().into_owned());
    }
    if std::fs::rename(path, &dest).is_ok()
        || (std::fs::copy(path, &dest).is_ok() && std::fs::remove_file(path).is_ok())
    {
        return Some(dest.to_string_lossy().into_owned());
    }
    None
}

/// Keep small images as-is; downscale large RSS enclosures to a JPEG card thumb.
fn prepare_thumb_bytes(bytes: &[u8]) -> Result<(Vec<u8>, &'static str), String> {
    let ext = sniff_image_ext(bytes).ok_or_else(|| "thumbnail body is not an image".to_string())?;
    if bytes.len() <= THUMB_STORE_MAX_BYTES {
        return Ok((bytes.to_vec(), ext));
    }
    let img = image::load_from_memory(bytes).map_err(|e| format!("thumbnail decode: {e}"))?;
    let resized = img.thumbnail(THUMB_MAX_EDGE, THUMB_MAX_EDGE);
    let mut out = Vec::new();
    let mut enc = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, 82);
    enc.encode_image(&resized)
        .map_err(|e| format!("thumbnail encode: {e}"))?;
    if out.is_empty() {
        return Err("thumbnail encode produced empty JPEG".into());
    }
    Ok((out, "jpg"))
}

fn thumb_http_client() -> Result<reqwest::blocking::Client, String> {
    reqwest::blocking::Client::builder()
        .connect_timeout(THUMB_CONNECT_TIMEOUT)
        .timeout(THUMB_REQUEST_TIMEOUT)
        .pool_max_idle_per_host(THUMB_FETCH_CONCURRENCY)
        .user_agent("ForgetMeNote-News/1 (+local feed reader)")
        .build()
        .map_err(|e| e.to_string())
}

fn download_thumb(
    client: &reqwest::blocking::Client,
    vault: &Path,
    url: &str,
    max_bytes: usize,
) -> Result<String, String> {
    if let Some(p) = existing_thumb(vault, url) {
        return Ok(p);
    }
    if !is_http_url(url) {
        return Err("thumbnail URL must be http(s)".into());
    }
    let resp = client
        .get(url)
        .send()
        .map_err(|e| format!("thumbnail fetch: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("thumbnail HTTP {}", resp.status()));
    }
    if let Some(len) = resp.content_length() {
        if len > max_bytes as u64 {
            return Err(format!("thumbnail Content-Length {len} too large"));
        }
    }
    let mime = resp
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_string();
    if !mime.is_empty() && !mime_is_image(&mime) && !looks_like_image_url(url) {
        return Err(format!("thumbnail not an image ({mime})"));
    }
    // Stream with a hard byte cap so multi‑MB masters cannot stall the refresh.
    let mut limited = resp.take(max_bytes as u64 + 1);
    let mut bytes = Vec::new();
    limited
        .read_to_end(&mut bytes)
        .map_err(|e| format!("thumbnail read: {e}"))?;
    if bytes.is_empty() || bytes.len() > max_bytes {
        return Err("thumbnail empty or too large".into());
    }
    // Magic bytes + optional downscale: NASA IOTD enclosures are often multi-MB
    // “orig” JPEGs; card UI only needs ~960px.
    let (stored, ext) = prepare_thumb_bytes(&bytes)?;
    let dir = thumbs_dir(vault);
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let path = dir.join(format!("{}.{ext}", thumb_stem(url)));
    crate::atomic::write_atomic(&path, &stored).map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().into_owned())
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ThumbProgress {
    done: u32,
    total: u32,
}

fn emit_thumb_progress(app: &AppHandle, done: u32, total: u32) {
    let _ = app.emit("news-thumb-progress", ThumbProgress { done, total });
}

/// Attach cached paths; when `download` is true, fetch every missing thumb
/// in parallel (deduped by URL). Emits `news-thumb-progress` when `app` is set.
fn attach_thumb_paths(
    vault: &Path,
    items: &mut [NewsItem],
    download: bool,
    max_bytes: usize,
    app: Option<&AppHandle>,
) {
    let mut url_to_indices: HashMap<String, Vec<usize>> = HashMap::new();
    for (i, it) in items.iter_mut().enumerate() {
        let Some(url) = it.image_url.clone() else {
            it.image_path = None;
            continue;
        };
        if let Some(p) = existing_thumb(vault, &url) {
            it.image_path = Some(p);
            continue;
        }
        it.image_path = None;
        if download {
            url_to_indices.entry(url).or_default().push(i);
        }
    }
    if url_to_indices.is_empty() {
        return;
    }

    let urls: Vec<String> = url_to_indices.keys().cloned().collect();
    let total = urls.len() as u32;
    if let Some(app) = app {
        emit_thumb_progress(app, 0, total);
    }

    let client = match thumb_http_client() {
        Ok(c) => c,
        Err(_) => return,
    };
    let queue = Arc::new(Mutex::new(VecDeque::from(urls)));
    let results: Mutex<HashMap<String, Result<String, String>>> = Mutex::new(HashMap::new());
    let done = AtomicU32::new(0);
    let vault_buf = vault.to_path_buf();
    let workers = THUMB_FETCH_CONCURRENCY.min(total as usize).max(1);

    std::thread::scope(|scope| {
        for _ in 0..workers {
            let queue = Arc::clone(&queue);
            let client = &client;
            let results = &results;
            let done = &done;
            let vault_buf = &vault_buf;
            scope.spawn(move || {
                loop {
                    let url = {
                        let mut q = queue.lock().unwrap_or_else(|e| e.into_inner());
                        q.pop_front()
                    };
                    let Some(url) = url else { break };
                    let outcome = download_thumb(client, vault_buf, &url, max_bytes);
                    {
                        let mut map = results.lock().unwrap_or_else(|e| e.into_inner());
                        map.insert(url, outcome);
                    }
                    let n = done.fetch_add(1, Ordering::SeqCst) + 1;
                    if let Some(app) = app {
                        emit_thumb_progress(app, n, total);
                    }
                }
            });
        }
    });

    let map = results.into_inner().unwrap_or_else(|e| e.into_inner());
    for (url, indices) in url_to_indices {
        let path = map.get(&url).and_then(|r| r.as_ref().ok()).cloned();
        for i in indices {
            items[i].image_path = path.clone();
        }
    }
}

/// Parse feed bytes (RSS 2.0, Atom, RDF/RSS 1.0, JSON Feed) into items.
pub fn parse_items(feed_url: &str, bytes: &[u8]) -> Result<(String, Vec<NewsItem>), String> {
    let feed = feed_rs::parser::parse(bytes).map_err(|e| format!("Not a feed: {e}"))?;
    let feed_title = feed
        .title
        .map(|t| to_text(&t.content, 120))
        .unwrap_or_default();
    let items = feed
        .entries
        .into_iter()
        .take(ITEMS_PER_FEED)
        .map(|e| {
            let image_url = entry_image_url(&e);
            let link = e.links.first().map(|l| l.href.clone());
            let summary = e
                .summary
                .map(|s| s.content)
                .or_else(|| e.content.and_then(|c| c.body))
                .map(|s| to_text(&s, SUMMARY_CHARS))
                .unwrap_or_default();
            let id = if e.id.trim().is_empty() {
                link.clone().unwrap_or_default()
            } else {
                e.id.clone()
            };
            NewsItem {
                id: format!("{feed_url}#{id}"),
                feed_url: feed_url.to_string(),
                feed_title: feed_title.clone(),
                title: e
                    .title
                    .map(|t| to_text(&t.content, 300))
                    .unwrap_or_default(),
                link: link.filter(|l| l.starts_with("http://") || l.starts_with("https://")),
                summary,
                published: e.published.or(e.updated).map(|d| d.timestamp()),
                read: false,
                image_url,
                image_path: None,
            }
        })
        .collect();
    Ok((feed_title, items))
}

enum Fetch {
    NotModified,
    Fresh {
        bytes: Vec<u8>,
        etag: Option<String>,
        last_modified: Option<String>,
    },
}

fn fetch(url: &str, etag: Option<&str>, last_modified: Option<&str>) -> Result<Fetch, String> {
    let client = reqwest::blocking::Client::builder()
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(30))
        .user_agent("ForgetMeNote-News/1 (+local feed reader)")
        .build()
        .map_err(|e| e.to_string())?;
    let mut req = client.get(url);
    if let Some(e) = etag {
        req = req.header(reqwest::header::IF_NONE_MATCH, e);
    }
    if let Some(lm) = last_modified {
        req = req.header(reqwest::header::IF_MODIFIED_SINCE, lm);
    }
    let resp = req
        .send()
        .map_err(|e| format!("Could not fetch feed: {e}"))?;
    if resp.status() == reqwest::StatusCode::NOT_MODIFIED {
        return Ok(Fetch::NotModified);
    }
    if !resp.status().is_success() {
        return Err(format!("Feed returned HTTP {}", resp.status()));
    }
    let header = |name| {
        resp.headers()
            .get(name)
            .and_then(|v: &reqwest::header::HeaderValue| v.to_str().ok())
            .map(String::from)
    };
    let etag = header(reqwest::header::ETAG);
    let last_modified = header(reqwest::header::LAST_MODIFIED);
    let bytes = resp.bytes().map_err(|e| e.to_string())?;
    if bytes.len() > 10 * 1024 * 1024 {
        return Err("Feed is larger than 10 MB".into());
    }
    Ok(Fetch::Fresh {
        bytes: bytes.to_vec(),
        etag,
        last_modified,
    })
}

fn now() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

/// Refresh feeds older than the interval (or all if `force`). No network
/// at all while news is disabled. After feed fetch, downloads every missing
/// thumbnail (progress via `app` → `news-thumb-progress`).
pub fn refresh(
    vault: &Path,
    force: bool,
    app: Option<&AppHandle>,
) -> Result<Vec<NewsItem>, String> {
    let cfg = load_config(vault);
    if !cfg.enabled {
        return Ok(items(vault));
    }
    let mut st = load_state(vault);
    let max_age = i64::from(cfg.refresh_minutes.max(5)) * 60;
    for src in &cfg.feeds {
        let cache = st.feeds.entry(src.url.clone()).or_default();
        if !force && now() - cache.fetched_at < max_age {
            continue;
        }
        match fetch(
            &src.url,
            cache.etag.as_deref(),
            cache.last_modified.as_deref(),
        ) {
            Ok(Fetch::NotModified) => {
                cache.fetched_at = now();
                cache.error = None;
            }
            Ok(Fetch::Fresh {
                bytes,
                etag,
                last_modified,
            }) => match parse_items(&src.url, &bytes) {
                Ok((title, items)) => {
                    // Persist remote URL only; paths are attached after all feeds.
                    cache.title = if src.title.trim().is_empty() {
                        title
                    } else {
                        src.title.clone()
                    };
                    cache.items = items;
                    cache.etag = etag;
                    cache.last_modified = last_modified;
                    cache.fetched_at = now();
                    cache.error = None;
                }
                Err(e) => cache.error = Some(e),
            },
            Err(e) => cache.error = Some(e),
        }
    }
    // Forget feeds that were removed.
    let urls: BTreeSet<&str> = cfg.feeds.iter().map(|f| f.url.as_str()).collect();
    st.feeds.retain(|u, _| urls.contains(u.as_str()));
    save_state(vault, &st)?;
    // Download every missing thumb (NotModified feeds included) under the size cap.
    let mut out = collect_items(vault);
    let max_bytes = thumb_fetch_max_bytes(&cfg);
    attach_thumb_paths(vault, &mut out, true, max_bytes, app);
    Ok(out)
}

/// Cached items of the configured feeds, newest first, with read flags.
fn collect_items(vault: &Path) -> Vec<NewsItem> {
    let cfg = load_config(vault);
    let st = load_state(vault);
    let mut out: Vec<NewsItem> = cfg
        .feeds
        .iter()
        .filter_map(|f| st.feeds.get(&f.url).map(|c| (f, c)))
        .flat_map(|(f, c)| {
            c.items.iter().cloned().map(move |mut it| {
                if !f.title.trim().is_empty() {
                    it.feed_title = f.title.clone();
                } else if !c.title.is_empty() {
                    it.feed_title = c.title.clone();
                }
                it
            })
        })
        .map(|mut it| {
            it.read = st.read.contains(&it.id);
            it
        })
        .collect();
    out.sort_by_key(|it| std::cmp::Reverse(it.published.unwrap_or(0)));
    out
}

pub fn items(vault: &Path) -> Vec<NewsItem> {
    let cfg = load_config(vault);
    let mut out = collect_items(vault);
    attach_thumb_paths(
        vault,
        &mut out,
        false,
        thumb_fetch_max_bytes(&cfg),
        None,
    );
    out
}

pub fn mark_read(vault: &Path, ids: &[String], read: bool) -> Result<(), String> {
    let mut st = load_state(vault);
    for id in ids {
        if read {
            st.read.insert(id.clone());
        } else {
            st.read.remove(id);
        }
    }
    while st.read.len() > READ_IDS_CAP {
        let first = st.read.iter().next().cloned();
        if let Some(f) = first {
            st.read.remove(&f);
        }
    }
    save_state(vault, &st)
}

/// Feed errors by URL (for the feed list UI).
pub fn errors(vault: &Path) -> HashMap<String, String> {
    load_state(vault)
        .feeds
        .into_iter()
        .filter_map(|(u, c)| c.error.map(|e| (u, e)))
        .collect()
}

// ---------------------------------------------------------------- OPML

fn attr(tag: &str, name: &str) -> Option<String> {
    let lower = tag.to_ascii_lowercase();
    let key = format!("{}=", name.to_ascii_lowercase());
    let start = lower.find(&key)? + key.len();
    let quote = tag[start..].chars().next()?;
    if quote != '"' && quote != '\'' {
        return None;
    }
    let rest = &tag[start + 1..];
    let end = rest.find(quote)?;
    Some(
        rest[..end]
            .replace("&amp;", "&")
            .replace("&quot;", "\"")
            .replace("&apos;", "'")
            .replace("&lt;", "<")
            .replace("&gt;", ">"),
    )
}

pub fn import_opml(text: &str) -> Vec<FeedSource> {
    let mut out = Vec::new();
    for chunk in text.split("<outline").skip(1) {
        let tag = chunk.split('>').next().unwrap_or("");
        if let Some(url) = attr(tag, "xmlUrl").filter(|u| u.starts_with("http")) {
            let title = attr(tag, "title")
                .or_else(|| attr(tag, "text"))
                .unwrap_or_default();
            out.push(FeedSource {
                url,
                title,
                topic: String::new(),
            });
        }
    }
    out
}

pub fn export_opml(feeds: &[FeedSource]) -> String {
    let esc = |s: &str| {
        s.replace('&', "&amp;")
            .replace('"', "&quot;")
            .replace('<', "&lt;")
            .replace('>', "&gt;")
    };
    let mut s = String::from("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<opml version=\"2.0\">\n  <head><title>Forget me not(e) feeds</title></head>\n  <body>\n");
    for f in feeds {
        s.push_str(&format!(
            "    <outline type=\"rss\" text=\"{t}\" title=\"{t}\" xmlUrl=\"{u}\"/>\n",
            t = esc(&f.title),
            u = esc(&f.url)
        ));
    }
    s.push_str("  </body>\n</opml>\n");
    s
}

/// Starter feeds (all answered 200 with valid feed XML on 2026-11-09).
pub fn starter_pack() -> Vec<FeedSource> {
    let f = |topic: &str, title: &str, url: &str| FeedSource {
        url: url.into(),
        title: title.into(),
        topic: topic.into(),
    };
    vec![
        f(
            "world",
            "BBC World",
            "https://feeds.bbci.co.uk/news/world/rss.xml",
        ),
        f(
            "world",
            "The Guardian – World",
            "https://www.theguardian.com/world/rss",
        ),
        f("world", "NPR News", "https://feeds.npr.org/1001/rss.xml"),
        f(
            "world",
            "Al Jazeera",
            "https://www.aljazeera.com/xml/rss/all.xml",
        ),
        f("world", "DW (English)", "https://rss.dw.com/rdf/rss-en-all"),
        f(
            "world",
            "Le Monde (English)",
            "https://www.lemonde.fr/en/rss/une.xml",
        ),
        f(
            "world",
            "NYT World",
            "https://rss.nytimes.com/services/xml/rss/nyt/World.xml",
        ),
        f(
            "italy",
            "ANSA – Top news",
            "https://www.ansa.it/sito/notizie/topnews/topnews_rss.xml",
        ),
        f(
            "italy",
            "la Repubblica",
            "https://www.repubblica.it/rss/homepage/rss2.0.xml",
        ),
        f(
            "italy",
            "Il Sole 24 Ore – Italia",
            "https://www.ilsole24ore.com/rss/italia.xml",
        ),
        f("tech", "Hacker News", "https://news.ycombinator.com/rss"),
        f(
            "tech",
            "Ars Technica",
            "https://feeds.arstechnica.com/arstechnica/index",
        ),
        f(
            "tech",
            "The Verge",
            "https://www.theverge.com/rss/index.xml",
        ),
        f("tech", "TechCrunch", "https://techcrunch.com/feed/"),
        f("tech", "Wired", "https://www.wired.com/feed/rss"),
        f(
            "tech",
            "BBC Technology",
            "https://feeds.bbci.co.uk/news/technology/rss.xml",
        ),
        f(
            "tech",
            "MIT Technology Review",
            "https://www.technologyreview.com/feed/",
        ),
        f(
            "ai",
            "Hugging Face blog",
            "https://huggingface.co/blog/feed.xml",
        ),
        f(
            "ai",
            "Simon Willison",
            "https://simonwillison.net/atom/everything/",
        ),
        f(
            "ai",
            "The Verge – AI",
            "https://www.theverge.com/rss/ai-artificial-intelligence/index.xml",
        ),
        f("science", "Nature", "https://www.nature.com/nature.rss"),
        f(
            "science",
            "Quanta Magazine",
            "https://api.quantamagazine.org/feed/",
        ),
        f(
            "science",
            "BBC Science & Environment",
            "https://feeds.bbci.co.uk/news/science_and_environment/rss.xml",
        ),
        f(
            "science",
            "ScienceDaily",
            "https://www.sciencedaily.com/rss/top.xml",
        ),
        f("science", "Phys.org", "https://phys.org/rss-feed/"),
        f(
            "space",
            "NASA Breaking News",
            "https://www.nasa.gov/rss/dyn/breaking_news.rss",
        ),
        f(
            "space",
            "NASA Image of the Day",
            "https://www.nasa.gov/rss/dyn/lg_image_of_the_day.rss",
        ),
        f(
            "space",
            "ESA Top News",
            "https://www.esa.int/rssfeed/TopNews",
        ),
        f("space", "Space.com", "https://www.space.com/feeds/all"),
        f(
            "space",
            "Universe Today",
            "https://www.universetoday.com/feed",
        ),
        f(
            "space",
            "Sky & Telescope",
            "https://skyandtelescope.org/astronomy-news/feed/",
        ),
        f(
            "space",
            "ScienceDaily – Space & Time",
            "https://www.sciencedaily.com/rss/space_time.xml",
        ),
    ]
}

// ---------------------------------------------------------------- commands

use crate::state::AppState;
use tauri::State;

fn vault_of(state: &State<'_, AppState>) -> Result<PathBuf, String> {
    state
        .vault_path
        .lock()
        .clone()
        .ok_or_else(|| "No vault open".to_string())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NewsSnapshot {
    pub config: NewsConfig,
    pub items: Vec<NewsItem>,
    pub errors: HashMap<String, String>,
}

fn snapshot(vault: &Path) -> NewsSnapshot {
    NewsSnapshot {
        config: load_config(vault),
        items: items(vault),
        errors: errors(vault),
    }
}

#[tauri::command]
pub fn news_get(state: State<'_, AppState>) -> Result<NewsSnapshot, String> {
    Ok(snapshot(&vault_of(&state)?))
}

#[tauri::command]
pub fn news_set_config(
    config: NewsConfig,
    state: State<'_, AppState>,
) -> Result<NewsSnapshot, String> {
    let vault = vault_of(&state)?;
    let mut cfg = config;
    cfg.feeds
        .retain(|f| f.url.starts_with("http://") || f.url.starts_with("https://"));
    let mut seen = BTreeSet::new();
    cfg.feeds.retain(|f| seen.insert(f.url.clone()));
    cfg.max_thumb_mb = cfg.max_thumb_mb.clamp(1, 64);
    save_config(&vault, &cfg)?;
    Ok(snapshot(&vault))
}

#[tauri::command(async)]
pub fn news_refresh(
    force: bool,
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<NewsSnapshot, String> {
    let vault = vault_of(&state)?;
    refresh(&vault, force, Some(&app))?;
    Ok(snapshot(&vault))
}

#[tauri::command]
pub fn news_mark_read(
    ids: Vec<String>,
    read: bool,
    state: State<'_, AppState>,
) -> Result<(), String> {
    mark_read(&vault_of(&state)?, &ids, read)
}

#[tauri::command]
pub fn news_starter_pack() -> Vec<FeedSource> {
    starter_pack()
}

#[tauri::command]
pub fn news_import_opml(text: String) -> Vec<FeedSource> {
    import_opml(&text)
}

#[tauri::command]
pub fn news_export_opml(state: State<'_, AppState>) -> Result<String, String> {
    Ok(export_opml(&load_config(&vault_of(&state)?).feeds))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{BufRead, BufReader, Write};
    use std::net::TcpListener;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::sync::Arc;

    const RSS2: &str = r#"<?xml version="1.0"?><rss version="2.0"><channel><title>Example &amp; Co</title>
      <item><title>First &lt;b&gt;story&lt;/b&gt;</title><link>https://ex.com/1</link><guid>g1</guid>
      <description><![CDATA[<p>Hello <img src="http://tracker/x.gif" width="1" height="1"> <b>world</b></p><script>alert(1)</script>]]></description>
      <pubDate>Mon, 09 Nov 2026 10:00:00 GMT</pubDate></item>
      <item><title>Second</title><link>javascript:alert(1)</link><guid>g2</guid></item>
    </channel></rss>"#;
    const ATOM: &str = r#"<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><title>Atom Blog</title>
      <entry><title>Atom post</title><id>urn:a1</id><link href="https://atom.ex/a1"/><updated>2026-11-08T09:00:00Z</updated>
      <summary>Short summary</summary></entry></feed>"#;
    const RDF: &str = r#"<?xml version="1.0"?><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns="http://purl.org/rss/1.0/">
      <channel rdf:about="https://rdf.ex/"><title>RDF Feed</title><link>https://rdf.ex/</link><description>d</description></channel>
      <item rdf:about="https://rdf.ex/1"><title>RDF item</title><link>https://rdf.ex/1</link></item></rdf:RDF>"#;

    #[test]
    fn parses_rss_atom_and_rdf() {
        let (t, items) = parse_items("u1", RSS2.as_bytes()).unwrap();
        assert_eq!(t, "Example & Co");
        assert_eq!(items.len(), 2);
        assert_eq!(
            items[0].title, "First story",
            "markup in titles becomes plain text"
        );
        assert_eq!(
            items[0].summary, "Hello world",
            "tags, images and scripts removed"
        );
        assert_eq!(items[0].link.as_deref(), Some("https://ex.com/1"));
        assert!(items[0].published.is_some());
        assert!(items[0].image_url.is_none());
        assert!(items[1].link.is_none(), "javascript: links dropped");
        let (t, items) = parse_items("u2", ATOM.as_bytes()).unwrap();
        assert_eq!(
            (t.as_str(), items[0].title.as_str()),
            ("Atom Blog", "Atom post")
        );
        let (t, items) = parse_items("u3", RDF.as_bytes()).unwrap();
        assert_eq!(
            (t.as_str(), items[0].title.as_str()),
            ("RDF Feed", "RDF item")
        );
        assert!(parse_items("u4", b"<html>not a feed</html>").is_err());
    }

    #[test]
    fn parses_media_rss_thumbnail() {
        // feed-rs only emits a MediaRSS object when media:content (or a group)
        // is present; thumbnail-only items are dropped by the parser.
        const WITH_THUMB: &str = r#"<?xml version="1.0"?><rss version="2.0"
          xmlns:media="http://search.yahoo.com/mrss/"><channel><title>T</title>
          <item><title>Pix</title><link>https://ex.com/p</link><guid>p1</guid>
          <media:thumbnail url="https://cdn.ex.com/thumb.jpg" width="120" height="80" />
          <media:content url="https://cdn.ex.com/full.png" type="image/png" />
          </item></channel></rss>"#;
        let (_, items) = parse_items("u-thumb", WITH_THUMB.as_bytes()).unwrap();
        assert_eq!(
            items[0].image_url.as_deref(),
            Some("https://cdn.ex.com/thumb.jpg"),
            "media:thumbnail preferred over media:content"
        );
    }

    #[test]
    fn parses_enclosure_image() {
        const ENC: &str = r#"<?xml version="1.0"?><rss version="2.0"><channel><title>T</title>
          <item><title>Enc</title><link>https://ex.com/e</link><guid>e1</guid>
          <enclosure url="https://cdn.ex.com/photo.webp" type="image/webp" length="9"/>
          </item></channel></rss>"#;
        let (_, items) = parse_items("u-enc", ENC.as_bytes()).unwrap();
        assert_eq!(
            items[0].image_url.as_deref(),
            Some("https://cdn.ex.com/photo.webp")
        );
    }

    #[test]
    fn first_http_img_src_handles_entities() {
        let html =
            r#"<figure><img alt="" src="https://cdn.ex.com/a.jpg?q=1&#038;w=2" /></figure>"#;
        assert_eq!(
            first_http_img_src(html).as_deref(),
            Some("https://cdn.ex.com/a.jpg?q=1&w=2")
        );
        assert!(first_http_img_src(r#"<img src="data:image/png;base64,xx">"#).is_none());
    }

    #[test]
    fn parses_html_content_image() {
        const ATOM: &str = r#"<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom">
          <title>T</title>
          <entry>
            <title>E</title>
            <id>e1</id>
            <link href="https://ex.com/e"/>
            <content type="html"><![CDATA[<p><img src="https://cdn.ex.com/hero.png" alt=""></p>]]></content>
          </entry>
        </feed>"#;
        let (_, items) = parse_items("u-html", ATOM.as_bytes()).unwrap();
        assert_eq!(
            items[0].image_url.as_deref(),
            Some("https://cdn.ex.com/hero.png"),
            "HTML content <img> used when Media RSS is absent"
        );
    }

    #[test]
    fn sniff_image_ext_recognizes_common_formats() {
        assert_eq!(sniff_image_ext(&[0xff, 0xd8, 0xff, 0xe0]), Some("jpg"));
        assert_eq!(
            sniff_image_ext(&[0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a]),
            Some("png")
        );
        assert_eq!(sniff_image_ext(b"GIF89a......"), Some("gif"));
        let mut webp = b"RIFF....WEBP".to_vec();
        webp[4..8].copy_from_slice(&[0, 0, 0, 0]);
        assert_eq!(sniff_image_ext(&webp), Some("webp"));
        assert_eq!(sniff_image_ext(b"<html>"), None);
        assert_eq!(sniff_image_ext(&[]), None);
    }

    #[test]
    fn prepare_thumb_bytes_downscales_large_png() {
        // Noisy 1600×1200 with fast/no-filter PNG → over the store cap.
        let img = image::RgbImage::from_fn(1600, 1200, |x, y| {
            let v = (x.wrapping_mul(1103515245).wrapping_add(y.wrapping_mul(12345)) % 256) as u8;
            image::Rgb([v, v.wrapping_add(37), v.wrapping_add(91)])
        });
        let mut png = Vec::new();
        {
            use image::ImageEncoder;
            let enc = image::codecs::png::PngEncoder::new_with_quality(
                &mut png,
                image::codecs::png::CompressionType::Fast,
                image::codecs::png::FilterType::NoFilter,
            );
            enc.write_image(
                img.as_raw(),
                img.width(),
                img.height(),
                image::ExtendedColorType::Rgb8,
            )
            .unwrap();
        }
        assert!(
            png.len() > THUMB_STORE_MAX_BYTES,
            "fixture should exceed store cap ({})",
            png.len()
        );
        let (out, ext) = prepare_thumb_bytes(&png).expect("downscale");
        assert_eq!(ext, "jpg");
        assert!(out.len() < png.len(), "card thumb should be smaller");
        assert_eq!(sniff_image_ext(&out), Some("jpg"));
        let decoded = image::load_from_memory(&out).unwrap();
        assert!(decoded.width() <= THUMB_MAX_EDGE);
        assert!(decoded.height() <= THUMB_MAX_EDGE);
    }

    #[test]
    fn to_text_truncates_and_decodes() {
        assert_eq!(to_text("a&nbsp;&amp;&nbsp;b", 50), "a & b");
        assert_eq!(to_text("abcdefghij", 4), "abcd…");
        assert_eq!(to_text("<style>x{}</style>ok", 10), "ok");
    }

    /// #90: byte-index into UTF-8 used to panic on em dashes / accents.
    #[test]
    fn to_text_keeps_non_ascii() {
        assert_eq!(to_text("<td>Hello — l’été</td>", 50), "Hello — l’été");
        assert_eq!(to_text("<p>日本語と한국어</p>", 50), "日本語と한국어");
        assert_eq!(to_text("<p>مرحبا 🌍</p>", 50), "مرحبا 🌍");
        assert_eq!(to_text("<p>a&amp;b&#39;c&nbsp;d</p>", 50), "a&b'c d");
    }

    #[test]
    fn to_text_skips_script_and_style_with_non_ascii() {
        assert_eq!(
            to_text("<script>var x = \"café — 日本語\";</script><p>ok</p>", 50),
            "ok"
        );
        assert_eq!(
            to_text("<style>.x::before{content:\"été\"}</style>hi", 50),
            "hi"
        );
    }

    #[test]
    fn to_text_truncates_on_char_boundary() {
        // 12 CJK chars; max 5 → five chars + ellipsis, never mid-code-unit.
        let s = to_text("<p>一二三四五六七八九十十一</p>", 5);
        assert_eq!(s, "一二三四五…");
        assert!(s.is_char_boundary(s.len()));
    }

    #[test]
    fn to_text_duckduckgo_lite_fixture() {
        // Minimal DDG lite-shaped HTML with non-ASCII result text (#90).
        let html = r#"<!DOCTYPE html><html><head><title>é — search</title></head>
<body><table>
<tr><td>1&nbsp;&nbsp;</td><td><a href="https://ex.com/">Milano — cos’è</a></td></tr>
<tr><td>&nbsp;</td><td class="result-snippet">La capitale della Lombardia · Italia</td></tr>
<script>/* café */</script>
</table></body></html>"#;
        let text = to_text(html, 200);
        assert!(text.contains("Milano — cos’è"), "{text}");
        assert!(text.contains("Lombardia · Italia"), "{text}");
        assert!(
            !text.contains("café"),
            "script body must be dropped: {text}"
        );
        assert!(!text.contains('<'), "{text}");
    }

    fn vault() -> PathBuf {
        let v =
            std::env::temp_dir().join(format!("fmn-news-{}-{}", std::process::id(), rand_suffix()));
        let _ = std::fs::remove_dir_all(&v);
        std::fs::create_dir_all(&v).unwrap();
        v
    }
    fn rand_suffix() -> usize {
        static N: AtomicUsize = AtomicUsize::new(0);
        N.fetch_add(1, Ordering::SeqCst)
    }

    /// Feed server: 304 when If-None-Match matches, counts requests.
    fn serve() -> (String, Arc<AtomicUsize>) {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/feed.xml", l.local_addr().unwrap());
        let hits = Arc::new(AtomicUsize::new(0));
        let h = hits.clone();
        std::thread::spawn(move || {
            for s in l.incoming().flatten() {
                h.fetch_add(1, Ordering::SeqCst);
                let mut s = s;
                let mut r = BufReader::new(s.try_clone().unwrap());
                let mut conditional = false;
                loop {
                    let mut line = String::new();
                    if r.read_line(&mut line).unwrap_or(0) == 0 || line == "\r\n" {
                        break;
                    }
                    if line
                        .to_ascii_lowercase()
                        .starts_with("if-none-match: \"v1\"")
                    {
                        conditional = true;
                    }
                }
                let resp = if conditional {
                    "HTTP/1.1 304 Not Modified\r\nContent-Length: 0\r\n\r\n".to_string()
                } else {
                    format!(
                        "HTTP/1.1 200 OK\r\nETag: \"v1\"\r\nContent-Length: {}\r\n\r\n{RSS2}",
                        RSS2.len()
                    )
                };
                let _ = s.write_all(resp.as_bytes());
            }
        });
        (url, hits)
    }

    #[test]
    fn disabled_news_never_touches_the_network() {
        let (url, hits) = serve();
        let v = vault();
        save_config(
            &v,
            &NewsConfig {
                enabled: false,
                feeds: vec![FeedSource {
                    url,
                    title: String::new(),
                    topic: String::new(),
                }],
                ..NewsConfig::default()
            },
        )
        .unwrap();
        assert!(refresh(&v, true, None).unwrap().is_empty());
        std::thread::sleep(Duration::from_millis(50));
        assert_eq!(hits.load(Ordering::SeqCst), 0);
    }

    #[test]
    fn conditional_get_and_read_state() {
        let (url, hits) = serve();
        let v = vault();
        save_config(
            &v,
            &NewsConfig {
                enabled: true,
                feeds: vec![FeedSource {
                    url: url.clone(),
                    title: String::new(),
                    topic: String::new(),
                }],
                ..NewsConfig::default()
            },
        )
        .unwrap();
        let first = refresh(&v, true, None).unwrap();
        assert_eq!(first.len(), 2);
        assert_eq!(first[0].feed_title, "Example & Co");
        let again = refresh(&v, true, None).unwrap();
        assert_eq!(again.len(), 2, "304 keeps cached items");
        assert_eq!(hits.load(Ordering::SeqCst), 2);
        let _ = refresh(&v, false, None).unwrap();
        assert_eq!(
            hits.load(Ordering::SeqCst),
            2,
            "fresh cache: no request within the interval"
        );
        mark_read(&v, &[first[0].id.clone()], true).unwrap();
        assert!(items(&v).iter().any(|i| i.id == first[0].id && i.read));
    }

    #[test]
    fn opml_round_trip() {
        let feeds = vec![
            FeedSource {
                url: "https://a.ex/rss?x=1&y=2".into(),
                title: "A & B".into(),
                topic: String::new(),
            },
            FeedSource {
                url: "https://b.ex/atom".into(),
                title: "B".into(),
                topic: String::new(),
            },
        ];
        let back = import_opml(&export_opml(&feeds));
        assert_eq!(back, feeds);
        let foreign = r#"<opml><body><outline text="Tech"><outline text="HN" xmlUrl='https://news.ycombinator.com/rss'/></outline></body></opml>"#;
        assert_eq!(
            import_opml(foreign)[0].url,
            "https://news.ycombinator.com/rss"
        );
    }

    /// Live (opt-in): cargo test -- --ignored live_feeds
    #[test]
    #[ignore]
    fn live_feeds_parse() {
        for f in starter_pack() {
            match fetch(&f.url, None, None) {
                Ok(Fetch::Fresh { bytes, .. }) => match parse_items(&f.url, &bytes) {
                    Ok((title, items)) => {
                        eprintln!("ok   {:>3} items  {} ({})", items.len(), f.title, title)
                    }
                    Err(e) => eprintln!("PARSE {} — {e}", f.title),
                },
                Ok(Fetch::NotModified) => eprintln!("304  {}", f.title),
                Err(e) => eprintln!("FETCH {} — {e}", f.title),
            }
        }
    }

    #[test]
    fn starter_pack_is_https_and_unique() {
        let p = starter_pack();
        assert_eq!(p.len(), 32);
        assert!(p.iter().all(|f| f.url.starts_with("https://")));
        let set: BTreeSet<_> = p.iter().map(|f| &f.url).collect();
        assert_eq!(set.len(), p.len());
        assert!(p.iter().any(|f| f.topic == "space"));
        let topics: BTreeSet<_> = p.iter().map(|f| f.topic.as_str()).collect();
        for t in ["world", "italy", "tech", "ai", "science", "space"] {
            assert!(topics.contains(t), "missing topic {t}");
        }
    }
}
