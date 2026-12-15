//! Auto Update Checker & In-App Installer Downloader locked strictly to `hodd1444/kova`.

use crate::error::{AppError, AppResult};
use crate::models::UpdateCheckResult;
use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::fs::File;
use std::io::Write;
use std::process::Command;
use std::time::Duration;
use tauri::{AppHandle, Emitter};

pub const CURRENT_VERSION: &str = env!("CARGO_PKG_VERSION");
pub const OFFICIAL_UPDATE_REPO: &str = "hodd1444/kova";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateDownloadProgress {
    pub downloaded_bytes: u64,
    pub total_bytes: Option<u64>,
    pub percent: u8,
    pub phase: String, // "downloading" | "launching" | "error"
}

#[derive(Debug, Deserialize)]
struct GithubRelease {
    tag_name: String,
    html_url: String,
    body: Option<String>,
    #[serde(default)]
    draft: bool,
    #[serde(default)]
    assets: Vec<GithubAsset>,
}

#[derive(Debug, Deserialize)]
struct GithubAsset {
    name: String,
    browser_download_url: String,
}

fn build_http_client(timeout_secs: u64) -> Result<reqwest::Client, reqwest::Error> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(timeout_secs))
        .user_agent(format!("Kova/{CURRENT_VERSION} (+https://github.com/{OFFICIAL_UPDATE_REPO})"))
        .build()
}

async fn fetch_latest_release(client: &reqwest::Client) -> Result<Option<GithubRelease>, String> {
    // 1. Try /releases/latest first
    let latest_url = format!("https://api.github.com/repos/{OFFICIAL_UPDATE_REPO}/releases/latest");
    let resp = client
        .get(&latest_url)
        .header("Accept", "application/vnd.github+json")
        .send()
        .await
        .map_err(|e| format!("offline:{e}"))?;

    if resp.status().is_success() {
        let rel = resp
            .json::<GithubRelease>()
            .await
            .map_err(|e| format!("Invalid release metadata: {e}"))?;
        return Ok(Some(rel));
    }

    // 2. Fallback to /releases list if /latest returned 404 (e.g. prerelease or fresh tag)
    if resp.status().as_u16() == 404 {
        let list_url =
            format!("https://api.github.com/repos/{OFFICIAL_UPDATE_REPO}/releases?per_page=5");
        if let Ok(list_resp) = client
            .get(&list_url)
            .header("Accept", "application/vnd.github+json")
            .send()
            .await
        {
            if list_resp.status().is_success() {
                if let Ok(releases) = list_resp.json::<Vec<GithubRelease>>().await {
                    let newest = releases.into_iter().find(|r| !r.draft);
                    return Ok(newest);
                }
            }
        }
        return Ok(None);
    }

    Err(format!("Release server returned HTTP {}", resp.status()))
}

