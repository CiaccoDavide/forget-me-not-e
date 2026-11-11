//! Web clipper (#33): turn a web page (or a selection sent by the
//! bookmarklet) into a markdown note under `Clippings/`.
//!
//! Fetching is user-initiated (a URL the user pasted or clipped), so it isn't
//! gated by a global network toggle. Images stay as remote links.

use chrono::{DateTime, Local};
use serde::{Deserialize, Serialize};
use std::io::Read;
use std::path::{Path, PathBuf};
use std::time::Duration;

use crate::state::AppState;
use crate::vault;
use tauri::State;

pub const CLIP_DIR: &str = "Clippings";
/// Tag that the "Read later" saved search filters on.
pub const READ_LATER_TAG: &str = "read-later";
const MAX_PAGE_BYTES: u64 = 5 * 1024 * 1024;
/// Bookmarklet payloads (selection HTML) are capped well below URL limits.
pub const MAX_SELECTION_BYTES: usize = 512 * 1024;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Clip {
    pub title: String,
    pub source: String,
    pub author: Option<String>,
    /// Article body as markdown (no frontmatter).
    pub markdown: String,
}

pub fn is_web_url(url: &str) -> bool {
    let u = url.trim();
    (u.starts_with("https://") || u.starts_with("http://"))
        && u.len() > "https://".len()
        && !u.chars().any(char::is_whitespace)
}

fn fetch_page(url: &str) -> Result<String, String> {
    let client = reqwest::blocking::Client::builder()
        .timeout(Duration::from_secs(30))
        .user_agent("Mozilla/5.0 (compatible; ForgetMeNote-Clipper/1)")
        .build()
        .map_err(|e| e.to_string())?;
    let resp = client.get(url).send().map_err(|e| e.to_string())?;
    if !resp.status().is_success() {
        return Err(format!("{url} returned HTTP {}", resp.status().as_u16()));
    }
    let ctype = resp
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_lowercase();
    if !ctype.is_empty() && !ctype.contains("html") {
        return Err(format!("Not a web page ({ctype})"));
    }
    let mut buf = Vec::new();
    resp.take(MAX_PAGE_BYTES)
        .read_to_end(&mut buf)
        .map_err(|e| e.to_string())?;
    Ok(String::from_utf8_lossy(&buf).into_owned())
}

const NOISY_CLASSES: &[&str] = &[
    "infobox",
    "navbox",
    "sidebar",
    "metadata",
    "ambox",
    "mw-editsection",
    "reference",
    "noprint",
    "hatnote",
];

fn html_to_markdown(html: &str) -> String {
    let conv = htmd::HtmlToMarkdown::builder()
        .skip_tags(vec![
            "script", "style", "noscript", "iframe", "form", "button", "svg", "nav", "footer",
        ])
        // Infoboxes, navboxes, "[edit]" links and footnote markers read badly
        // as markdown; drop them and convert everything else normally.
        .add_handler(
            vec!["table", "div", "span", "sup", "aside"],
            |h: &dyn htmd::element_handler::Handlers, el: htmd::Element| {
                let noisy = el.attrs.iter().any(|a| {
                    &*a.name.local == "class"
                        && a.value
                            .split_whitespace()
                            .any(|c| NOISY_CLASSES.contains(&c))
                });
                if noisy {
                    None
                } else {
                    h.fallback(el)
                }
            },
        )
        .build();
    let md = conv.convert(html).unwrap_or_default();
    // Collapse runs of blank lines left by removed elements.
    let mut out = String::new();
    let mut blank = 0;
    for line in md.lines() {
        // Heading anchors like `[](#why-rust)` (GitHub) carry no text.
        let t = line.trim();
        if t.starts_with("[](#") && t.ends_with(')') && !t[4..].contains(' ') {
            continue;
        }
        if line.trim().is_empty() {
            blank += 1;
            if blank > 1 {
                continue;
            }
        } else {
            blank = 0;
        }
        out.push_str(line.trim_end());
        out.push('\n');
    }
    out.trim().to_string()
}

