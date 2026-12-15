use crate::models::ModManagerInfo;
use std::path::PathBuf;

/// Detects popular Windows mod managers installed on the user's PC for 1-click quick launch.
pub fn detect_mod_managers() -> Vec<ModManagerInfo> {
    let mut found = Vec::new();
    let local = std::env::var("LOCALAPPDATA").unwrap_or_default();
    let roaming = std::env::var("APPDATA").unwrap_or_default();
    let prog_files = std::env::var("PROGRAMFILES").unwrap_or_else(|_| "C:\\Program Files".into());

    let candidates: &[(&str, &str, Vec<PathBuf>)] = &[
        (
            "vortex",
            "Vortex",
            vec![
                PathBuf::from(&prog_files).join("Black Tree Gaming Ltd\\Vortex\\Vortex.exe"),
                PathBuf::from(&local).join("Programs\\Vortex\\Vortex.exe"),
            ],
        ),
        (
            "mo2",
            "Mod Organizer 2",
            vec![
                PathBuf::from("C:\\Modding\\MO2\\ModOrganizer.exe"),
                PathBuf::from("C:\\MO2\\ModOrganizer.exe"),
                PathBuf::from(&local).join("ModOrganizer\\ModOrganizer.exe"),
                PathBuf::from(&prog_files).join("Mod Organizer 2\\ModOrganizer.exe"),
            ],
        ),
        (
            "r2modman",
            "r2modman",
            vec![
                PathBuf::from(&local).join("Programs\\r2modman\\r2modman.exe"),
                PathBuf::from(&prog_files).join("r2modman\\r2modman.exe"),
            ],
        ),
        (
            "thunderstore",
            "Thunderstore Mod Manager",
            vec![PathBuf::from(&local)
                .join("Programs\\Thunderstore Mod Manager\\Thunderstore Mod Manager.exe")],
        ),
        (
            "reloaded2",
            "Reloaded-II",
            vec![
                PathBuf::from(&roaming).join("Reloaded-II\\Reloaded-II.exe"),
                PathBuf::from(&local).join("Reloaded-II\\Reloaded-II.exe"),
            ],
        ),
    ];

    for (id, name, paths) in candidates {
        if let Some(existing) = paths.iter().find(|p| p.exists()) {
            found.push(ModManagerInfo {
                id: (*id).to_string(),
                name: (*name).to_string(),
                executable_path: existing.to_string_lossy().to_string(),
            });
        }
    }

    found
}
