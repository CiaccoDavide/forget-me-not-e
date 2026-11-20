//! Semantic vault index (#110, ADR-0014).
//!
//! Opt-in (vault setting `semanticIndex`), fully on-device. Notes are split
//! into heading/paragraph chunks, embedded by a second `llama-server`
//! instance ([`crate::llama_server::EMBED`]) and stored as a rebuildable cache
//! under `.forgetmenote/embeddings/` (never synced):
//!
//! - `manifest.json` — format version, model id, vector dims (a change wipes
//!   the index, so a new model triggers a full rebuild)
//! - `chunks.json` — content hash per note + `(path, line range)` per chunk;
//!   no note text is copied, the UI reads lines from its own corpus
//! - `vectors.f32` — L2-normalised vectors, row-major, little-endian
//!
//! Sync re-embeds only notes whose content hash changed and drops chunks of
//! deleted notes. Search is brute-force cosine; fine to tens of thousands of
//! chunks without a vector database.

use crate::state::AppState;
use crate::vault::{self, META_DIR};
use parking_lot::Mutex;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;
use tauri::{AppHandle, Emitter, State};

const CATALOG_JSON: &str = include_str!("../catalog/embedding-models.json");
const INDEX_DIR: &str = "embeddings";
const MANIFEST: &str = "manifest.json";
const CHUNKS: &str = "chunks.json";
const VECTORS: &str = "vectors.f32";
const FORMAT_VERSION: u32 = 1;
/// ≈300 tokens: close a chunk at the next paragraph break after this.
const TARGET_CHARS: usize = 1200;
/// Hard cap per chunk, so even CJK text fits the server's batch.
const MAX_CHARS: usize = 1500;
const BATCH: usize = 16;
/// Write progress to disk this often during a long build.
const SAVE_EVERY_NOTES: usize = 64;
const EMBED_CTX: u32 = 8192;
const PROGRESS_EVENT: &str = "semantic-index-progress";
const DOWNLOAD_ID: &str = "semantic-index-model";
/// Qwen3-Embedding is instruction-aware on the query side only.
const QUERY_INSTRUCT: &str =
    "Instruct: Given a question, retrieve passages from personal notes that answer it\nQuery: ";

// ---------------------------------------------------------------- catalog

#[derive(Deserialize)]
struct CatalogFile {
    models: Vec<crate::model_catalog::CatalogModel>,
}

/// The embedding model (first catalog entry).
pub fn model() -> crate::model_catalog::CatalogModel {
    serde_json::from_str::<CatalogFile>(CATALOG_JSON)
        .expect("catalog/embedding-models.json is valid")
        .models
        .into_iter()
        .next()
        .expect("one embedding model")
}

fn model_path() -> Result<PathBuf, String> {
    Ok(crate::assist::llm_models_dir()?.join(model().file))
}

fn model_ready() -> bool {
    let m = model();
    model_path()
        .ok()
        .and_then(|p| std::fs::metadata(p).ok())
        .is_some_and(|md| md.len() == m.size_bytes)
}

// --------------------------------------------------------------- chunking

#[derive(Debug, Clone, PartialEq)]
pub struct Chunk {
    /// 0-based, inclusive.
    pub start_line: usize,
    pub end_line: usize,
    /// What gets embedded: note title, heading, then the body.
    pub text: String,
}

fn fence_marker(trimmed: &str) -> Option<(char, usize)> {
    let c = trimmed.chars().next()?;
    if c != '`' && c != '~' {
        return None;
    }
    let n = trimmed.chars().take_while(|&x| x == c).count();
    (n >= 3).then_some((c, n))
}

fn heading_text(trimmed: &str) -> Option<&str> {
    let hashes = trimmed.chars().take_while(|&c| c == '#').count();
    if !(1..=6).contains(&hashes) {
        return None;
    }
    let rest = &trimmed[hashes..];
    (rest.is_empty() || rest.starts_with(' ')).then(|| rest.trim())
}

fn truncate_chars(s: &str, max: usize) -> String {
    match s.char_indices().nth(max) {
        Some((i, _)) => s[..i].to_string(),
        None => s.to_string(),
    }
}

