import { applyRule, type Rule } from "@/lib/collections";
import { create } from "zustand";
import { api } from "@/lib/api";
import { playLaunchSound, playSuccessSound } from "@/lib/sounds";
import type {
  ActiveSessionInfo,
  AnalyticsSummary,
  AppSettings,
  BulkGamePatch,
  Game,
  GameStatus,
  GameUpdateInput,
  GridDensity,
  ManualGameInput,
  NavSection,
  PlaySession,
  ScanReport,
  SessionInput,
  SortOption,
  StorageEntry,
  Tag,
  UpdateCheckResult,
  UpdateDownloadProgress,
  ViewMode,
} from "@/types";

interface ToastMessage {
  id: number;
  text: string;
  tone: "info" | "success" | "error";
}

interface NavHistoryEntry {
  section: NavSection;
  gameId: string | null;
}

const MAX_NAV_HISTORY = 50;

function pushNavHistory(
  history: NavHistoryEntry[],
  index: number,
  section: NavSection,
  gameId: string | null
): { navHistory: NavHistoryEntry[]; navHistoryIndex: number } {
  const current = history[index];
  if (current && current.section === section && current.gameId === gameId) {
    return { navHistory: history, navHistoryIndex: index };
  }
  const next = [...history.slice(0, index + 1), { section, gameId }];
  if (next.length > MAX_NAV_HISTORY) {
    const trimmed = next.slice(next.length - MAX_NAV_HISTORY);
    return { navHistory: trimmed, navHistoryIndex: trimmed.length - 1 };
  }
  return { navHistory: next, navHistoryIndex: next.length - 1 };
}

interface GameStore {
  games: Game[];
  tags: Tag[];
  settings: AppSettings | null;
  activeSession: ActiveSessionInfo | null;
  analytics: AnalyticsSummary | null;
  storageEntries: StorageEntry[];
  sessions: PlaySession[];

  activeSection: NavSection;
  selectedGameId: string | null;
  navHistory: NavHistoryEntry[];
  navHistoryIndex: number;
  focusedIndex: number;
  focusViaKeyboard: boolean;
  sidebarCollapsed: boolean;
  altQuickLaunchArmed: boolean;

  // Filters
  sourceFilter: string | null;
  statusFilter: GameStatus | null;
  tagFilter: string | null;
  onlyFavorites: boolean;
  onlyInstalled: boolean;
  onlyNeverPlayed: boolean;
  rule: Rule | "";
  onlyRecentlyAdded: boolean;
  searchQuery: string;
  sortBy: SortOption;
  viewMode: ViewMode;
  gridDensity: GridDensity;

  // Modals & status
  commandPaletteOpen: boolean;
  shortcutsModalOpen: boolean;
  availableUpdate: UpdateCheckResult | null;
  updateDownload: UpdateDownloadProgress | null;
  addManualModalOpen: boolean;
  droppedExePath: string | null;
  mergeSourceGameId: string | null;
  quitConfirmGameId: string | null;
  uninstallConfirmGameId: string | null;
  profilesModalGameId: string | null;
  onboardingOpen: boolean;
  selectionMode: boolean;
  selectedIds: string[];
  isLoading: boolean;
  isScanning: boolean;
  isScanningStorage: boolean;
  toast: ToastMessage | null;

  // Actions
  bootstrap: () => Promise<void>;
  refreshGames: () => Promise<void>;
  refreshSingleGame: (gameId: string) => Promise<void>;
  refreshAnalytics: () => Promise<void>;
  refreshStorage: () => Promise<void>;
  scanLaunchers: () => Promise<ScanReport | null>;
  scanStorageSizes: () => Promise<void>;

  launchGame: (gameId: string, sourceId?: string, profileId?: string) => Promise<void>;
  stopGame: (gameId: string) => Promise<void>;
  uninstallGame: (gameId: string) => Promise<boolean>;
  bulkUpdateGames: (gameIds: string[], patch: BulkGamePatch) => Promise<void>;
  addManualGame: (input: ManualGameInput) => Promise<Game | null>;
  updateGame: (gameId: string, patch: GameUpdateInput) => Promise<void>;
  deleteGame: (gameId: string) => Promise<void>;
  mergeGames: (primaryId: string, secondaryId: string) => Promise<void>;
  setPrimarySource: (gameId: string, sourceId: string) => Promise<void>;
  fetchGameMedia: (gameId: string, force?: boolean) => Promise<void>;
  fetchGameHltb: (gameId: string, force?: boolean) => Promise<Game | null>;
  setGameHltb: (
    gameId: string,
    mainHours: number | null,
    extraHours: number | null,
    compHours: number | null
  ) => Promise<void>;
  setCustomGameImage: (gameId: string, kind: "cover" | "hero", filePath: string) => Promise<void>;
  setCustomGameImageBytes: (gameId: string, kind: "cover" | "hero", bytes: number[]) => Promise<void>;

