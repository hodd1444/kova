import { useEffect, useRef, useState } from "react";
import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useShallow } from "zustand/react/shallow";
import {
  AlertTriangle,
  ArrowUpCircle,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FolderOpen,
  HardDrive,
  Keyboard,
  MessageCircle,
  MessageSquare,
  Palette,
  RefreshCw,
  Save,
  Settings as SettingsIcon,
  Sparkles,
  Trash2,
  Volume2,
  Wrench,
} from "lucide-react";
import { api, formatBytes, PROVIDERS } from "@/lib/api";
import { playLaunchSound } from "@/lib/sounds";
import { LauncherLogo } from "@/components/icons/BrandIcons";
import { useGameStore } from "@/store/useGameStore";
import type {
  AppSettings,
  AutostartStatus,
  DiscordRpcStatus,
  Game,
  ThemePreset,
  UpdateCheckResult,
} from "@/types";

const THEME_OPTIONS: { id: ThemePreset; name: string; swatch: string; desc: string }[] = [
  { id: "obsidian", name: "Kova Carbon", swatch: "#08090C", desc: "Obsidian carbon" },
  { id: "amoled", name: "Kova Void", swatch: "#000000", desc: "True OLED black" },
  { id: "slate", name: "Kova Graphite", swatch: "#101218", desc: "Studio graphite" },
];