/// Checks GitHub Releases for `hodd1444/kova` (always hardcoded; custom links are ignored).
pub async fn check_for_updates() -> UpdateCheckResult {
    let checked_at = Utc::now().timestamp();

    let client = match build_http_client(12) {
        Ok(c) => c,
        Err(e) => {
            return UpdateCheckResult {
                current_version: CURRENT_VERSION.to_string(),
                latest_version: None,
                update_available: false,
                release_notes: None,
                download_url: None,
                checked_at,
                status: "error".to_string(),
                message: format!("HTTP init failed: {e}"),
            };
        }
    };

    let rel = match fetch_latest_release(&client).await {
        Ok(Some(r)) => r,
        Ok(None) => {
            return UpdateCheckResult {
                current_version: CURRENT_VERSION.to_string(),
                latest_version: Some(CURRENT_VERSION.to_string()),
                update_available: false,
                release_notes: None,
                download_url: None,
                checked_at,
                status: "up_to_date".to_string(),
                message: format!("Running Kova v{CURRENT_VERSION} (no newer public release found)"),
            };
        }
        Err(err) if err.starts_with("offline:") => {
            return UpdateCheckResult {
                current_version: CURRENT_VERSION.to_string(),
                latest_version: None,
                update_available: false,
                release_notes: None,
                download_url: None,
                checked_at,
                status: "offline".to_string(),
                message: "Could not reach GitHub Releases (check your connection)".to_string(),
            };
        }
        Err(err) => {
            return UpdateCheckResult {
                current_version: CURRENT_VERSION.to_string(),
                latest_version: None,
                update_available: false,
                release_notes: None,
                download_url: None,
                checked_at,
                status: "error".to_string(),
                message: err,
            };
        }
    };

    let latest = rel.tag_name.trim().trim_start_matches(['v', 'V']).to_string();
    let update_available = is_newer_semver(&latest, CURRENT_VERSION);

    // Prefer the Windows NSIS -setup.exe installer asset, then any .exe, then .msi, then the release page
    let download_url = rel
        .assets
        .iter()
        .find(|a| a.name.to_lowercase().ends_with("-setup.exe"))
        .or_else(|| rel.assets.iter().find(|a| a.name.to_lowercase().ends_with(".exe")))
        .or_else(|| rel.assets.iter().find(|a| a.name.to_lowercase().ends_with(".msi")))
        .map(|a| a.browser_download_url.clone())
        .or(Some(rel.html_url));

    let notes = rel
        .body
        .map(|b| b.trim().chars().take(600).collect::<String>())
        .filter(|s| !s.is_empty());

    UpdateCheckResult {
        current_version: CURRENT_VERSION.to_string(),
        latest_version: Some(latest.clone()),
        update_available,
        release_notes: notes,
        download_url,
        checked_at,
        status: if update_available {
            "update_available".to_string()
        } else {
            "up_to_date".to_string()
        },
        message: if update_available {
            format!("Kova v{latest} is available!")
        } else {
            format!("Kova v{CURRENT_VERSION} is up to date")
        },
    }
}

fn is_allowed_installer_url(url: &str) -> bool {
    let lower = url.to_lowercase();
    (lower.starts_with("https://github.com/hodd1444/kova/releases/download/")
        || lower.starts_with("https://objects.githubusercontent.com/"))
        && (lower.ends_with(".exe") || lower.ends_with(".msi"))
}

