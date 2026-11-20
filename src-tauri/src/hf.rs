//! Bring your own GGUF from Hugging Face (#74).
//!
//! Paste a repo (`owner/name` or URL) → list its `.gguf` files with size,
//! sha256 and quant (split models grouped) → download every part through the
//! verified downloader (#71) → the model is registered so Assist can use it
//! like a catalog model. An optional token (gated repos) is kept in the macOS
//! Keychain, or an owner-only file elsewhere.

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::Duration;

const HF: &str = "https://huggingface.co";

/// `owner/name` from a repo id or a huggingface.co URL (repo, blob or resolve).
pub fn parse_repo(input: &str) -> Option<String> {
    let s = input.trim().trim_end_matches('/');
    let s = s
        .strip_prefix("https://huggingface.co/")
        .or_else(|| s.strip_prefix("http://huggingface.co/"))
        .or_else(|| s.strip_prefix("huggingface.co/"))
        .unwrap_or(s);
    let mut parts = s.split('/');
    let owner = parts.next()?.trim();
    let name = parts.next()?.trim();
    let valid = |p: &str| {
        !p.is_empty()
            && p.chars()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
            && !p.starts_with('.')
    };
    (valid(owner) && valid(name)).then(|| format!("{owner}/{name}"))
}

/// Quant tag from a GGUF file name (`…-Q4_K_M.gguf` → `Q4_K_M`).
pub fn quant_of(file: &str) -> String {
    let base = file
        .rsplit('/')
        .next()
        .unwrap_or(file)
        .trim_end_matches(".gguf");
    let base = strip_shard(base).0;
    base.rsplit(['-', '.'])
        .find(|seg| {
            let u = seg.to_ascii_uppercase();
            u.starts_with('Q')
                || u.starts_with("IQ")
                || u.starts_with("BF16")
                || u.starts_with("F16")
                || u.starts_with("F32")
                || u.starts_with("MXFP")
        })
        .unwrap_or("")
        .to_string()
}

/// `name-00001-of-00003` → (`name`, Some((1, 3))).
fn strip_shard(base: &str) -> (&str, Option<(u32, u32)>) {
    let parts: Vec<&str> = base.rsplitn(4, '-').collect();
    if parts.len() == 4 && parts[1] == "of" {
        if let (Ok(i), Ok(n)) = (parts[2].parse::<u32>(), parts[0].parse::<u32>()) {
            return (parts[3], Some((i, n)));
        }
    }
    (base, None)
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct HfPart {
    pub path: String,
    pub size: u64,
    pub sha256: Option<String>,
}

/// One downloadable model: a single file, or all parts of a split model.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct HfModelFile {
    /// Local file name Assist loads (first part for split models).
    pub id: String,
    pub repo: String,
    pub quant: String,
    pub size_bytes: u64,
    pub parts: Vec<HfPart>,
    /// Rough RAM needed (file ÷ 0.75 × 1.1, rounded up), for the fit badge.
    pub min_ram_gb: u32,
}

#[derive(Deserialize)]
struct Sibling {
    rfilename: String,
    size: Option<u64>,
    lfs: Option<Lfs>,
}
#[derive(Deserialize)]
struct Lfs {
    sha256: Option<String>,
}
#[derive(Deserialize)]
struct RepoInfo {
    siblings: Vec<Sibling>,
}

pub fn estimate_min_ram_gb(size: u64) -> u32 {
    let gb = size as f64 * 1.1 / 0.75 / (1u64 << 30) as f64;
    (gb.ceil() as u32).max(4)
}

/// Group a repo's `.gguf` files into models (split parts together).
pub fn group_ggufs(repo: &str, files: Vec<HfPart>) -> Vec<HfModelFile> {
    let mut groups: BTreeMap<String, Vec<(u32, HfPart)>> = BTreeMap::new();
    for f in files.into_iter().filter(|f| f.path.ends_with(".gguf")) {
        let base = f.path.trim_end_matches(".gguf");
        let (stem, shard) = strip_shard(base);
        let idx = shard.map(|s| s.0).unwrap_or(1);
        groups.entry(stem.to_string()).or_default().push((idx, f));
    }
    let mut out: Vec<HfModelFile> = groups
        .into_values()
        .map(|mut parts| {
            parts.sort_by_key(|(i, _)| *i);
            let parts: Vec<HfPart> = parts.into_iter().map(|(_, p)| p).collect();
            let size: u64 = parts.iter().map(|p| p.size).sum();
            let first = parts[0].path.clone();
            HfModelFile {
                id: first.rsplit('/').next().unwrap_or(&first).to_string(),
                repo: repo.to_string(),
                quant: quant_of(&first),
                size_bytes: size,
                min_ram_gb: estimate_min_ram_gb(size),
                parts,
            }
        })
        .collect();
    out.sort_by_key(|m| m.size_bytes);
    out
}

