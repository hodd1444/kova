use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Game {
    pub journal: Journal,
    pub id: String,
    pub title: String,
    pub sort_title: String,
    pub status: String,
    pub category: String, // "game" | "software" | "tool"
    pub exclude_from_tracking: bool,
    pub is_favorite: bool,
    pub is_hidden: bool,
    pub is_installed: bool,
    pub imported_seconds: i64,
    pub tracked_seconds: i64,
    pub total_seconds: i64,
    pub last_played_at: Option<i64>,
    pub install_dir: Option<String>,
    pub install_size_bytes: Option<i64>,
    pub cover_path: Option<String>,
    pub hero_path: Option<String>,
    pub logo_path: Option<String>,
    pub accent_color: Option<String>,
    pub description: Option<String>,
    pub developer: Option<String>,
    pub genres: Vec<String>,
    pub notes_markdown: String,
    pub hltb_main_hours: Option<f64>,
    pub hltb_extra_hours: Option<f64>,
    pub hltb_comp_hours: Option<f64>,
    pub hltb_fetched_at: Option<i64>,
    pub created_at: i64,
    pub updated_at: i64,
    pub sources: Vec<GameSource>,
    pub tags: Vec<Tag>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameSource {
    pub id: String,
    pub game_id: String,
    pub provider: String,
    pub external_id: String,
    pub launch_uri: Option<String>,
    pub executable_path: Option<String>,
    pub launch_args: Option<String>,
    pub install_dir: Option<String>,
    pub is_primary: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Tag {
    pub id: String,
    pub name: String,
    pub color: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaySession {
    pub id: String,
    pub game_id: String,
    pub game_title: Option<String>,
    pub source_provider: Option<String>,
    pub started_at: i64,
    pub ended_at: i64,
    pub duration_seconds: i64,
    pub is_manual: bool,
    pub detected_exe: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ActiveSessionInfo {
    pub session_id: String,
    pub game_id: String,
    pub game_title: String,
    pub provider: Option<String>,
    pub started_at: i64,
    pub elapsed_seconds: i64,
    pub detected_exe: String,
    pub is_paused_idle: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscoveredGame {
    pub provider: String,
    pub external_id: String,
    pub title: String,
    pub install_dir: Option<String>,
    pub executable_path: Option<String>,
    pub launch_uri: Option<String>,
    pub launch_args: Option<String>,
    pub install_size_bytes: Option<i64>,
    pub imported_seconds: Option<i64>,
    pub last_played_at: Option<i64>,
    pub is_installed: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LauncherStatus {
    pub id: String,
    pub display_name: String,
    pub installed: bool,
    pub detected_games: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanProgressEvent {
    pub step: usize,
    pub total_steps: usize,
    pub provider: String,
    pub label: String,
    pub found_so_far: usize,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanReport {
    pub scanned_providers: Vec<String>,
    pub discovered_count: usize,
    pub newly_added: usize,
    pub updated_count: usize,
    pub skipped_services: usize,
    pub errors: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UninstallResult {
    pub method: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ManualGameInput {
    #[serde(default)]
    pub emulated: bool,
    pub title: String,
    pub executable_path: String,
    pub launch_args: Option<String>,
    pub install_dir: Option<String>,
    pub cover_path: Option<String>,
    pub status: Option<String>,
    pub category: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameUpdateInput {
    pub journal: Option<Journal>,
    pub title: Option<String>,
    pub status: Option<String>,
    pub category: Option<String>,
    pub exclude_from_tracking: Option<bool>,
    pub is_favorite: Option<bool>,
    pub is_hidden: Option<bool>,
    pub imported_seconds: Option<i64>,
    pub notes_markdown: Option<String>,
    pub cover_path: Option<String>,
    pub hero_path: Option<String>,
    pub accent_color: Option<String>,
    pub description: Option<String>,
    pub developer: Option<String>,
    pub genres: Option<Vec<String>>,
    pub install_dir: Option<String>,
    pub install_size_bytes: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionInput {
    pub game_id: String,
    pub started_at: i64,
    pub duration_seconds: i64,
    pub source_provider: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DailyActivity {
    pub date: String,
    pub seconds: i64,
    pub session_count: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderBreakdown {
    pub provider: String,
    pub game_count: i64,
    pub total_seconds: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TopGameStat {
    pub game_id: String,
    pub title: String,
    pub total_seconds: i64,
    pub accent_color: Option<String>,
    pub cover_path: Option<String>,
    pub provider: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AnalyticsSummary {
    pub total_library_seconds: i64,
    pub total_tracked_seconds: i64,
    pub week_seconds: i64,
    pub month_seconds: i64,
    pub total_sessions: i64,
    pub current_streak_days: i64,
    pub longest_streak_days: i64,
    pub daily_activity: Vec<DailyActivity>,
    pub provider_breakdown: Vec<ProviderBreakdown>,
    pub top_games: Vec<TopGameStat>,
    pub status_counts: Vec<(String, i64)>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LaunchProfile {
    pub id: String,
    pub game_id: String,
    pub name: String,
    pub is_default: bool,
    pub source_id: Option<String>,
    pub executable_override: Option<String>,
    pub launch_args: Option<String>,
    pub working_dir: Option<String>,
    pub high_performance_power: bool,
    pub pre_launch_apps: Vec<String>,
    #[serde(default)]
    pub delay_seconds: u32,
    pub close_companion_on_exit: bool,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LaunchProfileInput {
    pub id: Option<String>,
    pub game_id: String,
    pub name: String,
    pub is_default: bool,
    pub source_id: Option<String>,
    pub executable_override: Option<String>,
    pub launch_args: Option<String>,
    pub working_dir: Option<String>,
    pub high_performance_power: bool,
    pub pre_launch_apps: Vec<String>,
    #[serde(default)]
    pub delay_seconds: u32,
    pub close_companion_on_exit: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveConfig {
    pub game_id: String,
    pub paths: Vec<String>,
    pub config_paths: Vec<String>,
    pub auto_backup_on_exit: bool,
    pub max_snapshots: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveSnapshot {
    pub id: String,
    pub game_id: String,
    pub game_title: Option<String>,
    pub label: String,
    pub file_path: String,
    pub size_bytes: i64,
    pub is_auto: bool,
    pub is_pinned: bool,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DetectedPaths {
    pub save_paths: Vec<String>,
    pub config_paths: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModManagerInfo {
    pub id: String,
    pub name: String,
    pub executable_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BulkGamePatch {
    pub status: Option<String>,
    pub category: Option<String>,
    pub exclude_from_tracking: Option<bool>,
    pub is_hidden: Option<bool>,
    pub add_tag_id: Option<String>,
    pub remove_tag_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    #[serde(default = "default_true")]
    pub minimize_to_tray_on_close: bool,
    #[serde(default = "default_true")]
    pub hide_to_tray_on_launch: bool,
    #[serde(default = "default_true")]
    pub restore_from_tray_on_exit: bool,
    #[serde(default)]
    pub start_with_windows: bool,
    #[serde(default = "default_idle_minutes")]
    pub idle_pause_minutes: u32,
    #[serde(default)]
    pub has_completed_onboarding: bool,
    #[serde(default = "default_theme")]
    pub theme: String,
    #[serde(default)]
    pub reduced_motion: bool,
    #[serde(default = "default_true")]
    pub discord_rpc_enabled: bool,
    #[serde(default)]
    pub discord_rpc_show_idle: bool,
    #[serde(default = "default_true")]
    pub discord_rpc_show_playtime: bool,
    #[serde(default)]
    pub discord_rpc_show_sessions: bool,
    #[serde(default)]
    pub discord_rpc_game_stats: bool,
    #[serde(default = "default_true")]
    pub global_hotkey_enabled: bool,
    #[serde(default = "default_global_hotkey")]
    pub global_hotkey: String,
    #[serde(default = "default_true")]
    pub sounds_enabled: bool,
    #[serde(default = "default_grid_density")]
    pub grid_density: String,
    #[serde(default)]
    pub sidebar_collapsed: bool,
    #[serde(default)]
    pub window_width: Option<u32>,
    #[serde(default)]
    pub window_height: Option<u32>,
    #[serde(default)]
    pub window_x: Option<i32>,
    #[serde(default)]
    pub window_y: Option<i32>,
    #[serde(default)]
    pub window_maximized: bool,
    #[serde(default = "default_true")]
    pub check_updates_on_startup: bool,
    #[serde(default = "default_update_repo")]
    pub update_repo: Option<String>,
    #[serde(default)]
    pub save_backup_dir: Option<String>,
    #[serde(default)]
    pub backup_interval_hours: u32,
    #[serde(default)]
    pub exit_backup_min_minutes: u32,
    pub steamgriddb_api_key: Option<String>,
    pub steam_api_key: Option<String>,
    pub steam_id: Option<String>,
    #[serde(default = "default_providers")]
    pub enabled_providers: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AutostartStatus {
    pub plugin_enabled: bool,
    pub registry_entry: Option<String>,
    pub current_exe: Option<String>,
    pub path_matches_current_exe: bool,
    pub points_to_debug_build: bool,
    pub disabled_in_task_manager: bool,
    pub has_legacy_entry: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscordRpcStatus {
    pub state: String, // "connected" | "disabled" | "not_running" | "error"
    pub detail: String,
    pub active_game: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCheckResult {
    pub current_version: String,
    pub latest_version: Option<String>,
    pub update_available: bool,
    pub release_notes: Option<String>,
    pub download_url: Option<String>,
    pub checked_at: i64,
    pub status: String, // "up_to_date" | "update_available" | "offline" | "not_configured" | "error"
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HltbBatchProgress {
    pub current: usize,
    pub total: usize,
    pub game_title: String,
    pub found_count: usize,
}

fn default_theme() -> String {
    "obsidian".into()
}

fn default_global_hotkey() -> String {
    "Ctrl+Alt+Space".into()
}

fn default_grid_density() -> String {
    "comfortable".into()
}

fn default_update_repo() -> Option<String> {
    Some("hodd1444/kova".into())
}

fn default_true() -> bool {
    true
}

fn default_idle_minutes() -> u32 {
    15
}

fn default_providers() -> Vec<String> {
    vec![
        "steam".into(),
        "epic".into(),
        "xbox".into(),
        "battlenet".into(),
        "ubisoft".into(),
        "ea".into(),
        "riot".into(),
        "gog".into(),
        "manual".into(),
    ]
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            minimize_to_tray_on_close: true,
            hide_to_tray_on_launch: true,
            restore_from_tray_on_exit: true,
            start_with_windows: false,
            idle_pause_minutes: 15,
            has_completed_onboarding: false,
            theme: default_theme(),
            reduced_motion: false,
            discord_rpc_enabled: true,
            discord_rpc_show_idle: false,
            discord_rpc_show_playtime: true,
            discord_rpc_show_sessions: false,
            discord_rpc_game_stats: false,
            global_hotkey_enabled: true,
            global_hotkey: default_global_hotkey(),
            sounds_enabled: true,
            grid_density: default_grid_density(),
            sidebar_collapsed: false,
            window_width: None,
            window_height: None,
            window_x: None,
            window_y: None,
            window_maximized: false,
            check_updates_on_startup: true,
            update_repo: default_update_repo(),
            save_backup_dir: None,
            backup_interval_hours: 0,
            exit_backup_min_minutes: 0,
            steamgriddb_api_key: None,
            steam_api_key: None,
            steam_id: None,
            enabled_providers: default_providers(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageEntry {
    pub game_id: String,
    pub title: String,
    pub install_dir: String,
    pub drive: String,
    pub size_bytes: i64,
    pub last_played_at: Option<i64>,
    pub total_seconds: i64,
    pub provider: Option<String>,
    pub category: String,
}

pub fn normalize_sort_title(title: &str) -> String {
    let lower = title.trim().to_lowercase();
    for prefix in ["the ", "a ", "an "] {
        if let Some(rest) = lower.strip_prefix(prefix) {
            return rest.trim().to_string();
        }
    }
    lower
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Journal {
    pub rating: u8,
    pub review: String,
    pub completions: Vec<String>,
    pub session_notes: std::collections::BTreeMap<String, String>,
    pub milestones: Vec<String>,
}
