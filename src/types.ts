export type GameCategory = "game" | "software" | "tool";

export interface GameSource {
  id: string;
  gameId: string;
  provider: string;
  externalId: string;
  launchUri: string | null;
  executablePath: string | null;
  launchArgs: string | null;
  installDir: string | null;
  isPrimary: boolean;
}

export interface Tag {
  id: string;
  name: string;
  color: string;
}

export interface Journal {
  rating: number;
  review: string;
  completions: string[];
  sessionNotes: Record<string, string>;
  milestones: string[];
}

export interface Game {
  journal: Journal;
  id: string;
  title: string;
  sortTitle: string;
  status: GameStatus;
  category: GameCategory;
  excludeFromTracking: boolean;
  isFavorite: boolean;
  isHidden: boolean;
  isInstalled: boolean;
  importedSeconds: number;
  trackedSeconds: number;
  totalSeconds: number;
  lastPlayedAt: number | null;
  installDir: string | null;
  installSizeBytes: number | null;
  coverPath: string | null;
  heroPath: string | null;
  logoPath: string | null;
  accentColor: string | null;
  description: string | null;
  developer: string | null;
  genres: string[];
  notesMarkdown: string;
  hltbMainHours: number | null;
  hltbExtraHours: number | null;
  hltbCompHours: number | null;
  hltbFetchedAt: number | null;
  createdAt: number;
  updatedAt: number;
  sources: GameSource[];
  tags: Tag[];
}

export type GameStatus =
  | "playing"
  | "backlog"
  | "completed"
  | "on_hold"
  | "dropped"
  | "endless";

export interface PlaySession {
  id: string;
  gameId: string;
  gameTitle: string | null;
  sourceProvider: string | null;
  startedAt: number;
  endedAt: number;
  durationSeconds: number;
  isManual: boolean;
  detectedExe: string | null;
}

export interface ActiveSessionInfo {
  sessionId: string;
  gameId: string;
  gameTitle: string;
  provider: string | null;
  startedAt: number;
  elapsedSeconds: number;
  detectedExe: string;
  isPausedIdle: boolean;
}

export interface LauncherStatus {
  id: string;
  displayName: string;
  installed: boolean;
  detectedGames: number;
}

export interface ScanProgressEvent {
  step: number;
  totalSteps: number;
  provider: string;
  label: string;
  foundSoFar: number;
  detail: string;
}

export interface ScanReport {
  scannedProviders: string[];
  discoveredCount: number;
  newlyAdded: number;
  updatedCount: number;
  skippedServices: number;
  errors: string[];
}

export interface UninstallResult {
  method: string;
  message: string;
}

export interface DailyActivity {
  date: string;
  seconds: number;
  sessionCount: number;
}

export interface ProviderBreakdown {
  provider: string;
  gameCount: number;
  totalSeconds: number;
}

export interface TopGameStat {
  gameId: string;
  title: string;
  totalSeconds: number;
  accentColor: string | null;
  coverPath: string | null;
  provider: string | null;
}

export interface AnalyticsSummary {
  totalLibrarySeconds: number;
  totalTrackedSeconds: number;
  weekSeconds: number;
  monthSeconds: number;
  totalSessions: number;
  currentStreakDays: number;
  longestStreakDays: number;
  dailyActivity: DailyActivity[];
  providerBreakdown: ProviderBreakdown[];
  topGames: TopGameStat[];
  statusCounts: [string, number][];
}

export type ThemePreset = "obsidian" | "amoled" | "slate";

export interface LaunchProfile {
  id: string;
  gameId: string;
  name: string;
  isDefault: boolean;
  sourceId: string | null;
  executableOverride: string | null;
  launchArgs: string | null;
  workingDir: string | null;
  highPerformancePower: boolean;
  preLaunchApps: string[];
  delaySeconds: number;
  closeCompanionOnExit: boolean;
  createdAt: number;
}

export interface LaunchProfileInput {
  id?: string | null;
  gameId: string;
  name: string;
  isDefault: boolean;
  sourceId?: string | null;
  executableOverride?: string | null;
  launchArgs?: string | null;
  workingDir?: string | null;
  highPerformancePower: boolean;
  preLaunchApps: string[];
  delaySeconds: number;
  closeCompanionOnExit: boolean;
}

export interface SaveConfig {
  gameId: string;
  paths: string[];
  configPaths: string[];
  autoBackupOnExit: boolean;
  maxSnapshots: number;
}

export interface SaveSnapshot {
  id: string;
  gameId: string;
  gameTitle: string | null;
  label: string;
  filePath: string;
  sizeBytes: number;
  isAuto: boolean;
  isPinned: boolean;
  createdAt: number;
}

export interface DetectedPaths {
  savePaths: string[];
  configPaths: string[];
}

export interface ModManagerInfo {
  id: string;
  name: string;
  executablePath: string;
}

export interface BulkGamePatch {
  status?: GameStatus | null;
  category?: GameCategory | null;
  excludeFromTracking?: boolean | null;
  isHidden?: boolean | null;
  addTagId?: string | null;
  removeTagId?: string | null;
}

export type GridDensity = "compact" | "comfortable" | "large";