/// Split a note into chunks by heading and paragraph. Frontmatter and every
/// fenced block are skipped: code, app fences and `tmn-lock` ciphertext
/// never reach the index.
pub fn chunk_note(title: &str, content: &str) -> Vec<Chunk> {
    let lines: Vec<&str> = content.lines().collect();
    let mut i = 0;
    if lines.first().is_some_and(|l| l.trim() == "---") {
        if let Some(end) = lines
            .iter()
            .skip(1)
            .position(|l| matches!(l.trim(), "---" | "..."))
        {
            i = end + 2;
        }
    }

    let mut out = Vec::new();
    let mut heading: Option<String> = None;
    let mut cur: Vec<(usize, &str)> = Vec::new();
    let mut cur_chars = 0usize;

    let mut flush =
        |cur: &mut Vec<(usize, &str)>, cur_chars: &mut usize, heading: &Option<String>| {
            if cur.is_empty() {
                return;
            }
            let body = cur
                .iter()
                .map(|(_, l)| l.trim_end())
                .collect::<Vec<_>>()
                .join("\n");
            if body.chars().any(char::is_alphanumeric) {
                let mut text = String::from(title);
                if let Some(h) = heading.as_deref().filter(|h| !h.is_empty()) {
                    text.push('\n');
                    text.push_str(h);
                }
                text.push('\n');
                text.push_str(body.trim());
                out.push(Chunk {
                    start_line: cur[0].0,
                    end_line: cur[cur.len() - 1].0,
                    text: truncate_chars(&text, MAX_CHARS),
                });
            }
            cur.clear();
            *cur_chars = 0;
        };

    while i < lines.len() {
        let line = lines[i];
        let t = line.trim();
        if let Some((c, n)) = fence_marker(t) {
            flush(&mut cur, &mut cur_chars, &heading);
            i += 1;
            while i < lines.len() {
                let close = lines[i].trim();
                let run = close.chars().take_while(|&x| x == c).count();
                i += 1;
                if run >= n && close[run * c.len_utf8()..].trim().is_empty() {
                    break;
                }
            }
            continue;
        }
        if let Some(h) = heading_text(t) {
            flush(&mut cur, &mut cur_chars, &heading);
            heading = Some(h.to_string());
        } else if t.is_empty() {
            if cur_chars >= TARGET_CHARS {
                flush(&mut cur, &mut cur_chars, &heading);
            }
        } else {
            let len = line.chars().count() + 1;
            // Close before overflowing, so the cap only ever cuts one huge line.
            if cur_chars + len > MAX_CHARS {
                flush(&mut cur, &mut cur_chars, &heading);
            }
            cur.push((i, line));
            cur_chars += len;
            if cur_chars >= MAX_CHARS {
                flush(&mut cur, &mut cur_chars, &heading);
            }
        }
        i += 1;
    }
    flush(&mut cur, &mut cur_chars, &heading);
    out
}

pub fn content_hash(content: &str) -> String {
    Sha256::digest(content.as_bytes())
        .iter()
        .take(16)
        .map(|b| format!("{b:02x}"))
        .collect()
}

// ------------------------------------------------------------------ index

#[derive(Debug, Serialize, Deserialize)]
struct Manifest {
    version: u32,
    model: String,
    dims: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ChunkMeta {
    pub path: String,
    pub start_line: usize,
    pub end_line: usize,
}

#[derive(Debug, Default, Serialize, Deserialize)]
struct ChunkFile {
    /// Note path → content hash at the time it was embedded.
    notes: BTreeMap<String, String>,
    chunks: Vec<ChunkMeta>,
}

#[derive(Debug, Clone)]
pub struct Index {
    pub model: String,
    pub dims: usize,
    pub notes: BTreeMap<String, String>,
    pub chunks: Vec<ChunkMeta>,
    vectors: Vec<f32>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SemanticHit {
    pub path: String,
    pub start_line: usize,
    pub end_line: usize,
    pub score: f32,
    /// The chunk's lines, read from the note on disk at query time.
    #[serde(skip_serializing_if = "String::is_empty")]
    pub text: String,
}

fn normalize(v: &mut [f32]) {
    let norm = v.iter().map(|x| x * x).sum::<f32>().sqrt();
    if norm > 0.0 {
        v.iter_mut().for_each(|x| *x /= norm);
    }
}

impl Index {
    pub fn empty(model: &str) -> Self {
        Self {
            model: model.to_string(),
            dims: 0,
            notes: BTreeMap::new(),
            chunks: Vec::new(),
            vectors: Vec::new(),
        }
    }

