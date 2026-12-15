import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import type {
  ActiveSessionInfo,
  AnalyticsSummary,
  AppSettings,
  AutostartStatus,
  BulkGamePatch,
  ConfigFileInfo,
  DetectedPaths,
  DiscordRpcStatus,
  Game,
  GameAchievementsResult,
  GameCategory,
  GameDetailMeta,
  GameNewsResult,
  GameStatus,
  GameUpdateInput,
  LaunchProfile,
  LaunchProfileInput,
  LauncherStatus,
  LocalMediaItem,
  ManualGameInput,
  ModManagerInfo,
  PlaySession,
  SaveConfig,
  SaveSnapshot,
  ScanReport,
  SessionInput,
  StorageEntry,
  Tag,
  UninstallResult,
  UpdateCheckResult,
} from "@/types";

export const api = {
  listGames: (includeHidden = false) =>
    invoke<Game[]>("list_games", { includeHidden }),

  getGame: (gameId: string) => invoke<Game>("get_game", { gameId }),

  detectLaunchers: () => invoke<LauncherStatus[]>("detect_launchers"),

  scanLaunchers: () => invoke<ScanReport>("scan_launchers"),

  launchGame: (gameId: string, sourceId?: string, profileId?: string) =>
    invoke<void>("launch_game", {
      gameId,
      sourceId: sourceId ?? null,
      profileId: profileId ?? null,
    }),

  stopGame: (gameId: string) => invoke<number>("stop_game", { gameId }),

  uninstallGame: (gameId: string) =>
    invoke<UninstallResult>("uninstall_game", { gameId }),

  addManualGame: (input: ManualGameInput) =>
    invoke<Game>("add_manual_game", { input }),

  updateGame: (gameId: string, patch: GameUpdateInput) =>
    invoke<Game>("update_game", { gameId, patch }),

  deleteGame: (gameId: string) => invoke<void>("delete_game", { gameId }),

  mergeGames: (primaryGameId: string, secondaryGameId: string) =>
    invoke<Game>("merge_games", { primaryGameId, secondaryGameId }),

  setPrimarySource: (gameId: string, sourceId: string) =>
    invoke<Game>("set_primary_source", { gameId, sourceId }),

  getStoreExtras: (gameId: string) =>
    invoke<{publisher:string|null; releaseDate:string|null; screenshots:string[]} | null>("get_store_extras", {gameId}),
  fetchGameMedia: (gameId: string, force = false) =>
    invoke<Game>("fetch_game_media", { gameId, force }),

  setCustomGameImage: (gameId: string, kind: "cover" | "hero", filePath: string) =>
    invoke<Game>("set_custom_game_image", { gameId, kind, filePath }),

  setCustomGameImageBytes: (gameId: string, kind: "cover" | "hero", bytes: number[]) =>
    invoke<Game>("set_custom_game_image_bytes", { gameId, kind, bytes }),

  getMediaCacheSize: () => invoke<number>("get_media_cache_size"),
  clearMediaCache: () => invoke<number>("clear_media_cache"),
  openAppDataFolder: () => invoke<void>("open_app_data_folder"),

  getActiveSession: () => invoke<ActiveSessionInfo | null>("get_active_session"),

  listSessions: (gameId?: string, limit = 100) =>
    invoke<PlaySession[]>("list_sessions", { gameId: gameId ?? null, limit }),

  addManualSession: (input: SessionInput) =>
    invoke<PlaySession>("add_manual_session", { input }),

  deleteSession: (sessionId: string) =>
    invoke<void>("delete_session", { sessionId }),

  listTags: () => invoke<Tag[]>("list_tags"),

  createTag: (name: string, color: string) =>
    invoke<Tag>("create_tag", { name, color }),

  deleteTag: (tagId: string) => invoke<void>("delete_tag", { tagId }),

  toggleGameTag: (gameId: string, tagId: string) =>
    invoke<Game>("toggle_game_tag", { gameId, tagId }),

  getAnalytics: (days = 140) => invoke<AnalyticsSummary>("get_analytics", { days }),

  getStorageEntries: () => invoke<StorageEntry[]>("get_storage_entries"),

  scanStorageSizes: () => invoke<StorageEntry[]>("scan_storage_sizes"),

  openInstallFolder: (gameId: string) =>
    invoke<void>("open_install_folder", { gameId }),

  getSettings: () => invoke<AppSettings>("get_settings"),

  saveSettings: (settings: AppSettings) =>
    invoke<AppSettings>("save_settings", { settings }),

  hideToTray: () => invoke<void>("hide_to_tray"),

  // v1.1 IPC
  listHiddenGames: () => invoke<Game[]>("list_hidden_games"),
  bulkUpdateGames: (gameIds: string[], patch: BulkGamePatch) =>
    invoke<number>("bulk_update_games", { gameIds, patch }),

  listLaunchProfiles: (gameId: string) =>
    invoke<LaunchProfile[]>("list_launch_profiles", { gameId }),
  upsertLaunchProfile: (input: LaunchProfileInput) =>
    invoke<LaunchProfile>("upsert_launch_profile", { input }),
  deleteLaunchProfile: (profileId: string) =>
    invoke<void>("delete_launch_profile", { profileId }),

  ludusaviPreview: (gameId: string, path: string) => invoke<string[]>("ludusavi_preview", {gameId, path}),
  detectGameSavePaths: (gameId: string) =>
    invoke<DetectedPaths>("detect_game_save_paths", { gameId }),
  getSaveConfig: (gameId: string) => invoke<SaveConfig>("get_save_config", { gameId }),
  saveSaveConfig: (config: SaveConfig) => invoke<SaveConfig>("save_save_config", { config }),
  listSaveSnapshots: (gameId?: string) =>
    invoke<SaveSnapshot[]>("list_save_snapshots", { gameId: gameId ?? null }),
  createSaveSnapshot: (gameId: string, label?: string) =>
    invoke<SaveSnapshot>("create_save_snapshot", { gameId, label: label ?? null }),
  previewSnapshot: (gameId: string, snapshotId: string) =>
    invoke<string[]>("preview_snapshot", { gameId, snapshotId }),
  restoreSaveSnapshot: (gameId: string, snapshotId: string) =>
    invoke<SaveSnapshot>("restore_save_snapshot", { gameId, snapshotId }),
  togglePinSnapshot: (snapshotId: string) =>
    invoke<SaveSnapshot>("toggle_pin_snapshot", { snapshotId }),
  deleteSaveSnapshot: (snapshotId: string) =>
    invoke<void>("delete_save_snapshot", { snapshotId }),

  detectModManagers: () => invoke<ModManagerInfo[]>("detect_mod_managers"),
  openLocalPath: (path: string) => invoke<void>("open_local_path", { path }),

  exportLibraryJson: (destPath: string) => invoke<void>("export_library_json", { destPath }),
  exportPlaytimeCsv: (destPath: string) => invoke<void>("export_playtime_csv", { destPath }),
  backupDatabaseFile: (destPath: string) => invoke<void>("backup_database_file", { destPath }),

  // v0.2 Kova IPC
  isWindowHidden: () => invoke<boolean>("is_window_hidden"),
  getAutostartStatus: () => invoke<AutostartStatus>("get_autostart_status"),
  repairAutostart: () => invoke<AutostartStatus>("repair_autostart"),
  getDiscordRpcStatus: () => invoke<DiscordRpcStatus>("get_discord_rpc_status"),
  reconnectDiscordRpc: () => invoke<DiscordRpcStatus>("reconnect_discord_rpc"),
  fetchGameHltb: (gameId: string, force = false) =>
    invoke<Game>("fetch_game_hltb", { gameId, force }),
  setGameHltb: (
    gameId: string,
    mainHours: number | null,
    extraHours: number | null,
    compHours: number | null
  ) => invoke<Game>("set_game_hltb", { gameId, mainHours, extraHours, compHours }),
  checkForUpdates: () => invoke<UpdateCheckResult>("check_for_updates"),
  downloadAndInstallUpdate: (downloadUrl: string, version: string) =>
    invoke<void>("download_and_install_update", { downloadUrl, version }),
  hideOverlay: () => invoke<void>("hide_overlay"),
  openGameFromOverlay: (gameId: string) =>
    invoke<void>("open_game_from_overlay", { gameId }),
  getHotkeyStatus: () =>
    invoke<{ enabled: boolean; shortcut: string; registered: boolean }>("get_hotkey_status"),
  setHotkeyRecording: (recording: boolean) =>
    invoke<void>("set_hotkey_recording", { recording }),
  batchFetchMissingHltb: () => invoke<number>("batch_fetch_missing_hltb"),

  // v1.2 Game Detail Tabs
  scanGameMedia: (gameId: string, extraFolders?: string[]) =>
    invoke<LocalMediaItem[]>("scan_game_media", {
      gameId,
      extraFolders: extraFolders ?? null,
    }),
  listGameConfigFiles: (gameId: string) =>
    invoke<ConfigFileInfo[]>("list_game_config_files", { gameId }),
  readGameConfigFile: (path: string) =>
    invoke<string>("read_game_config_file", { path }),
  saveGameConfigFile: (path: string, content: string, createBackup = true) =>
    invoke<string>("save_game_config_file", { path, content, createBackup }),
  fetchGameNews: (gameId: string) =>
    invoke<GameNewsResult>("fetch_game_news", { gameId }),
  fetchGameAchievements: (gameId: string) =>
    invoke<GameAchievementsResult>("fetch_game_achievements", { gameId }),
  getGameDetailMeta: (gameId: string) =>
    invoke<GameDetailMeta>("get_game_detail_meta", { gameId }),
  saveGameDetailMeta: (gameId: string, payload: GameDetailMeta) =>
    invoke<GameDetailMeta>("save_game_detail_meta", { gameId, payload }),
};