fn client() -> Result<reqwest::blocking::Client, String> {
    reqwest::blocking::Client::builder()
        .connect_timeout(Duration::from_secs(15))
        .timeout(Duration::from_secs(60))
        .user_agent("ForgetMeNote-Models/1")
        .build()
        .map_err(|e| e.to_string())
}

/// List GGUF models in `repo` (`base` is the Hub URL; overridable for tests).
pub fn list_ggufs_at(
    base: &str,
    repo: &str,
    token: Option<&str>,
) -> Result<Vec<HfModelFile>, String> {
    let mut req = client()?.get(format!("{base}/api/models/{repo}?blobs=true"));
    if let Some(t) = token {
        req = req.bearer_auth(t);
    }
    let resp = req
        .send()
        .map_err(|e| format!("Hugging Face unreachable: {e}"))?;
    match resp.status().as_u16() {
        200 => {}
        401 | 403 => return Err("This repository is gated or private — add a Hugging Face token and accept its terms on huggingface.co".into()),
        404 => return Err(format!("Repository not found: {repo}")),
        s => return Err(format!("Hugging Face error: HTTP {s}")),
    }
    let info: RepoInfo = resp
        .json()
        .map_err(|e| format!("Unexpected Hugging Face response: {e}"))?;
    let files = info
        .siblings
        .into_iter()
        .map(|s| HfPart {
            path: s.rfilename,
            size: s.size.unwrap_or(0),
            sha256: s.lfs.and_then(|l| l.sha256),
        })
        .collect();
    let models = group_ggufs(repo, files);
    if models.is_empty() {
        return Err(format!(
            "No .gguf files in {repo} — pick a repository that publishes GGUF quantizations"
        ));
    }
    Ok(models)
}

// ---------------------------------------------------------------- registry

/// Models added from Hugging Face, so they can be selected and verified.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CustomModel {
    pub id: String,
    pub repo: String,
    pub quant: String,
    pub size_bytes: u64,
    /// Size of the file Assist loads (first part).
    pub first_part_bytes: u64,
    pub parts: Vec<String>,
}

fn registry_path(dir: &Path) -> PathBuf {
    dir.join("custom-models.json")
}

pub fn registry(dir: &Path) -> Vec<CustomModel> {
    crate::atomic::read_json_or_recover::<Vec<CustomModel>>(&registry_path(dir)).unwrap_or_default()
}

fn save_registry(dir: &Path, models: &[CustomModel]) -> Result<(), String> {
    let raw = serde_json::to_string_pretty(models).map_err(|e| e.to_string())?;
    crate::atomic::write_atomic(registry_path(dir), raw).map_err(|e| e.to_string())
}

pub fn register(dir: &Path, m: CustomModel) -> Result<(), String> {
    let mut all = registry(dir);
    all.retain(|x| x.id != m.id);
    all.push(m);
    save_registry(dir, &all)
}

