use crate::models::DiscoveredGame;
use crate::providers::vdf::parse_vdf;
use crate::providers::LauncherProvider;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};

/// Steam AppIDs for non-game runtimes/redistributables we always skip.
const IGNORED_STEAM_APPIDS: &[&str] = &[
    "228980",  // Steamworks Common Redistributables
    "1070560", // Steam Linux Runtime
    "1391110", // Steam Linux Runtime - Soldier
    "1628350", // Steam Linux Runtime - Sniper
    "1493710", // Proton Experimental
    "1887720", // Proton 7
    "2348590", // Proton 8
    "2805730", // Proton 9
];

pub struct SteamProvider;

impl LauncherProvider for SteamProvider {
    fn id(&self) -> &'static str {
        "steam"
    }

    fn display_name(&self) -> &'static str {
        "Steam"
    }

    fn scan_installed(&self) -> Vec<DiscoveredGame> {
        let Some(steam_root) = find_steam_root() else {
            return Vec::new();
        };

        let playtime_map = load_local_playtime(&steam_root);
        let library_dirs = find_library_dirs(&steam_root);
        let mut seen = HashSet::new();
        let mut results = Vec::new();

        for lib in library_dirs {
            let steamapps = lib.join("steamapps");
            let Ok(entries) = fs::read_dir(&steamapps) else {
                continue;
            };
            for entry in entries.flatten() {
                let path = entry.path();
                let Some(file_name) = path.file_name().and_then(|n| n.to_str()) else {
                    continue;
                };
                if !file_name.starts_with("appmanifest_") || !file_name.ends_with(".acf") {
                    continue;
                }
                if let Some(mut game) = parse_appmanifest(&path, &steamapps) {
                    if IGNORED_STEAM_APPIDS.contains(&game.external_id.as_str()) {
                        continue;
                    }
                    if !seen.insert(game.external_id.clone()) {
                        continue;
                    }
                    if let Some((secs, last_played)) = playtime_map.get(&game.external_id) {
                        game.imported_seconds = Some(*secs);
                        if game.last_played_at.is_none() || *last_played > game.last_played_at {
                            game.last_played_at = *last_played;
                        }
                    }
                    results.push(game);
                }
            }
        }

        results
    }
}

fn find_steam_root() -> Option<PathBuf> {
    #[cfg(windows)]
    {
        use winreg::enums::*;
        use winreg::RegKey;

        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        if let Ok(key) = hkcu.open_subkey("Software\\Valve\\Steam") {
            if let Ok(p) = key.get_value::<String, _>("SteamPath") {
                let pb = PathBuf::from(p.replace('/', "\\"));
                if pb.exists() {
                    return Some(pb);
                }
            }
        }

        let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);
        for sub in [
            "SOFTWARE\\WOW6432Node\\Valve\\Steam",
            "SOFTWARE\\Valve\\Steam",
        ] {
            if let Ok(key) = hklm.open_subkey(sub) {
                if let Ok(p) = key.get_value::<String, _>("InstallPath") {
                    let pb = PathBuf::from(p);
                    if pb.exists() {
                        return Some(pb);
                    }
                }
            }
        }
    }

    for candidate in [
        "C:\\Program Files (x86)\\Steam",
        "C:\\Program Files\\Steam",
        "D:\\Steam",
    ] {
        let p = PathBuf::from(candidate);
        if p.exists() {
            return Some(p);
        }
    }
    None
}

fn find_library_dirs(steam_root: &Path) -> Vec<PathBuf> {
    let mut dirs = vec![steam_root.to_path_buf()];
    let vdf_path = steam_root.join("steamapps").join("libraryfolders.vdf");
    if let Ok(raw) = fs::read_to_string(&vdf_path) {
        if let Some(root) = parse_vdf(&raw) {
            if let Some(libs) = root.get_ci("libraryfolders").and_then(|v| v.as_map()) {
                for entry in libs.values() {
                    if let Some(p_str) = entry.get_str_ci("path") {
                        let pb = PathBuf::from(p_str.replace("\\\\", "\\"));
                        if pb.exists() && !dirs.iter().any(|d| d.eq_ignore_ascii_case(&pb)) {
                            dirs.push(pb);
                        }
                    } else if let Some(p_str) = entry.as_str() {
                        let pb = PathBuf::from(p_str.replace("\\\\", "\\"));
                        if pb.exists() && !dirs.iter().any(|d| d.eq_ignore_ascii_case(&pb)) {
                            dirs.push(pb);
                        }
                    }
                }
            }
        }
    }
    dirs
}

