use crate::models::DiscoveredGame;
use crate::providers::LauncherProvider;
use chrono::DateTime;
use serde::Deserialize;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};

pub struct EpicProvider;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "PascalCase")]
struct EpicV1Manifest {
    display_name: Option<String>,
    app_name: Option<String>,
    main_game_app_name: Option<String>,
    catalog_namespace: Option<String>,
    catalog_item_id: Option<String>,
    install_location: Option<String>,
    launch_executable: Option<String>,
    install_size: Option<i64>,
    #[serde(rename = "bIsIncompleteInstall")]
    is_incomplete: Option<bool>,
    app_categories: Option<Vec<String>>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct EpicV2InstallEntry {
    installation_id: Option<String>,
    complete: Option<bool>,
    deleted: Option<bool>,
    dir: Option<String>,
    namespace: Option<String>,
    item_id: Option<String>,
    artifact_id: Option<String>,
    parent_installation_id: Option<String>,
    launch_executable: Option<String>,
    launch_command: Option<String>,
}

impl LauncherProvider for EpicProvider {
    fn id(&self) -> &'static str {
        "epic"
    }

    fn display_name(&self) -> &'static str {
        "Epic Games"
    }

    fn scan_installed(&self) -> Vec<DiscoveredGame> {
        let mut results = Vec::new();
        let mut seen = HashSet::new();

        // 1. Epic Games Launcher v2 (%LOCALAPPDATA%\com.epicgames.eglv2)
        if let Some(eglv2_dir) = find_eglv2_dir() {
            for game in scan_eglv2(&eglv2_dir) {
                if seen.insert(game.external_id.to_lowercase()) {
                    results.push(game);
                }
            }
        }

        // 2. Legacy Epic Games Launcher v1 (C:\ProgramData\Epic\EpicGamesLauncher\Data\Manifests\*.item)
        let manifests_dir = PathBuf::from(
            std::env::var("PROGRAMDATA").unwrap_or_else(|_| "C:\\ProgramData".into()),
        )
        .join("Epic")
        .join("EpicGamesLauncher")
        .join("Data")
        .join("Manifests");

        if let Ok(entries) = fs::read_dir(&manifests_dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path.extension().and_then(|e| e.to_str()) != Some("item") {
                    continue;
                }
                if let Ok(raw) = fs::read_to_string(&path) {
                    if let Some(game) = parse_epic_manifest(&raw) {
                        if seen.insert(game.external_id.to_lowercase()) {
                            results.push(game);
                        }
                    }
                }
            }
        }

        // 3. Windows Uninstall Registry fallback (HKCU/HKLM `EpicGames-*`)
        #[cfg(windows)]
        {
            for game in scan_epic_uninstall_registry() {
                let key = game.external_id.to_lowercase();
                if !results.iter().any(|g| {
                    g.external_id.eq_ignore_ascii_case(&key)
                        || (g.install_dir.is_some()
                            && g.install_dir
                                .as_deref()
                                .unwrap_or("")
                                .eq_ignore_ascii_case(game.install_dir.as_deref().unwrap_or("")))
                }) && seen.insert(key)
                {
                    results.push(game);
                }
            }
        }

        results
    }
}

pub fn find_eglv2_dir() -> Option<PathBuf> {
    let local_app_data = std::env::var("LOCALAPPDATA").ok()?;
    let p = PathBuf::from(local_app_data).join("com.epicgames.eglv2");
    if p.exists() {
        Some(p)
    } else {
        None
    }
}

/// Returns `(cover_url, hero_url)` from Epic Launcher v2's local `catalog-cache.json` for a title.
pub fn lookup_eglv2_artwork_urls(title: &str) -> Option<(Option<String>, Option<String>)> {
    let base = find_eglv2_dir()?;
    let raw = fs::read_to_string(base.join("cache/prod/catalog-cache.json")).ok()?;
    let json: serde_json::Value = serde_json::from_str(&raw).ok()?;
    let items = json.get("items")?.as_object()?;
    let needle = title.trim().to_lowercase();

    for (_, val) in items {
        let Some(item) = val.get("item") else { continue };
        let Some(t) = item.get("title").and_then(|v| v.as_str()) else {
            continue;
        };
        if t.trim().to_lowercase() != needle {
            continue;
        }
        let Some(images) = item.get("keyImages").and_then(|v| v.as_array()) else {
            continue;
        };
        let find_type = |types: &[&str]| -> Option<String> {
            for want in types {
                if let Some(url) = images.iter().find_map(|img| {
                    let kind = img.get("type")?.as_str()?;
                    if kind.eq_ignore_ascii_case(want) {
                        img.get("url")?.as_str().map(|s| s.to_string())
                    } else {
                        None
                    }
                }) {
                    return Some(url);
                }
            }
            None
        };
        let cover = find_type(&["DieselGameBoxTall", "OfferImageTall", "Thumbnail", "DieselGameBox"]);
        let hero = find_type(&["DieselGameBox", "OfferImageWide", "DieselGameBoxLogo", "Thumbnail"]);
        if cover.is_some() || hero.is_some() {
            return Some((cover, hero));
        }
    }
    None
}

