//! Remote media via AWS CLI (`aws s3 cp`). Credentials come from the environment / shared config.

use crate::vault::{self, VaultError, MEDIA_DIR};
use serde::Serialize;
use std::collections::HashMap;
use std::path::Path;
use std::process::Command;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaRemoteStatus {
    pub configured: bool,
    pub bucket: Option<String>,
    pub prefix: String,
    pub region: Option<String>,
    pub url_base: Option<String>,
    pub aws_cli_present: bool,
}

fn aws_cli_present() -> bool {
    let mut cmd = Command::new("aws");
    cmd.arg("--version");
    crate::proc::output_with_timeout(&mut cmd, None, std::time::Duration::from_secs(20))
        .map(|o| o.status.success())
        .unwrap_or(false)
}

fn normalize_prefix(raw: Option<&str>) -> String {
    let mut p = raw.unwrap_or("media/").trim().replace('\\', "/");
    while p.starts_with('/') {
        p = p[1..].to_string();
    }
    if p.is_empty() {
        return format!("{MEDIA_DIR}/");
    }
    if !p.ends_with('/') {
        p.push('/');
    }
    p
}

fn public_url(url_base: Option<&str>, bucket: &str, region: Option<&str>, key: &str) -> String {
    if let Some(base) = url_base.map(str::trim).filter(|s| !s.is_empty()) {
        let base = base.trim_end_matches('/');
        return format!("{base}/{}", key.trim_start_matches('/'));
    }
    let region = region.unwrap_or("us-east-1");
    format!(
        "https://{bucket}.s3.{region}.amazonaws.com/{}",
        key.trim_start_matches('/')
    )
}

pub fn media_remote_status(vault: &Path) -> Result<MediaRemoteStatus, VaultError> {
    let settings = vault::read_settings(vault).unwrap_or_default();
    let bucket = settings
        .media_s3_bucket
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string());
    Ok(MediaRemoteStatus {
        configured: bucket.is_some(),
        bucket: bucket.clone(),
        prefix: normalize_prefix(settings.media_s3_prefix.as_deref()),
        region: settings
            .media_s3_region
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string()),
        url_base: settings
            .media_url_base
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string()),
        aws_cli_present: aws_cli_present(),
    })
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaUploadResult {
    pub path: String,
    pub remote_url: String,
    pub s3_uri: String,
}

pub fn upload_media_to_s3(vault: &Path, relative: &str) -> Result<MediaUploadResult, VaultError> {
    let cleaned = relative
        .replace('\\', "/")
        .trim_start_matches('/')
        .to_string();
    if cleaned.is_empty() || cleaned.contains("..") || !cleaned.starts_with("media/") {
        return Err(VaultError::Message(
            "Can only upload files under media/".into(),
        ));
    }
    let src = vault::resolve_vault_file(vault, &cleaned)?;
    if !src.is_file() {
        return Err(VaultError::Message(format!("Media not found: {cleaned}")));
    }

    let mut settings = vault::read_settings(vault)?;
    let bucket = settings
        .media_s3_bucket
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| VaultError::Message("S3 bucket not configured".into()))?
        .to_string();
    let prefix = normalize_prefix(settings.media_s3_prefix.as_deref());
    let region = settings
        .media_s3_region
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string());
    let url_base = settings
        .media_url_base
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string());

    let key_suffix = cleaned.strip_prefix("media/").unwrap_or(cleaned.as_str());
    let key = format!("{prefix}{key_suffix}");
    let s3_uri = format!("s3://{bucket}/{key}");

    let mut cmd = Command::new("aws");
    cmd.args(["s3", "cp", &src.to_string_lossy(), &s3_uri]);
    if let Some(ref r) = region {
        cmd.args(["--region", r]);
    }
    // Large media on slow links can take a while; never hang forever (#44).
    let output =
        crate::proc::output_with_timeout(&mut cmd, None, std::time::Duration::from_secs(30 * 60))
            .map_err(|e| VaultError::Message(format!("Failed to run aws CLI: {e}")))?;
    if !output.status.success() {
        return Err(VaultError::Message(format!(
            "aws s3 cp failed: {}",
            output.stderr.trim()
        )));
    }

    let remote_url = public_url(url_base.as_deref(), &bucket, region.as_deref(), &key);
    let mut map = settings.media_remote_urls.take().unwrap_or_default();
    map.insert(cleaned.clone(), remote_url.clone());
    settings.media_remote_urls = Some(map);
    vault::write_settings(vault, &settings)?;

    Ok(MediaUploadResult {
        path: cleaned,
        remote_url,
        s3_uri,
    })
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaEntryWithRemote {
    pub path: String,
    pub name: String,
    pub size_bytes: u64,
    pub modified_ms: Option<u64>,
    pub remote_url: Option<String>,
}

pub fn list_media_with_remote(vault: &Path) -> Result<Vec<MediaEntryWithRemote>, VaultError> {
    let items = vault::list_media(vault)?;
    let map: HashMap<String, String> = vault::read_settings(vault)
        .ok()
        .and_then(|s| s.media_remote_urls)
        .unwrap_or_default();
    Ok(items
        .into_iter()
        .map(|m| MediaEntryWithRemote {
            path: m.path.clone(),
            name: m.name,
            size_bytes: m.size_bytes,
            modified_ms: m.modified_ms,
            remote_url: map.get(&m.path).cloned(),
        })
        .collect())
}