  createTag: (name: string, color: string) => Promise<Tag | null>;
  deleteTag: (tagId: string) => Promise<void>;
  toggleGameTag: (gameId: string, tagId: string) => Promise<void>;

  addManualSession: (input: SessionInput) => Promise<void>;
  deleteSession: (sessionId: string) => Promise<void>;
  saveSettings: (settings: AppSettings, silent?: boolean) => Promise<void>;

  // Navigation & UI
  setSection: (section: NavSection) => void;
  openGameDetail: (gameId: string | null) => void;
  goBack: () => void;
  goForward: () => void;
  setFocusedIndex: (idx: number, viaKeyboard?: boolean) => void;
  toggleSidebarCollapsed: () => void;
  setAltQuickLaunchArmed: (v: boolean) => void;
  setSourceFilter: (source: string | null) => void;
  setStatusFilter: (status: GameStatus | null) => void;
  setTagFilter: (tagId: string | null) => void;
  setOnlyFavorites: (v: boolean) => void;
  setOnlyInstalled: (v: boolean) => void;
  setOnlyNeverPlayed: (v: boolean) => void;
  setOnlyRecentlyAdded: (v: boolean) => void;
  setSearchQuery: (q: string) => void;
  setSortBy: (s: SortOption) => void;
  setViewMode: (m: ViewMode) => void;
  setGridDensity: (d: GridDensity) => void;
  clearAllFilters: () => void;

  setCommandPaletteOpen: (open: boolean) => void;
  setShortcutsModalOpen: (open: boolean) => void;
  setAvailableUpdate: (u: UpdateCheckResult | null) => void;
  setUpdateDownload: (p: UpdateDownloadProgress | null) => void;
  startUpdateDownload: (u?: UpdateCheckResult) => Promise<void>;
  setAddManualModalOpen: (open: boolean) => void;
  setDroppedExePath: (path: string | null) => void;
  setMergeSourceGameId: (gameId: string | null) => void;
  setQuitConfirmGameId: (gameId: string | null) => void;
  setUninstallConfirmGameId: (gameId: string | null) => void;
  setProfilesModalGameId: (gameId: string | null) => void;
  setOnboardingOpen: (open: boolean) => void;
  setSelectionMode: (v: boolean) => void;
  toggleSelectGame: (gameId: string) => void;
  selectManyGames: (gameIds: string[]) => void;
  clearSelection: () => void;
  setActiveSession: (session: ActiveSessionInfo | null) => void;
  showToast: (text: string, tone?: "info" | "success" | "error") => void;
}

let toastCounter = 0;