fn scan_eglv2(base: &Path) -> Vec<DiscoveredGame> {
    let installations_path = base.join("installations.jsonl");
    let Ok(raw_jsonl) = fs::read_to_string(&installations_path) else {
        return Vec::new();
    };

    let titles_by_item_id = load_eglv2_catalog_titles(&base.join("cache/prod/catalog-cache.json"));
    let sizes_by_key = load_eglv2_disk_sizes(&base.join("cache/disk-size-cache.json"));
    let last_played_by_key = load_eglv2_last_played(&base.join("last-played.json"));
    let playtime_by_artifact = load_eglv2_playtime(&base.join("playtime/journal.json"));

    parse_eglv2_installations(
        &raw_jsonl,
        &titles_by_item_id,
        &sizes_by_key,
        &last_played_by_key,
        &playtime_by_artifact,
        true,
    )
}

pub fn parse_eglv2_installations(
    raw_jsonl: &str,
    titles_by_item_id: &HashMap<String, String>,
    sizes_by_key: &HashMap<String, i64>,
    last_played_by_key: &HashMap<String, i64>,
    playtime_by_artifact: &HashMap<String, i64>,
    require_dir_exists: bool,
) -> Vec<DiscoveredGame> {
    // installations.jsonl is append-only: keep the latest record per installationId
    let mut latest: HashMap<String, EpicV2InstallEntry> = HashMap::new();
    for line in raw_jsonl.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        if let Ok(entry) = serde_json::from_str::<EpicV2InstallEntry>(trimmed) {
            if let Some(id) = entry.installation_id.clone() {
                latest.insert(id, entry);
            }
        }
    }

    let mut results = Vec::new();
    let mut seen_artifacts = HashSet::new();

    for entry in latest.into_values() {
        if entry.deleted.unwrap_or(false) || !entry.complete.unwrap_or(false) {
            continue;
        }
        // Skip add-on / DLC sub-installations that belong to a parent game
        if entry
            .parent_installation_id
            .as_deref()
            .map(|s| !s.trim().is_empty())
            .unwrap_or(false)
        {
            continue;
        }

        let Some(ns) = entry.namespace.filter(|s| !s.is_empty()) else {
            continue;
        };
        let Some(item_id) = entry.item_id.filter(|s| !s.is_empty()) else {
            continue;
        };
        let Some(artifact_id) = entry.artifact_id.filter(|s| !s.is_empty()) else {
            continue;
        };
        let Some(dir) = entry.dir.filter(|s| !s.trim().is_empty()) else {
            continue;
        };
        if require_dir_exists && !Path::new(&dir).exists() {
            continue;
        }
        if !seen_artifacts.insert(artifact_id.clone()) {
            continue;
        }

        let composite_key = format!("{ns}:{item_id}:{artifact_id}");
        let title = titles_by_item_id
            .get(&item_id)
            .cloned()
            .or_else(|| {
                // If artifactId isn't a 32-char hex hash, it's already human-readable (e.g. "Fortnite")
                if !is_hex_hash(&artifact_id) {
                    Some(artifact_id.clone())
                } else {
                    Path::new(&dir)
                        .file_name()
                        .map(|n| n.to_string_lossy().to_string())
                }
            })
            .unwrap_or_else(|| artifact_id.clone());

        let executable_path = entry
            .launch_executable
            .as_deref()
            .filter(|s| !s.trim().is_empty())
            .map(|rel| {
                Path::new(&dir)
                    .join(rel.replace('/', "\\"))
                    .to_string_lossy()
                    .to_string()
            });

        let launch_uri = Some(format!(
            "com.epicgames.launcher://apps/{ns}:{item_id}:{artifact_id}?action=launch"
        ));

        let install_size_bytes = sizes_by_key.get(&composite_key).copied();
        let last_played_at = last_played_by_key.get(&composite_key).copied();
        let imported_seconds = playtime_by_artifact
            .get(&artifact_id)
            .copied()
            .filter(|&s| s > 0);

        results.push(DiscoveredGame {
            provider: "epic".into(),
            external_id: artifact_id,
            title,
            install_dir: Some(dir),
            executable_path,
            launch_uri,
            launch_args: entry.launch_command.filter(|s| !s.trim().is_empty()),
            install_size_bytes,
            imported_seconds,
            last_played_at,
            is_installed: true,
        });
    }

    results
}

