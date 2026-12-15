use crate::models::DiscoveredGame;
use crate::providers::LauncherProvider;
use regex::Regex;
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

pub struct XboxProvider;

impl LauncherProvider for XboxProvider {
    fn id(&self) -> &'static str {
        "xbox"
    }

    fn display_name(&self) -> &'static str {
        "Xbox / Game Pass"
    }

    fn scan_installed(&self) -> Vec<DiscoveredGame> {
        let mut results = Vec::new();
        let mut seen = HashSet::new();

        // Strategy 1: Scan `X:\XboxGames` across local fixed/removable drives only
        // (avoids 10-30s hangs on disconnected mapped network drives)
        for letter in local_drive_letters() {
            let root = PathBuf::from(format!("{letter}:\\XboxGames"));
            if !root.exists() {
                continue;
            }
            let Ok(entries) = fs::read_dir(&root) else {
                continue;
            };
            for entry in entries.flatten() {
                let game_root = entry.path();
                if !game_root.is_dir() {
                    continue;
                }
                let content_dir = game_root.join("Content");
                let cfg_path = if content_dir.join("MicrosoftGame.config").exists() {
                    content_dir.join("MicrosoftGame.config")
                } else if game_root.join("MicrosoftGame.config").exists() {
                    game_root.join("MicrosoftGame.config")
                } else {
                    continue;
                };

                if let Ok(xml) = fs::read_to_string(&cfg_path) {
                    let base_dir = cfg_path.parent().unwrap_or(&game_root);
                    if let Some(game) = parse_microsoft_game_config(&xml, &game_root, base_dir) {
                        if seen.insert(game.external_id.clone()) {
                            results.push(game);
                        }
                    }
                }
            }
        }

        // Strategy 2: Enrich AUMID launch URIs from Windows Gaming AppX packages via PowerShell (silent)
        #[cfg(windows)]
        {
            enrich_with_appx_aumids(&mut results, &mut seen);
        }

        results
    }
}

pub fn parse_microsoft_game_config(
    xml: &str,
    game_root: &Path,
    content_dir: &Path,
) -> Option<DiscoveredGame> {
    let attr = |tag: &str, attr_name: &str| -> Option<String> {
        let pattern = format!(r#"<{tag}[^>]*\b{attr_name}\s*=\s*"([^"]+)""#);
        Regex::new(&pattern)
            .ok()?
            .captures(xml)
            .and_then(|c| c.get(1))
            .map(|m| m.as_str().trim().to_string())
    };

    let identity = attr("Identity", "Name")?;
    let title = attr("ShellVisuals", "DefaultDisplayName")
        .filter(|t| !t.starts_with("ms-resource:"))
        .or_else(|| {
            game_root
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
        })?;

    let exe_rel = attr("Executable", "Name");
    let exe_id = attr("Executable", "Id").unwrap_or_else(|| "Game".into());
    let executable_path = exe_rel.map(|e| content_dir.join(e).to_string_lossy().to_string());

    Some(DiscoveredGame {
        provider: "xbox".into(),
        external_id: format!("{identity}!{exe_id}"),
        title,
        install_dir: Some(game_root.to_string_lossy().to_string()),
        executable_path,
        launch_uri: None, // Enriched with shell:AppsFolder\<PFN>!<AppId> when available
        launch_args: None,
        install_size_bytes: None,
        imported_seconds: None,
        last_played_at: None,
        is_installed: true,
    })
}

#[cfg(windows)]
fn enrich_with_appx_aumids(results: &mut Vec<DiscoveredGame>, seen: &mut HashSet<String>) {
    use std::os::windows::process::CommandExt;
    use std::process::Command;

    const CREATE_NO_WINDOW: u32 = 0x08000000;
    let ps_script = r#"
        Get-AppxPackage | Where-Object { $_.InstallLocation -and (Test-Path (Join-Path $_.InstallLocation 'MicrosoftGame.config')) } | ForEach-Object {
            [PSCustomObject]@{
                Name = $_.Name
                PackageFamilyName = $_.PackageFamilyName
                InstallLocation = $_.InstallLocation
            }
        } | ConvertTo-Json -Compress
    "#;

    let Ok(output) = Command::new("powershell")
        .args(["-NoProfile", "-NonInteractive", "-Command", ps_script])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
    else {
        return;
    };

    if !output.status.success() {
        return;
    }

    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if stdout.is_empty() {
        return;
    }

    #[derive(serde::Deserialize)]
    #[serde(rename_all = "PascalCase")]
    struct AppxEntry {
        name: String,
        package_family_name: String,
        install_location: String,
    }

    let entries: Vec<AppxEntry> = if stdout.starts_with('[') {
        serde_json::from_str(&stdout).unwrap_or_default()
    } else {
        serde_json::from_str::<AppxEntry>(&stdout)
            .map(|e| vec![e])
            .unwrap_or_default()
    };

    let executable = Regex::new(r#"<Executable[^>]*\bId\s*=\s*"([^"]+)""#)
            .ok();
    for entry in entries {
        let cfg_path = Path::new(&entry.install_location).join("MicrosoftGame.config");
        let xml = fs::read_to_string(&cfg_path).unwrap_or_default();
        let exe_id = executable.as_ref()
            .and_then(|re| re.captures(&xml))
            .and_then(|c| c.get(1))
            .map(|m| m.as_str().to_string())
            .unwrap_or_else(|| "Game".into());
        let aumid_uri = format!("shell:AppsFolder\\{}!{}", entry.package_family_name, exe_id);

        if let Some(existing) = results
            .iter_mut()
            .find(|g| g.external_id.starts_with(&format!("{}!", entry.name)))
        {
            existing.launch_uri = Some(aumid_uri);
        } else if let Some(mut game) = parse_microsoft_game_config(
            &xml,
            Path::new(&entry.install_location),
            Path::new(&entry.install_location),
        ) {
            game.launch_uri = Some(aumid_uri);
            if seen.insert(game.external_id.clone()) {
                results.push(game);
            }
        }
    }
}

/// Returns local fixed & removable drive letters (skipping network/mapped drives that can stall 10–30s).
fn local_drive_letters() -> Vec<char> {
    #[cfg(windows)]
    {
        use windows_sys::Win32::Storage::FileSystem::{GetDriveTypeW, GetLogicalDrives};
        const DRIVE_REMOVABLE: u32 = 2;
        const DRIVE_FIXED: u32 = 3;

        let mask = unsafe { GetLogicalDrives() };
        let mut out = Vec::new();
        for bit in 2..26u32 {
            // Skip A: and B:
            if (mask & (1 << bit)) == 0 {
                continue;
            }
            let letter = (b'A' + bit as u8) as char;
            let root_w: [u16; 4] = [letter as u16, b':' as u16, b'\\' as u16, 0];
            let dtype = unsafe { GetDriveTypeW(root_w.as_ptr()) };
            if dtype == DRIVE_FIXED || dtype == DRIVE_REMOVABLE {
                out.push(letter);
            }
        }
        out
    }
    #[cfg(not(windows))]
    {
        Vec::new()
    }
}
