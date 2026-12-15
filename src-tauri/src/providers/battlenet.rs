use crate::models::DiscoveredGame;
use crate::providers::LauncherProvider;
use std::collections::HashSet;
use std::path::Path;

pub struct BattleNetProvider;

impl LauncherProvider for BattleNetProvider {
    fn id(&self) -> &'static str {
        "battlenet"
    }

    fn display_name(&self) -> &'static str {
        "Battle.net"
    }

    fn scan_installed(&self) -> Vec<DiscoveredGame> {
        #[cfg(not(windows))]
        {
            Vec::new()
        }

        #[cfg(windows)]
        {
            use winreg::enums::*;
            use winreg::RegKey;

            let mut results = Vec::new();
            let mut seen = HashSet::new();
            let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);
            let uninstall_paths = [
                "SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall",
                "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall",
            ];

            for path in uninstall_paths {
                let Ok(root) = hklm.open_subkey(path) else {
                    continue;
                };
                for sub_name in root.enum_keys().flatten() {
                    let Ok(sub) = root.open_subkey(&sub_name) else {
                        continue;
                    };
                    let publisher: String = sub.get_value("Publisher").unwrap_or_default();
                    let uninst: String = sub.get_value("UninstallString").unwrap_or_default();
                    let pub_low = publisher.to_lowercase();
                    let uninst_low = uninst.to_lowercase();
                    let is_bnet = pub_low.contains("blizzard")
                        || uninst_low.contains("battle.net")
                        || (pub_low.contains("activision") && uninst_low.contains("blizzard"));
                    if !is_bnet {
                        continue;
                    }
                    let display_name: String = sub.get_value("DisplayName").unwrap_or_default();
                    if display_name.is_empty()
                        || display_name.eq_ignore_ascii_case("Battle.net")
                        || display_name.to_lowercase().contains("battle.net")
                    {
                        continue;
                    }
                    let install_dir: String = sub.get_value("InstallLocation").unwrap_or_default();
                    if install_dir.is_empty() || !Path::new(&install_dir).exists() {
                        continue;
                    }

                    // Deduplicate by registry key + install path so WoW + WoW Classic or multiple CoD titles coexist
                    let dedup_key = format!("{}::{}", sub_name.to_lowercase(), install_dir.to_lowercase());
                    if !seen.insert(dedup_key) {
                        continue;
                    }

                    let product_code = guess_bnet_code(&display_name, &sub_name);
                    let ext_id = sub_name.clone();

                    let launch_uri = product_code.map(|c| format!("battlenet://{c}"));
                    let display_icon: Option<String> = sub
                        .get_value::<String, _>("DisplayIcon")
                        .ok()
                        .map(|s| s.split(',').next().unwrap_or("").trim_matches('"').to_string())
                        .filter(|s| s.to_lowercase().ends_with(".exe") && Path::new(s).exists());

                    let estimated_kb: Option<u32> = sub.get_value("EstimatedSize").ok();
                    let size_bytes = estimated_kb.map(|kb| (kb as i64) * 1024);

                    results.push(DiscoveredGame {
                        provider: "battlenet".into(),
                        external_id: ext_id,
                        title: display_name,
                        install_dir: Some(install_dir),
                        executable_path: display_icon,
                        launch_uri,
                        launch_args: None,
                        install_size_bytes: size_bytes,
                        imported_seconds: None,
                        last_played_at: None,
                        is_installed: true,
                    });
                }
            }

            results
        }
    }
}

fn guess_bnet_code(display_name: &str, key_name: &str) -> Option<&'static str> {
    let lower = format!("{display_name} {key_name}").to_lowercase();
    if lower.contains("overwatch") {
        Some("Pro")
    } else if lower.contains("diablo iv") || lower.contains("diablo 4") {
        Some("Fen")
    } else if lower.contains("diablo iii") || lower.contains("diablo 3") {
        Some("D3")
    } else if lower.contains("diablo ii") {
        Some("OSI")
    } else if lower.contains("world of warcraft") {
        Some("WoW")
    } else if lower.contains("hearthstone") {
        Some("WTCG")
    } else if lower.contains("starcraft ii") {
        Some("S2")
    } else if lower.contains("starcraft") {
        Some("S1")
    } else if lower.contains("heroes of the storm") {
        Some("Hero")
    } else if lower.contains("warcraft iii") {
        Some("W3")
    } else if lower.contains("call of duty") {
        Some("AUKS")
    } else {
        None
    }
}