export const useGameStore = create<GameStore>((set, get) => ({
  games: [],
  tags: [],
  settings: null,
  activeSession: null,
  analytics: null,
  storageEntries: [],
  sessions: [],

  activeSection: "library",
  selectedGameId: null,
  navHistory: [{ section: "library", gameId: null }],
  navHistoryIndex: 0,
  focusedIndex: 0,
  focusViaKeyboard: false,
  sidebarCollapsed: false,
  altQuickLaunchArmed: false,

  sourceFilter: null,
  statusFilter: null,
  tagFilter: null,
  onlyFavorites: false,
  onlyInstalled: false,
  onlyNeverPlayed: false,
  rule: "",
  onlyRecentlyAdded: false,
  searchQuery: "",
  sortBy: "recent",
  viewMode: "grid",
  gridDensity: "comfortable",

  commandPaletteOpen: false,
  shortcutsModalOpen: false,
  availableUpdate: null,
  updateDownload: null,
  addManualModalOpen: false,
  droppedExePath: null,
  mergeSourceGameId: null,
  quitConfirmGameId: null,
  uninstallConfirmGameId: null,
  profilesModalGameId: null,
  onboardingOpen: false,
  selectionMode: false,
  selectedIds: [],
  isLoading: true,
  isScanning: false,
  isScanningStorage: false,
  toast: null,

  showToast: (text, tone = "info") => {
    const id = ++toastCounter;
    set({ toast: { id, text, tone } });
    setTimeout(() => {
      if (get().toast?.id === id) {
        set({ toast: null });
      }
    }, 3600);
  },

  bootstrap: async () => {
    set({ isLoading: true });
    try {
      const [games, tags, settings, activeSession] = await Promise.all([
        api.listGames(false),
        api.listTags(),
        api.getSettings(),
        api.getActiveSession(),
      ]);
      const shouldOnboard = !settings.hasCompletedOnboarding;
      document.documentElement.setAttribute("data-theme", settings.theme || "obsidian");
      document.documentElement.setAttribute(
        "data-reduce-motion",
        settings.reducedMotion ? "true" : "false"
      );
      set({
        games,
        tags,
        settings,
        activeSession,
        sidebarCollapsed: Boolean(settings.sidebarCollapsed),
        gridDensity: (settings.gridDensity as GridDensity) || "comfortable",
        onboardingOpen: shouldOnboard,
        isLoading: false,
      });
    } catch (err) {
      set({ isLoading: false });
      get().showToast(`Failed to load library: ${String(err)}`, "error");
    }
  },

  refreshGames: async () => {
    try {
      const games = await api.listGames(false);
      set({ games });
    } catch (err) {
      get().showToast(`Refresh error: ${String(err)}`, "error");
    }
  },

  refreshSingleGame: async (gameId) => {
    try {
      const updated = await api.getGame(gameId);
      set((s) => ({
        games: s.games.map((g) => (g.id === gameId ? updated : g)),
      }));
    } catch {
      // Ignore if deleted
    }
  },

  refreshAnalytics: async () => {
    try {
      const [analytics, sessions] = await Promise.all([
        api.getAnalytics(731),
        api.listSessions(undefined, 80),
      ]);
      set({ analytics, sessions });
    } catch (err) {
      get().showToast(`Analytics error: ${String(err)}`, "error");
    }
  },

  refreshStorage: async () => {
    try {
      const storageEntries = await api.getStorageEntries();
      set({ storageEntries });
    } catch (err) {
      get().showToast(`Storage error: ${String(err)}`, "error");
    }
  },

  scanLaunchers: async () => {
    if (get().isScanning) return null;
    set({ isScanning: true });
    try {
      const report = await api.scanLaunchers();
      const games = await api.listGames(false);
      set({ games, isScanning: false });
      const skippedNote =
        report.skippedServices > 0 ? ` · ${report.skippedServices} services filtered` : "";
      const msg =
        report.newlyAdded > 0
          ? `Found ${report.discoveredCount} items (${report.newlyAdded} new${skippedNote})`
          : `Scan complete — ${report.discoveredCount} items up to date`;
      get().showToast(msg, "success");
      playSuccessSound(Boolean(get().settings?.soundsEnabled));
      return report;
    } catch (err) {
      set({ isScanning: false });
      get().showToast(`Scan failed: ${String(err)}`, "error");
      return null;
    }
  },

  scanStorageSizes: async () => {
    if (get().isScanningStorage) return;
    set({ isScanningStorage: true });
    try {
      const storageEntries = await api.scanStorageSizes();
      const games = await api.listGames(false);
      set({ storageEntries, games, isScanningStorage: false });
      get().showToast("Disk sizes recalculated", "success");
    } catch (err) {
      set({ isScanningStorage: false });
      get().showToast(`Disk scan failed: ${String(err)}`, "error");
    }
  },

  launchGame: async (gameId, sourceId, profileId) => {
    // Prevent double-starting an already running game -> open Quit confirmation instead
    if (get().activeSession?.gameId === gameId) {
      set({ quitConfirmGameId: gameId });
      return;
    }
    const game = get().games.find((g) => g.id === gameId);
    try {
      playLaunchSound(Boolean(get().settings?.soundsEnabled));
      await api.launchGame(gameId, sourceId, profileId);
      const nowSec = Math.floor(Date.now() / 1000);
      set((s) => ({
        games: s.games.map((g) =>
          g.id === gameId ? { ...g, lastPlayedAt: nowSec } : g
        ),
      }));
      get().showToast(`Launching ${game?.title ?? "game"}...`, "success");
    } catch (err) {
      get().showToast(`Launch failed: ${String(err)}`, "error");
    }
  },

  bulkUpdateGames: async (gameIds, patch) => {
    if (gameIds.length === 0) return;
    try {
      const count = await api.bulkUpdateGames(gameIds, patch);
      const games = await api.listGames(false);
      set({ games, selectedIds: [], selectionMode: false });
      get().showToast(`Updated ${count} ${count === 1 ? "game" : "games"}`, "success");
    } catch (err) {
      get().showToast(`Bulk update failed: ${String(err)}`, "error");
    }
  },

  stopGame: async (gameId) => {
    const game = get().games.find((g) => g.id === gameId);
    try {
      const killed = await api.stopGame(gameId);
      set({ quitConfirmGameId: null });
      if (killed > 0) {
        get().showToast(`Stopped ${game?.title ?? "game"}`, "info");
        void get().refreshGames();
      } else {
        get().showToast(`No active process found for ${game?.title ?? "game"}`, "info");
      }
    } catch (err) {
      set({ quitConfirmGameId: null });
      get().showToast(`Failed to stop game: ${String(err)}`, "error");
    }
  },

  uninstallGame: async (gameId) => {
    try {
      const res = await api.uninstallGame(gameId);
      get().showToast(res.message, "info");
      return true;
    } catch (err) {
      get().showToast(`Uninstall failed: ${String(err)}`, "error");
      return false;
    }
  },

  addManualGame: async (input) => {
    try {
      const created = await api.addManualGame(input);
      set((s) => ({
        games: [...s.games, created].sort((a, b) => a.sortTitle.localeCompare(b.sortTitle)),
      }));
      get().showToast(`Added ${created.title}`, "success");
      void get().fetchGameMedia(created.id, false);
      return created;
    } catch (err) {
      get().showToast(`Failed to add game: ${String(err)}`, "error");
      return null;
    }
  },

  updateGame: async (gameId, patch) => {
    try {
      const updated = await api.updateGame(gameId, patch);
      set((s) => ({
        games: updated.isHidden
          ? s.games.filter((g) => g.id !== gameId)
          : s.games.map((g) => (g.id === gameId ? updated : g)),
        selectedGameId: updated.isHidden && s.selectedGameId === gameId ? null : s.selectedGameId,
        selectedIds: updated.isHidden
          ? s.selectedIds.filter((id) => id !== gameId)
          : s.selectedIds,
      }));
    } catch (err) {
      get().showToast(`Update failed: ${String(err)}`, "error");
    }
  },

  deleteGame: async (gameId) => {
    try {
      await api.deleteGame(gameId);
      set((s) => ({
        games: s.games.filter((g) => g.id !== gameId),
        storageEntries: s.storageEntries.filter((e) => e.gameId !== gameId),
        selectedIds: s.selectedIds.filter((id) => id !== gameId),
        selectedGameId: s.selectedGameId === gameId ? null : s.selectedGameId,
        mergeSourceGameId: s.mergeSourceGameId === gameId ? null : s.mergeSourceGameId,
        quitConfirmGameId: s.quitConfirmGameId === gameId ? null : s.quitConfirmGameId,
        profilesModalGameId: s.profilesModalGameId === gameId ? null : s.profilesModalGameId,
        uninstallConfirmGameId:
          s.uninstallConfirmGameId === gameId ? null : s.uninstallConfirmGameId,
      }));
      get().showToast("Removed from Kova library", "info");
    } catch (err) {
      get().showToast(`Delete failed: ${String(err)}`, "error");
    }
  },

  mergeGames: async (primaryId, secondaryId) => {
    try {
      const merged = await api.mergeGames(primaryId, secondaryId);
      set((s) => ({
        games: s.games
          .filter((g) => g.id !== secondaryId)
          .map((g) => (g.id === primaryId ? merged : g)),
        mergeSourceGameId: null,
      }));
      get().showToast(`Merged into ${merged.title}`, "success");
    } catch (err) {
      get().showToast(`Merge failed: ${String(err)}`, "error");
    }
  },

  setPrimarySource: async (gameId, sourceId) => {
    try {
      const updated = await api.setPrimarySource(gameId, sourceId);
      set((s) => ({
        games: s.games.map((g) => (g.id === gameId ? updated : g)),
      }));
      get().showToast("Default launcher updated", "success");
    } catch (err) {
      get().showToast(`Failed to update launcher: ${String(err)}`, "error");
    }
  },

  fetchGameMedia: async (gameId, force = false) => {
    try {
      const updated = await api.fetchGameMedia(gameId, force);
      set((s) => ({
        games: s.games.map((g) => (g.id === gameId ? updated : g)),
      }));
      if (force) {
        get().showToast("Artwork & metadata refreshed", "success");
      }
    } catch (err) {
      if (force) {
        get().showToast(`Media fetch failed: ${String(err)}`, "error");
      }
    }
  },

  fetchGameHltb: async (gameId, force = false) => {
    try {
      const updated = await api.fetchGameHltb(gameId, force);
      set((s) => ({
        games: s.games.map((g) => (g.id === gameId ? updated : g)),
      }));
      if (force) {
        if (updated.hltbMainHours || updated.hltbExtraHours || updated.hltbCompHours) {
          get().showToast("HowLongToBeat times updated", "success");
        } else {
          get().showToast("No HLTB entry found — you can enter times manually", "info");
        }
      }
      return updated;
    } catch (err) {
      if (force) {
        get().showToast(`HLTB lookup failed: ${String(err)}`, "error");
      }
      return null;
    }
  },

  setGameHltb: async (gameId, mainHours, extraHours, compHours) => {
    try {
      const updated = await api.setGameHltb(gameId, mainHours, extraHours, compHours);
      set((s) => ({
        games: s.games.map((g) => (g.id === gameId ? updated : g)),
      }));
      get().showToast("Completion times saved", "success");
    } catch (err) {
      get().showToast(`Failed to save HLTB times: ${String(err)}`, "error");
    }
  },

  setCustomGameImage: async (gameId, kind, filePath) => {
    try {
      const updated = await api.setCustomGameImage(gameId, kind, filePath);
      set((s) => ({
        games: s.games.map((g) => (g.id === gameId ? updated : g)),
      }));
      get().showToast(`Updated ${kind} artwork`, "success");
    } catch (err) {
      get().showToast(`Image update failed: ${String(err)}`, "error");
    }
  },

  setCustomGameImageBytes: async (gameId, kind, bytes) => {
    try {
      const updated = await api.setCustomGameImageBytes(gameId, kind, bytes);
      set((s) => ({
        games: s.games.map((g) => (g.id === gameId ? updated : g)),
      }));
      get().showToast(
        `${kind === "cover" ? "Cover" : "Banner"} updated from clipboard`,
        "success"
      );
    } catch (err) {
      get().showToast(`Clipboard image failed: ${String(err)}`, "error");
    }
  },

  createTag: async (name, color) => {
    try {
      const tag = await api.createTag(name, color);
      set((s) => ({
        tags: s.tags.some((t) => t.id === tag.id)
          ? s.tags
          : [...s.tags, tag].sort((a, b) => a.name.localeCompare(b.name)),
      }));
      return tag;
    } catch (err) {
      get().showToast(`Tag error: ${String(err)}`, "error");
      return null;
    }
  },

  deleteTag: async (tagId) => {
    try {
      await api.deleteTag(tagId);
      set((s) => ({
        tags: s.tags.filter((t) => t.id !== tagId),
        tagFilter: s.tagFilter === tagId ? null : s.tagFilter,
      }));
      void get().refreshGames();
    } catch (err) {
      get().showToast(`Delete tag failed: ${String(err)}`, "error");
    }
  },

  toggleGameTag: async (gameId, tagId) => {
    try {
      const updated = await api.toggleGameTag(gameId, tagId);
      set((s) => ({
        games: s.games.map((g) => (g.id === gameId ? updated : g)),
      }));
    } catch (err) {
      get().showToast(`Tag toggle failed: ${String(err)}`, "error");
    }
  },

  addManualSession: async (input) => {
    try {
      await api.addManualSession(input);
      await Promise.all([get().refreshSingleGame(input.gameId), get().refreshAnalytics()]);
      get().showToast("Play session logged", "success");
    } catch (err) {
      get().showToast(`Session error: ${String(err)}`, "error");
    }
  },

  deleteSession: async (sessionId) => {
    try {
      await api.deleteSession(sessionId);
      await Promise.all([get().refreshGames(), get().refreshAnalytics()]);
      get().showToast("Session deleted", "info");
    } catch (err) {
      get().showToast(`Delete failed: ${String(err)}`, "error");
    }
  },

  saveSettings: async (settings, silent = false) => {
    try {
      const saved = await api.saveSettings(settings);
      document.documentElement.setAttribute("data-theme", saved.theme || "obsidian");
      document.documentElement.setAttribute(
        "data-reduce-motion",
        saved.reducedMotion ? "true" : "false"
      );
      set({ settings: saved });
      if (!silent) {
        get().showToast("Settings saved", "success");
      }
    } catch (err) {
      get().showToast(`Failed to save settings: ${String(err)}`, "error");
    }
  },

  setSection: (activeSection) => {
    set((s) => ({
      activeSection,
      selectedGameId: null,
      focusedIndex: 0,
      ...pushNavHistory(s.navHistory, s.navHistoryIndex, activeSection, null),
    }));
    if (activeSection === "analytics") {
      void get().refreshAnalytics();
    } else if (activeSection === "toolbox") {
      void get().refreshStorage();
    }
  },

  openGameDetail: (selectedGameId) =>
    set((s) => ({
      selectedGameId,
      ...pushNavHistory(s.navHistory, s.navHistoryIndex, s.activeSection, selectedGameId),
    })),

  goBack: () => {
    const s = get();
    if (s.navHistoryIndex <= 0) return;
    const nextIdx = s.navHistoryIndex - 1;
    const entry = s.navHistory[nextIdx];
    const validGameId =
      entry.gameId && s.games.some((g) => g.id === entry.gameId) ? entry.gameId : null;
    set({
      navHistoryIndex: nextIdx,
      activeSection: entry.section,
      selectedGameId: validGameId,
    });
    if (!validGameId && entry.section === "analytics") {
      void get().refreshAnalytics();
    } else if (!validGameId && entry.section === "toolbox") {
      void get().refreshStorage();
    }
  },

  goForward: () => {
    const s = get();
    if (s.navHistoryIndex >= s.navHistory.length - 1) return;
    const nextIdx = s.navHistoryIndex + 1;
    const entry = s.navHistory[nextIdx];
    const validGameId =
      entry.gameId && s.games.some((g) => g.id === entry.gameId) ? entry.gameId : null;
    set({
      navHistoryIndex: nextIdx,
      activeSection: entry.section,
      selectedGameId: validGameId,
    });
    if (!validGameId && entry.section === "analytics") {
      void get().refreshAnalytics();
    } else if (!validGameId && entry.section === "toolbox") {
      void get().refreshStorage();
    }
  },

  setFocusedIndex: (focusedIndex, viaKeyboard = false) =>
    set({ focusedIndex, focusViaKeyboard: viaKeyboard }),
  toggleSidebarCollapsed: () => {
    const next = !get().sidebarCollapsed;
    set({ sidebarCollapsed: next });
    const cur = get().settings;
    if (cur) {
      void get().saveSettings({ ...cur, sidebarCollapsed: next }, true);
    }
  },
  setGridDensity: (gridDensity) => {
    set({ gridDensity });
    const cur = get().settings;
    if (cur) {
      void get().saveSettings({ ...cur, gridDensity }, true);
    }
  },
  setAltQuickLaunchArmed: (altQuickLaunchArmed) => set({ altQuickLaunchArmed }),
  setSourceFilter: (sourceFilter) =>
    set((s) => {
      const nextSection =
        sourceFilter && s.activeSection !== "library" && s.activeSection !== "recent"
          ? "library"
          : s.activeSection;
      return {
        sourceFilter,
        activeSection: nextSection,
        selectedGameId: null,
        focusedIndex: 0,
        ...pushNavHistory(s.navHistory, s.navHistoryIndex, nextSection, null),
      };
    }),
  setStatusFilter: (statusFilter) =>
    set((s) => {
      const nextSection =
        statusFilter && s.activeSection !== "library" && s.activeSection !== "recent"
          ? "library"
          : s.activeSection;
      return {
        statusFilter,
        activeSection: nextSection,
        selectedGameId: null,
        focusedIndex: 0,
        ...pushNavHistory(s.navHistory, s.navHistoryIndex, nextSection, null),
      };
    }),
  setTagFilter: (tagFilter) =>
    set((s) => {
      const nextSection =
        tagFilter && s.activeSection !== "library" && s.activeSection !== "recent"
          ? "library"
          : s.activeSection;
      return {
        tagFilter,
        activeSection: nextSection,
        selectedGameId: null,
        focusedIndex: 0,
        ...pushNavHistory(s.navHistory, s.navHistoryIndex, nextSection, null),
      };
    }),
  setOnlyFavorites: (onlyFavorites) => set({ onlyFavorites, focusedIndex: 0 }),
  setOnlyInstalled: (onlyInstalled) => set({ onlyInstalled, focusedIndex: 0 }),
  setOnlyNeverPlayed: (onlyNeverPlayed) => set({ onlyNeverPlayed, focusedIndex: 0 }),
  setOnlyRecentlyAdded: (onlyRecentlyAdded) => set({ onlyRecentlyAdded, focusedIndex: 0 }),
  setSearchQuery: (searchQuery) => set({ searchQuery, focusedIndex: 0 }),
  setSortBy: (sortBy) => set({ sortBy, focusedIndex: 0 }),
  setViewMode: (viewMode) => set({ viewMode }),
  clearAllFilters: () =>
    set({
      sourceFilter: null,
      statusFilter: null,
      tagFilter: null,
      onlyFavorites: false,
      onlyInstalled: false,
      onlyNeverPlayed: false,
      rule: "",
      onlyRecentlyAdded: false,
      searchQuery: "",
      focusedIndex: 0,
    }),

  setCommandPaletteOpen: (commandPaletteOpen) => set({ commandPaletteOpen }),
  setShortcutsModalOpen: (shortcutsModalOpen) => set({ shortcutsModalOpen }),
  setAvailableUpdate: (availableUpdate) => set({ availableUpdate }),
  setUpdateDownload: (updateDownload) => set({ updateDownload }),
  startUpdateDownload: async (override) => {
    const target = override ?? get().availableUpdate;
    if (!target?.downloadUrl) {
      get().showToast("No installer download URL available for this release", "error");
      return;
    }
    if (get().updateDownload) return;
    set({
      availableUpdate: target,
      updateDownload: {
        downloadedBytes: 0,
        totalBytes: null,
        percent: 0,
        phase: "downloading",
      },
    });
    try {
      await api.downloadAndInstallUpdate(target.downloadUrl, target.latestVersion ?? "latest");
    } catch (err) {
      set({ updateDownload: null });
      get().showToast(`Update download failed: ${String(err)}`, "error");
    }
  },
  setAddManualModalOpen: (addManualModalOpen) => set({ addManualModalOpen }),
  setDroppedExePath: (droppedExePath) => set({ droppedExePath }),
  setMergeSourceGameId: (mergeSourceGameId) => set({ mergeSourceGameId }),
  setQuitConfirmGameId: (quitConfirmGameId) => set({ quitConfirmGameId }),
  setUninstallConfirmGameId: (uninstallConfirmGameId) => set({ uninstallConfirmGameId }),
  setProfilesModalGameId: (profilesModalGameId) => set({ profilesModalGameId }),
  setOnboardingOpen: (onboardingOpen) => set({ onboardingOpen }),
  setSelectionMode: (selectionMode) =>
    set((s) => ({ selectionMode, selectedIds: selectionMode ? s.selectedIds : [] })),
  toggleSelectGame: (gameId) =>
    set((s) => {
      const exists = s.selectedIds.includes(gameId);
      const next = exists
        ? s.selectedIds.filter((id) => id !== gameId)
        : [...s.selectedIds, gameId];
      return { selectedIds: next, selectionMode: next.length > 0 ? true : s.selectionMode };
    }),
  selectManyGames: (gameIds) => set({ selectedIds: gameIds, selectionMode: gameIds.length > 0 }),
  clearSelection: () => set({ selectedIds: [], selectionMode: false }),
  setActiveSession: (activeSession) => set({ activeSession }),
}));