fn is_hex_hash(s: &str) -> bool {
    s.len() >= 24 && s.chars().all(|c| c.is_ascii_hexdigit())
}

fn load_eglv2_catalog_titles(path: &Path) -> HashMap<String, String> {
    let mut map = HashMap::new();
    let Ok(raw) = fs::read_to_string(path) else {
        return map;
    };
    let Ok(json) = serde_json::from_str::<serde_json::Value>(&raw) else {
        return map;
    };
    if let Some(items) = json.get("items").and_then(|v| v.as_object()) {
        for (item_id, val) in items {
            if let Some(title) = val
                .get("item")
                .and_then(|i| i.get("title"))
                .and_then(|t| t.as_str())
            {
                let trimmed = title.trim();
                if !trimmed.is_empty() {
                    map.insert(item_id.clone(), trimmed.to_string());
                }
            }
        }
    }
    map
}

fn load_eglv2_disk_sizes(path: &Path) -> HashMap<String, i64> {
    let mut map = HashMap::new();
    let Ok(raw) = fs::read_to_string(path) else {
        return map;
    };
    let Ok(json) = serde_json::from_str::<serde_json::Value>(&raw) else {
        return map;
    };
    if let Some(entries) = json.get("entries").and_then(|v| v.as_array()) {
        for entry in entries {
            let app_id = entry.get("app_id");
            let ns = app_id.and_then(|a| a.get("namespaceId")).and_then(|v| v.as_str());
            let iid = app_id.and_then(|a| a.get("itemId")).and_then(|v| v.as_str());
            let app = app_id.and_then(|a| a.get("appName")).and_then(|v| v.as_str());
            let bytes = entry.get("bytes").and_then(|v| v.as_f64()).map(|b| b as i64);
            if let (Some(ns), Some(iid), Some(app), Some(bytes)) = (ns, iid, app, bytes) {
                if bytes > 0 {
                    map.insert(format!("{ns}:{iid}:{app}"), bytes);
                }
            }
        }
    }
    map
}

fn load_eglv2_last_played(path: &Path) -> HashMap<String, i64> {
    let mut map = HashMap::new();
    let Ok(raw) = fs::read_to_string(path) else {
        return map;
    };
    let Ok(json) = serde_json::from_str::<serde_json::Value>(&raw) else {
        return map;
    };
    if let Some(accounts) = json.as_object() {
        for (_, games_val) in accounts {
            if let Some(games_obj) = games_val.as_object() {
                for (key, ts_val) in games_obj {
                    if let Some(ts_str) = ts_val.as_str() {
                        if let Ok(dt) = DateTime::parse_from_rfc3339(ts_str) {
                            let unix = dt.timestamp();
                            map.entry(key.clone())
                                .and_modify(|e| {
                                    if unix > *e {
                                        *e = unix;
                                    }
                                })
                                .or_insert(unix);
                        }
                    }
                }
            }
        }
    }
    map
}

fn load_eglv2_playtime(path: &Path) -> HashMap<String, i64> {
    let mut map = HashMap::new();
    let Ok(raw) = fs::read_to_string(path) else {
        return map;
    };
    let Ok(json) = serde_json::from_str::<serde_json::Value>(&raw) else {
        return map;
    };
    if let Some(accounts) = json.as_object() {
        for (_, games_val) in accounts {
            if let Some(games_obj) = games_val.as_object() {
                for (artifact_id, segments_val) in games_obj {
                    if let Some(segments) = segments_val.as_array() {
                        let mut total_secs: i64 = 0;
                        for seg in segments {
                            let start = seg
                                .get("start")
                                .and_then(|v| v.as_str())
                                .and_then(|s| DateTime::parse_from_rfc3339(s).ok());
                            let end = seg
                                .get("end")
                                .and_then(|v| v.as_str())
                                .and_then(|s| DateTime::parse_from_rfc3339(s).ok());
                            if let (Some(s), Some(e)) = (start, end) {
                                let diff = (e.timestamp() - s.timestamp()).max(0);
                                total_secs += diff;
                            }
                        }
                        if total_secs > 0 {
                            *map.entry(artifact_id.clone()).or_insert(0) += total_secs;
                        }
                    }
                }
            }
        }
    }
    map
}