fn clean_title(t: &str) -> String {
    t.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Main article of a full page (Readability), as markdown.
pub fn clip_from_html(html: &str, url: &str) -> Result<Clip, String> {
    // Readability strips classes; keep the ones `html_to_markdown` drops on.
    let cfg = dom_smoothie::Config {
        classes_to_preserve: NOISY_CLASSES.iter().map(|c| c.to_string()).collect(),
        ..Default::default()
    };
    let mut r =
        dom_smoothie::Readability::new(html, Some(url), Some(cfg)).map_err(|e| e.to_string())?;
    let article = r
        .parse()
        .map_err(|e| format!("No readable article found: {e}"))?;
    let markdown = html_to_markdown(&article.content);
    if markdown.is_empty() {
        return Err("No readable article found on this page.".into());
    }
    Ok(Clip {
        title: clean_title(&article.title),
        source: url.to_string(),
        author: article
            .byline
            .map(|b| clean_title(&b))
            .filter(|b| !b.is_empty()),
        markdown,
    })
}

/// A selection sent by the bookmarklet: converted as-is, no extraction.
pub fn clip_from_selection(selection_html: &str, url: &str, title: &str) -> Result<Clip, String> {
    if selection_html.len() > MAX_SELECTION_BYTES {
        return Err("Selection is too large to clip.".into());
    }
    let markdown = html_to_markdown(selection_html);
    if markdown.is_empty() {
        return Err("The selection is empty.".into());
    }
    Ok(Clip {
        title: clean_title(title),
        source: url.to_string(),
        author: None,
        markdown,
    })
}

/// Safe, short file name from a title.
pub fn file_stem(title: &str) -> String {
    let cleaned: String = title
        .chars()
        .map(|c| match c {
            '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' | '#' | '^' | '[' | ']' => ' ',
            c if c.is_control() => ' ',
            c => c,
        })
        .collect();
    let mut stem = clean_title(&cleaned).trim_matches('.').trim().to_string();
    if stem.chars().count() > 80 {
        stem = stem.chars().take(80).collect::<String>().trim().to_string();
    }
    if stem.is_empty() {
        "Clipping".into()
    } else {
        stem
    }
}

fn yaml_str(s: &str) -> String {
    serde_json::to_string(s).unwrap_or_else(|_| "\"\"".into())
}

/// Full note text: frontmatter, title heading, article.
pub fn note_text(clip: &Clip, now: DateTime<Local>) -> String {
    let title = if clip.title.is_empty() {
        "Clipping"
    } else {
        &clip.title
    };
    let mut fm = vec![
        "---".to_string(),
        format!("title: {}", yaml_str(title)),
        format!("source: {}", yaml_str(&clip.source)),
        format!("clipped: {}", now.format("%Y-%m-%d %H:%M")),
    ];
    if let Some(a) = &clip.author {
        fm.push(format!("author: {}", yaml_str(a)));
    }
    fm.push(format!("tags: [clipping, {READ_LATER_TAG}]"));
    fm.push("---".into());
    format!("{}\n\n# {title}\n\n{}\n", fm.join("\n"), clip.markdown)
}

/// Write the clip to `Clippings/<title>.md` (never overwrites); returns the path.
pub fn save(vault_dir: &Path, clip: &Clip, now: DateTime<Local>) -> Result<String, String> {
    let stem = file_stem(&clip.title);
    let mut rel = format!("{CLIP_DIR}/{stem}.md");
    let mut n = 2;
    while vault_dir.join(&rel).exists() {
        rel = format!("{CLIP_DIR}/{stem} {n}.md");
        n += 1;
    }
    vault::write_note(vault_dir, &rel, &note_text(clip, now)).map_err(|e| e.to_string())?;
    Ok(rel)
}

// ---------------------------------------------------------------- deep link (Tier 2)

/// What the bookmarklet sends: `forgetmenote://clip?url=…&title=…&selection=…`.
#[derive(Debug, Clone, PartialEq)]
pub struct ClipRequest {
    pub url: String,
    pub title: String,
    /// Selected HTML; `None` clips the whole page.
    pub selection: Option<String>,
}

/// Parse and validate a deep link. Anything unexpected is rejected: the link
/// can come from any web page, so it only ever leads to a *preview*.
pub fn parse_clip_link(link: &str) -> Result<ClipRequest, String> {
    if link.len() > MAX_SELECTION_BYTES * 4 {
        return Err("Clip link is too long.".into());
    }
    let u = tauri::Url::parse(link).map_err(|e| format!("Bad clip link: {e}"))?;
    if u.scheme() != "forgetmenote" || u.host_str() != Some("clip") {
        return Err("Not a clip link.".into());
    }
    let (mut url, mut title, mut selection) = (None, String::new(), None);
    for (k, v) in u.query_pairs() {
        match &*k {
            "url" => url = Some(v.trim().to_string()),
            "title" => title = clean_title(&v).chars().take(300).collect(),
            "selection" if !v.trim().is_empty() => {
                if v.len() > MAX_SELECTION_BYTES {
                    return Err("Selection is too large to clip.".into());
                }
                selection = Some(v.into_owned());
            }
            _ => {}
        }
    }
    let url = url
        .filter(|u| is_web_url(u))
        .ok_or("Clip link has no http(s) url.")?;
    Ok(ClipRequest {
        url,
        title,
        selection,
    })
}

/// A clip waiting for the user's Save / Discard (or the error building it).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PendingClip {
    pub clip: Option<Clip>,
    pub error: Option<String>,
}

