pub mod battlenet;
pub mod classifier;
pub mod ea;
pub mod gog;
pub mod epic;
pub mod riot;
pub mod steam;
pub mod ubisoft;
pub mod vdf;
pub mod xbox;

use crate::db::Database;
use crate::error::{AppError, AppResult};
use crate::models::{
    DiscoveredGame, Game, GameSource, LauncherStatus, ScanProgressEvent, ScanReport,
    UninstallResult,
};
use std::path::Path;
use std::process::Command;

pub trait LauncherProvider: Send + Sync {
    fn id(&self) -> &'static str;
    fn display_name(&self) -> &'static str;
    fn scan_installed(&self) -> Vec<DiscoveredGame>;
}

pub fn all_providers() -> Vec<Box<dyn LauncherProvider>> {
    vec![
        Box::new(steam::SteamProvider),
        Box::new(epic::EpicProvider),
        Box::new(xbox::XboxProvider),
        Box::new(battlenet::BattleNetProvider),
        Box::new(ubisoft::UbisoftProvider),
        Box::new(ea::EaProvider),
        Box::new(gog::GogProvider),
        Box::new(riot::RiotProvider),
    ]
}

/// Checks each supported PC launcher and returns its detected status & filtered game count.
pub fn detect_installed_launchers() -> Vec<LauncherStatus> {
    all_providers()
        .into_iter()
        .map(|p| {
            let pid = p.id();
            let games: Vec<DiscoveredGame> = p
                .scan_installed()
                .into_iter()
                .filter(|g| !classifier::is_ignored_service(&g.title, &g.provider, &g.external_id))
                .collect();
            let count = games.len();
            let installed = count > 0 || check_launcher_presence(pid);
            LauncherStatus {
                id: pid.to_string(),
                display_name: p.display_name().to_string(),
                installed,
                detected_games: count,
            }
        })
        .collect()
}

fn check_launcher_presence(provider_id: &str) -> bool {
    let program_data =
        std::env::var("PROGRAMDATA").unwrap_or_else(|_| "C:\\ProgramData".into());
    match provider_id {
        "steam" => {
            Path::new("C:\\Program Files (x86)\\Steam\\steam.exe").exists()
                || Path::new("C:\\Program Files\\Steam\\steam.exe").exists()
        }
        "epic" => {
            epic::find_eglv2_dir().is_some()
                || Path::new(&program_data)
                    .join("Epic\\EpicGamesLauncher\\Data\\Manifests")
                    .exists()
                || std::env::var("LOCALAPPDATA")
                    .map(|l| Path::new(&l).join("Epic Games\\Launcher").exists())
                    .unwrap_or(false)
        }
        "gog" => Path::new(r"C:\Program Files (x86)\GOG Galaxy\GalaxyClient.exe").exists(),
        "riot" => Path::new(&program_data)
            .join("Riot Games\\RiotClientInstalls.json")
            .exists(),
        "ubisoft" => Path::new("C:\\Program Files (x86)\\Ubisoft\\Ubisoft Game Launcher").exists(),
        "ea" => Path::new("C:\\Program Files\\Electronic Arts\\EA Desktop").exists(),
        "battlenet" => Path::new("C:\\Program Files (x86)\\Battle.net").exists(),
        "xbox" => Path::new("C:\\XboxGames").exists() || Path::new("D:\\XboxGames").exists(),
        _ => false,
    }
}

pub fn scan_and_persist<F>(
    db: &Database,
    enabled_providers: &[String],
    mut on_progress: F,
) -> AppResult<ScanReport>
where
    F: FnMut(ScanProgressEvent),
{
    let providers: Vec<Box<dyn LauncherProvider>> = all_providers()
        .into_iter()
        .filter(|p| {
            enabled_providers.is_empty() || enabled_providers.iter().any(|e| e == p.id())
        })
        .collect();

    let total_steps = providers.len().max(1);
    let mut report = ScanReport {
        scanned_providers: Vec::new(),
        discovered_count: 0,
        newly_added: 0,
        updated_count: 0,
        skipped_services: 0,
        errors: Vec::new(),
    };

    for (idx, provider) in providers.into_iter().enumerate() {
        let pid = provider.id();
        on_progress(ScanProgressEvent {
            step: idx + 1,
            total_steps,
            provider: pid.to_string(),
            label: format!("Scanning {}...", provider.display_name()),
            found_so_far: report.discovered_count,
            detail: format!("Checking {} library & local manifests", provider.display_name()),
        });

        report.scanned_providers.push(pid.to_string());
        let raw_discovered = provider.scan_installed();

        let seen = raw_discovered.iter().map(|g| g.external_id.clone()).collect();
        for mut item in raw_discovered {
            if classifier::is_ignored_service(&item.title, &item.provider, &item.external_id) {
                report.skipped_services += 1;
                continue;
            }
            sanitize_discovered_game(&mut item);
            report.discovered_count += 1;
            match db.upsert_discovered_game(&item) {
                Ok((_, true)) => report.newly_added += 1,
                Ok((_, false)) => report.updated_count += 1,
                Err(e) => report
                    .errors
                    .push(format!("{}: {} ({})", provider.display_name(), item.title, e)),
            }
        }
        db.reconcile_missing(pid, &seen)?;
    }

    Ok(report)
}