#[cfg(windows)]
fn scan_epic_uninstall_registry() -> Vec<DiscoveredGame> {
    use winreg::enums::*;
    use winreg::RegKey;

    let mut results = Vec::new();
    let roots = [
        (
            HKEY_CURRENT_USER,
            "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall",
        ),
        (
            HKEY_LOCAL_MACHINE,
            "SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall",
        ),
        (
            HKEY_LOCAL_MACHINE,
            "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall",
        ),
    ];

    for (hive, path) in roots {
        let Ok(root) = RegKey::predef(hive).open_subkey(path) else {
            continue;
        };
        for sub_name in root.enum_keys().flatten() {
            if !sub_name.starts_with("EpicGames-") {
                continue;
            }
            let Ok(sub) = root.open_subkey(&sub_name) else {
                continue;
            };
            let title: String = sub.get_value("DisplayName").unwrap_or_default();
            let install_dir: String = sub.get_value("InstallLocation").unwrap_or_default();
            if title.is_empty() || install_dir.is_empty() || !Path::new(&install_dir).exists() {
                continue;
            }

            let uninstall_str: String = sub.get_value("UninstallString").unwrap_or_default();
            let launch_uri = extract_epic_launch_uri_from_uninstall(&uninstall_str);
            let external_id = sub_name
                .strip_prefix("EpicGames-")
                .unwrap_or(&sub_name)
                .to_string();

            let executable_path = sub
                .get_value::<String, _>("DisplayIcon")
                .ok()
                .map(|s| s.split(',').next().unwrap_or("").trim_matches('"').to_string())
                .filter(|s| s.to_lowercase().ends_with(".exe") && Path::new(s).exists());

            results.push(DiscoveredGame {
                provider: "epic".into(),
                external_id,
                title,
                install_dir: Some(install_dir),
                executable_path,
                launch_uri,
                launch_args: None,
                install_size_bytes: None,
                imported_seconds: None,
                last_played_at: None,
                is_installed: true,
            });
        }
    }

    results
}

pub fn extract_epic_launch_uri_from_uninstall(uninstall_str: &str) -> Option<String> {
    let start = uninstall_str.find("com.epicgames.launcher://apps/")?;
    let rest = &uninstall_str[start..];
    let end = rest
        .find(|c: char| c == '"' || c.is_whitespace())
        .unwrap_or(rest.len());
    let raw_uri = &rest[..end];
    let base_uri = raw_uri
        .split('?')
        .next()
        .unwrap_or(raw_uri)
        .replace("%3A", ":")
        .replace("%3a", ":");
    Some(format!("{base_uri}?action=launch"))
}