export interface AppSettings {
  minimizeToTrayOnClose: boolean;
  hideToTrayOnLaunch: boolean;
  restoreFromTrayOnExit: boolean;
  startWithWindows: boolean;
  idlePauseMinutes: number;
  hasCompletedOnboarding: boolean;
  theme: ThemePreset;
  reducedMotion: boolean;
  discordRpcEnabled: boolean;
  discordRpcShowIdle: boolean;
  discordRpcShowPlaytime: boolean;
  discordRpcShowSessions?: boolean;
  discordRpcGameStats?: boolean;
  globalHotkeyEnabled: boolean;
  globalHotkey: string;
  soundsEnabled: boolean;
  gridDensity: GridDensity;
  sidebarCollapsed: boolean;
  windowWidth: number | null;
  windowHeight: number | null;
  windowX: number | null;
  windowY: number | null;
  windowMaximized: boolean;
  checkUpdatesOnStartup: boolean;
  updateRepo: string | null;
  saveBackupDir: string | null;
  backupIntervalHours?: number;
  exitBackupMinMinutes?: number;
  steamgriddbApiKey: string | null;
  steamApiKey: string | null;
  steamId: string | null;
  enabledProviders: string[];
}

export interface HltbBatchProgress {
  current: number;
  total: number;
  gameTitle: string;
  foundCount: number;
}

export interface AutostartStatus {
  pluginEnabled: boolean;
  registryEntry: string | null;
  currentExe: string | null;
  pathMatchesCurrentExe: boolean;
  pointsToDebugBuild: boolean;
  disabledInTaskManager: boolean;
  hasLegacyEntry: boolean;
}

export interface DiscordRpcStatus {
  state: "connected" | "disabled" | "not_running" | "error";
  detail: string;
  activeGame: string | null;
}

export interface UpdateCheckResult {
  currentVersion: string;
  latestVersion: string | null;
  updateAvailable: boolean;
  releaseNotes: string | null;
  downloadUrl: string | null;
  checkedAt: number;
  status: "up_to_date" | "update_available" | "offline" | "not_configured" | "error";
  message: string;
}

export interface StorageEntry {
  gameId: string;
  title: string;
  installDir: string;
  drive: string;
  sizeBytes: number;
  lastPlayedAt: number | null;
  totalSeconds: number;
  provider: string | null;
  category: GameCategory;
}

export interface ManualGameInput {
  emulated?: boolean;
  title: string;
  executablePath: string;
  launchArgs?: string | null;
  installDir?: string | null;
  coverPath?: string | null;
  status?: GameStatus;
  category?: GameCategory;
}

export interface GameUpdateInput {
  journal?: Journal;
  title?: string;
  status?: GameStatus;
  category?: GameCategory;
  excludeFromTracking?: boolean;
  isFavorite?: boolean;
  isHidden?: boolean;
  importedSeconds?: number;
  notesMarkdown?: string;
  coverPath?: string;
  heroPath?: string;
  accentColor?: string;
  description?: string;
  developer?: string;
  genres?: string[];
  installDir?: string;
  installSizeBytes?: number;
}

export interface SessionInput {
  gameId: string;
  startedAt: number;
  durationSeconds: number;
  sourceProvider?: string | null;
}

export type NavSection = "library" | "recent" | "software" | "analytics" | "toolbox" | "settings";
export type SortOption = "recent" | "playtime" | "shortest" | "title" | "size" | "added" | "least" | "oldest";
export type ViewMode = "grid" | "list";

export interface LocalMediaItem {
  path: string;
  fileName: string;
  kind: "image" | "video";
  source: "steam" | "medal" | "gamebar" | "nvidia" | "custom" | string;
  modifiedAt: number;
  sizeBytes: number;
}

export interface ConfigFileInfo {
  path: string;
  fileName: string;
  folder: string;
  sizeBytes: number;
  modifiedAt: number;
}

export interface GameNewsItem {
  id: string;
  title: string;
  url: string;
  author: string;
  feedLabel: string;
  date: number;
  snippet: string;
  isPatchNote: boolean;
}

export interface GameNewsResult {
  sourceLabel: string;
  items: GameNewsItem[];
}

export interface SteamAchievementItem {
  apiName: string;
  displayName: string;
  globalPercent: number;
}

export interface GameAchievementsResult {
  sourceLabel: string;
  totalCount: number;
  items: SteamAchievementItem[];
}

export interface GameGoalItem {
  id: string;
  text: string;
  done: boolean;
}

export interface GameTweaksMeta {
  displayMode?: string;
  fpsCap?: string;
  hdr?: string;
  vsync?: string;
  launchArgsNote?: string;
  fixNotes?: string;
}

export interface GamePerformanceMeta {
  preset?: string;
  resolution?: string;
  upscaling?: string;
  targetFps?: string;
  avgFps?: string;
  gpuDriver?: string;
  notes?: string;
}

export interface GameDetailMeta {
  goals?: GameGoalItem[];
  tweaks?: GameTweaksMeta;
  performance?: GamePerformanceMeta;
  customMediaFolders?: string[];
}

export interface UpdateDownloadProgress {
  downloadedBytes: number;
  totalBytes: number | null;
  percent: number;
  phase: "downloading" | "launching" | "error" | string;
}