/// Known store/client launcher & helper executables that must NEVER be stored as a game's direct `.exe`.
const LAUNCHER_OR_HELPER_EXES: &[&str] = &[
    "riotclientservices",
    "riotclientux",
    "riotclientcrashhandler",
    "epicgameslauncher",
    "epicwebhelper",
    "steam.exe",
    "steamwebhelper",
    "battle.net",
    "blizzardbrowser",
    "eadesktop",
    "ealauncher",
    "eabackgroundservice",
    "origin.exe",
    "upc.exe",
    "ubisoftconnect",
    "galaxyclient",
    "unins",
    "crashreport",
    "crashhandler",
    "unitycrashhandler",
    "easyanticheat",
    "beservice",
    "battleye",
    "vcredist",
    "vc_redist",
    "dxsetup",
    "ue4prereq",
    "ueprereq",
    "prereqsetup",
    "redist",
    "setup.exe",
    "installer",
    "webview2",
    "cefsubprocess",
];

pub fn is_launcher_or_helper_exe(path: &str) -> bool {
    let lower = path.trim().replace('/', "\\").to_lowercase();
    let file_name = lower.rsplit('\\').next().unwrap_or(&lower);
    LAUNCHER_OR_HELPER_EXES
        .iter()
        .any(|pat| file_name.contains(pat))
}

fn norm_alnum(s: &str) -> String {
    s.to_lowercase()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .collect()
}

/// Scans a game's install directory (up to depth 4) to find its direct game `.exe`,
/// strictly rejecting store launchers, anti-cheat services, crash handlers, and redistributables.
pub fn find_direct_game_exe(install_dir: &str, game_title: &str) -> Option<String> {
    let root = Path::new(install_dir);
    if !root.is_dir() {
        return None;
    }
    let norm_title = norm_alnum(game_title);
    let mut best: Option<(i64, u64, String)> = None;

    for entry in walkdir::WalkDir::new(root)
        .max_depth(4)
        .into_iter()
        .filter_map(|e| e.ok())
    {
        if !entry.file_type().is_file() {
            continue;
        }
        let path = entry.path();
        let is_exe = path
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.eq_ignore_ascii_case("exe"))
            .unwrap_or(false);
        if !is_exe {
            continue;
        }
        let path_str = path.to_string_lossy().to_string();
        if is_launcher_or_helper_exe(&path_str) {
            continue;
        }

        let file_name = path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("")
            .to_lowercase();
        let stem = path
            .file_stem()
            .and_then(|n| n.to_str())
            .unwrap_or("");
        let norm_stem = norm_alnum(stem);

        let mut score: i64 = 0;
        if file_name.contains("-win64-shipping.exe") || file_name.contains("-win32-shipping.exe") {
            score += 120;
        }
        if !norm_title.is_empty() && !norm_stem.is_empty() {
            if norm_stem == norm_title {
                score += 100;
            } else if norm_stem.contains(&norm_title) || norm_title.contains(&norm_stem) {
                score += 65;
            }
        }
        if file_name.contains("launcher")
            || file_name.contains("bootstrap")
            || file_name.contains("config")
            || file_name.contains("server")
            || file_name.contains("dedicated")
            || file_name.contains("benchmark")
            || file_name.contains("updater")
        {
            score -= 60;
        }
        let size = entry.metadata().map(|m| m.len()).unwrap_or(0);
        let replace = match &best {
            None => true,
            Some((best_score, best_size, _)) => {
                score > *best_score || (score == *best_score && size > *best_size)
            }
        };
        if replace {
            best = Some((score, size, path_str));
        }
    }

    best.map(|(_, _, p)| p)
}

