//! Zero-bloat Auto Update Checker powered by GitHub Releases API + pure SemVer comparison.

use crate::models::UpdateCheckResult;
use chrono::Utc;
use serde::Deserialize;
use std::time::Duration;

pub const CURRENT_VERSION: &str = env!("CARGO_PKG_VERSION");

#[derive(Debug, Deserialize)]
struct GithubRelease {
    tag_name: String,
    html_url: String,
    body: Option<String>,
    #[serde(default)]
    assets: Vec<GithubAsset>,
}

#[derive(Debug, Deserialize)]
struct GithubAsset {
    name: String,
    browser_download_url: String,
}

fn is_valid_repo_slug(s: &str) -> bool {
    let mut parts = s.split('/');
    let (Some(owner), Some(repo), None) = (parts.next(), parts.next(), parts.next()) else {
        return false;
    };
    !owner.is_empty()
        && !repo.is_empty()
        && owner
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '.' | '-'))
        && repo
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '.' | '-'))
}

/// Checks GitHub Releases for a newer version of Kova.
/// Never fails catastrophically — returns a clean structured status for the UI.
pub async fn check_for_updates(repo_slug: Option<&str>) -> UpdateCheckResult {
    let checked_at = Utc::now().timestamp();
    let Some(repo) = repo_slug.map(str::trim).filter(|s| is_valid_repo_slug(s)) else {
        return UpdateCheckResult {
            current_version: CURRENT_VERSION.to_string(),
            latest_version: Some(CURRENT_VERSION.to_string()),
            update_available: false,
            release_notes: None,
            download_url: None,
            checked_at,
            status: "not_configured".to_string(),
            message: "No release repository configured yet (ready for GitHub Releases)".to_string(),
        };
    };

    let client = match reqwest::Client::builder()
        .timeout(Duration::from_secs(10))
        .user_agent(format!("Kova/{CURRENT_VERSION}"))
        .build()
    {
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

    let url = format!("https://api.github.com/repos/{repo}/releases/latest");
    let resp = match client
        .get(&url)
        .header("Accept", "application/vnd.github+json")
        .send()
        .await
    {
        Ok(r) => r,
        Err(_) => {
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
    };

    if resp.status().as_u16() == 404 {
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

    if !resp.status().is_success() {
        return UpdateCheckResult {
            current_version: CURRENT_VERSION.to_string(),
            latest_version: None,
            update_available: false,
            release_notes: None,
            download_url: None,
            checked_at,
            status: "error".to_string(),
            message: format!("Release server returned HTTP {}", resp.status()),
        };
    }

    let rel: GithubRelease = match resp.json().await {
        Ok(r) => r,
        Err(e) => {
            return UpdateCheckResult {
                current_version: CURRENT_VERSION.to_string(),
                latest_version: None,
                update_available: false,
                release_notes: None,
                download_url: None,
                checked_at,
                status: "error".to_string(),
                message: format!("Invalid release metadata: {e}"),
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
    // Stable release (no '-' prerelease tag) is newer than a prerelease of the same core version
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
}