pub fn parse_epic_manifest(raw: &str) -> Option<DiscoveredGame> {
    let m: EpicV1Manifest = serde_json::from_str(raw).ok()?;
    if m.is_incomplete.unwrap_or(false) {
        return None;
    }

    let app_name = m.app_name?.trim().to_string();
    let display_name = m.display_name?.trim().to_string();
    if app_name.is_empty() || display_name.is_empty() {
        return None;
    }

    if let Some(main_app) = m.main_game_app_name.as_deref() {
        if !main_app.is_empty() && main_app != app_name {
            return None;
        }
    }

    if let Some(cats) = &m.app_categories {
        let is_game = cats.iter().any(|c| c.eq_ignore_ascii_case("games"));
        let is_engine = cats
            .iter()
            .any(|c| c.eq_ignore_ascii_case("engines") || c.eq_ignore_ascii_case("plugins"));
        if is_engine && !is_game {
            return None;
        }
    }

    let install_dir = m.install_location.filter(|s| !s.trim().is_empty());
    let executable_path = match (&install_dir, &m.launch_executable) {
        (Some(dir), Some(exe)) if !exe.trim().is_empty() => {
            Some(Path::new(dir).join(exe).to_string_lossy().to_string())
        }
        _ => None,
    };

    let launch_uri = match (&m.catalog_namespace, &m.catalog_item_id) {
        (Some(ns), Some(cid)) if !ns.is_empty() && !cid.is_empty() => Some(format!(
            "com.epicgames.launcher://apps/{ns}:{cid}:{app_name}?action=launch"
        )),
        _ => Some(format!(
            "com.epicgames.launcher://apps/{app_name}?action=launch"
        )),
    };

    Some(DiscoveredGame {
        provider: "epic".into(),
        external_id: app_name,
        title: display_name,
        install_dir,
        executable_path,
        launch_uri,
        launch_args: None,
        install_size_bytes: m.install_size.filter(|&n| n > 0),
        imported_seconds: None,
        last_played_at: None,
        is_installed: true,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_epic_item() {
        let raw = r#"{
            "DisplayName": "Hades II",
            "AppName": "HadesIIApp",
            "MainGameAppName": "HadesIIApp",
            "CatalogNamespace": "ns123",
            "CatalogItemId": "cid456",
            "InstallLocation": "D:\\EpicGames\\HadesII",
            "LaunchExecutable": "Ship\\Hades2.exe",
            "InstallSize": 10485760000,
            "bIsIncompleteInstall": false,
            "AppCategories": ["games"]
        }"#;
        let g = parse_epic_manifest(raw).unwrap();
        assert_eq!(g.title, "Hades II");
        assert_eq!(g.provider, "epic");
        assert!(g.launch_uri.unwrap().contains("ns123:cid456:HadesIIApp"));
        assert!(g.executable_path.unwrap().ends_with("Hades2.exe"));
    }

    #[test]
    fn test_parse_eglv2_installations_jsonl() {
        let jsonl = r#"{"version":1,"entries":3}
{"installationId":"A1","complete":true,"dir":"E:\\Epic\\Fortnite","namespace":"fn","itemId":"item1","artifactId":"Fortnite","launchExecutable":"FortniteGame/Binaries/Win64/FortniteBootstrapper.exe"}
{"installationId":"A2","complete":true,"dir":"E:\\Epic\\Fortnite","namespace":"fn","itemId":"dlc1","artifactId":"dlc_art","parentInstallationId":"A1"}
{"installationId":"B1","complete":false,"dir":"F:\\GAMES\\Epic\\PetitPlanet","namespace":"ns2","itemId":"item2","artifactId":"54e268f3bf5449f5a6b27cf48d3348a6"}
{"installationId":"B1","complete":true,"dir":"F:\\GAMES\\Epic\\PetitPlanet","namespace":"ns2","itemId":"item2","artifactId":"54e268f3bf5449f5a6b27cf48d3348a6","launchExecutable":"launcher_epic.exe"}
"#;
        let mut titles = HashMap::new();
        titles.insert("item2".into(), "Petit Planet".into());
        let mut sizes = HashMap::new();
        sizes.insert("fn:item1:Fortnite".into(), 37_000_000_000);
        let mut last_played = HashMap::new();
        last_played.insert("ns2:item2:54e268f3bf5449f5a6b27cf48d3348a6".into(), 1_797_177_000);
        let playtime = HashMap::new();

        let games = parse_eglv2_installations(
            jsonl,
            &titles,
            &sizes,
            &last_played,
            &playtime,
            false,
        );
        assert_eq!(games.len(), 2);
        let fn_game = games.iter().find(|g| g.title == "Fortnite").unwrap();
        assert_eq!(fn_game.install_size_bytes, Some(37_000_000_000));
        let pp_game = games.iter().find(|g| g.title == "Petit Planet").unwrap();
        assert_eq!(pp_game.last_played_at, Some(1_797_177_000));
    }

    #[test]
    fn test_extract_epic_uri_from_uninstall() {
        let s = r#""C:\Users\me\AppData\Local\Epic Games\Launcher\EpicGamesLauncher.exe" "com.epicgames.launcher://apps/fn:4fe75bbc5a674f4f9b356b5c90567da5:Fortnite?action=uninstall""#;
        let uri = extract_epic_launch_uri_from_uninstall(s).unwrap();
        assert_eq!(
            uri,
            "com.epicgames.launcher://apps/fn:4fe75bbc5a674f4f9b356b5c90567da5:Fortnite?action=launch"
        );
    }
}