/// Ensures a discovered game never stores a store launcher `.exe` (such as `RiotClientServices.exe`).
pub fn sanitize_discovered_game(item: &mut DiscoveredGame) {
    let rejected_launcher = item
        .executable_path
        .as_deref()
        .map(is_launcher_or_helper_exe)
        .unwrap_or(false);

    if rejected_launcher {
        item.executable_path = None;
        item.launch_args = None;
    }

    let missing_or_nonexistent = item
        .executable_path
        .as_deref()
        .map(|p| p.trim().is_empty() || !Path::new(p).exists())
        .unwrap_or(true);

    if missing_or_nonexistent {
        if let Some(dir) = item.install_dir.as_deref() {
            if let Some(direct_exe) = find_direct_game_exe(dir, &item.title) {
                item.executable_path = Some(direct_exe);
            }
        }
    }
}

/// Launches a game via a custom executable override (e.g. SKSE/Modded Launch Profile).
pub fn launch_custom_executable(
    exe: &str,
    args: Option<&str>,
    working_dir: Option<&str>,
) -> AppResult<()> {
    let exe_path = Path::new(exe);
    if !exe_path.exists() {
        return Err(AppError::Launch(format!("Executable not found: {exe}")));
    }
    let mut cmd = Command::new(exe_path);
    if let Some(dir) = working_dir
        .filter(|d| !d.trim().is_empty() && Path::new(d).exists())
        .map(Path::new)
        .or_else(|| exe_path.parent())
    {
        cmd.current_dir(dir);
    }
    if let Some(a) = args.filter(|s| !s.trim().is_empty()) {
        for part in split_args(a) {
            cmd.arg(part);
        }
    }
    match cmd.spawn() {
        Ok(_) => Ok(()),
        Err(e) => {
            #[cfg(windows)]
            if e.raw_os_error() == Some(740) {
                return shell_execute_exe(exe, args, working_dir);
            }
            Err(AppError::Launch(format!("Failed to start {exe}: {e}")))
        }
    }
}

#[cfg(windows)]
fn shell_execute_exe(exe: &str, args: Option<&str>, working_dir: Option<&str>) -> AppResult<()> {
    use windows_sys::Win32::UI::Shell::ShellExecuteW;
    use windows_sys::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

    let verb: Vec<u16> = "open\0".encode_utf16().collect();
    let file: Vec<u16> = format!("{exe}\0").encode_utf16().collect();
    let params_w: Option<Vec<u16>> = args
        .filter(|a| !a.trim().is_empty())
        .map(|a| format!("{a}\0").encode_utf16().collect());
    let dir_w: Option<Vec<u16>> = working_dir
        .filter(|d| !d.trim().is_empty())
        .map(|d| format!("{d}\0").encode_utf16().collect());

    let result = unsafe {
        ShellExecuteW(
            std::ptr::null_mut(),
            verb.as_ptr(),
            file.as_ptr(),
            params_w.as_ref().map_or(std::ptr::null(), |v| v.as_ptr()),
            dir_w.as_ref().map_or(std::ptr::null(), |v| v.as_ptr()),
            SW_SHOWNORMAL,
        )
    } as isize;

    if result <= 32 {
        return Err(AppError::Launch(format!(
            "Windows could not launch \"{exe}\" (ShellExecuteW error code {result})"
        )));
    }
    Ok(())
}

/// Opens a Windows URI protocol or shell target via Win32 `ShellExecuteW`.
/// Unlike `explorer.exe <uri>`, `ShellExecuteW` invokes the registered protocol handler
/// directly and returns a real error code instead of falling back to opening Documents.
#[cfg(windows)]
pub fn shell_execute_open(target: &str) -> AppResult<()> {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::UI::Shell::ShellExecuteW;
    use windows_sys::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

    let to_wide = |s: &str| -> Vec<u16> {
        OsStr::new(s)
            .encode_wide()
            .chain(std::iter::once(0))
            .collect()
    };

    let verb = to_wide("open");
    let file = to_wide(target);

    let result = unsafe {
        ShellExecuteW(
            std::ptr::null_mut(),
            verb.as_ptr(),
            file.as_ptr(),
            std::ptr::null(),
            std::ptr::null(),
            SW_SHOWNORMAL,
        )
    } as isize;

    // Win32 ShellExecuteW returns > 32 on success
    if result <= 32 {
        return Err(AppError::Launch(format!(
            "Windows could not open \"{target}\" (ShellExecuteW error code {result})"
        )));
    }
    Ok(())
}