    /// The index on disk, or an empty one when missing, corrupt, from an
    /// older format or built with a different model (→ full rebuild).
    pub fn load(dir: &Path, model: &str) -> Self {
        let read = || -> Option<Self> {
            let m: Manifest =
                serde_json::from_slice(&std::fs::read(dir.join(MANIFEST)).ok()?).ok()?;
            if m.version != FORMAT_VERSION || m.model != model {
                return None;
            }
            let cf: ChunkFile =
                serde_json::from_slice(&std::fs::read(dir.join(CHUNKS)).ok()?).ok()?;
            let bytes = std::fs::read(dir.join(VECTORS)).ok()?;
            let vectors: Vec<f32> = bytes
                .as_chunks::<4>()
                .0
                .iter()
                .map(|b| f32::from_le_bytes(*b))
                .collect();
            (vectors.len() == cf.chunks.len() * m.dims).then_some(Self {
                model: m.model,
                dims: m.dims,
                notes: cf.notes,
                chunks: cf.chunks,
                vectors,
            })
        };
        read().unwrap_or_else(|| Self::empty(model))
    }

    pub fn save(&self, dir: &Path) -> Result<(), String> {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
        let bytes: Vec<u8> = self.vectors.iter().flat_map(|f| f.to_le_bytes()).collect();
        crate::atomic::write_atomic(dir.join(VECTORS), bytes).map_err(|e| e.to_string())?;
        let cf = ChunkFile {
            notes: self.notes.clone(),
            chunks: self.chunks.clone(),
        };
        crate::atomic::write_atomic(
            dir.join(CHUNKS),
            serde_json::to_vec(&cf).map_err(|e| e.to_string())?,
        )
        .map_err(|e| e.to_string())?;
        let m = Manifest {
            version: FORMAT_VERSION,
            model: self.model.clone(),
            dims: self.dims,
        };
        crate::atomic::write_atomic(
            dir.join(MANIFEST),
            serde_json::to_vec_pretty(&m).map_err(|e| e.to_string())?,
        )
        .map_err(|e| e.to_string())
    }

    pub fn remove_note(&mut self, path: &str) {
        self.notes.remove(path);
        if !self.chunks.iter().any(|c| c.path == path) {
            return;
        }
        let dims = self.dims;
        let mut keep_chunks = Vec::with_capacity(self.chunks.len());
        let mut keep_vecs = Vec::with_capacity(self.vectors.len());
        for (i, c) in self.chunks.drain(..).enumerate() {
            if c.path != path {
                keep_vecs.extend_from_slice(&self.vectors[i * dims..(i + 1) * dims]);
                keep_chunks.push(c);
            }
        }
        self.chunks = keep_chunks;
        self.vectors = keep_vecs;
    }

    fn add_note(
        &mut self,
        path: &str,
        hash: &str,
        chunks: &[Chunk],
        vectors: Vec<Vec<f32>>,
    ) -> Result<(), String> {
        if vectors.len() != chunks.len() {
            return Err("embedding count does not match chunk count".into());
        }
        self.remove_note(path);
        for (c, mut v) in chunks.iter().zip(vectors) {
            if self.dims == 0 {
                self.dims = v.len();
            }
            if v.len() != self.dims || v.is_empty() {
                return Err(format!(
                    "embedding has {} dimensions, index has {}",
                    v.len(),
                    self.dims
                ));
            }
            normalize(&mut v);
            self.vectors.extend_from_slice(&v);
            self.chunks.push(ChunkMeta {
                path: path.to_string(),
                start_line: c.start_line,
                end_line: c.end_line,
            });
        }
        self.notes.insert(path.to_string(), hash.to_string());
        Ok(())
    }

