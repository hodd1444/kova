use crate::models::DiscoveredGame;
use crate::providers::LauncherProvider;
use std::collections::{HashMap, HashSet};
use std::path::Path;

pub struct UbisoftProvider;

impl LauncherProvider for UbisoftProvider {
    fn id(&self) -> &'static str {
        "ubisoft"
    }

    fn display_name(&self) -> &'static str {
        "Ubisoft Connect"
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

            // Collect friendly names from Uninstall keys ("Uplay Install <id>")
            let mut titles_by_id: HashMap<String, String> = HashMap::new();
            for uninstall in [
                "SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall",
                "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall",
            ] {
                if let Ok(root) = hklm.open_subkey(uninstall) {
                    for sub_name in root.enum_keys().flatten() {
                        if let Some(id_part) = sub_name.strip_prefix("Uplay Install ") {
                            if let Ok(sub) = root.open_subkey(&sub_name) {
                                if let Ok(name) = sub.get_value::<String, _>("DisplayName") {
                                    titles_by_id.insert(id_part.trim().to_string(), name);
                                }
                            }
                        }
                    }
                }
            }

            let Ok(installs) = hklm.open_subkey("SOFTWARE\\WOW6432Node\\Ubisoft\\Launcher\\Installs")
            else {
                return results;
            };

            for game_id in installs.enum_keys().flatten() {
                if !seen.insert(game_id.clone()) {
                    continue;
                }
                let Ok(sub) = installs.open_subkey(&game_id) else {
                    continue;
                };
                let install_dir: String = sub
                    .get_value::<String, _>("InstallDir")
                    .unwrap_or_default()
                    .replace('/', "\\");
                let install_dir = install_dir.trim_end_matches('\\').to_string();
                if install_dir.is_empty() || !Path::new(&install_dir).exists() {
                    continue;
                }

                let title = titles_by_id.get(&game_id).cloned().unwrap_or_else(|| {
                    Path::new(&install_dir)
                        .file_name()
                        .map(|n| n.to_string_lossy().to_string())
                        .unwrap_or_else(|| format!("Ubisoft Game {game_id}"))
                });

                if crate::providers::classifier::is_ignored_service(&title, "ubisoft", &game_id) {
                    continue;
                }

                results.push(DiscoveredGame {
                    provider: "ubisoft".into(),
                    external_id: game_id.clone(),
                    title,
                    install_dir: Some(install_dir),
                    executable_path: None,
                    launch_uri: Some(format!("uplay://launch/{game_id}/0")),
                    launch_args: None,
                    install_size_bytes: None,
                    imported_seconds: None,
                    last_played_at: None,
                    is_installed: true,
                });
            }

            results
        }
    }
}