/// Downloads the official `hodd1444/kova` installer in-app with live progress events,
/// launches the installer, and cleanly exits Kova so the upgrade can proceed without file locks.
pub async fn download_and_install_update(
    app: &AppHandle,
    download_url: &str,
    version: &str,
) -> AppResult<()> {
    if !is_allowed_installer_url(download_url) {
        return Err(AppError::InvalidInput(
            "Only official hodd1444/kova Windows installers (.exe/.msi) can be downloaded in-app."
                .into(),
        ));
    }

    let client = build_http_client(300)
        .map_err(|e| AppError::Internal(format!("HTTP client init failed: {e}")))?;

    let _ = app.emit(
        "kova:update-download-progress",
        UpdateDownloadProgress {
            downloaded_bytes: 0,
            total_bytes: None,
            percent: 0,
            phase: "downloading".to_string(),
        },
    );

    let mut resp = client
        .get(download_url)
        .send()
        .await
        .map_err(|e| AppError::Internal(format!("Download failed: {e}")))?;

    if !resp.status().is_success() {
        return Err(AppError::Internal(format!(
            "Installer download returned HTTP {}",
            resp.status()
        )));
    }

    let total_bytes = resp.content_length();
    let ext = if download_url.to_lowercase().ends_with(".msi") {
        "msi"
    } else {
        "exe"
    };
    let clean_ver: String = version
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_'))
        .collect();
    let file_name = format!(
        "Kova_{}_x64-setup.{ext}",
        if clean_ver.is_empty() { "update" } else { &clean_ver }
    );
    let dest_path = std::env::temp_dir().join(file_name);

    let mut file = File::create(&dest_path)
        .map_err(|e| AppError::Internal(format!("Could not create installer file: {e}")))?;

    let mut downloaded: u64 = 0;
    let mut last_pct: u8 = 0;

    while let Some(chunk) = resp
        .chunk()
        .await
        .map_err(|e| AppError::Internal(format!("Download interrupted: {e}")))?
    {
        file.write_all(&chunk)
            .map_err(|e| AppError::Internal(format!("Failed writing installer: {e}")))?;
        downloaded += chunk.len() as u64;
        let pct = total_bytes
            .filter(|&t| t > 0)
            .map(|t| ((downloaded.saturating_mul(100)) / t).min(99) as u8)
            .unwrap_or(0);
        if pct != last_pct || downloaded == chunk.len() as u64 {
            last_pct = pct;
            let _ = app.emit(
                "kova:update-download-progress",
                UpdateDownloadProgress {
                    downloaded_bytes: downloaded,
                    total_bytes,
                    percent: pct,
                    phase: "downloading".to_string(),
                },
            );
        }
    }

    file.flush()
        .map_err(|e| AppError::Internal(format!("Failed to finalize installer: {e}")))?;
    drop(file);

    let _ = app.emit(
        "kova:update-download-progress",
        UpdateDownloadProgress {
            downloaded_bytes: downloaded,
            total_bytes: Some(downloaded),
            percent: 100,
            phase: "launching".to_string(),
        },
    );

    #[cfg(windows)]
    {
        if ext == "msi" {
            Command::new("msiexec")
                .args(["/i", &dest_path.to_string_lossy()])
                .spawn()
                .map_err(|e| AppError::Internal(format!("Failed to launch MSI installer: {e}")))?;
        } else {
            Command::new(&dest_path)
                .spawn()
                .map_err(|e| AppError::Internal(format!("Failed to launch installer: {e}")))?;
        }
    }

    // Give the UI a brief moment to show "Launching installer..." then exit Kova cleanly
    let app_handle = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_millis(400)).await;
        app_handle.exit(0);
    });

    Ok(())
}

pub fn parse_semver(v: &str) -> (u64, u64, u64) {
    let clean = v
        .trim()
        .trim_start_matches(['v', 'V'])
        .split(['-', '+'])
        .next()
        .unwrap_or("0.0.0");
    let mut parts = clean.split('.').map(|p| p.parse::<u64>().unwrap_or(0));
    (
        parts.next().unwrap_or(0),
        parts.next().unwrap_or(0),
        parts.next().unwrap_or(0),
    )
}

pub fn is_newer_semver(candidate: &str, current: &str) -> bool {
    let cand_core = parse_semver(candidate);
    let curr_core = parse_semver(current);
    if cand_core != curr_core {
        return cand_core > curr_core;
    }
    let cand_pre = candidate.contains('-');
    let curr_pre = current.contains('-');
    !cand_pre && curr_pre
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_semver_comparison() {
        assert!(is_newer_semver("1.0.1", "1.0.0"));
        assert!(is_newer_semver("v1.2.0", "1.1.9"));
        assert!(is_newer_semver("2.0.0", "1.9.9"));
        assert!(!is_newer_semver("1.0.0", "1.0.0"));
        assert!(!is_newer_semver("0.9.5", "1.0.0"));
    }

    #[test]
    fn test_allowed_installer_url() {
        assert!(is_allowed_installer_url(
            "https://github.com/hodd1444/kova/releases/download/v1.2.0/Kova_1.2.0_x64-setup.exe"
        ));
        assert!(!is_allowed_installer_url(
            "https://github.com/evil/kova/releases/download/v1.2.0/Kova.exe"
        ));
        assert!(!is_allowed_installer_url(
            "https://github.com/hodd1444/kova/releases/tag/v1.2.0"
        ));
    }
}