/// Normalizes a launcher URI before invoking `ShellExecuteW` (fixes legacy `%3A` Epic URIs).
fn normalize_launch_uri(provider: &str, uri: &str) -> String {
    let trimmed = uri.trim();
    if provider == "epic" && trimmed.starts_with("com.epicgames.launcher://") {
        let base = trimmed
            .split('?')
            .next()
            .unwrap_or(trimmed)
            .replace("%3A", ":")
            .replace("%3a", ":");
        return format!("{base}?action=launch");
    }
    trimmed.to_string()
}

/// Launches a game via its launcher URI or direct executable path.
pub fn launch_source(source: &GameSource) -> AppResult<()> {
    // 1. Prefer launcher URI via native Win32 ShellExecuteW (Steam, Epic, Xbox AUMID, Battle.net, Ubisoft)
    if let Some(raw_uri) = source.launch_uri.as_deref().filter(|u| !u.trim().is_empty()) {
        let uri = normalize_launch_uri(&source.provider, raw_uri);
        #[cfg(windows)]
        {
            match shell_execute_open(&uri) {
                Ok(()) => return Ok(()),
                Err(uri_err) => {
                    // If URI handler failed (e.g. launcher unregistered), try direct exe fallback if available
                    if source
                        .executable_path
                        .as_deref()
                        .map(|p| !p.trim().is_empty() && Path::new(p).exists())
                        .unwrap_or(false)
                    {
                        // Fall through to direct executable launch below
                    } else {
                        return Err(uri_err);
                    }
                }
            }
        }
        #[cfg(not(windows))]
        {
            let _ = uri;
            return Err(AppError::Launch("URI launch requires Windows".into()));
        }
    }

    // 2. Direct executable launch (Riot, EA, Manual, or fallback)
    if let Some(exe) = source
        .executable_path
        .as_deref()
        .filter(|p| !p.trim().is_empty())
    {
        let exe_path = Path::new(exe);
        if !exe_path.exists() {
            return Err(AppError::Launch(format!("Executable not found: {exe}")));
        }

        let mut cmd = Command::new(exe_path);
        if let Some(dir) = source
            .install_dir
            .as_deref()
            .filter(|d| Path::new(d).exists())
            .map(Path::new)
            .or_else(|| exe_path.parent())
        {
            cmd.current_dir(dir);
        }
        if let Some(args) = source.launch_args.as_deref().filter(|a| !a.trim().is_empty()) {
            for part in split_args(args) {
                cmd.arg(part);
            }
        }
        match cmd.spawn() {
            Ok(_) => return Ok(()),
            Err(e) => {
                #[cfg(windows)]
                if e.raw_os_error() == Some(740) {
                    let wd = source
                        .install_dir
                        .as_deref()
                        .filter(|d| Path::new(d).exists())
                        .or_else(|| exe_path.parent().and_then(|p| p.to_str()));
                    return shell_execute_exe(exe, source.launch_args.as_deref(), wd);
                }
                return Err(AppError::Launch(format!("Failed to start {exe}: {e}")));
            }
        }
    }

    Err(AppError::Launch(
        "No launch URI or executable path configured for this game".into(),
    ))
}