    /// Closest chunks by cosine similarity, best first.
    pub fn top_k(&self, query: &[f32], k: usize, exclude: Option<&str>) -> Vec<SemanticHit> {
        if self.dims == 0 || query.len() != self.dims {
            return Vec::new();
        }
        let mut q = query.to_vec();
        normalize(&mut q);
        let mut scored: Vec<(f32, usize)> = self
            .chunks
            .iter()
            .enumerate()
            .filter(|(_, c)| exclude != Some(c.path.as_str()))
            .map(|(i, _)| {
                let v = &self.vectors[i * self.dims..(i + 1) * self.dims];
                (v.iter().zip(&q).map(|(a, b)| a * b).sum::<f32>(), i)
            })
            .collect();
        scored.sort_by(|a, b| b.0.total_cmp(&a.0));
        scored
            .into_iter()
            .take(k)
            .map(|(score, i)| {
                let c = &self.chunks[i];
                SemanticHit {
                    path: c.path.clone(),
                    start_line: c.start_line,
                    end_line: c.end_line,
                    score,
                    text: String::new(),
                }
            })
            .collect()
    }
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SimilarNote {
    pub path: String,
    pub score: f32,
}

/// Below this cosine, notes are not shown as "similar" (#183).
const SIMILAR_MIN_SCORE: f32 = 0.5;

impl Index {
    /// Notes most similar to `path`, from stored vectors only (no model
    /// call): per other note, the best cosine over all chunk pairs.
    pub fn similar_notes(&self, path: &str, k: usize, min_score: f32) -> Vec<SimilarNote> {
        let d = self.dims;
        let own: Vec<&[f32]> = self
            .chunks
            .iter()
            .enumerate()
            .filter(|(_, c)| c.path == path)
            .map(|(i, _)| &self.vectors[i * d..(i + 1) * d])
            .collect();
        if own.is_empty() {
            return Vec::new();
        }
        let mut best: BTreeMap<&str, f32> = BTreeMap::new();
        for (i, c) in self.chunks.iter().enumerate() {
            if c.path == path {
                continue;
            }
            let v = &self.vectors[i * d..(i + 1) * d];
            let s = own
                .iter()
                .map(|o| o.iter().zip(v).map(|(a, b)| a * b).sum::<f32>())
                .fold(f32::MIN, f32::max);
            let e = best.entry(c.path.as_str()).or_insert(f32::MIN);
            *e = e.max(s);
        }
        let mut out: Vec<SimilarNote> = best
            .into_iter()
            .filter(|(_, s)| *s >= min_score)
            .map(|(p, score)| SimilarNote {
                path: p.to_string(),
                score,
            })
            .collect();
        out.sort_by(|a, b| b.score.total_cmp(&a.score));
        out.truncate(k);
        out
    }
}

// ------------------------------------------------------------------- sync

pub trait Embedder {
    fn embed(&self, texts: &[String]) -> Result<Vec<Vec<f32>>, String>;
}

#[derive(Debug, Default, PartialEq)]
pub struct SyncOutcome {
    pub embedded: usize,
    pub removed: usize,
    pub cancelled: bool,
}

fn note_title(path: &str) -> &str {
    let file = path.rsplit('/').next().unwrap_or(path);
    file.strip_suffix(".md").unwrap_or(file)
}

/// Bring `index` up to date with `notes` (path, content): embed new or
/// changed notes, drop deleted ones. `checkpoint` runs every few notes so a
/// long build keeps its progress if the app quits.
pub fn sync_index(
    index: &mut Index,
    notes: &[(String, String)],
    embedder: &dyn Embedder,
    cancel: &AtomicBool,
    mut on_progress: impl FnMut(usize, usize),
    mut checkpoint: impl FnMut(&Index),
) -> Result<SyncOutcome, String> {
    let mut out = SyncOutcome::default();
    let present: HashSet<&str> = notes.iter().map(|(p, _)| p.as_str()).collect();
    let gone: Vec<String> = index
        .notes
        .keys()
        .filter(|p| !present.contains(p.as_str()))
        .cloned()
        .collect();
    for p in &gone {
        index.remove_note(p);
    }
    out.removed = gone.len();

    let changed: Vec<(&str, &str, String)> = notes
        .iter()
        .map(|(p, c)| (p.as_str(), c.as_str(), content_hash(c)))
        .filter(|(p, _, h)| index.notes.get(*p) != Some(h))
        .collect();
    let total = changed.len();
    on_progress(0, total);
    for (n, (path, content, hash)) in changed.iter().enumerate() {
        if cancel.load(Ordering::SeqCst) {
            out.cancelled = true;
            break;
        }
        let chunks = chunk_note(note_title(path), content);
        let mut vectors = Vec::with_capacity(chunks.len());
        for batch in chunks.chunks(BATCH) {
            let texts: Vec<String> = batch.iter().map(|c| c.text.clone()).collect();
            vectors.extend(embedder.embed(&texts)?);
        }
        index.add_note(path, hash, &chunks, vectors)?;
        out.embedded += 1;
        on_progress(n + 1, total);
        if (n + 1) % SAVE_EVERY_NOTES == 0 {
            checkpoint(index);
        }
    }
    Ok(out)
}

// ------------------------------------------------------- llama-server glue

struct ServerEmbedder {
    url: String,
    key: String,
    client: reqwest::blocking::Client,
}

impl ServerEmbedder {
    fn start(app: &AppHandle) -> Result<Self, String> {
        let bin = crate::assist::find_llama_sidecar(app)
            .ok_or("llama-server isn't installed yet — set up Assist (llama.cpp) first")?;
        let model = model_path()?;
        if !model_ready() {
            return Err("The semantic index model isn't downloaded yet".into());
        }
        let ctx = EMBED_CTX.to_string();
        let (url, key) = crate::llama_server::ensure_in(
            &crate::llama_server::EMBED,
            &bin,
            &model,
            EMBED_CTX,
            &["--embedding", "--pooling", "last", "-b", &ctx, "-ub", &ctx],
        )?;
        let client = reqwest::blocking::Client::builder()
            .timeout(Duration::from_secs(120))
            .build()
            .map_err(|e| e.to_string())?;
        Ok(Self { url, key, client })
    }
}

impl Embedder for ServerEmbedder {
    fn embed(&self, texts: &[String]) -> Result<Vec<Vec<f32>>, String> {
        let v: serde_json::Value = self
            .client
            .post(format!("{}/v1/embeddings", self.url))
            .bearer_auth(&self.key)
            .json(&serde_json::json!({ "input": texts, "encoding_format": "float" }))
            .send()
            .and_then(|r| r.error_for_status())
            .and_then(|r| r.json())
            .map_err(|e| format!("embedding request failed: {e}"))?;
        let mut rows: Vec<(usize, Vec<f32>)> = v["data"]
            .as_array()
            .ok_or("embedding response has no data")?
            .iter()
            .enumerate()
            .map(|(i, d)| {
                let idx = d["index"].as_u64().map(|x| x as usize).unwrap_or(i);
                let emb = d["embedding"]
                    .as_array()
                    .map(|a| {
                        a.iter()
                            .filter_map(|x| x.as_f64())
                            .map(|x| x as f32)
                            .collect()
                    })
                    .unwrap_or_default();
                (idx, emb)
            })
            .collect();
        rows.sort_by_key(|(i, _)| *i);
        if rows.len() != texts.len() {
            return Err("embedding response is missing rows".into());
        }
        Ok(rows.into_iter().map(|(_, v)| v).collect())
    }
}

// --------------------------------------------------------------- commands

static BUILDING: AtomicBool = AtomicBool::new(false);
static CANCEL: AtomicBool = AtomicBool::new(false);
/// Last loaded index, so queries don't re-read the vectors each time.
static CACHE: Mutex<Option<(PathBuf, Index)>> = Mutex::new(None);

fn require_vault(state: &AppState) -> Result<PathBuf, String> {
    state
        .vault_path
        .lock()
        .clone()
        .ok_or_else(|| "No vault open".into())
}

fn index_dir(vault: &Path) -> PathBuf {
    vault.join(META_DIR).join(INDEX_DIR)
}

fn enabled(vault: &Path) -> bool {
    vault::read_settings(vault)
        .ok()
        .and_then(|s| s.semantic_index)
        .unwrap_or(false)
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SemanticIndexStatus {
    pub enabled: bool,
    pub model_ready: bool,
    pub sidecar_ready: bool,
    pub building: bool,
    pub notes: usize,
    pub chunks: usize,
    pub model_label: String,
    pub size_bytes: u64,
    pub ram_gb: Option<u32>,
}

fn status_for(app: &AppHandle, vault: &Path) -> SemanticIndexStatus {
    let m = model();
    let (notes, chunks) = {
        let cache = CACHE.lock();
        match cache.as_ref().filter(|(p, _)| p == vault) {
            Some((_, idx)) => (idx.notes.len(), idx.chunks.len()),
            None => {
                let idx = Index::load(&index_dir(vault), &m.id);
                (idx.notes.len(), idx.chunks.len())
            }
        }
    };
    SemanticIndexStatus {
        enabled: enabled(vault),
        model_ready: model_ready(),
        sidecar_ready: crate::assist::find_llama_sidecar(app).is_some(),
        building: BUILDING.load(Ordering::SeqCst),
        notes,
        chunks,
        model_label: m.label,
        size_bytes: m.size_bytes,
        ram_gb: crate::model_catalog::hardware().ram_gb,
    }
}

#[tauri::command]
pub fn semantic_index_status(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<SemanticIndexStatus, String> {
    Ok(status_for(&app, &require_vault(&state)?))
}

/// Download the embedding model (only on an explicit user action).
#[tauri::command]
pub async fn semantic_index_download(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<SemanticIndexStatus, String> {
    let vault = require_vault(&state)?;
    // Downloads run off the async runtime (#209).
    crate::download::off_runtime(move || semantic_index_download_blocking(app, vault)).await
}

fn semantic_index_download_blocking(
    app: AppHandle,
    vault: PathBuf,
) -> Result<SemanticIndexStatus, String> {
    crate::crash::catch_panic(std::panic::AssertUnwindSafe(|| {
        if !model_ready() {
            let m = model();
            let spec = crate::download::DownloadSpec {
                url: m.url(),
                dest: model_path()?,
                sha256: Some(m.sha256.clone()),
                size: Some(m.size_bytes),
                bearer: None,
            };
            let cancel = crate::download::register(DOWNLOAD_ID);
            let result = crate::download::download(&spec, &cancel, |p| {
                let _ = app.emit(
                    PROGRESS_EVENT,
                    serde_json::json!({ "phase": "download", "done": p.done, "total": p.total }),
                );
            });
            crate::download::unregister(DOWNLOAD_ID);
            result?;
        }
        Ok(status_for(&app, &vault))
    }))
}

/// Bring the index up to date. No-op when the feature is off, the model is
/// missing or a build is already running.
#[tauri::command(async)]
pub fn semantic_index_sync(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<SemanticIndexStatus, String> {
    let vault = require_vault(&state)?;
    if !enabled(&vault) || !model_ready() || BUILDING.swap(true, Ordering::SeqCst) {
        return Ok(status_for(&app, &vault));
    }
    CANCEL.store(false, Ordering::SeqCst);
    let result = crate::crash::catch_panic(std::panic::AssertUnwindSafe(|| {
        let dir = index_dir(&vault);
        let mut index = Index::load(&dir, &model().id);
        let notes: Vec<(String, String)> = vault::list_notes(&vault)
            .map_err(|e| e.to_string())?
            .into_iter()
            .filter_map(|n| {
                let content = std::fs::read_to_string(vault.join(&n.path)).ok()?;
                Some((n.path.replace('\\', "/"), content))
            })
            .collect();
        let embedder = ServerEmbedder::start(&app)?;
        let outcome = sync_index(
            &mut index,
            &notes,
            &embedder,
            &CANCEL,
            |done, total| {
                let _ = app.emit(
                    PROGRESS_EVENT,
                    serde_json::json!({ "phase": "index", "done": done, "total": total }),
                );
            },
            |idx| {
                let _ = idx.save(&dir);
                *CACHE.lock() = None;
            },
        );
        // Keep whatever was embedded, even on error or cancel.
        index.save(&dir)?;
        *CACHE.lock() = Some((vault.clone(), index));
        outcome.map(|_| ())
    }));
    BUILDING.store(false, Ordering::SeqCst);
    let _ = app.emit(PROGRESS_EVENT, serde_json::json!({ "phase": "idle" }));
    result.map(|_| status_for(&app, &vault))
}

#[tauri::command]
pub fn semantic_index_cancel() {
    CANCEL.store(true, Ordering::SeqCst);
    crate::download::cancel_model_download(DOWNLOAD_ID.into());
}

/// Chunks closest in meaning to `query`. Empty when the feature is off or
/// nothing is indexed yet — callers fall back to lexical search.
#[tauri::command(async)]
pub fn semantic_index_query(
    app: AppHandle,
    state: State<'_, AppState>,
    query: String,
    limit: Option<usize>,
    exclude_path: Option<String>,
) -> Result<Vec<SemanticHit>, String> {
    let vault = require_vault(&state)?;
    if query.trim().is_empty() || !enabled(&vault) || !model_ready() {
        return Ok(Vec::new());
    }
    crate::crash::catch_panic(std::panic::AssertUnwindSafe(|| {
        let mut cache = CACHE.lock();
        if cache.as_ref().is_none_or(|(p, _)| p != &vault) {
            *cache = Some((vault.clone(), Index::load(&index_dir(&vault), &model().id)));
        }
        let index = &cache.as_ref().expect("cache loaded").1;
        if index.chunks.is_empty() {
            return Ok(Vec::new());
        }
        let embedder = ServerEmbedder::start(&app)?;
        let q = embedder
            .embed(&[format!("{QUERY_INSTRUCT}{}", query.trim())])?
            .pop()
            .unwrap_or_default();
        let exclude = exclude_path.map(|p| p.replace('\\', "/"));
        let mut hits = index.top_k(&q, limit.unwrap_or(12).min(50), exclude.as_deref());
        drop(cache);
        for h in &mut hits {
            h.text = read_lines(&vault.join(&h.path), h.start_line, h.end_line);
        }
        hits.retain(|h| !h.text.trim().is_empty());
        Ok(hits)
    }))
}

/// Notes with content similar to `path` (Related notes, #183). Empty when
/// the feature is off or the note isn't indexed yet.
#[tauri::command]
pub fn semantic_index_similar_notes(
    state: State<'_, AppState>,
    path: String,
    limit: Option<usize>,
) -> Result<Vec<SimilarNote>, String> {
    let vault = require_vault(&state)?;
    if !enabled(&vault) {
        return Ok(Vec::new());
    }
    let mut cache = CACHE.lock();
    if cache.as_ref().is_none_or(|(p, _)| p != &vault) {
        *cache = Some((vault.clone(), Index::load(&index_dir(&vault), &model().id)));
    }
    let index = &cache.as_ref().expect("cache loaded").1;
    Ok(index.similar_notes(
        &path.replace('\\', "/"),
        limit.unwrap_or(5).min(20),
        SIMILAR_MIN_SCORE,
    ))
}

/// Lines `start..=end` (capped) of a note as it is now on disk.
fn read_lines(path: &Path, start: usize, end: usize) -> String {
    let Ok(content) = std::fs::read_to_string(path) else {
        return String::new();
    };
    let end = end.min(start + 40);
    content
        .lines()
        .skip(start)
        .take(end + 1 - start.min(end + 1))
        .collect::<Vec<_>>()
        .join("\n")
}

/// Delete this vault's index (feature turned off). The model stays.
#[tauri::command]
pub fn semantic_index_clear(state: State<'_, AppState>) -> Result<(), String> {
    let vault = require_vault(&state)?;
    CANCEL.store(true, Ordering::SeqCst);
    *CACHE.lock() = None;
    crate::llama_server::EMBED.stop();
    let dir = index_dir(&vault);
    if dir.exists() {
        std::fs::remove_dir_all(&dir).map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Delete the downloaded embedding model to reclaim disk space.
#[tauri::command]
pub fn semantic_index_delete_model() -> Result<(), String> {
    crate::llama_server::EMBED.stop();
    let p = model_path()?;
    if p.exists() {
        std::fs::remove_file(p).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::Cell;

    /// Bag-of-words stub: one dimension per known word.
    struct Stub {
        calls: Cell<usize>,
    }
    const WORDS: [&str; 6] = ["dog", "puppy", "canine", "tax", "invoice", "garden"];
    impl Embedder for Stub {
        fn embed(&self, texts: &[String]) -> Result<Vec<Vec<f32>>, String> {
            self.calls.set(self.calls.get() + texts.len());
            Ok(texts
                .iter()
                .map(|t| {
                    let t = t.to_lowercase();
                    let mut v: Vec<f32> =
                        WORDS.iter().map(|w| t.matches(w).count() as f32).collect();
                    // "puppy" and "canine" mean "dog" here.
                    let dog = v[0] + v[1] + v[2];
                    v[0] = dog;
                    v[1] = dog;
                    v[2] = dog;
                    v.push(0.01);
                    v
                })
                .collect())
        }
    }
    fn stub() -> Stub {
        Stub {
            calls: Cell::new(0),
        }
    }
    fn notes(list: &[(&str, &str)]) -> Vec<(String, String)> {
        list.iter()
            .map(|(p, c)| (p.to_string(), c.to_string()))
            .collect()
    }
    fn sync(index: &mut Index, n: &[(String, String)], e: &Stub) -> SyncOutcome {
        sync_index(index, n, e, &AtomicBool::new(false), |_, _| {}, |_| {}).unwrap()
    }

    #[test]
    fn chunks_by_heading_and_skips_frontmatter_and_fences() {
        let md = "---\ntags: [x]\nsecret: fm\n---\n# Intro\nHello world.\n\n## Code\n```rust\nfn main() {}\n```\nAfter code.\n\n```tmn-lock\nCIPHERTEXT\n```\n";
        let chunks = chunk_note("Note", md);
        assert_eq!(chunks.len(), 2, "{chunks:?}");
        assert_eq!(chunks[0].text, "Note\nIntro\nHello world.");
        assert_eq!((chunks[0].start_line, chunks[0].end_line), (5, 5));
        assert_eq!(chunks[1].text, "Note\nCode\nAfter code.");
        let all: String = chunks.iter().map(|c| c.text.as_str()).collect();
        assert!(!all.contains("fm") && !all.contains("fn main"));
        assert!(!all.contains("CIPHERTEXT"), "tmn-lock never indexed");
    }

    #[test]
    fn long_text_splits_at_paragraphs_and_caps_size() {
        let para = "word ".repeat(100); // 500 chars
        let md = format!(
            "{para}\n\n{para}\n\n{para}\n\n{para}\n\n{}",
            "x".repeat(4000)
        );
        let chunks = chunk_note("T", &md);
        assert!(chunks.len() >= 3, "{}", chunks.len());
        assert!(chunks.iter().all(|c| c.text.chars().count() <= MAX_CHARS));
    }

    #[test]
    fn unterminated_fence_swallows_rest_and_empty_note_has_no_chunks() {
        assert!(chunk_note("T", "```\ncode\nmore").is_empty());
        assert!(chunk_note("T", "").is_empty());
        assert!(chunk_note("T", "---\n---\n").is_empty());
    }

    #[test]
    fn meaning_match_without_shared_words() {
        let mut idx = Index::empty("m");
        let n = notes(&[
            ("Pets.md", "Feeding schedule for the puppy."),
            ("Money.md", "Pay the tax invoice."),
        ]);
        sync(&mut idx, &n, &stub());
        let q = stub()
            .embed(&["How often to feed my canine?".into()])
            .unwrap();
        let hits = idx.top_k(&q[0], 1, None);
        assert_eq!(hits[0].path, "Pets.md");
        assert!(idx
            .top_k(&q[0], 5, Some("Pets.md"))
            .iter()
            .all(|h| h.path != "Pets.md"));
    }

    #[test]
    fn sync_is_incremental_and_removes_deleted_notes() {
        let mut idx = Index::empty("m");
        let e = stub();
        let n = notes(&[("a.md", "dog"), ("b.md", "tax"), ("c.md", "garden")]);
        assert_eq!(sync(&mut idx, &n, &e).embedded, 3);
        let before = e.calls.get();

        let n = notes(&[("a.md", "dog"), ("b.md", "tax invoice")]);
        let out = sync(&mut idx, &n, &e);
        assert_eq!(
            (out.embedded, out.removed),
            (1, 1),
            "only b re-embedded, c dropped"
        );
        assert_eq!(e.calls.get() - before, 1);
        assert!(idx.chunks.iter().all(|c| c.path != "c.md"));
        assert!(!idx.notes.contains_key("c.md"));
        assert_eq!(idx.chunks.len(), 2);
    }

    #[test]
    fn cancel_keeps_what_was_done() {
        let mut idx = Index::empty("m");
        let cancel = AtomicBool::new(false);
        let n = notes(&[("a.md", "dog"), ("b.md", "tax")]);
        let out = sync_index(
            &mut idx,
            &n,
            &stub(),
            &cancel,
            |done, _| {
                if done == 1 {
                    cancel.store(true, Ordering::SeqCst);
                }
            },
            |_| {},
        )
        .unwrap();
        assert!(out.cancelled);
        assert_eq!(idx.notes.len(), 1);
    }

    #[test]
    fn index_survives_reload_and_model_change_forces_rebuild() {
        let dir = std::env::temp_dir().join(format!("fmn-emb-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let mut idx = Index::empty("model-a");
        sync(
            &mut idx,
            &notes(&[("a.md", "dog"), ("b.md", "tax")]),
            &stub(),
        );
        idx.save(&dir).unwrap();

        let back = Index::load(&dir, "model-a");
        assert_eq!(back.chunks, idx.chunks);
        assert_eq!(back.notes, idx.notes);
        let q = stub().embed(&["puppy".into()]).unwrap();
        assert_eq!(back.top_k(&q[0], 1, None)[0].path, "a.md");

        let other = Index::load(&dir, "model-b");
        assert!(other.notes.is_empty() && other.chunks.is_empty(), "rebuild");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn similar_notes_rank_by_best_chunk_and_respect_threshold() {
        let mut idx = Index::empty("m");
        let n = notes(&[
            ("Dogs.md", "# A\ndog\n\n# B\ngarden"),
            ("Puppy.md", "puppy"),
            ("Garden.md", "garden"),
            ("Tax.md", "tax invoice"),
        ]);
        sync(&mut idx, &n, &stub());
        let sim = idx.similar_notes("Dogs.md", 5, 0.5);
        let paths: Vec<&str> = sim.iter().map(|s| s.path.as_str()).collect();
        assert!(
            paths.contains(&"Puppy.md") && paths.contains(&"Garden.md"),
            "{sim:?}"
        );
        assert!(!paths.contains(&"Tax.md"), "below threshold");
        assert!(!paths.contains(&"Dogs.md"), "never itself");
        assert!(idx.similar_notes("Unknown.md", 5, 0.0).is_empty());
        assert_eq!(idx.similar_notes("Dogs.md", 1, 0.0).len(), 1);
    }

    #[test]
    fn catalog_entry_is_valid() {
        let m = model();
        assert!(m.file.ends_with(".gguf") && m.repo.contains('/'));
        assert_eq!(m.sha256.len(), 64);
        assert!(m.url().starts_with("https://huggingface.co/"));
    }
}