static PENDING: parking_lot::Mutex<Vec<PendingClip>> = parking_lot::Mutex::new(Vec::new());

/// Build previews for clip links off the main thread, then tell the webview.
pub fn handle_links<R: tauri::Runtime>(app: &tauri::AppHandle<R>, links: Vec<String>) {
    use tauri::Emitter;
    for link in links {
        let app = app.clone();
        std::thread::spawn(move || {
            let pending = match parse_clip_link(&link).and_then(|req| match &req.selection {
                Some(sel) => clip_from_selection(sel, &req.url, &req.title),
                None => fetch_page(&req.url).and_then(|html| clip_from_html(&html, &req.url)),
            }) {
                Ok(clip) => PendingClip {
                    clip: Some(clip),
                    error: None,
                },
                Err(e) => PendingClip {
                    clip: None,
                    error: Some(e),
                },
            };
            PENDING.lock().push(pending);
            crate::tray::show_main_window(&app);
            let _ = app.emit("clip-pending", ());
        });
    }
}

/// Drain clips waiting for a preview (also covers links that launched the app).
#[tauri::command]
pub fn clip_take_pending() -> Vec<PendingClip> {
    std::mem::take(&mut *PENDING.lock())
}

fn vault_of(state: &State<'_, AppState>) -> Result<PathBuf, String> {
    state
        .vault_path
        .lock()
        .clone()
        .ok_or_else(|| "No vault open".to_string())
}

/// Fetch and extract a page, without saving (for previews and direct clips).
#[tauri::command(async)]
pub fn clip_fetch(url: String) -> Result<Clip, String> {
    let url = url.trim().to_string();
    if !is_web_url(&url) {
        return Err("Only http(s) links can be clipped.".into());
    }
    clip_from_html(&fetch_page(&url)?, &url)
}

/// The clipboard text when it is a single http(s) link (Quick capture offers "Clip page").
#[tauri::command(async)]
pub fn clip_clipboard_url() -> Option<String> {
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        return None;
    }
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        let text = arboard::Clipboard::new().ok()?.get_text().ok()?;
        let t = text.trim();
        is_web_url(t).then(|| t.to_string())
    }
}

#[tauri::command(async)]
pub fn clip_save(clip: Clip, state: State<'_, AppState>) -> Result<String, String> {
    if !is_web_url(&clip.source) {
        return Err("Only http(s) links can be clipped.".into());
    }
    save(&vault_of(&state)?, &clip, Local::now())
}

#[cfg(test)]
mod tests {
    use super::*;

    const PAGE: &str = r#"<!doctype html><html><head><title>Rust ownership explained | Blog</title>
<meta name="author" content="Ann Example"></head><body>
<nav><a href="/">Home</a><a href="/about">About</a></nav>
<article><h1>Rust ownership explained</h1>
<table class="infobox"><tr><th>Paradigm</th><td>InfoboxNoise</td></tr></table>
<p>Ownership is Rust's most unique feature. It enables Rust to make memory safety guarantees without needing a garbage collector, and it shapes how you write programs.</p>
<h2>The rules</h2>
<ul><li>Each value has an owner.</li><li>There can only be one owner at a time.</li></ul>
<p>Read <a href="/book/ch04">the chapter</a> for details. When the owner goes out of scope, the value will be dropped, which frees its memory right away.</p>
<pre><code>let s = String::from("hello");</code></pre>
<p>Borrowing lets you refer to a value without taking ownership of it, which keeps the code both safe and fast in practice.</p>
</article>
<footer>© 2026 Blog · <a href="/privacy">Privacy</a></footer>
<script>trackEverything()</script></body></html>"#;

    #[test]
    fn extracts_article_as_markdown() {
        let clip = clip_from_html(PAGE, "https://blog.example.com/posts/ownership").unwrap();
        assert!(
            clip.title.contains("Rust ownership explained"),
            "{}",
            clip.title
        );
        let md = &clip.markdown;
        assert!(md.contains("## The rules"), "{md}");
        assert!(md.contains("Each value has an owner."), "{md}");
        assert!(
            md.contains("(https://blog.example.com/book/ch04)"),
            "relative link made absolute: {md}"
        );
        assert!(md.contains("```"), "code block kept: {md}");
        assert!(!md.contains("trackEverything"), "scripts dropped: {md}");
        assert!(!md.contains("Privacy"), "footer dropped: {md}");
        assert!(!md.contains("InfoboxNoise"), "infobox dropped: {md}");
    }

