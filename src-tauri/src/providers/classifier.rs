/// Classification & non-game service filtering for discovered launcher entries.
///
/// Prevents background services, redistributables, launchers, and anti-cheat tools
/// (e.g. "Ubisoft Connect Services", "Epic Online Services", "EA AntiCheat") from
/// appearing as games, and automatically classifies desktop software/utilities
/// (e.g. "Wallpaper Engine", "Lossless Scaling") so they are excluded from active
/// playtime tracking by default.

const IGNORED_TITLE_SUBSTRINGS: &[&str] = &[
    "ubisoft connect",
    "ubisoft game launcher",
    "uplay",
    "epic online services",
    "epic games launcher",
    "steamworks common redistributables",
    "steam linux runtime",
    "proton experimental",
    "proton hotfix",
    "proton 7",
    "proton 8",
    "proton 9",
    "proton 10",
    "ea anticheat",
    "ea background service",
    "riot vanguard",
    "riot client",
    "battle.net",
    "blizzard update agent",
    "gaming services",
    "xbox identity provider",
    "microsoft visual c++",
    "directx",
    "vulkan runtime",
    "dedicated server",
    "redistributable",
];

const IGNORED_EXACT_TITLES: &[&str] = &[
    "ea app",
    "origin",
    "steam",
    "xbox",
    "ubisoft",
    "epic games",
];

/// Steam AppIDs that are well-known desktop utilities / software (not games).
const KNOWN_SOFTWARE_STEAM_IDS: &[&str] = &[
    "431960",  // Wallpaper Engine
    "993090",  // Lossless Scaling
    "629520",  // Soundpad
    "388080",  // Borderless Gaming
    "1366800", // Crosshair X
    "1905180", // OBS Studio
    "431730",  // Aseprite
    "365670",  // Blender
    "223850",  // 3DMark
    "367670",  // Controller Companion
    "1068820", // OVR Toolkit
    "382110",  // Virtual Desktop
    "966610",  // FPS Monitor
    "227260",  // DisplayFusion
    "1325860", // VTube Studio
    "400040",  // ShareX
    "250820",  // SteamVR
    "719950",  // Windows Mixed Reality for SteamVR
    "1118310", // RetroArch (optional, still useful to keep tracked? keep out of software)
];

const SOFTWARE_TITLE_KEYWORDS: &[&str] = &[
    "wallpaper engine",
    "lossless scaling",
    "soundpad",
    "borderless gaming",
    "crosshair x",
    "obs studio",
    "aseprite",
    "blender",
    "3dmark",
    "pcmark",
    "controller companion",
    "ovr toolkit",
    "virtual desktop",
    "fps monitor",
    "displayfusion",
    "vtube studio",
    "sharex",
    "lively wallpaper",
    "translucenttb",
    "voicemod",
    "stream deck",
    "steamvr",
];

const TOOL_TITLE_KEYWORDS: &[&str] = &[
    " sdk",
    "mod tools",
    "modding tool",
    "creation kit",
    "authoring tools",
    "level editor",
    "benchmark",
    "server manager",
];

/// Returns `true` if the discovered entry is a launcher service, runtime, or anti-cheat
/// that should never be added to the library.
pub fn is_ignored_service(title: &str, provider: &str, external_id: &str) -> bool {
    let lower = title.trim().to_lowercase();
    if lower.is_empty() {
        return true;
    }
    if IGNORED_EXACT_TITLES.contains(&lower.as_str()) {
        return true;
    }
    if IGNORED_TITLE_SUBSTRINGS.iter().any(|sub| lower.contains(sub)) {
        return true;
    }
    // Steamworks / Proton runtimes
    if provider == "steam"
        && matches!(
            external_id,
            "228980" | "1070560" | "1391110" | "1628350" | "1493710" | "1887720" | "2348590" | "2805730"
        )
    {
        return true;
    }
    false
}

/// Classifies a discovered entry into `(category, exclude_from_tracking)`.
/// Categories: `"game"`, `"software"`, `"tool"`.
pub fn classify_entry(title: &str, provider: &str, external_id: &str) -> (&'static str, bool) {
    let lower = title.trim().to_lowercase();

    if provider == "steam" && KNOWN_SOFTWARE_STEAM_IDS.contains(&external_id) {
        return ("software", true);
    }
    if SOFTWARE_TITLE_KEYWORDS.iter().any(|k| lower.contains(k)) {
        return ("software", true);
    }
    if TOOL_TITLE_KEYWORDS.iter().any(|k| lower.contains(k)) {
        return ("tool", true);
    }

    ("game", false)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_filters_ubisoft_connect_services() {
        assert!(is_ignored_service("Ubisoft Connect Services", "ubisoft", "99"));
        assert!(is_ignored_service("Ubisoft Connect", "ubisoft", "1"));
        assert!(is_ignored_service("Epic Online Services", "epic", "eos"));
        assert!(is_ignored_service("EA AntiCheat", "ea", "ac"));
        assert!(!is_ignored_service("Assassin's Creed Mirage", "ubisoft", "6100"));
        assert!(!is_ignored_service("Elden Ring", "steam", "1245620"));
    }

    #[test]
    fn test_classifies_wallpaper_engine_and_tools() {
        assert_eq!(
            classify_entry("Wallpaper Engine", "steam", "431960"),
            ("software", true)
        );
        assert_eq!(
            classify_entry("Lossless Scaling", "steam", "993090"),
            ("software", true)
        );
        assert_eq!(
            classify_entry("Skyrim Creation Kit", "steam", "1946180"),
            ("tool", true)
        );
        assert_eq!(
            classify_entry("Hades II", "steam", "1145350"),
            ("game", false)
        );
    }
}