export function resolveMediaUrl(filePath: string | null | undefined): string | null {
  if (!filePath) return null;
  if (filePath.startsWith("http://") || filePath.startsWith("https://")) {
    return filePath;
  }
  try {
    return convertFileSrc(filePath);
  } catch {
    return null;
  }
}

export function formatPlaytime(seconds: number, compact = false): string {
  if (!seconds || seconds <= 0) return compact ? "0h" : "Never played";
  const mins = Math.floor(seconds / 60);
  if (mins < 60) {
    return `${Math.max(1, mins)}m`;
  }
  const hours = seconds / 3600;
  if (hours >= 100) {
    return `${Math.round(hours)}h`;
  }
  return `${hours.toFixed(1)}h`;
}

export function formatDurationDetailed(seconds: number): string {
  const safe = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

export function formatLiveClock(seconds: number): string {
  const safe = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

export function formatRelativeTime(unixSec: number | null | undefined): string {
  if (!unixSec) return "Never";
  const now = Math.floor(Date.now() / 1000);
  const diff = Math.max(0, now - unixSec);
  if (diff < 120) return "Just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  const days = Math.floor(diff / 86400);
  if (days === 1) return "Yesterday";
  if (days < 30) return `${days}d ago`;
  const d = new Date(unixSec * 1000);
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: days > 300 ? "numeric" : undefined });
}

