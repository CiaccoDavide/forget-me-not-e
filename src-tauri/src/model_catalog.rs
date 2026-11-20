//! Tiered GGUF model catalog + hardware detection for Assist (#73).
//!
//! The catalog is data (`src-tauri/catalog/llama-models.json`, compiled in):
//! exact file, size, Hugging Face LFS sha256, license and the RAM it needs.
//! Updating models is an edit to that file, not to code.

use serde::{Deserialize, Serialize};

const CATALOG_JSON: &str = include_str!("../catalog/llama-models.json");

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogModel {
    pub id: String,
    pub repo: String,
    pub file: String,
    pub quant: String,
    pub size_bytes: u64,
    pub sha256: String,
    pub min_ram_gb: u32,
    pub license: String,
    pub label: String,
    pub note: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Recommendation {
    min_ram_gb: u32,
    id: String,
}

#[derive(Debug, Deserialize)]
struct CatalogFile {
    models: Vec<CatalogModel>,
    recommended: Vec<Recommendation>,
}

fn catalog() -> CatalogFile {
    serde_json::from_str(CATALOG_JSON).expect("catalog/llama-models.json is valid")
}

pub fn models() -> Vec<CatalogModel> {
    catalog().models
}

#[cfg(test)]
pub fn find(id: &str) -> Option<CatalogModel> {
    models()
        .into_iter()
        .find(|m| m.id.eq_ignore_ascii_case(id.trim()))
}

impl CatalogModel {
    pub fn url(&self) -> String {
        format!(
            "https://huggingface.co/{}/resolve/main/{}",
            self.repo, self.file
        )
    }
}

/// Total physical memory in bytes, if the platform tells us.
pub fn system_ram_bytes() -> Option<u64> {
    #[cfg(target_os = "macos")]
    {
        let mut value: u64 = 0;
        let mut len = std::mem::size_of::<u64>();
        let name = c"hw.memsize";
        // SAFETY: valid NUL-terminated name and an out-pointer of the right size.
        let rc = unsafe {
            libc::sysctlbyname(
                name.as_ptr(),
                (&mut value as *mut u64).cast(),
                &mut len,
                std::ptr::null_mut(),
                0,
            )
        };
        (rc == 0 && value > 0).then_some(value)
    }
    // Android is its own target_os, with the same /proc/meminfo (#186).
    #[cfg(any(target_os = "linux", target_os = "android"))]
    {
        let info = std::fs::read_to_string("/proc/meminfo").ok()?;
        let kb: u64 = info
            .lines()
            .find(|l| l.starts_with("MemTotal:"))?
            .split_whitespace()
            .nth(1)?
            .parse()
            .ok()?;
        Some(kb * 1024)
    }
    #[cfg(not(any(target_os = "macos", target_os = "linux", target_os = "android")))]
    {
        None
    }
}

pub fn ram_gb(bytes: u64) -> u32 {
    // Round to the marketed size (32 GB machines report ~34.4e9 bytes).
    ((bytes as f64) / (1u64 << 30) as f64).round() as u32
}

/// Phones reserve memory for the GPU / modem, so MemTotal sits well below
/// the marketed size (a 6 GB phone reports ~5.4 GiB): round up to the next
/// common phone size (#186).
pub fn phone_ram_gb(bytes: u64) -> u32 {
    const SIZES: [u32; 9] = [2, 3, 4, 6, 8, 12, 16, 18, 24];
    let gib = bytes as f64 / (1u64 << 30) as f64;
    SIZES
        .iter()
        .copied()
        .find(|&s| gib <= s as f64)
        .unwrap_or_else(|| gib.round() as u32)
}

/// Model to suggest for a machine with `ram_gb` of memory.
pub fn recommended_for(ram_gb: u32) -> String {
    let mut recs = catalog().recommended;
    recs.sort_by_key(|r| std::cmp::Reverse(r.min_ram_gb));
    recs.into_iter()
        .find(|r| ram_gb >= r.min_ram_gb)
        .map(|r| r.id)
        .unwrap_or_else(|| crate::assist::DEFAULT_LLAMA_MODEL.to_string())
}

/// Whether `m` is expected to run comfortably with `ram_gb` of memory.
pub fn fits(m: &CatalogModel, ram_gb: u32) -> bool {
    ram_gb >= m.min_ram_gb
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Hardware {
    pub ram_bytes: Option<u64>,
    pub ram_gb: Option<u32>,
    pub apple_silicon: bool,
    pub recommended_model: String,
}

pub fn hardware() -> Hardware {
    let ram = system_ram_bytes();
    let gb = ram.map(if cfg!(target_os = "android") {
        phone_ram_gb
    } else {
        ram_gb
    });
    Hardware {
        ram_bytes: ram,
        ram_gb: gb,
        apple_silicon: cfg!(all(target_os = "macos", target_arch = "aarch64")),
        // Phones default to the smallest model (ADR-0013 phone tier, #148).
        // Unknown RAM: suggest a model that runs almost anywhere.
        recommended_model: if cfg!(target_os = "android") {
            crate::assist::DEFAULT_LLAMA_MODEL.to_string()
        } else {
            recommended_for(gb.unwrap_or(8))
        },
    }
}

/// UI: this machine's RAM and the suggested model.
#[tauri::command]
pub fn assist_hardware() -> Hardware {
    hardware()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;

    #[test]
    fn phone_ram_rounds_up_to_the_marketed_size() {
        let gib = |g: f64| (g * (1u64 << 30) as f64) as u64;
        assert_eq!(phone_ram_gb(gib(3.6)), 4, "4 GB phone reports ~3.6 GiB");
        assert_eq!(phone_ram_gb(gib(5.4)), 6, "6 GB phone");
        assert_eq!(phone_ram_gb(gib(7.3)), 8, "8 GB phone (Pixel 7)");
        assert_eq!(phone_ram_gb(gib(11.2)), 12);
        assert_eq!(phone_ram_gb(gib(1.8)), 2);
        assert_eq!(phone_ram_gb(gib(40.0)), 40, "beyond the table: rounded GiB");
    }

    #[test]
    fn catalog_is_complete_and_consistent() {
        let ms = models();
        assert!(ms.len() >= 8);
        let mut ids = HashSet::new();
        for m in &ms {
            assert!(ids.insert(m.id.to_lowercase()), "duplicate {}", m.id);
            assert!(
                m.file.ends_with(".gguf") && m.repo.contains('/'),
                "{}",
                m.id
            );
            assert_eq!(m.sha256.len(), 64, "{} sha256", m.id);
            assert!(m.sha256.chars().all(|c| c.is_ascii_hexdigit()));
            assert!(m.size_bytes > 100_000_000, "{} size", m.id);
            // ~75% of RAM is usable by the GPU on macOS; weights + an 8k
            // context should fit in it (≈1.1× the file for these models).
            let budget = u64::from(m.min_ram_gb) * (1u64 << 30) * 3 / 4;
            assert!(
                budget as f64 >= m.size_bytes as f64 * 1.1,
                "{} minRamGb too low",
                m.id
            );
            assert!(!m.license.is_empty() && !m.label.is_empty());
            assert!(m.url().starts_with("https://huggingface.co/"));
        }
        assert!(
            find(crate::assist::DEFAULT_LLAMA_MODEL).is_some(),
            "default is in the catalog"
        );
    }

    #[test]
    fn recommendations_exist_and_fit() {
        for gb in [4, 8, 12, 16, 24, 32, 64, 128] {
            let id = recommended_for(gb);
            let m = find(&id).unwrap_or_else(|| panic!("{gb} GB → {id} not in catalog"));
            assert!(fits(&m, gb), "{gb} GB → {id} needs {} GB", m.min_ram_gb);
        }
        assert_eq!(
            recommended_for(32),
            "Qwen3.6-35B-A3B-UD-Q4_K_M.gguf",
            "M2 32 GB default"
        );
        assert_eq!(recommended_for(8), "Qwen3.5-4B-Q4_K_M.gguf");
        assert_eq!(recommended_for(4), crate::assist::DEFAULT_LLAMA_MODEL);
    }

    #[test]
    fn ram_rounds_to_marketed_size() {
        assert_eq!(ram_gb(34_359_738_368), 32);
        assert_eq!(ram_gb(17_179_869_184), 16);
        assert_eq!(ram_gb(8 * (1 << 30) - 50_000_000), 8);
    }

    #[test]
    fn detects_this_machine() {
        let hw = hardware();
        if cfg!(any(target_os = "macos", target_os = "linux")) {
            assert!(hw.ram_gb.unwrap_or(0) >= 1, "{hw:?}");
        }
        assert!(find(&hw.recommended_model).is_some());
    }
}
