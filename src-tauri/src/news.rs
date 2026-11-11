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
//! - Media RSS `media:content` with an image MIME type
//! - Atom/RSS enclosure / attachment `link` with `rel=enclosure` (or
//!   attachment) and an image MIME type, or a link whose `href` looks like
//!   an image path (`.jpg` / `.jpeg` / `.png` / `.webp` / `.gif`)
//!
//! Thumbnails are downloaded into `.forgetmenote/feeds/thumbs/` and shown
//! via `convertFileSrc` (`asset:`). The webview never loads remote `https:`
//! images directly.

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::{BTreeSet, HashMap};
use std::path::{Path, PathBuf};
use std::time::Duration;

const ITEMS_PER_FEED: usize = 100;
const READ_IDS_CAP: usize = 5000;
const SUMMARY_CHARS: usize = 400;
const THUMB_MAX_BYTES: usize = 512 * 1024;
const THUMBS_PER_REFRESH: usize = 24;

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

impl Default for NewsConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            refresh_minutes: default_refresh(),
            feeds: Vec::new(),
            brief_headlines: true,
            brief_count: default_brief_count(),
        }
    }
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
    for media in &entry.media {
        for content in &media.content {
            let Some(url) = content.url.as_ref() else {
                continue;
            };
            let href = url.as_str();
            if !is_http_url(href) {
                continue;
            }
            let imageish = content
                .content_type
                .as_ref()
                .map(|t| mime_is_image(t.as_ref()))
                .unwrap_or_else(|| looks_like_image_url(href));
            if imageish {
                return Some(href.to_string());
            }
        }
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
            return Some(p.to_string_lossy().into_owned());
        }
    }
    None
}

fn ext_for_mime(mime: &str) -> &'static str {
    let m = mime.to_ascii_lowercase();
    if m.contains("png") {
        "png"
    } else if m.contains("webp") {
        "webp"
    } else if m.contains("gif") {
        "gif"
    } else if m.contains("jpeg") || m.contains("jpg") {
        "jpg"
    } else {
        "img"
    }
}

fn download_thumb(vault: &Path, url: &str) -> Result<String, String> {
    if let Some(p) = existing_thumb(vault, url) {
        return Ok(p);
    }
    if !is_http_url(url) {
        return Err("thumbnail URL must be http(s)".into());
    }
    let client = reqwest::blocking::Client::builder()
        .connect_timeout(Duration::from_secs(8))
        .timeout(Duration::from_secs(12))
        .user_agent("ForgetMeNote-News/1 (+local feed reader)")
        .build()
        .map_err(|e| e.to_string())?;
    let resp = client
        .get(url)
        .send()
        .map_err(|e| format!("thumbnail fetch: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("thumbnail HTTP {}", resp.status()));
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
    let bytes = resp.bytes().map_err(|e| e.to_string())?;
    if bytes.is_empty() || bytes.len() > THUMB_MAX_BYTES {
        return Err("thumbnail empty or too large".into());
    }
    let ext = if mime.is_empty() {
        url.split('?')
            .next()
            .and_then(|p| p.rsplit('.').next())
            .filter(|e| matches!(*e, "jpg" | "jpeg" | "png" | "webp" | "gif"))
            .unwrap_or("img")
    } else {
        ext_for_mime(&mime)
    };
    let dir = thumbs_dir(vault);
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let path = dir.join(format!("{}.{ext}", thumb_stem(url)));
    crate::atomic::write_atomic(&path, bytes.as_ref()).map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().into_owned())
}

fn attach_thumb_paths(vault: &Path, items: &mut [NewsItem], download: bool) {
    let mut downloaded = 0usize;
    for it in items.iter_mut() {
        let Some(url) = it.image_url.clone() else {
            it.image_path = None;
            continue;
        };
        if let Some(p) = existing_thumb(vault, &url) {
            it.image_path = Some(p);
            continue;
        }
        if !download || downloaded >= THUMBS_PER_REFRESH {
            it.image_path = None;
            continue;
        }
        match download_thumb(vault, &url) {
            Ok(p) => {
                it.image_path = Some(p);
                downloaded += 1;
            }
            Err(_) => {
                it.image_path = None;
            }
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
/// at all while news is disabled.
pub fn refresh(vault: &Path, force: bool) -> Result<Vec<NewsItem>, String> {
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
                Ok((title, mut items)) => {
                    attach_thumb_paths(vault, &mut items, true);
                    // Persist remote URL only; paths are reattached on read.
                    for it in &mut items {
                        it.image_path = None;
                    }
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
    Ok(items(vault))
}

/// Cached items of the configured feeds, newest first, with read flags.
pub fn items(vault: &Path) -> Vec<NewsItem> {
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
    attach_thumb_paths(vault, &mut out, false);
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
    save_config(&vault, &cfg)?;
    Ok(snapshot(&vault))
}

#[tauri::command(async)]
pub fn news_refresh(force: bool, state: State<'_, AppState>) -> Result<NewsSnapshot, String> {
    let vault = vault_of(&state)?;
    refresh(&vault, force)?;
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
      <description><![CDATA[<p>Hello <img src="http://tracker/x.gif"> <b>world</b></p><script>alert(1)</script>]]></description>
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
        assert!(refresh(&v, true).unwrap().is_empty());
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
        let first = refresh(&v, true).unwrap();
        assert_eq!(first.len(), 2);
        assert_eq!(first[0].feed_title, "Example & Co");
        let again = refresh(&v, true).unwrap();
        assert_eq!(again.len(), 2, "304 keeps cached items");
        assert_eq!(hits.load(Ordering::SeqCst), 2);
        let _ = refresh(&v, false).unwrap();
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
