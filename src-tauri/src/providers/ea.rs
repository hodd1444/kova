use crate::models::DiscoveredGame;
use crate::providers::LauncherProvider;
use std::collections::HashSet;
use std::path::Path;

pub struct EaProvider;

impl LauncherProvider for EaProvider {
    fn id(&self) -> &'static str {
        "ea"
    }

    fn display_name(&self) -> &'static str {
        "EA App"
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

            // 1. Scan HKLM\SOFTWARE\EA Games and WOW6432Node\EA Games
            for base in ["SOFTWARE\\EA Games", "SOFTWARE\\WOW6432Node\\EA Games"] {
                if let Ok(root) = hklm.open_subkey(base) {
                    for sub_name in root.enum_keys().flatten() {
                        let Ok(sub) = root.open_subkey(&sub_name) else {
                            continue;
                        };
                        let install_dir: String = sub
                            .get_value("Install Dir")
                            .or_else(|_| sub.get_value("InstallDir"))
                            .unwrap_or_default();
                        let install_dir = install_dir.trim_end_matches('\\').to_string();
                        if install_dir.is_empty() || !Path::new(&install_dir).exists() {
                            continue;
                        }
                        let title: String = sub
                            .get_value("DisplayName")
                            .unwrap_or_else(|_| sub_name.clone());
                        let key_id = title.to_lowercase();
                        if !seen.insert(key_id) {
                            continue;
                        }
                        let exe = find_primary_exe(&install_dir);
                        results.push(DiscoveredGame {
                            provider: "ea".into(),
                            external_id: sub_name,
                            title,
                            install_dir: Some(install_dir),
                            executable_path: exe,
                            launch_uri: None,
                            launch_args: None,
                            install_size_bytes: None,
                            imported_seconds: None,
                            last_played_at: None,
                            is_installed: true,
                        });
                    }
                }
            }

            // 2. Scan Uninstall keys for Electronic Arts games not already found
            for uninstall in [
                "SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall",
                "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall",
            ] {
                let Ok(root) = hklm.open_subkey(uninstall) else {
                    continue;
                };
                for sub_name in root.enum_keys().flatten() {
                    let Ok(sub) = root.open_subkey(&sub_name) else {
                        continue;
                    };
                    let publisher: String = sub.get_value("Publisher").unwrap_or_default();
                    if !publisher.to_lowercase().contains("electronic arts") {
                        continue;
                    }
                    let title: String = sub.get_value("DisplayName").unwrap_or_default();
                    let lower_title = title.to_lowercase();
                    if title.is_empty()
                        || lower_title == "ea app"
                        || lower_title.contains("origin")
                        || lower_title.contains("ea anticheat")
                    {
                        continue;
                    }
                    let install_dir: String = sub.get_value("InstallLocation").unwrap_or_default();
                    if install_dir.is_empty() || !Path::new(&install_dir).exists() {
                        continue;
                    }
                    if !seen.insert(lower_title) {
                        continue;
                    }
                    let exe = find_primary_exe(&install_dir);
                    results.push(DiscoveredGame {
                        provider: "ea".into(),
                        external_id: sub_name,
                        title,
                        install_dir: Some(install_dir),
                        executable_path: exe,
                        launch_uri: None,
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
    }
}

#[cfg(windows)]
fn find_primary_exe(dir: &str) -> Option<String> {
    let mut best: Option<(u64, String)> = None;
    for entry in walkdir::WalkDir::new(dir)
        .max_depth(4)
        .into_iter()
        .filter_entry(|e| {
            if !e.file_type().is_dir() {
                return true;
            }
            let dname = e.file_name().to_string_lossy().to_lowercase();
            !(dname.contains("redist")
                || dname.contains("installer")
                || dname.contains("anticheat")
                || dname.contains("support")
                || dname.contains("__installer"))
        })
        .flatten()
    {
        if !entry.file_type().is_file() {
            continue;
        }
        let p = entry.path();
        if p.extension()
            .and_then(|e| e.to_str())
            .map(|e| e.eq_ignore_ascii_case("exe"))
            != Some(true)
        {
            continue;
        }
        let name = p
            .file_name()
            .map(|n| n.to_string_lossy().to_lowercase())
            .unwrap_or_default();
        if name.contains("unins")
            || name.contains("cleanup")
            || name.contains("touchup")
            || name.contains("activation")
            || name.contains("crash")
            || name.contains("redist")
            || name.contains("anticheat")
        {
            continue;
        }
        let size = entry.metadata().map(|m| m.len()).unwrap_or(0);
        if best.as_ref().map(|(s, _)| size > *s).unwrap_or(true) {
            best = Some((size, p.to_string_lossy().to_string()));
        }
    }
    best.map(|(_, path)| path)
}