/// Triggers the native launcher or Windows uninstaller for a game.
pub fn uninstall_game_native(game: &Game) -> AppResult<UninstallResult> {
    if game.sources.iter().any(|s| s.provider == "rom") {
        return Err(AppError::InvalidInput("Remove the ROM entry from the library instead of uninstalling its emulator".into()));
    }
    #[cfg(not(windows))]
    {
        let _ = game;
        return Err(AppError::Internal("Uninstall is only supported on Windows".into()));
    }

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;

        // 1. Steam games support direct `steam://uninstall/<appid>`
        if let Some(steam_src) = game.sources.iter().find(|s| s.provider == "steam") {
            let uri = format!("steam://uninstall/{}", steam_src.external_id);
            shell_execute_open(&uri)?;
            return Ok(UninstallResult {
                method: "steam".into(),
                message: format!("Opened Steam uninstaller for {}", game.title),
            });
        }

        // 2. Look up matching Windows UninstallString in HKLM/HKCU registry
        if let Some(uninstall_cmd) =
            find_windows_uninstall_string(&game.title, game.install_dir.as_deref())
        {
            Command::new("cmd.exe")
                .args(["/C", &uninstall_cmd])
                .creation_flags(CREATE_NO_WINDOW)
                .spawn()
                .map_err(|e| AppError::Internal(format!("Failed to start uninstaller: {e}")))?;
            return Ok(UninstallResult {
                method: "registry".into(),
                message: format!("Started Windows uninstaller for {}", game.title),
            });
        }

        // 3. Fallback: open Windows Installed Apps settings page
        shell_execute_open("ms-settings:appsfeatures")?;

        Ok(UninstallResult {
            method: "settings".into(),
            message: format!(
                "Opened Windows Installed Apps — search for \"{}\" to uninstall",
                game.title
            ),
        })
    }
}

#[cfg(windows)]
fn find_windows_uninstall_string(title: &str, install_dir: Option<&str>) -> Option<String> {
    use winreg::enums::*;
    use winreg::RegKey;

    let norm_title = title.trim().to_lowercase();
    let norm_dir = install_dir.map(|d| d.trim().replace('/', "\\").trim_end_matches('\\').to_lowercase());

    let roots = [
        (HKEY_LOCAL_MACHINE, "SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall"),
        (HKEY_LOCAL_MACHINE, "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall"),
        (HKEY_CURRENT_USER, "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall"),
    ];

    for (hive, path) in roots {
        let Ok(root) = RegKey::predef(hive).open_subkey(path) else {
            continue;
        };
        for sub_name in root.enum_keys().flatten() {
            let Ok(sub) = root.open_subkey(&sub_name) else {
                continue;
            };
            let display_name: String = sub.get_value("DisplayName").unwrap_or_default();
            let loc: String = sub.get_value("InstallLocation").unwrap_or_default();
            let loc_norm = loc.trim().replace('/', "\\").trim_end_matches('\\').to_lowercase();

            let dir_match = norm_dir
                .as_deref()
                .map(|d| !d.is_empty() && !loc_norm.is_empty() && loc_norm == d)
                .unwrap_or(false);
            let title_match = !display_name.is_empty() && display_name.trim().to_lowercase() == norm_title;

            if dir_match || title_match {
                if let Ok(cmd) = sub.get_value::<String, _>("UninstallString") {
                    if !cmd.trim().is_empty() {
                        return Some(cmd);
                    }
                }
            }
        }
    }
    None
}

/// Splits a command-line argument string while respecting quoted sections.
pub fn split_args(input: &str) -> Vec<String> {
    let mut args = Vec::new();
    let mut current = String::new();
    let mut in_quotes = false;

    for ch in input.chars() {
        match ch {
            '"' => in_quotes = !in_quotes,
            c if c.is_whitespace() && !in_quotes => {
                if !current.is_empty() {
                    args.push(std::mem::take(&mut current));
                }
            }
            c => current.push(c),
        }
    }
    if !current.is_empty() {
        args.push(current);
    }
    args
}

/// Computes directory size on disk (bytes) in a background-friendly way.
pub fn compute_dir_size_bytes(dir: &Path) -> i64 {
    walkdir::WalkDir::new(dir)
        .into_iter()
        .filter_map(|e| e.ok())
        .filter(|e| e.file_type().is_file())
        .filter_map(|e| e.metadata().ok())
        .map(|m| m.len() as i64)
        .sum()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_split_args() {
        let parts = split_args(r#"--windowed -dx12 --config "C:\My Path\cfg.ini""#);
        assert_eq!(
            parts,
            vec!["--windowed", "-dx12", "--config", r#"C:\My Path\cfg.ini"#]
        );
    }

    #[test]
    fn test_normalize_epic_launch_uri() {
        assert_eq!(
            normalize_launch_uri(
                "epic",
                "com.epicgames.launcher://apps/fn%3A4fe75bbc5a674f4f9b356b5c90567da5%3AFortnite?action=launch&silent=true"
            ),
            "com.epicgames.launcher://apps/fn:4fe75bbc5a674f4f9b356b5c90567da5:Fortnite?action=launch"
        );
        assert_eq!(
            normalize_launch_uri("steam", "steam://rungameid/730"),
            "steam://rungameid/730"
        );
    }
}