trait PathEqIgnoreCase {
    fn eq_ignore_ascii_case(&self, other: &Path) -> bool;
}

impl PathEqIgnoreCase for PathBuf {
    fn eq_ignore_ascii_case(&self, other: &Path) -> bool {
        self.to_string_lossy()
            .eq_ignore_ascii_case(&other.to_string_lossy())
    }
}

pub fn parse_appmanifest(acf_path: &Path, steamapps_dir: &Path) -> Option<DiscoveredGame> {
    let raw = fs::read_to_string(acf_path).ok()?;
    let root = parse_vdf(&raw)?;
    let state = root.get_ci("AppState")?;
    let appid = state.get_str_ci("appid")?.trim().to_string();
    let name = state.get_str_ci("name")?.trim().to_string();
    if appid.is_empty() || name.is_empty() {
        return None;
    }

    let install_dir = state.get_str_ci("installdir").map(|d| {
        steamapps_dir
            .join("common")
            .join(d)
            .to_string_lossy()
            .to_string()
    });
    let size_on_disk = state
        .get_str_ci("SizeOnDisk")
        .and_then(|s| s.parse::<i64>().ok())
        .filter(|&n| n > 0);
    let last_played = state
        .get_str_ci("LastPlayed")
        .and_then(|s| s.parse::<i64>().ok())
        .filter(|&n| n > 0);

    Some(DiscoveredGame {
        provider: "steam".into(),
        external_id: appid.clone(),
        title: name,
        install_dir,
        executable_path: None,
        launch_uri: Some(format!("steam://rungameid/{appid}")),
        launch_args: None,
        install_size_bytes: size_on_disk,
        imported_seconds: None,
        last_played_at: last_played,
        is_installed: true,
    })
}

/// Reads offline Steam playtime (minutes -> seconds) and LastPlayed from `userdata/*/config/localconfig.vdf`.
fn load_local_playtime(steam_root: &Path) -> HashMap<String, (i64, Option<i64>)> {
    let mut best: HashMap<String, (i64, Option<i64>)> = HashMap::new();
    let userdata = steam_root.join("userdata");
    let Ok(users) = fs::read_dir(&userdata) else {
        return best;
    };

    for user_entry in users.flatten() {
        let cfg_path = user_entry.path().join("config").join("localconfig.vdf");
        let Ok(raw) = fs::read_to_string(&cfg_path) else {
            continue;
        };
        let Some(root) = parse_vdf(&raw) else {
            continue;
        };
        let apps = root
            .get_ci("UserLocalConfigStore")
            .and_then(|v| v.get_ci("Software"))
            .and_then(|v| v.get_ci("Valve"))
            .and_then(|v| v.get_ci("Steam"))
            .and_then(|v| v.get_ci("apps"))
            .and_then(|v| v.as_map());

        let Some(apps_map) = apps else {
            continue;
        };

        for (appid, app_val) in apps_map {
            let mins = app_val
                .get_str_ci("Playtime")
                .or_else(|| app_val.get_str_ci("PlaytimeForever"))
                .and_then(|s| s.parse::<i64>().ok())
                .unwrap_or(0);
            let secs = mins * 60;
            let last_played = app_val
                .get_str_ci("LastPlayed")
                .and_then(|s| s.parse::<i64>().ok())
                .filter(|&t| t > 0);

            if secs > 0 || last_played.is_some() {
                best.entry(appid.clone())
                    .and_modify(|e| {
                        if secs > e.0 {
                            e.0 = secs;
                        }
                        if last_played > e.1 {
                            e.1 = last_played;
                        }
                    })
                    .or_insert((secs, last_played));
            }
        }
    }

    best
}