/// Delete a model's files (all parts) and its registry entry.
pub fn delete_model(dir: &Path, id: &str) -> Result<(), String> {
    let name = Path::new(id)
        .file_name()
        .and_then(|n| n.to_str())
        .filter(|n| n.ends_with(".gguf"))
        .ok_or_else(|| "Not a model file".to_string())?;
    let mut all = registry(dir);
    let parts: Vec<String> = all
        .iter()
        .find(|m| m.id == name)
        .map(|m| m.parts.clone())
        .unwrap_or_else(|| vec![name.to_string()]);
    for p in parts {
        let file = dir.join(Path::new(&p).file_name().unwrap_or_default());
        if file.exists() {
            std::fs::remove_file(&file).map_err(|e| e.to_string())?;
        }
        let _ = std::fs::remove_file(crate::download::partial_path(&file));
    }
    all.retain(|m| m.id != name);
    save_registry(dir, &all)
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledModel {
    pub id: String,
    pub bytes_on_disk: u64,
    pub source: String,
}

/// GGUF models present on disk (first parts only), with total size.
pub fn installed(dir: &Path) -> Vec<InstalledModel> {
    let reg = registry(dir);
    let mut out = Vec::new();
    let Ok(entries) = std::fs::read_dir(dir) else {
        return out;
    };
    for e in entries.flatten() {
        let name = e.file_name().to_string_lossy().into_owned();
        if !name.ends_with(".gguf") {
            continue;
        }
        let (_, shard) = strip_shard(name.trim_end_matches(".gguf"));
        if shard.is_some_and(|(i, _)| i != 1) {
            continue; // later parts are counted with their first part
        }
        let custom = reg.iter().find(|m| m.id == name);
        let bytes = match custom {
            Some(m) => m
                .parts
                .iter()
                .filter_map(|p| std::fs::metadata(dir.join(p)).ok())
                .map(|md| md.len())
                .sum(),
            None => e.metadata().map(|m| m.len()).unwrap_or(0),
        };
        out.push(InstalledModel {
            id: name,
            bytes_on_disk: bytes,
            source: if custom.is_some() {
                "huggingface".into()
            } else {
                "catalog".into()
            },
        });
    }
    out.sort_by(|a, b| a.id.cmp(&b.id));
    out
}

// ---------------------------------------------------------------- token

const KEYCHAIN_SERVICE: &str = "forget-me-note.huggingface";

fn token_file() -> Result<PathBuf, String> {
    Ok(crate::github::app_data_dir()?.join("hf-token"))
}

pub fn get_token() -> Option<String> {
    if cfg!(target_os = "macos") {
        let out = Command::new("security")
            .args(["find-generic-password", "-s", KEYCHAIN_SERVICE, "-w"])
            .output()
            .ok()?;
        let t = String::from_utf8_lossy(&out.stdout).trim().to_string();
        return (out.status.success() && !t.is_empty()).then_some(t);
    }
    std::fs::read_to_string(token_file().ok()?)
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

pub fn set_token(token: Option<&str>) -> Result<(), String> {
    let token = token.map(str::trim).filter(|t| !t.is_empty());
    if cfg!(target_os = "macos") {
        let _ = Command::new("security")
            .args(["delete-generic-password", "-s", KEYCHAIN_SERVICE])
            .output();
        if let Some(t) = token {
            let ok = Command::new("security")
                .args([
                    "add-generic-password",
                    "-s",
                    KEYCHAIN_SERVICE,
                    "-a",
                    "huggingface",
                    "-w",
                    t,
                ])
                .status()
                .map(|s| s.success())
                .unwrap_or(false);
            if !ok {
                return Err("Could not save the token to the Keychain".into());
            }
        }
        return Ok(());
    }
    let path = token_file()?;
    match token {
        Some(t) => crate::atomic::write_atomic_private(&path, t).map_err(|e| e.to_string()),
        None => {
            let _ = std::fs::remove_file(path);
            Ok(())
        }
    }
}

// ---------------------------------------------------------------- commands

fn llm_dir() -> Result<PathBuf, String> {
    let dir = crate::github::app_data_dir()?.join("models").join("llm");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HfListing {
    pub repo: String,
    pub models: Vec<HfModelFile>,
    pub ram_gb: Option<u32>,
}

#[tauri::command(async)]
pub fn hf_list_ggufs(input: String) -> Result<HfListing, String> {
    let repo = parse_repo(&input)
        .ok_or_else(|| "Enter a Hugging Face repository like owner/name".to_string())?;
    let models = list_ggufs_at(HF, &repo, get_token().as_deref())?;
    Ok(HfListing {
        repo,
        models,
        ram_gb: crate::model_catalog::hardware().ram_gb,
    })
}

/// Download every part of `model`, register it and make it Assist's model.
/// Downloads run off the async runtime (#209).
#[tauri::command]
pub async fn hf_download_gguf(app: tauri::AppHandle, model: HfModelFile) -> Result<String, String> {
    crate::download::off_runtime(move || hf_download_gguf_blocking(app, model)).await
}

fn hf_download_gguf_blocking(app: tauri::AppHandle, model: HfModelFile) -> Result<String, String> {
    use tauri::Emitter;
    if parse_repo(&model.repo).as_deref() != Some(model.repo.as_str()) {
        return Err("Invalid repository".into());
    }
    let dir = llm_dir()?;
    let token = get_token();
    let cancel = crate::download::register("assist-model");
    let total: u64 = model.parts.iter().map(|p| p.size).sum();
    let mut done_before = 0u64;
    let result = (|| {
        for part in &model.parts {
            if part.path.contains("..") || !part.path.ends_with(".gguf") {
                return Err("Invalid file name".to_string());
            }
            let name = Path::new(&part.path)
                .file_name()
                .and_then(|n| n.to_str())
                .ok_or("Invalid file name")?;
            let url = format!("{HF}/{}/resolve/main/{}", model.repo, part.path);
            let spec = crate::download::DownloadSpec {
                url,
                dest: dir.join(name),
                sha256: part.sha256.clone(),
                size: Some(part.size).filter(|s| *s > 0),
                bearer: token.clone(),
            };
            crate::download::download(&spec, &cancel, |p| {
                let pct = ((done_before + p.done) * 100)
                    .checked_div(total)
                    .unwrap_or(0);
                let _ = app.emit(
                    "assist-model-progress",
                    format!("Downloading {}… {pct}%", model.id),
                );
            })?;
            done_before += part.size;
        }
        Ok(())
    })();
    crate::download::unregister("assist-model");
    result?;
    register(
        &dir,
        CustomModel {
            id: model.id.clone(),
            repo: model.repo.clone(),
            quant: model.quant.clone(),
            size_bytes: model.size_bytes,
            first_part_bytes: model.parts.first().map(|p| p.size).unwrap_or(0),
            parts: model
                .parts
                .iter()
                .filter_map(|p| {
                    Path::new(&p.path)
                        .file_name()
                        .and_then(|n| n.to_str())
                        .map(String::from)
                })
                .collect(),
        },
    )?;
    Ok(model.id)
}

#[tauri::command]
pub fn assist_installed_models() -> Result<Vec<InstalledModel>, String> {
    Ok(installed(&llm_dir()?))
}

#[tauri::command]
pub fn assist_delete_model(id: String) -> Result<(), String> {
    crate::llama_server::shutdown(); // never delete a model the server has open
    delete_model(&llm_dir()?, &id)
}

#[tauri::command]
pub fn hf_token_status() -> bool {
    get_token().is_some()
}

#[tauri::command]
pub fn hf_set_token(token: Option<String>) -> Result<(), String> {
    set_token(token.as_deref())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{BufRead, BufReader, Write};
    use std::net::TcpListener;

    /// Live API (opt-in): cargo test -- --ignored live_hf
    #[test]
    #[ignore]
    fn live_hf_lists_a_real_repo() {
        let ms = list_ggufs_at(HF, "unsloth/Qwen3.6-35B-A3B-GGUF", None).unwrap();
        let q4 = ms
            .iter()
            .find(|m| m.id == "Qwen3.6-35B-A3B-UD-Q4_K_M.gguf")
            .expect("Q4_K_M listed");
        assert_eq!(q4.parts.len(), 1);
        assert_eq!(q4.parts[0].sha256.as_deref().map(str::len), Some(64));
        let split = ms
            .iter()
            .find(|m| m.parts.len() > 1)
            .expect("a split quant");
        assert!(split.id.contains("-00001-of-"), "{}", split.id);
        eprintln!(
            "{} models; split example: {} ({} parts)",
            ms.len(),
            split.id,
            split.parts.len()
        );
    }

    #[test]
    fn parses_repo_inputs() {
        assert_eq!(
            parse_repo("unsloth/Qwen3.5-9B-GGUF").as_deref(),
            Some("unsloth/Qwen3.5-9B-GGUF")
        );
        assert_eq!(
            parse_repo("https://huggingface.co/unsloth/Qwen3.5-9B-GGUF/").as_deref(),
            Some("unsloth/Qwen3.5-9B-GGUF")
        );
        assert_eq!(
            parse_repo(
                "https://huggingface.co/unsloth/Qwen3.5-9B-GGUF/blob/main/Qwen3.5-9B-Q4_K_M.gguf"
            )
            .as_deref(),
            Some("unsloth/Qwen3.5-9B-GGUF")
        );
        assert_eq!(parse_repo("huggingface.co/a/b").as_deref(), Some("a/b"));
        assert!(parse_repo("justone").is_none());
        assert!(parse_repo("../etc/passwd").is_none());
        assert!(parse_repo("a b/c").is_none());
    }

    #[test]
    fn reads_quant_tags() {
        assert_eq!(quant_of("Qwen3.5-9B-Q4_K_M.gguf"), "Q4_K_M");
        assert_eq!(
            quant_of("gemma-4-26B-A4B-it-qat-UD-Q4_K_XL.gguf"),
            "Q4_K_XL"
        );
        assert_eq!(
            quant_of("BF16/Qwen3.6-35B-A3B-BF16-00001-of-00002.gguf"),
            "BF16"
        );
        assert_eq!(quant_of("model.IQ4_XS.gguf"), "IQ4_XS");
    }

    fn part(p: &str, size: u64) -> HfPart {
        HfPart {
            path: p.into(),
            size,
            sha256: Some("a".repeat(64)),
        }
    }

    #[test]
    fn groups_split_models_and_ignores_non_gguf() {
        let files = vec![
            part("BF16/M-BF16-00002-of-00002.gguf", 2_000),
            part("BF16/M-BF16-00001-of-00002.gguf", 3_000),
            part("M-Q4_K_M.gguf", 1_000),
            part("README.md", 10),
        ];
        let ms = group_ggufs("o/r", files);
        assert_eq!(ms.len(), 2);
        assert_eq!(ms[0].id, "M-Q4_K_M.gguf");
        let split = &ms[1];
        assert_eq!(
            split.id, "M-BF16-00001-of-00002.gguf",
            "loads from the first part"
        );
        assert_eq!(split.parts.len(), 2);
        assert_eq!(split.parts[0].path, "BF16/M-BF16-00001-of-00002.gguf");
        assert_eq!(split.size_bytes, 5_000);
        assert_eq!(split.quant, "BF16");
    }

    #[test]
    fn registry_and_installed_and_delete() {
        let dir = std::env::temp_dir().join(format!("fmn-hf-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("Cat-Q4_K_M.gguf"), vec![0u8; 100]).unwrap();
        std::fs::write(dir.join("Big-00001-of-00002.gguf"), vec![0u8; 300]).unwrap();
        std::fs::write(dir.join("Big-00002-of-00002.gguf"), vec![0u8; 200]).unwrap();
        register(
            &dir,
            CustomModel {
                id: "Big-00001-of-00002.gguf".into(),
                repo: "o/r".into(),
                quant: "Q8_0".into(),
                size_bytes: 500,
                first_part_bytes: 300,
                parts: vec![
                    "Big-00001-of-00002.gguf".into(),
                    "Big-00002-of-00002.gguf".into(),
                ],
            },
        )
        .unwrap();
        let inst = installed(&dir);
        assert_eq!(inst.len(), 2, "{inst:?}");
        let big = inst.iter().find(|m| m.id.starts_with("Big")).unwrap();
        assert_eq!(
            (big.bytes_on_disk, big.source.as_str()),
            (500, "huggingface")
        );
        delete_model(&dir, "Big-00001-of-00002.gguf").unwrap();
        assert!(
            !dir.join("Big-00002-of-00002.gguf").exists(),
            "all parts removed"
        );
        assert!(registry(&dir).is_empty());
        assert!(delete_model(&dir, "../x.txt").is_err());
    }

    #[test]
    fn lists_from_the_api() {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let base = format!("http://{}", l.local_addr().unwrap());
        std::thread::spawn(move || {
            for s in l.incoming().take(2).flatten() {
                let mut s = s;
                let mut r = BufReader::new(s.try_clone().unwrap());
                let mut first = String::new();
                r.read_line(&mut first).unwrap();
                loop {
                    let mut line = String::new();
                    r.read_line(&mut line).unwrap();
                    if line == "\r\n" {
                        break;
                    }
                }
                let (status, body) = if first.contains("/api/models/o/gated") {
                    ("401 Unauthorized", "{}".to_string())
                } else {
                    ("200 OK", r#"{"siblings":[{"rfilename":"M-Q4_K_M.gguf","size":1000,"lfs":{"sha256":"abc"}},{"rfilename":"config.json","size":10}]}"#.to_string())
                };
                let _ = write!(
                    s,
                    "HTTP/1.1 {status}\r\nContent-Length: {}\r\n\r\n{body}",
                    body.len()
                );
            }
        });
        let ms = list_ggufs_at(&base, "o/r", None).unwrap();
        assert_eq!(ms.len(), 1);
        assert_eq!(ms[0].parts[0].sha256.as_deref(), Some("abc"));
        let err = list_ggufs_at(&base, "o/gated", None).unwrap_err();
        assert!(err.contains("gated"), "{err}");
    }
}
