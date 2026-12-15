use crate::models::DiscoveredGame;
use crate::providers::{find_direct_game_exe, LauncherProvider};
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

pub struct RiotProvider;

impl LauncherProvider for RiotProvider {
    fn id(&self) -> &'static str {
        "riot"
    }

    fn display_name(&self) -> &'static str {
        "Riot Client"
    }

    fn scan_installed(&self) -> Vec<DiscoveredGame> {
        let program_data = PathBuf::from(
            std::env::var("PROGRAMDATA").unwrap_or_else(|_| "C:\\ProgramData".into()),
        );
        let metadata_dir = program_data.join("Riot Games").join("Metadata");
        let Ok(products) = fs::read_dir(&metadata_dir) else {
            return Vec::new();
        };

        let mut results = Vec::new();
        let mut seen = HashSet::new();

        for product_dir in products.flatten() {
            let dir_path = product_dir.path();
            if !dir_path.is_dir() {
                continue;
            }
            let Ok(files) = fs::read_dir(&dir_path) else {
                continue;
            };
            for file in files.flatten() {
                let fp = file.path();
                let fname = fp.file_name().and_then(|n| n.to_str()).unwrap_or("");
                if !fname.ends_with(".product_settings.yaml") {
                    continue;
                }
                let Ok(raw) = fs::read_to_string(&fp) else {
                    continue;
                };
                if let Some(game) = parse_riot_product_yaml(fname, &raw) {
                    let dir_exists = game
                        .install_dir
                        .as_deref()
                        .map(|d| Path::new(d).exists())
                        .unwrap_or(false);
                    if dir_exists && seen.insert(game.external_id.clone()) {
                        results.push(game);
                    }
                }
            }
        }

        results
    }
}

/// Resolves the top-level game entry executable inside a Riot game's install folder
/// (e.g. `VALORANT.exe`, `LeagueClient.exe`, `LoR.exe`, `2XKO.exe`).
/// Never returns `RiotClientServices.exe` and never picks Vanguard-protected inner binaries
/// like `VALORANT-Win64-Shipping.exe` or `Game\League of Legends.exe` (which fail with os error 5).
fn find_riot_game_exe(product: &str, install_dir: &str, title: &str) -> Option<String> {
    let root = Path::new(install_dir);
    let known_candidates: &[&str] = match product.to_lowercase().as_str() {
        "valorant" => &["VALORANT.exe"],
        "league_of_legends" => &["LeagueClient.exe"],
        "bacon" => &["LoR.exe"],
        "lion" => &["2XKO.exe", "Lion.exe"],
        _ => &[],
    };

    for rel in known_candidates {
        let p = root.join(rel);
        if p.is_file() {
            return Some(p.to_string_lossy().to_string());
        }
    }

    // Prefer a top-level .exe directly in install_dir (depth 1) over deep Shipping binaries
    if let Ok(entries) = fs::read_dir(root) {
        let mut top_exes: Vec<PathBuf> = entries
            .flatten()
            .map(|e| e.path())
            .filter(|p| {
                p.is_file()
                    && p.extension()
                        .and_then(|e| e.to_str())
                        .map(|e| e.eq_ignore_ascii_case("exe"))
                        .unwrap_or(false)
                    && !crate::providers::is_launcher_or_helper_exe(&p.to_string_lossy())
            })
            .collect();
        top_exes.sort();
        if let Some(first) = top_exes.into_iter().next() {
            return Some(first.to_string_lossy().to_string());
        }
    }

    find_direct_game_exe(install_dir, title)
}

pub fn parse_riot_product_yaml(file_name: &str, yaml: &str) -> Option<DiscoveredGame> {
    // e.g. "valorant.live.product_settings.yaml" -> product="valorant", patchline="live"
    let stem = file_name.strip_suffix(".product_settings.yaml")?;
    let mut parts = stem.split('.');
    let product = parts.next()?.trim();
    let patchline = parts.next().unwrap_or("live").trim();
    if product.eq_ignore_ascii_case("riot_client") {
        return None;
    }

    // Always prefer product_install_full_path (never match bare shared root C:\Riot Games)
    let install_dir = yaml
        .lines()
        .find_map(|line| {
            line.trim()
                .strip_prefix("product_install_full_path:")
                .map(|v| v.trim().trim_matches('"').replace('/', "\\"))
        })
        .filter(|p| !p.is_empty());

    let title = match product.to_lowercase().as_str() {
        "valorant" => "VALORANT".to_string(),
        "league_of_legends" => "League of Legends".to_string(),
        "bacon" => "Legends of Runeterra".to_string(),
        "lion" => "2XKO".to_string(),
        other => other
            .split('_')
            .map(|w| {
                let mut ch = w.chars();
                match ch.next() {
                    Some(first) => first.to_uppercase().collect::<String>() + ch.as_str(),
                    None => String::new(),
                }
            })
            .collect::<Vec<_>>()
            .join(" "),
    };

    // Always point directly to the game's own executable inside `install_dir` (never RiotClientServices.exe)
    let executable_path = install_dir
        .as_deref()
        .and_then(|dir| find_riot_game_exe(product, dir, &title));

    Some(DiscoveredGame {
        provider: "riot".into(),
        external_id: format!("{product}.{patchline}"),
        title,
        install_dir,
        executable_path,
        launch_uri: None,
        launch_args: None,
        install_size_bytes: None,
        imported_seconds: None,
        last_played_at: None,
        is_installed: true,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_riot_yaml() {
        let yaml = r#"
product_install_full_path: "C:/Riot Games/VALORANT/live"
product_install_root: "C:/Riot Games"
"#;
        let g = parse_riot_product_yaml("valorant.live.product_settings.yaml", yaml).unwrap();
        assert_eq!(g.title, "VALORANT");
        assert_eq!(
            g.install_dir.as_deref(),
            Some("C:\\Riot Games\\VALORANT\\live")
        );
        assert!(g
            .executable_path
            .as_deref()
            .map(|p| !p.to_lowercase().contains("riotclientservices"))
            .unwrap_or(true));
        assert!(g.launch_args.is_none());
    }
}
