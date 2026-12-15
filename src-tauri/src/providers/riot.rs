use crate::models::DiscoveredGame;
use crate::providers::LauncherProvider;
use serde::Deserialize;
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

pub struct RiotProvider;

#[derive(Debug, Deserialize)]
struct RiotInstalls {
    rc_live: Option<String>,
    rc_default: Option<String>,
}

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
        let riot_dir = program_data.join("Riot Games");
        let installs_json = riot_dir.join("RiotClientInstalls.json");

        let riot_client_exe = fs::read_to_string(&installs_json)
            .ok()
            .and_then(|raw| serde_json::from_str::<RiotInstalls>(&raw).ok())
            .and_then(|ri| ri.rc_live.or(ri.rc_default))
            .map(|p| p.replace('/', "\\"))
            .filter(|p| Path::new(p).exists());

        let metadata_dir = riot_dir.join("Metadata");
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
                if let Some(game) =
                    parse_riot_product_yaml(fname, &raw, riot_client_exe.as_deref())
                {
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

pub fn parse_riot_product_yaml(
    file_name: &str,
    yaml: &str,
    riot_client_exe: Option<&str>,
) -> Option<DiscoveredGame> {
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

    let (executable_path, launch_args) = match riot_client_exe {
        Some(exe) => (
            Some(exe.to_string()),
            Some(format!(
                "--launch-product={product} --launch-patchline={patchline}"
            )),
        ),
        None => (None, None),
    };

    Some(DiscoveredGame {
        provider: "riot".into(),
        external_id: format!("{product}.{patchline}"),
        title,
        install_dir,
        executable_path,
        launch_uri: None,
        launch_args,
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
        let g = parse_riot_product_yaml(
            "valorant.live.product_settings.yaml",
            yaml,
            Some("C:\\Riot Games\\Riot Client\\RiotClientServices.exe"),
        )
        .unwrap();
        assert_eq!(g.title, "VALORANT");
        assert_eq!(
            g.install_dir.as_deref(),
            Some("C:\\Riot Games\\VALORANT\\live")
        );
        assert!(g
            .launch_args
            .unwrap()
            .contains("--launch-product=valorant"));
    }
}
