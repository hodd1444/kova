use super::{DiscoveredGame, LauncherProvider};

pub struct GogProvider;

impl LauncherProvider for GogProvider {
    fn id(&self) -> &'static str {
        "gog"
    }
    fn display_name(&self) -> &'static str {
        "GOG Galaxy"
    }

    fn scan_installed(&self) -> Vec<DiscoveredGame> {
        #[cfg(not(windows))]
        {
            Vec::new()
        }
        #[cfg(windows)]
        {
            use std::{collections::HashSet, path::Path};
            use winreg::{enums::*, RegKey};
            let mut games = Vec::new();
            let mut ids = HashSet::new();
            for view in [KEY_WOW64_32KEY, KEY_WOW64_64KEY] {
                let Ok(root) = RegKey::predef(HKEY_LOCAL_MACHINE)
                    .open_subkey_with_flags(r"SOFTWARE\GOG.com\Games", KEY_READ | view)
                else {
                    continue;
                };
                for id in root.enum_keys().flatten() {
                    let Ok(key) = root.open_subkey(&id) else {
                        continue;
                    };
                    let get = |name: &str| key.get_value::<String, _>(name).unwrap_or_default();
                    let title = get("gameName");
                    let dir = get("path");
                    let exe = Path::new(&dir).join(get("exe").trim_matches('"'));
                    if title.trim().is_empty()
                        || !exe.is_file()
                        || !exe.starts_with(&dir)
                        || !exe
                            .extension()
                            .is_some_and(|s| s.eq_ignore_ascii_case("exe"))
                        || !ids.insert(id.clone())
                    {
                        continue;
                    }
                    games.push(DiscoveredGame {
                        provider: self.id().into(),
                        external_id: id,
                        title,
                        install_dir: Some(dir),
                        executable_path: Some(exe.display().to_string()),
                        launch_uri: None,
                        launch_args: None,
                        install_size_bytes: None,
                        imported_seconds: None,
                        last_played_at: None,
                        is_installed: true,
                    });
                }
            }
            games
        }
    }
}