/** Selector helper returning filtered and sorted games for Library, Recent, and Software views. */
export function selectFilteredGames(state: GameStore): Game[] {
  let list = state.games;

  if (state.activeSection === "software") {
    list = list.filter((g) => g.category !== "game");
  } else if (state.activeSection === "recent") {
    list = list.filter((g) => g.category === "game" && g.lastPlayedAt !== null);
  } else {
    // Keep main Library focused on games (software/tools live cleanly in Apps & Tools)
    list = list.filter((g) => g.category === "game");
  }

  if (state.activeSection === "library") list = applyRule(list, state.rule);
  if (state.sourceFilter) {
    list = list.filter((g) => g.sources.some((s) => s.provider === state.sourceFilter));
  }
  if (state.statusFilter) {
    list = list.filter((g) => g.status === state.statusFilter);
  }
  if (state.tagFilter) {
    list = list.filter((g) => g.tags.some((t) => t.id === state.tagFilter));
  }
  if (state.onlyFavorites) {
    list = list.filter((g) => g.isFavorite);
  }
  if (state.onlyInstalled) {
    list = list.filter((g) => g.isInstalled);
  }
  if (state.onlyNeverPlayed) {
    list = list.filter((g) => g.totalSeconds === 0 && g.lastPlayedAt === null);
  }
  if (state.onlyRecentlyAdded) {
    const cutoff = Math.floor(Date.now() / 1000) - 30 * 86400;
    const recent30d = list.filter((g) => g.createdAt >= cutoff);
    if (recent30d.length > 0) {
      list = recent30d;
    } else {
      list = [...list].sort((a, b) => b.createdAt - a.createdAt).slice(0, 15);
    }
  }
  if (state.searchQuery.trim()) {
    const q = state.searchQuery.trim().toLowerCase();
    list = list.filter(
      (g) =>
        g.title.toLowerCase().includes(q) ||
        g.genres.some((gn) => gn.toLowerCase().includes(q)) ||
        g.tags.some((t) => t.name.toLowerCase().includes(q)) ||
        g.sources.some((s) => s.provider.toLowerCase().includes(q))
    );
  }

  const sorted = [...list];
  const sortMode =
    state.activeSection === "recent"
      ? "recent"
      : state.onlyRecentlyAdded && state.sortBy === "recent"
        ? "added"
        : state.sortBy;
  switch (sortMode) {
    case "least":
      sorted.sort((a,b) => a.totalSeconds - b.totalSeconds);
      break;
    case "oldest":
      sorted.sort((a,b) => (a.lastPlayedAt ?? a.createdAt) - (b.lastPlayedAt ?? b.createdAt));
      break;
    case "recent":
      sorted.sort((a, b) => {
        const diff = (b.lastPlayedAt ?? 0) - (a.lastPlayedAt ?? 0);
        return (
          diff !== 0
            ? diff
            : b.totalSeconds - a.totalSeconds || a.sortTitle.localeCompare(b.sortTitle)
        );
      });
      break;
    case "playtime":
      sorted.sort(
        (a, b) => b.totalSeconds - a.totalSeconds || a.sortTitle.localeCompare(b.sortTitle)
      );
      break;
    case "shortest":
      sorted.sort((a, b) => {
        const ah = a.hltbMainHours ?? Number.POSITIVE_INFINITY;
        const bh = b.hltbMainHours ?? Number.POSITIVE_INFINITY;
        return ah !== bh ? ah - bh : a.sortTitle.localeCompare(b.sortTitle);
      });
      break;
    case "size":
      sorted.sort(
        (a, b) =>
          (b.installSizeBytes ?? 0) - (a.installSizeBytes ?? 0) ||
          a.sortTitle.localeCompare(b.sortTitle)
      );
      break;
    case "added":
      sorted.sort((a, b) => b.createdAt - a.createdAt);
      break;
    case "title":
    default:
      sorted.sort((a, b) => a.sortTitle.localeCompare(b.sortTitle));
      break;
  }
  return sorted;
}

/** Returns up to `limit` most recently played games (category === "game") for Jump Back In & Alt+1..9 quick launch. */
export function selectRecentlyPlayedGames(games: Game[], limit = 9): Game[] {
  return [...games]
    .filter((g) => g.category === "game" && g.lastPlayedAt !== null)
    .sort((a, b) => (b.lastPlayedAt ?? 0) - (a.lastPlayedAt ?? 0) || b.totalSeconds - a.totalSeconds)
    .slice(0, limit);
}