export function SettingsView() {
  const {
    games,
    settings,
    availableUpdate,
    saveSettings,
    scanLaunchers,
    isScanning,
    setOnboardingOpen,
    setAvailableUpdate,
    updateDownload,
    startUpdateDownload,
    refreshGames,
    deleteGame,
    showToast,
  } = useGameStore(
    useShallow((s) => ({
      games: s.games,
      settings: s.settings,
      availableUpdate: s.availableUpdate,
      saveSettings: s.saveSettings,
      scanLaunchers: s.scanLaunchers,
      isScanning: s.isScanning,
      setOnboardingOpen: s.setOnboardingOpen,
      setAvailableUpdate: s.setAvailableUpdate,
      updateDownload: s.updateDownload,
      startUpdateDownload: s.startUpdateDownload,
      refreshGames: s.refreshGames,
      deleteGame: s.deleteGame,
      showToast: s.showToast,
    }))
  );

  const [draft, setDraft] = useState<AppSettings | null>(null);
  const [hiddenGames, setHiddenGames] = useState<Game[]>([]);
  const [autostartStatus, setAutostartStatus] = useState<AutostartStatus | null>(null);
  const [discordStatus, setDiscordStatus] = useState<DiscordRpcStatus | null>(null);
  const [updateResult, setUpdateResult] = useState<UpdateCheckResult | null>(availableUpdate);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [reconnectingDiscord, setReconnectingDiscord] = useState(false);
  const [repairingAutostart, setRepairingAutostart] = useState(false);
  const [recordingHotkey, setRecordingHotkey] = useState(false);
  const [hotkeyRegistered, setHotkeyRegistered] = useState<boolean | null>(null);
  const hotkeyButtonRef = useRef<HTMLButtonElement>(null);
  const [mediaCacheBytes, setMediaCacheBytes] = useState<number | null>(null);
  const [clearingCache, setClearingCache] = useState(false);
  const [copiedDiag, setCopiedDiag] = useState(false);

  const refreshDiagnostics = () => {
    void api.getAutostartStatus().then(setAutostartStatus).catch(() => {});
    void api.getDiscordRpcStatus().then(setDiscordStatus).catch(() => {});
    void api
      .getHotkeyStatus()
      .then((h) => setHotkeyRegistered(h.registered))
      .catch(() => {});
    void api.getMediaCacheSize().then(setMediaCacheBytes).catch(() => {});
  };

  useEffect(() => {
    if (settings) {
      setDraft((prev) => prev ?? { ...settings });
    }
  }, [settings]);

  useEffect(() => {
    void api.listHiddenGames().then(setHiddenGames).catch(() => {});
    refreshDiagnostics();
    const timer = window.setInterval(() => {
      if (!document.hidden) void api.getDiscordRpcStatus().then(setDiscordStatus).catch(() => {});
    }, 5000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!recordingHotkey) return;

    void api.setHotkeyRecording(true).catch(() => {});

    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();

      if (e.key === "Escape" || e.code === "Escape") {
        setRecordingHotkey(false);
        return;
      }

      const isModifierOnly =
        ["Control", "Alt", "Shift", "Meta", "AltGraph", "OS"].includes(e.key) ||
        /^(Control|Alt|Shift|Meta|OS)(Left|Right)?$/.test(e.code);
      if (isModifierOnly) return;

      const parts: string[] = [];
      if (e.ctrlKey) parts.push("Ctrl");
      if (e.altKey) parts.push("Alt");
      if (e.shiftKey) parts.push("Shift");
      if (e.metaKey) parts.push("Win");

      if (parts.length === 0) {
        showToast("Include at least one modifier key (Ctrl, Alt, or Shift)", "info");
        return;
      }

      let keyName: string | null = null;
      if (e.code === "Space" || e.key === " ") keyName = "Space";
      else if (e.code === "Enter" || e.code === "NumpadEnter" || e.key === "Enter") keyName = "Enter";
      else if (e.code === "Tab" || e.key === "Tab") keyName = "Tab";
      else if (e.code === "Backquote" || e.key === "`") keyName = "Backquote";
      else if (/^Key([A-Z])$/.test(e.code)) keyName = e.code.slice(3);
      else if (/^Digit([0-9])$/.test(e.code)) keyName = e.code.slice(5);
      else if (/^F([1-9]|1[0-2])$/.test(e.code)) keyName = e.code.toUpperCase();
      else if (/^F([1-9]|1[0-2])$/.test(e.key)) keyName = e.key.toUpperCase();
      else if (/^[A-Za-z0-9]$/.test(e.key)) keyName = e.key.toUpperCase();

      if (!keyName) {
        showToast("Use Space, Tab, Enter, `, F1–F12, A–Z, or 0–9 with a modifier", "info");
        return;
      }

      const combo = [...parts, keyName].join("+");
      setRecordingHotkey(false);
      setDraft((prev) => (prev ? { ...prev, globalHotkey: combo, globalHotkeyEnabled: true } : prev));
      const persisted = useGameStore.getState().settings;
      if (persisted) {
        void saveSettings({ ...persisted, globalHotkey: combo, globalHotkeyEnabled: true }, true).then(
          () => {
            setTimeout(() => {
              void api
                .getHotkeyStatus()
                .then((h) => {
                  setHotkeyRegistered(h.registered);
                  showToast(
                    h.registered
                      ? `Global overlay shortcut set to ${combo}`
                      : `Could not bind ${combo} (used by another app)`,
                    h.registered ? "success" : "error"
                  );
                })
                .catch(() => {});
            }, 180);
          }
        );
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
    };

    const onMouseDown = (e: MouseEvent) => {
      if (hotkeyButtonRef.current && hotkeyButtonRef.current.contains(e.target as Node)) {
        return;
      }
      setRecordingHotkey(false);
    };

    window.addEventListener("keydown", onKeyDown, { capture: true });
    window.addEventListener("keyup", onKeyUp, { capture: true });
    window.addEventListener("mousedown", onMouseDown, { capture: true });
    return () => {
      window.removeEventListener("keydown", onKeyDown, { capture: true });
      window.removeEventListener("keyup", onKeyUp, { capture: true });
      window.removeEventListener("mousedown", onMouseDown, { capture: true });
      void api.setHotkeyRecording(false).catch(() => {});
    };
  }, [recordingHotkey, saveSettings, showToast]);

  if (!draft) {
    return (
      <div className="h-full flex items-center justify-center text-sm text-[#7A8294]">
        Loading settings...
      </div>
    );
  }

  const toggleProvider = (pid: string) => {
    const exists = draft.enabledProviders.includes(pid);
    const next = exists
      ? draft.enabledProviders.filter((p) => p !== pid)
      : [...draft.enabledProviders, pid];
    setDraft({ ...draft, enabledProviders: next });
  };

  const handleSave = async () => {
    await saveSettings({
      ...draft,
      steamgriddbApiKey: draft.steamgriddbApiKey?.trim() || null,
      steamApiKey: draft.steamApiKey?.trim() || null,
      steamId: draft.steamId?.trim() || null,
      saveBackupDir: draft.saveBackupDir?.trim() || null,
      updateRepo: draft.updateRepo?.trim() || null,
    });
    setTimeout(refreshDiagnostics, 200);
  };

  const handleRepairAutostart = async () => {
    setRepairingAutostart(true);
    try {
      const updated = await api.repairAutostart();
      setAutostartStatus(updated);
      showToast("Windows startup entry repaired", "success");
    } catch (err) {
      showToast(`Repair failed: ${String(err)}`, "error");
    } finally {
      setRepairingAutostart(false);
    }
  };

  const applyInstantToggle = async (patch: Partial<AppSettings>, refreshRpc = false) => {
    setDraft((prev) => (prev ? { ...prev, ...patch } : prev));
    const persisted = useGameStore.getState().settings ?? draft;
    await saveSettings({ ...persisted, ...patch }, true);
    if (refreshRpc) {
      setTimeout(() => {
        void api.getDiscordRpcStatus().then(setDiscordStatus).catch(() => {});
      }, 180);
    }
  };

  const handleReconnectDiscord = async () => {
    setReconnectingDiscord(true);
    try {
      await saveSettings({ ...draft }, true);
      const st = await api.reconnectDiscordRpc();
      setDiscordStatus(st);
      if (st.state === "connected") {
        showToast("Discord Rich Presence connected", "success");
      } else {
        showToast(st.detail, st.state === "error" ? "error" : "info");
      }
    } catch (err) {
      showToast(`Discord RPC error: ${String(err)}`, "error");
    } finally {
      setReconnectingDiscord(false);
    }
  };

  const handleCheckUpdates = async () => {
    setCheckingUpdate(true);
    try {
      await saveSettings({ ...draft, updateRepo: draft.updateRepo?.trim() || null }, true);
      const res = await api.checkForUpdates();
      setUpdateResult(res);
      if (res.updateAvailable) {
        setAvailableUpdate(res);
        showToast(`Update available: v${res.latestVersion}`, "success");
      } else {
        showToast(res.message, "info");
      }
    } catch (err) {
      showToast(`Update check failed: ${String(err)}`, "error");
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleChooseBackupDir = async () => {
    const picked = await openDialog({ directory: true, multiple: false });
    if (typeof picked === "string") {
      setDraft({ ...draft, saveBackupDir: picked });
    }
  };

  const handleExport = async (kind: "json" | "csv" | "db") => {
    const defaultName =
      kind === "json"
        ? "kova-backup.json"
        : kind === "csv"
          ? "kova-playtime.csv"
          : "kova.db";
    const dest = await saveDialog({
      defaultPath: defaultName,
      filters: [{ name: kind.toUpperCase(), extensions: [kind] }],
    });
    if (!dest) return;
    try {
      if (kind === "json") await api.exportLibraryJson(dest);
      else if (kind === "csv") await api.exportPlaytimeCsv(dest);
      else await api.backupDatabaseFile(dest);
      showToast(`Exported ${defaultName}`, "success");
    } catch (err) {
      showToast(`Export failed: ${String(err)}`, "error");
    }
  };

  const handleUnhide = async (gameId: string) => {
    await api.updateGame(gameId, { isHidden: false });
    setHiddenGames((prev) => prev.filter((g) => g.id !== gameId));
    await refreshGames();
    showToast("Game restored to library", "success");
  };

  const handleCopyDiagnostics = async () => {
    const gameItems = games.filter((g) => g.category === "game");
    const installedCount = gameItems.filter((g) => g.isInstalled).length;
    const appsCount = games.length - gameItems.length;
    const summary = [
      "### Kova Diagnostics",
      `- **App Version:** v1.1.0`,
      `- **OS / Engine:** ${navigator.platform || "Windows"} (${navigator.userAgent})`,
      `- **Library:** ${gameItems.length} games (${installedCount} installed), ${appsCount} apps/tools`,
      `- **Enabled Launchers:** ${draft.enabledProviders.join(", ") || "none"}`,
      `- **Discord RPC:** enabled=${draft.discordRpcEnabled}, state=${discordStatus?.state ?? "unknown"}`,
      `- **Global Hotkey:** ${draft.globalHotkey || "Ctrl+Alt+Space"} (enabled=${draft.globalHotkeyEnabled}, registered=${hotkeyRegistered ?? "unknown"})`,
      `- **Autostart:** enabled=${draft.startWithWindows}, verified=${Boolean(autostartStatus?.pathMatchesCurrentExe && !autostartStatus?.disabledInTaskManager)}`,
      `- **Media Cache:** ${mediaCacheBytes !== null ? formatBytes(mediaCacheBytes) : "unknown"}`,
      `- **Theme / Motion / Sounds:** ${draft.theme || "obsidian"} / reducedMotion=${draft.reducedMotion} / sounds=${draft.soundsEnabled}`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(summary);
      setCopiedDiag(true);
      showToast("Diagnostic summary copied to clipboard", "success");
      setTimeout(() => setCopiedDiag(false), 2200);
    } catch (err) {
      showToast(`Clipboard copy failed: ${String(err)}`, "error");
    }
  };

  const handleClearMediaCache = async () => {
    setClearingCache(true);
    try {
      const freed = await api.clearMediaCache();
      setMediaCacheBytes(0);
      await refreshGames();
      showToast(
        `Cleared ${formatBytes(freed)} of cached artwork (playtime & saves untouched)`,
        "success"
      );
    } catch (err) {
      showToast(`Failed to clear cache: ${String(err)}`, "error");
    } finally {
      setClearingCache(false);
    }
  };

  const handleOpenDataFolder = async () => {
    try {
      await api.openAppDataFolder();
    } catch (err) {
      showToast(`Failed to open data folder: ${String(err)}`, "error");
    }
  };

  const autostartNeedsAttention =
    autostartStatus &&
    draft.startWithWindows &&
    (!autostartStatus.pathMatchesCurrentExe ||
      autostartStatus.disabledInTaskManager ||
      autostartStatus.hasLegacyEntry ||
      autostartStatus.pointsToDebugBuild);

  return (
    <div className="h-full overflow-y-auto px-5 py-4 pb-10">
      <div className="max-w-[1440px] mx-auto space-y-4">
        {/* Sticky Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-white tracking-tight flex items-center gap-2.5">
              <SettingsIcon className="w-5 h-5 text-[#F4F5F7]" />
              Settings
            </h1>
            <p className="text-[13px] text-[#9AA4B6] mt-0.5">
              Tray startup, global overlay, Discord Rich Presence, updates, launchers &amp; motion
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setOnboardingOpen(true)}
              className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-lg bg-[#181C26] hover:bg-[#222736] border border-white/[0.1] text-[13px] leading-none text-[#E2E8F0] btn-tactile"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#FF5A36] shrink-0" />
              <span>Setup Wizard</span>
            </button>
            <button
              onClick={() => void handleSave()}
              className="inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-lg btn-ember text-[13px] leading-none"
            >
              <Save className="w-3.5 h-3.5 shrink-0" />
              <span>Save Settings</span>
            </button>
          </div>
        </div>

        {/* Accessible Quick-Jump Section Nav */}
        <nav
          aria-label="Settings sections"
          className="flex items-center flex-wrap gap-1.5 pb-1 border-b border-white/[0.06]"
        >
          {[
            { id: "settings-tray", label: "Tray & Overlay" },
            { id: "settings-appearance", label: "Appearance & Motion" },
            { id: "settings-launchers", label: "Launchers & Media" },
            { id: "settings-discord", label: "Discord & Updates" },
          ].map((sec) => (
            <button
              key={sec.id}
              type="button"
              onClick={() =>
                document.getElementById(sec.id)?.scrollIntoView({ behavior: "smooth", block: "start" })
              }
              className="h-8 px-3 rounded-lg text-[13px] leading-none text-[#9AA4B6] hover:text-white hover:bg-white/[0.06] transition-colors"
            >
              {sec.label}
            </button>
          ))}
        </nav>

        {/* Widescreen 2-Column Bento Grid (collapses cleanly to 1-col below xl) */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
          {/* LEFT COLUMN */}
          <div className="space-y-4">
            {/* System Tray, Autostart & Global Hotkey */}
            <section
              id="settings-tray"
              style={{ ["--stagger-i" as string]: 0 }}
              className="kova-stagger-item p-5 rounded-xl glass-panel space-y-4 scroll-mt-4"
            >
              <h2 className="text-[15px] font-semibold text-white">
                System Tray, Startup &amp; Global Hotkey
              </h2>

              <ToggleRow
                title="Floating Quick-Launch Spotlight Overlay"
                desc="Summon Kova's glassy see-through Spotlight launcher over any window—even from tray."
                checked={draft.globalHotkeyEnabled}
                onChange={(v) =>
                  void applyInstantToggle({ globalHotkeyEnabled: v }).then(() => {
                    setTimeout(refreshDiagnostics, 150);
                  })
                }
              />

              {/* Custom Global Hotkey Recorder */}
              <div className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl bg-black/30 border border-white/[0.07]">
                <div className="flex items-center gap-2 min-w-0">
                  <Keyboard className="w-4 h-4 text-[#FF8547] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-medium text-[#E2E8F0]">
                      Global Shortcut
                    </div>
                    <div className="text-[11px] text-[#8E96A4]">
                      {hotkeyRegistered === false && draft.globalHotkeyEnabled
                        ? "Shortcut conflict — click to bind another combo"
                        : "Click pill to record a new modifier + key combo"}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    ref={hotkeyButtonRef}
                    type="button"
                    onClick={() => setRecordingHotkey((v) => !v)}
                    className={`px-3 py-1 rounded-lg font-mono text-[12px] font-bold border btn-tactile ${
                      recordingHotkey
                        ? "bg-[#FF5A36]/18 border-[#FF5A36] text-[#FF7152] animate-pulse"
                        : "bg-white/[0.07] hover:bg-white/[0.13] border-white/[0.14] text-white"
                    }`}
                    title="Click and press your desired hotkey combination (Esc to cancel)"
                  >
                    {recordingHotkey ? "Press keys..." : draft.globalHotkey || "Ctrl+Alt+Space"}
                  </button>
                  {draft.globalHotkey !== "Ctrl+Alt+Space" && (
                    <button
                      type="button"
                      onClick={() =>
                        void applyInstantToggle({ globalHotkey: "Ctrl+Alt+Space" }).then(() =>
                          setTimeout(refreshDiagnostics, 150)
                        )
                      }
                      className="text-[11px] text-[#8E96A4] hover:text-white px-1.5 py-1"
                      title="Reset to Ctrl+Alt+Space"
                    >
                      Reset
                    </button>
                  )}
                </div>
              </div>
              <ToggleRow
                title="Auto-hide to tray when launching a game"
                desc="Tucks Kova into the tray and releases WebView2 texture RAM while tracking silently."
                checked={draft.hideToTrayOnLaunch}
                onChange={(v) => setDraft({ ...draft, hideToTrayOnLaunch: v })}
              />
              <ToggleRow
                title="Restore window when game exits"
                desc="Brings Kova back automatically once your tracked game session finishes."
                checked={draft.restoreFromTrayOnExit}
                onChange={(v) => setDraft({ ...draft, restoreFromTrayOnExit: v })}
              />
              <ToggleRow
                title="Minimize to system tray on close"
                desc="Keeps Kova running in the tray to track games launched outside Kova."
                checked={draft.minimizeToTrayOnClose}
                onChange={(v) => setDraft({ ...draft, minimizeToTrayOnClose: v })}
              />
              <ToggleRow
                title="Start Kova with Windows (silent tray launch)"
                desc="Starts hidden (--minimized) with zero window flash on Windows sign-in."
                checked={draft.startWithWindows}
                onChange={(v) => setDraft({ ...draft, startWithWindows: v })}
              />

              {autostartStatus && (draft.startWithWindows || autostartStatus.hasLegacyEntry) && (
                <div
                  className={`p-3 rounded-xl border text-xs space-y-1.5 ${
                    autostartNeedsAttention
                      ? "bg-amber-500/10 border-amber-400/30 text-amber-100"
                      : "bg-[#2DD4BF]/10 border-[#2DD4BF]/30 text-[#CCFBF1]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-semibold">
                      {autostartNeedsAttention ? (
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#2DD4BF] shrink-0" />
                      )}
                      <span>
                        {autostartStatus.disabledInTaskManager
                          ? "Startup entry disabled in Windows Task Manager"
                          : autostartStatus.pointsToDebugBuild
                            ? "Startup entry points to a dev/debug binary"
                            : autostartStatus.hasLegacyEntry
                              ? "Legacy Gamecenter startup entry detected"
                              : !autostartStatus.pathMatchesCurrentExe && draft.startWithWindows
                                ? "Startup path does not match current executable"
                                : "Windows Autostart verified & synced"}
                      </span>
                    </div>
                    {autostartNeedsAttention && !autostartStatus.disabledInTaskManager && (
                      <button
                        type="button"
                        onClick={() => void handleRepairAutostart()}
                        disabled={repairingAutostart}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-400/20 hover:bg-amber-400/30 border border-amber-300/35 text-amber-100 font-medium btn-tactile"
                      >
                        <Wrench className="w-3 h-3" />
                        {repairingAutostart ? "Repairing..." : "Repair"}
                      </button>
                    )}
                  </div>
                  {autostartStatus.registryEntry && (
                    <div className="font-mono text-[10px] opacity-80 break-all">
                      HKCU\...\Run → {autostartStatus.registryEntry}
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Discord Rich Presence */}
            <section
              id="settings-discord"
              style={{ ["--stagger-i" as string]: 1 }}
              className="kova-stagger-item p-5 rounded-xl glass-panel space-y-4 scroll-mt-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-[15px] font-semibold text-white flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-[#2DD4BF]" />
                    Discord Rich Presence
                  </h2>
                  <p className="text-[12.5px] text-[#9AA4B6] mt-0.5">
                    Native Windows Named-Pipe IPC — shows game, launcher, timer &amp; Steam art.
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  {discordStatus && (
                    <span
                      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10.5px] font-medium border ${
                        discordStatus.state === "connected"
                          ? "bg-[#2DD4BF]/12 border-[#2DD4BF]/35 text-[#5EEAD4]"
                          : discordStatus.state === "error"
                            ? "bg-rose-500/12 border-rose-400/35 text-rose-300"
                            : "bg-white/[0.05] border-white/[0.1] text-[#8E96A4]"
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          discordStatus.state === "connected"
                            ? "bg-[#2DD4BF]"
                            : discordStatus.state === "error"
                              ? "bg-rose-400"
                              : "bg-[#6B7385]"
                        }`}
                      />
                      {discordStatus.state === "connected"
                        ? "Connected"
                        : discordStatus.state === "disabled"
                          ? "Disabled"
                          : discordStatus.state === "not_running"
                            ? "Discord Offline"
                            : "Error"}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleReconnectDiscord()}
                    disabled={reconnectingDiscord}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-[11px] text-white btn-tactile"
                  >
                    <RefreshCw
                      className={`w-3 h-3 ${reconnectingDiscord ? "animate-spin text-[#FF5A36]" : ""}`}
                    />
                    Reconnect
                  </button>
                </div>
              </div>

              {discordStatus && (
                <div className="px-3 py-1.5 rounded-lg bg-black/30 border border-white/[0.06] text-[11px] text-[#9BA3B2]">
                  {discordStatus.detail}
                </div>
              )}

              <ToggleRow
                title="Enable Discord Rich Presence"
                desc="Automatically broadcasts your active game session to Discord."
                checked={draft.discordRpcEnabled}
                onChange={(v) => void applyInstantToggle({ discordRpcEnabled: v }, true)}
              />
              <ToggleRow
                title="Show session stats in Discord"
                desc="Share your session number and personal best session length for this game."
                checked={!!draft.discordRpcShowSessions}
                onChange={(v) => void applyInstantToggle({ discordRpcShowSessions: v }, true)}
              />
              <ToggleRow
                title="Share game stats in Discord"
                desc="Show Steam achievements or Fortnite wins and eliminations from a local tracker export. Off by default."
                checked={!!draft.discordRpcGameStats}
                onChange={(v) => void applyInstantToggle({ discordRpcGameStats: v }, true)}
              />
              {draft.discordRpcGameStats && <div className="space-y-2 text-xs text-[#94A3B8]">
                <input className="w-full bg-black/30 rounded-lg px-3 py-2 text-white" placeholder="SteamID64 (optional)"
                  value={draft.steamId ?? ""} onChange={e => setDraft({...draft, steamId:e.target.value.replace(/[^0-9]/g,"").slice(0,17)})}/>
                <p>Steam also requires KOVA_STEAM_API_KEY in your environment. Restart Kova after setting the key. Kova sends your Steam ID and game ID to Steam.</p>
                <p>For Fortnite, export wins and eliminations to fortnite-stats.json in the Kova data folder. Files older than 24 hours are ignored.</p>
                <code className="block">{JSON.stringify({wins: 5, eliminations: 24})}</code>
                <button className="text-[#2dd4bf]" onClick={() => void api.openAppDataFolder()}>Open data folder</button>
              </div>}
              <p className="text-xs text-[#94A3B8]">
                Discord chooses which activity appears first. If Fortnite takes over in the lobby,
                open Discord → User Settings → Games &amp; Apps → Registered Games and turn off
                sharing for Fortnite only. Keep global activity sharing on. Use Reconnect to
                publish Kova’s activity again.
              </p>
              <ToggleRow
                title="Show total playtime in Discord status"
                desc="Appends combined library hours (e.g. 'via Steam · 48.2h total')."
                checked={draft.discordRpcShowPlaytime}
                onChange={(v) => void applyInstantToggle({ discordRpcShowPlaytime: v }, true)}
              />
              <ToggleRow
                title="Show 'Browsing Kova Library' when idle"
                desc="Display a subtle idle presence when no game is running."
                checked={draft.discordRpcShowIdle}
                onChange={(v) => void applyInstantToggle({ discordRpcShowIdle: v }, true)}
              />
            </section>

            {/* Theme & Motion + Tracker AFK */}
            <section
              id="settings-appearance"
              style={{ ["--stagger-i" as string]: 2 }}
              className="kova-stagger-item p-5 rounded-xl glass-panel space-y-4 scroll-mt-4"
            >
              <h2 className="text-[15px] font-semibold text-white flex items-center gap-2">
                <Palette className="w-4 h-4 text-[#FF5A36]" />
                Appearance, Motion &amp; AFK Tracker
              </h2>
              <div className="grid grid-cols-3 gap-2">
                {THEME_OPTIONS.map((t) => {
                  const active = (draft.theme || "obsidian") === t.id;
                  return (
                    <button
                      key={t.id}
                      onClick={() => {
                        document.documentElement.setAttribute("data-theme", t.id);
                        void applyInstantToggle({ theme: t.id });
                      }}
                      className={`p-2.5 rounded-xl border text-left btn-tactile flex items-center gap-2.5 ${
                        active
                          ? "bg-[#1C202B] border-[#FF5A36]/60 text-white"
                          : "bg-black/25 border-white/[0.07] text-[#8E96A4] hover:border-white/[0.16]"
                      }`}
                    >
                      <span
                        className="w-6 h-6 rounded-md border border-white/[0.25] shrink-0"
                        style={{ backgroundColor: t.swatch }}
                      />
                      <div className="min-w-0">
                        <div className="text-[11.5px] font-bold truncate">{t.name}</div>
                        <div
                          className={`text-[10px] truncate ${
                            active ? "text-[#9AA4B6]" : "text-[#7A8294]"
                          }`}
                        >
                          {t.desc}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="pt-2 border-t border-white/[0.06] space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1">
                    <ToggleRow
                      title="Subtle Launch & Event Sounds"
                      desc="Plays soft tactile chimes only when launching games, booting Kova, or backing up saves."
                      checked={draft.soundsEnabled}
                      onChange={(v) => {
                        if (v) playLaunchSound(true);
                        void applyInstantToggle({ soundsEnabled: v });
                      }}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => playLaunchSound(true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-[11px] text-[#CBD5E1] btn-tactile shrink-0 mt-0.5"
                    title="Preview launch chime"
                  >
                    <Volume2 className="w-3 h-3 text-[#2DD4BF]" />
                    Test
                  </button>
                </div>
                <ToggleRow
                  title="Reduced Motion / Eco Mode"
                  desc="Disables view transitions, card lifts, sheen sweeps, and pulse rings."
                  checked={draft.reducedMotion}
                  onChange={(v) => {
                    document.documentElement.setAttribute("data-reduce-motion", v ? "true" : "false");
                    void applyInstantToggle({ reducedMotion: v });
                  }}
                />
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="text-xs font-medium text-[#E2E8F0]">
                      Idle AFK Auto-Pause (minutes)
                    </div>
                    <p className="text-[11px] text-[#7A8294]">
                      Pause playtime &amp; mark Discord AFK after no input. Set 0 to disable.
                    </p>
                  </div>
                  <input
                    type="number"
                    min={0}
                    max={180}
                    value={draft.idlePauseMinutes}
                    onChange={(e) => {
                      const parsed = parseInt(e.target.value, 10);
                      const clamped = Number.isFinite(parsed)
                        ? Math.min(180, Math.max(0, parsed))
                        : 0;
                      setDraft({
                        ...draft,
                        idlePauseMinutes: clamped,
                      });
                    }}
                    className="w-18 px-2.5 py-1 rounded-lg bg-black/40 border border-white/[0.1] text-xs text-white tabular-nums text-right outline-none focus:border-[#FF5A36]"
                  />
                </div>
              </div>
            </section>

            {/* Storage & Maintenance */}
            <section
              style={{ ["--stagger-i" as string]: 3 }}
              className="kova-stagger-item p-4 rounded-2xl glass-panel space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-[13px] font-semibold text-white flex items-center gap-2">
                    <HardDrive className="w-4 h-4 text-[#2DD4BF]" />
                    Storage &amp; Maintenance
                  </h2>
                  <p className="text-[11px] text-[#7A8294] mt-0.5">
                    Clear cached cover &amp; hero artwork to reclaim disk space or inspect Kova's local
                    data directory. Playtime and save backups are never touched.
                  </p>
                </div>
                <span className="text-[11.5px] font-mono px-2.5 py-1 rounded-lg bg-white/[0.06] border border-white/[0.08] text-[#E2E8F0] tabular-nums shrink-0">
                  {mediaCacheBytes === null
                    ? "..."
                    : mediaCacheBytes === 0
                      ? "0 B"
                      : formatBytes(mediaCacheBytes)}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleClearMediaCache()}
                  disabled={clearingCache || mediaCacheBytes === 0}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-xs text-white btn-tactile disabled:opacity-45"
                >
                  <Trash2 className="w-3.5 h-3.5 text-[#FF8547]" />
                  {clearingCache ? "Clearing..." : "Clear Media Cache"}
                </button>
                <button
                  type="button"
                  onClick={() => void handleOpenDataFolder()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-xs text-white btn-tactile"
                >
                  <FolderOpen className="w-3.5 h-3.5 text-[#2DD4BF]" />
                  Open Data Folder
                </button>
              </div>
            </section>
          </div>

          {/* RIGHT COLUMN */}
          <div className="space-y-4">
            {/* Auto Update Checker */}
            <section
              style={{ ["--stagger-i" as string]: 1 }}
              className="kova-stagger-item p-4 rounded-2xl glass-panel space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-[15px] font-semibold text-white flex items-center gap-2">
                    <ArrowUpCircle className="w-4 h-4 text-[#2DD4BF]" />
                    Updates
                    <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-white/[0.06] text-[#CBD5E1]">
                      v1.2.2
                    </span>
                  </h2>
                  <p className="text-[12.5px] text-[#9AA4B6] mt-0.5">
                    Fetches official releases directly from{" "}
                    <span className="font-mono text-[#CBD5E1]">hodd1444/kova</span>.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCheckUpdates()}
                  disabled={checkingUpdate}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#181C26] hover:bg-[#222736] border border-white/[0.09] text-[12.5px] leading-none text-white btn-tactile"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${checkingUpdate ? "animate-spin text-[#FF5A36]" : ""}`}
                  />
                  <span>{checkingUpdate ? "Checking..." : "Check Now"}</span>
                </button>
              </div>

              {updateResult && (
                <div
                  className={`p-3.5 rounded-xl border text-[13px] space-y-2 ${
                    updateResult.updateAvailable
                      ? "bg-[#2DD4BF]/10 border-[#2DD4BF]/35 text-[#CCFBF1]"
                      : "bg-black/30 border-white/[0.06] text-[#9BA3B2]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">{updateResult.message}</span>
                    {updateResult.updateAvailable && updateResult.downloadUrl && (
                      <button
                        type="button"
                        disabled={Boolean(updateDownload)}
                        onClick={() => {
                          if (/\.(exe|msi)$/i.test(updateResult.downloadUrl!)) {
                            void startUpdateDownload(updateResult);
                          } else {
                            void openUrl(updateResult.downloadUrl!);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg btn-ember text-[12px] leading-none shrink-0 disabled:opacity-60"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>
                          {updateDownload
                            ? updateDownload.phase === "launching"
                              ? "Installing..."
                              : `Downloading ${updateDownload.percent}%`
                            : `Install v${updateResult.latestVersion}`}
                        </span>
                      </button>
                    )}
                  </div>
                  {updateResult.releaseNotes && (
                    <p className="text-[12px] opacity-85 whitespace-pre-line line-clamp-3">
                      {updateResult.releaseNotes}
                    </p>
                  )}
                </div>
              )}

              <ToggleRow
                title="Automatically check for updates on startup"
                desc="Runs a lightweight check 8 seconds after boot without slowing startup."
                checked={draft.checkUpdatesOnStartup}
                onChange={(v) => setDraft({ ...draft, checkUpdatesOnStartup: v })}
              />
            </section>

            {/* Give Feedback & Community */}
            <section
              style={{ ["--stagger-i" as string]: 2 }}
              className="kova-stagger-item p-4 rounded-2xl glass-panel flex flex-wrap items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <h2 className="text-[13px] font-semibold text-white flex items-center gap-2">
                  <MessageCircle className="w-4 h-4 text-[#FF8547]" />
                  Give Feedback &amp; Report Issues
                </h2>
                <p className="text-[11.5px] text-[#8E96A4] mt-0.5">
                  Found a bug or have a feature request? Copy diagnostics and open an issue on GitHub.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleCopyDiagnostics()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-xs text-[#E2E8F0] btn-tactile"
                  title="Copy anonymized Kova diagnostics to paste into a GitHub issue"
                >
                  {copiedDiag ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#2DD4BF]" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-[#2DD4BF]" />
                      Copy Diagnostics
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => void openUrl("https://github.com/hodd1444/kova/issues")}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl btn-ember text-xs"
                >
                  Give Feedback
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              </div>
            </section>

            {/* Connected Launchers */}
            <section
              id="settings-launchers"
              style={{ ["--stagger-i" as string]: 2 }}
              className="kova-stagger-item p-5 rounded-xl glass-panel space-y-3.5 scroll-mt-4"
            >
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-[15px] font-semibold text-white">Connected Launchers</h2>
                  <p className="text-[12.5px] text-[#9AA4B6] mt-0.5">
                    Select which PC storefronts Kova scans for installed titles.
                  </p>
                </div>
                <button
                  onClick={() => void scanLaunchers()}
                  disabled={isScanning}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg btn-ember text-[11px]"
                >
                  <RefreshCw className={`w-3 h-3 ${isScanning ? "animate-spin" : ""}`} />
                  Scan Now
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {PROVIDERS.filter((p) => p.id !== "manual").map((p) => {
                  const active = draft.enabledProviders.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      onClick={() => toggleProvider(p.id)}
                      className={`flex items-center gap-2 px-2.5 py-2 rounded-xl border text-[11.5px] font-medium btn-tactile ${
                        active
                          ? "bg-[#FF5A36]/14 border-[#FF5A36]/45 text-white"
                          : "bg-black/25 border-white/[0.07] text-[#6B7385] hover:text-[#CBD5E1]"
                      }`}
                    >
                      <LauncherLogo
                        provider={p.id}
                        className="w-4 h-4 shrink-0"
                        style={{ opacity: active ? 1 : 0.35 }}
                      />
                      <span className="truncate">{p.label}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Artwork & Metadata API */}
            <section
              style={{ ["--stagger-i" as string]: 3 }}
              className="kova-stagger-item p-4 rounded-2xl glass-panel space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-[13px] font-semibold text-white">Artwork &amp; Metadata</h2>
                  <p className="text-[11px] text-[#7A8294]">
                    Steam CDN works zero-config. Optional SteamGridDB key adds 2:3 art for Epic,
                    Xbox, Battle.net, Riot &amp; custom titles.
                  </p>
                </div>
                <button
                  onClick={() =>
                    void openUrl("https://www.steamgriddb.com/profile/preferences/api")
                  }
                  className="inline-flex items-center gap-1 text-[11px] text-[#FF7152] hover:text-[#FF8C70] shrink-0"
                >
                  Get Free Key
                  <ExternalLink className="w-3 h-3" />
                </button>
              </div>
              <input
                type="password"
                value={draft.steamgriddbApiKey ?? ""}
                onChange={(e) => setDraft({ ...draft, steamgriddbApiKey: e.target.value })}
                placeholder="Paste optional SteamGridDB API key..."
                className="w-full px-3 py-1.5 rounded-xl bg-black/40 border border-white/[0.1] focus:border-[#FF5A36] text-xs text-white placeholder-[#5C6474] outline-none font-mono"
              />
            </section>

            {/* Save Backups Folder & Portable Export */}
            <section
              style={{ ["--stagger-i" as string]: 4 }}
              className="kova-stagger-item p-4 rounded-2xl glass-panel space-y-3"
            >
              <h2 className="text-[13px] font-semibold text-white flex items-center gap-2">
                <Database className="w-4 h-4 text-[#2DD4BF]" />
                Save Backups &amp; Portable Export
              </h2>
              <label className="block text-xs text-[#b8c2d4]">
                Back up all configured games while Kova runs
                <select className="ml-3 bg-[#151922] rounded-lg p-2" value={draft.backupIntervalHours ?? 0}
                  onChange={e => setDraft({...draft, backupIntervalHours:Number(e.target.value)})}>
                  <option value={0}>Off</option><option value={6}>Every 6 hours</option>
                  <option value={24}>Daily</option><option value={168}>Weekly</option>
                </select>
              </label>
              <label className="block text-xs text-[#b8c2d4]">
                Minimum playtime for exit backups
                <select className="ml-3 bg-[#151922] rounded-lg p-2" value={draft.exitBackupMinMinutes ?? 0}
                  onChange={e => setDraft({...draft, exitBackupMinMinutes:Number(e.target.value)})}>
                  <option value={0}>Every session</option>
                  {[1,2,5,10,30].map(n => <option key={n} value={n}>{n} min</option>)}
                </select>
              </label>
              <p className="text-xs text-[#94a3b8]">Checks every 15 minutes. Active games are skipped. Choose a synced folder below for cloud copies.</p>
              <div className="flex gap-2">
                <input
                  value={draft.saveBackupDir ?? ""}
                  onChange={(e) => setDraft({ ...draft, saveBackupDir: e.target.value })}
                  placeholder="Default: %LOCALAPPDATA%\Kova\backups"
                  className="flex-1 px-3 py-1.5 rounded-xl bg-black/40 border border-white/[0.1] focus:border-[#FF5A36] text-xs text-white font-mono outline-none"
                />
                <button
                  type="button"
                  onClick={() => void handleChooseBackupDir()}
                  className="px-3 py-1.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] text-xs text-white inline-flex items-center gap-1.5 btn-tactile"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  Browse
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => void handleExport("json")}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-[11.5px] text-white btn-tactile"
                >
                  <Download className="w-3.5 h-3.5 text-[#FF5A36]" />
                  Export JSON
                </button>
                <button
                  onClick={() => void handleExport("csv")}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-[11.5px] text-white btn-tactile"
                >
                  <Download className="w-3.5 h-3.5 text-[#2DD4BF]" />
                  Export CSV
                </button>
                <button
                  onClick={() => void handleExport("db")}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-[11.5px] text-white btn-tactile"
                >
                  <Database className="w-3.5 h-3.5 text-[#2DD4BF]" />
                  Backup .db
                </button>
              </div>
            </section>

            {/* Hidden Games Manager */}
            <section
              style={{ ["--stagger-i" as string]: 5 }}
              className="kova-stagger-item p-4 rounded-2xl glass-panel space-y-2.5"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-[13px] font-semibold text-white flex items-center gap-2">
                  <EyeOff className="w-4 h-4 text-[#8E96A4]" />
                  Hidden Games
                </h2>
                <span className="text-[11px] text-[#6B7385] tabular-nums">
                  {hiddenGames.length} hidden
                </span>
              </div>
              {hiddenGames.length === 0 ? (
                <p className="text-xs text-[#6B7385]">No hidden games in your library.</p>
              ) : (
                <div className="divide-y divide-white/[0.06] max-h-44 overflow-y-auto">
                  {hiddenGames.map((g) => (
                    <div key={g.id} className="py-1.5 flex items-center justify-between text-xs">
                      <span className="text-[#E2E8F0] font-medium truncate">{g.title}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          onClick={() => void handleUnhide(g.id)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] text-[#5EEAD4]"
                        >
                          <Eye className="w-3 h-3" />
                          Unhide
                        </button>
                        <button
                          onClick={async () => {
                            await deleteGame(g.id);
                            setHiddenGames((prev) => prev.filter((x) => x.id !== g.id));
                          }}
                          className="p-1 text-[#6B7385] hover:text-rose-400"
                          title="Delete permanently"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}

function ToggleRow({
  title,
  desc,
  checked,
  onChange,
}: {
  title: string;
  desc: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex items-start justify-between gap-4 cursor-pointer">
      <div>
        <div className="text-[14px] font-medium text-[#F4F5F7] leading-snug">{title}</div>
        <p className="text-[12.5px] text-[#9AA4B6] mt-0.5 leading-relaxed">{desc}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-label={title}
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative w-10 h-5.5 rounded-full shrink-0 transition-colors mt-0.5 ${
          checked ? "bg-[#FF5A36]" : "bg-white/[0.14]"
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 w-4.5 h-4.5 rounded-full bg-white shadow transition-transform duration-200 ${
            checked ? "translate-x-[18px]" : "translate-x-0"
          }`}
        />
      </button>
    </label>
  );
}