    #[test]
    fn selection_is_converted_as_is() {
        let c = clip_from_selection(
            "<p>Just <b>this</b> part</p>",
            "https://x.example/a",
            " A  page ",
        )
        .unwrap();
        assert_eq!(c.markdown, "Just **this** part");
        assert_eq!(c.title, "A page");
        assert!(clip_from_selection("<p> </p>", "https://x.example", "t").is_err());
        let huge = "a".repeat(MAX_SELECTION_BYTES + 1);
        assert!(clip_from_selection(&huge, "https://x.example", "t").is_err());
    }

    #[test]
    fn urls_and_file_names_are_checked() {
        assert!(is_web_url("https://example.com/a?b=1"));
        assert!(!is_web_url("javascript:alert(1)"));
        assert!(!is_web_url("file:///etc/passwd"));
        assert!(!is_web_url("https://"));
        assert_eq!(file_stem("a/b: c? <d>"), "a b c d");
        assert_eq!(file_stem("..."), "Clipping");
        assert_eq!(file_stem(&"x".repeat(200)).chars().count(), 80);
    }

    #[test]
    fn saves_with_frontmatter_and_never_overwrites() {
        let v = std::env::temp_dir().join(format!("fmn-clip-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&v);
        std::fs::create_dir_all(&v).unwrap();
        vault::init_vault_structure(&v).unwrap();
        let clip = Clip {
            title: "A \"quoted\" title".into(),
            source: "https://example.com/a".into(),
            author: Some("Ann".into()),
            markdown: "Body".into(),
        };
        let now = Local::now();
        let first = save(&v, &clip, now).unwrap();
        let second = save(&v, &clip, now).unwrap();
        assert_eq!(first, "Clippings/A quoted title.md");
        assert_eq!(second, "Clippings/A quoted title 2.md");
        let text = std::fs::read_to_string(v.join(&first)).unwrap();
        assert!(
            text.starts_with(
                "---\ntitle: \"A \\\"quoted\\\" title\"\nsource: \"https://example.com/a\"\n"
            ),
            "{text}"
        );
        assert!(text.contains("tags: [clipping, read-later]"), "{text}");
        assert!(text.contains("author: \"Ann\""));
        assert!(text.ends_with("# A \"quoted\" title\n\nBody\n"), "{text}");
    }

    /// Real pages; run with `cargo test clip -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn clips_real_pages() {
        for url in [
            "https://en.wikipedia.org/wiki/Markdown",
            "https://github.com/rust-lang/rust/blob/master/README.md",
            "https://simonwillison.net/2024/Dec/31/llms-in-2024/",
        ] {
            let clip = clip_fetch(url.into()).unwrap_or_else(|e| panic!("{url}: {e}"));
            println!(
                "== {url}\ntitle: {}\nauthor: {:?}\n{}\n",
                clip.title,
                clip.author,
                clip.markdown.chars().take(600).collect::<String>()
            );
            assert!(clip.markdown.len() > 1000, "{url} too short");
        }
    }

    #[test]
    fn parses_and_rejects_clip_links() {
        let ok = parse_clip_link(
            "forgetmenote://clip?url=https%3A%2F%2Fex.com%2Fa&title=Hi%20there&selection=%3Cp%3Ex%3C%2Fp%3E",
        )
        .unwrap();
        assert_eq!(ok.url, "https://ex.com/a");
        assert_eq!(ok.title, "Hi there");
        assert_eq!(ok.selection.as_deref(), Some("<p>x</p>"));
        let page =
            parse_clip_link("forgetmenote://clip?url=https%3A%2F%2Fex.com&selection=").unwrap();
        assert_eq!(page.selection, None, "empty selection clips the page");
        for bad in [
            "forgetmenote://clip?url=javascript%3Aalert(1)",
            "forgetmenote://clip?url=file%3A%2F%2F%2Fetc%2Fpasswd",
            "forgetmenote://clip?title=x",
            "forgetmenote://delete?url=https%3A%2F%2Fex.com",
            "https://clip?url=https%3A%2F%2Fex.com",
            "not a url",
        ] {
            assert!(parse_clip_link(bad).is_err(), "should reject {bad}");
        }
        let huge = format!(
            "forgetmenote://clip?url=https%3A%2F%2Fex.com&selection={}",
            "a".repeat(MAX_SELECTION_BYTES + 1)
        );
        assert!(parse_clip_link(&huge).is_err());
    }
}