export function formatBytes(bytes: number | null | undefined): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return "—";
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(1)} GB`;
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(mb < 10 ? 1 : 0)} MB`;
  const kb = bytes / 1024;
  if (kb >= 1) return `${Math.round(kb)} KB`;
  return `${Math.round(bytes)} B`;
}

export const PROVIDERS = [
  { id: "steam", label: "Steam", short: "STM", color: "#66C0F4" },
  { id: "epic", label: "Epic", short: "EPC", color: "#E2E8F0" },
  { id: "xbox", label: "Xbox", short: "XBX", color: "#107C10" },
  { id: "gog", label: "GOG Galaxy", short: "GOG", color: "#C084FC" },
  { id: "battlenet", label: "Battle.net", short: "BNET", color: "#00AEFF" },
  { id: "ubisoft", label: "Ubisoft", short: "UBI", color: "#6366F1" },
  { id: "ea", label: "EA App", short: "EA", color: "#FF4747" },
  { id: "riot", label: "Riot", short: "RIOT", color: "#EB0029" },
  { id: "manual", label: "Custom", short: "EXE", color: "#94A3B8" },
] as const;

export function getProviderMeta(provider: string | null | undefined) {
  return (
    PROVIDERS.find((p) => p.id === provider) ?? {
      id: provider ?? "manual",
      label: provider ?? "Custom",
      short: "EXE",
      color: "#94A3B8",
    }
  );
}

export const GAME_CATEGORIES: { id: GameCategory; label: string }[] = [
  { id: "game", label: "Game" },
  { id: "software", label: "Software" },
  { id: "tool", label: "Tool" },
];

export const GAME_STATUSES: { id: GameStatus; label: string; color: string }[] = [
  { id: "playing", label: "Playing", color: "#2DD4BF" },
  { id: "backlog", label: "Backlog", color: "#8E96A4" },
  { id: "completed", label: "Completed", color: "#FF5A36" },
  { id: "on_hold", label: "On Hold", color: "#F59E0B" },
  { id: "endless", label: "Endless", color: "#5EEAD4" },
  { id: "dropped", label: "Dropped", color: "#F43F5E" },
];

export function getStatusMeta(status: string) {
  return (
    GAME_STATUSES.find((s) => s.id === status) ?? {
      id: "backlog" as GameStatus,
      label: "Backlog",
      color: "#94A3B8",
    }
  );
}

/** Deterministic tasteful accent fallback aligned with Kova when artwork isn't loaded yet. */
export function getGameAccent(game: { title: string; accentColor?: string | null }): string {
  if (game.accentColor && /^#[0-9A-Fa-f]{6}$/.test(game.accentColor)) {
    return game.accentColor;
  }
  const palette = ["#FF5A36", "#FF7152", "#2DD4BF", "#F59E0B", "#FB7185", "#14B8A6"];
  let hash = 0;
  for (let i = 0; i < game.title.length; i++) {
    hash = (hash * 31 + game.title.charCodeAt(i)) | 0;
  }
  return palette[Math.abs(hash) % palette.length];
}
