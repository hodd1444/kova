import { useEffect, useMemo, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { useShallow } from "zustand/react/shallow";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import {
  Archive,
  Dices,
  FolderOpen,
  HardDrive,
  Hourglass,
  NotebookPen,
  Play,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Wrench,
} from "lucide-react";
import {
  api,
  formatBytes,
  formatPlaytime,
  formatRelativeTime,
  getGameAccent,
  getProviderMeta,
} from "@/lib/api";
import { playSuccessSound } from "@/lib/sounds";
import { useGameStore } from "@/store/useGameStore";
import { openGameContextMenu } from "@/components/context/ContextMenu";
import type { Game, HltbBatchProgress, ModManagerInfo, SaveSnapshot } from "@/types";

export function ToolboxView() {
  const {
    games,
    settings,
    storageEntries,
    isScanningStorage,
    refreshGames,
    refreshStorage,
    scanStorageSizes,
    openGameDetail,
    launchGame,
    saveSettings,
    setUninstallConfirmGameId,
    showToast,
  } = useGameStore(
    useShallow((s) => ({
      games: s.games,
      settings: s.settings,
      storageEntries: s.storageEntries,
      isScanningStorage: s.isScanningStorage,
      refreshGames: s.refreshGames,
      refreshStorage: s.refreshStorage,
      scanStorageSizes: s.scanStorageSizes,
      openGameDetail: s.openGameDetail,
      launchGame: s.launchGame,
      saveSettings: s.saveSettings,
      setUninstallConfirmGameId: s.setUninstallConfirmGameId,
      showToast: s.showToast,
    }))
  );

  const [pickedGame, setPickedGame] = useState<Game | null>(null);
  const [driveFilter, setDriveFilter] = useState<string>("ALL");
  const [recentSnapshots, setRecentSnapshots] = useState<SaveSnapshot[]>([]);
  const [modManagers, setModManagers] = useState<ModManagerInfo[]>([]);
  const [fetchingHltb, setFetchingHltb] = useState(false);
  const [hltbProgress, setHltbProgress] = useState<HltbBatchProgress | null>(null);

  useEffect(() => {
    void refreshStorage();
    void api.listSaveSnapshots().then(setRecentSnapshots).catch(() => {});
    void api.detectModManagers().then(setModManagers).catch(() => {});

    let disposed = false;
    let unlisten: (() => void) | null = null;
    void listen<HltbBatchProgress>("hltb:batch-progress", (ev) => {
      if (!disposed) setHltbProgress(ev.payload);
    }).then((u) => {
      if (disposed) u();
      else unlisten = u;
    });
    return () => {
      disposed = true;
      if (unlisten) unlisten();
    };
  }, [refreshStorage]);

  const missingHltbCount = useMemo(
    () => games.filter((g) => g.category === "game" && g.hltbFetchedAt === null).length,
    [games]
  );

  const handleBatchHltb = async () => {
    if (fetchingHltb) return;
    setFetchingHltb(true);
    setHltbProgress(null);
    try {
      const found = await api.batchFetchMissingHltb();
      await refreshGames();
      playSuccessSound(Boolean(settings?.soundsEnabled));
      showToast(
        found > 0
          ? `Fetched HowLongToBeat times for ${found} games`
          : "All checked games updated (no new HLTB matches)",
        "success"
      );
    } catch (err) {
      await refreshGames();
      showToast(`HLTB batch fetch failed: ${String(err)}`, "error");
    } finally {
      setFetchingHltb(false);
      setHltbProgress(null);
    }
  };

  const handleChooseSyncFolder = async () => {
    const picked = await openDialog({ directory: true, multiple: false });
    if (typeof picked === "string" && settings) {
      await saveSettings({ ...settings, saveBackupDir: picked });
    }
  };

  const drives = useMemo(() => {
    const map = new Map<string, { count: number; bytes: number }>();
    for (const e of storageEntries) {
      const cur = map.get(e.drive) ?? { count: 0, bytes: 0 };
      cur.count += 1;
      cur.bytes += e.sizeBytes;
      map.set(e.drive, cur);
    }
    return Array.from(map.entries()).sort((a, b) => b[1].bytes - a[1].bytes);
  }, [storageEntries]);

  const filteredStorage = useMemo(
    () =>
      driveFilter === "ALL"
        ? storageEntries
        : storageEntries.filter((e) => e.drive === driveFilter),
    [driveFilter, storageEntries]
  );

  const totalBytes = useMemo(
    () => storageEntries.reduce((sum, e) => sum + e.sizeBytes, 0),
    [storageEntries]
  );

  const gamesWithNotes = useMemo(
    () => games.filter((g) => g.notesMarkdown.trim().length > 0),
    [games]
  );

  const spinBacklog = () => {
    const onlyGames = games.filter((g) => g.category === "game");
    const backlog = onlyGames.filter((g) => g.status === "backlog" && g.isInstalled);
    const pool = backlog.length > 0 ? backlog : onlyGames.filter((g) => g.isInstalled);
    if (pool.length === 0) {
      showToast("No installed games available to pick from", "info");
      return;
    }
    const next = pool[Math.floor(Math.random() * pool.length)];
    setPickedGame(next);
  };

  const sixtyDaysAgo = Math.floor(Date.now() / 1000) - 60 * 86400;

  return (
    <div className="h-full overflow-y-auto px-6 py-5 space-y-6 pb-10">
      <div>
        <h1 className="text-xl font-bold text-white tracking-tight flex items-center gap-2.5">
          <Wrench className="w-5 h-5 text-[#FF5A36]" />
          Gamer&apos;s Toolbox
        </h1>
        <p className="text-xs text-[#8B95A7] mt-0.5">
          Utilities built around your library — HLTB estimates, storage auditing, save backups,
          mod managers &amp; backlog picking
        </p>
      </div>

      {/* HLTB Batch Estimator Strip */}
      <div className="p-4 rounded-2xl glass-panel flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <Hourglass className="w-4 h-4 text-[#FF8547]" />
            HowLongToBeat Backlog Estimator
          </h3>
          <p className="text-xs text-[#9AA4B6]">
            {fetchingHltb && hltbProgress
              ? `Checking ${hltbProgress.current}/${hltbProgress.total}: ${hltbProgress.gameTitle} (${hltbProgress.foundCount} matched)`
              : missingHltbCount > 0
                ? `${missingHltbCount} games are missing completion estimates — batch fetch to unlock "Sort: Shortest to Beat".`
                : "All games in your library have been checked against HowLongToBeat."}
          </p>
          {fetchingHltb && hltbProgress && (
            <div className="w-72 max-w-full h-1.5 rounded-full bg-white/[0.08] overflow-hidden mt-1.5">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${Math.max(6, Math.round((hltbProgress.current / hltbProgress.total) * 100))}%`,
                  backgroundImage: "linear-gradient(90deg, #FF8547 0%, #FF5A36 55%, #2DD4BF 100%)",
                }}
              />
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={() => void handleBatchHltb()}
          disabled={fetchingHltb || missingHltbCount === 0}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl btn-ember text-xs disabled:opacity-45 shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${fetchingHltb ? "animate-spin" : ""}`} />
          {fetchingHltb
            ? "Fetching HLTB..."
            : missingHltbCount > 0
              ? `Fetch ${missingHltbCount} Missing Times`
              : "All Synced"}
        </button>
      </div>

      {/* Top Interactive Utilities Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* What Should I Play? Backlog Spinner */}
        <div className="lg:col-span-5 p-5 rounded-2xl glass-panel flex flex-col justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <Dices className="w-4 h-4 text-sky-400" />
                What Should I Play?
              </h3>
              <button
                onClick={spinBacklog}
                className="px-3 py-1.5 rounded-lg btn-ember text-xs"
              >
                Spin Backlog
              </button>
            </div>
            <p className="text-xs text-[#8B95A7]">
              Picks a random installed game from your backlog so you spend less time scrolling.
            </p>
          </div>

          {pickedGame ? (
            <div
              className="p-3.5 rounded-xl border border-white/[0.1] bg-black/35 flex items-center justify-between gap-3"
              style={{ borderColor: `${getGameAccent(pickedGame)}55` }}
            >
              <div className="min-w-0">
                <button
                  onClick={() => openGameDetail(pickedGame.id)}
                  className="text-sm font-semibold text-white hover:underline truncate block text-left"
                >
                  {pickedGame.title}
                </button>
                <div className="text-[11px] text-[#8B95A7]">
                  {getProviderMeta(pickedGame.sources[0]?.provider).label} ·{" "}
                  {formatPlaytime(pickedGame.totalSeconds, false)}
                </div>
              </div>
              <button
                onClick={() => void launchGame(pickedGame.id)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-950 flex items-center gap-1.5 shrink-0"
                style={{ backgroundColor: getGameAccent(pickedGame) }}
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                Play
              </button>
            </div>
          ) : (
            <div className="p-4 rounded-xl border border-dashed border-white/[0.08] text-center text-xs text-[#647087]">
              Click &ldquo;Spin Backlog&rdquo; to roll a game
            </div>
          )}
        </div>

        {/* Game Notes Hub */}
        <div className="lg:col-span-7 p-5 rounded-2xl glass-panel space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <NotebookPen className="w-4 h-4 text-amber-400" />
              Game Notes Index
            </h3>
            <span className="text-xs text-[#6E788C] tabular-nums">
              {gamesWithNotes.length} annotated
            </span>
          </div>

          {gamesWithNotes.length === 0 ? (
            <p className="text-xs text-[#6E788C] py-5 text-center">
              Open any game and press <kbd className="px-1 rounded bg-white/[0.07]">N</kbd> to jot
              down boss tips, keybinds, or where you left off.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-40 overflow-y-auto pr-1">
              {gamesWithNotes.map((g) => (
                <button
                  key={g.id}
                  onClick={() => openGameDetail(g.id)}
                  className="text-left p-3 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.06] transition-colors space-y-1"
                >
                  <div className="text-xs font-semibold text-white truncate">{g.title}</div>
                  <p className="text-[11px] text-[#8B95A7] line-clamp-2 leading-relaxed">
                    {g.notesMarkdown}
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Storage & Disk Space Auditor */}
      <div className="p-5 rounded-2xl glass-panel space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <HardDrive className="w-4 h-4 text-emerald-400" />
              Storage & Disk Auditor
            </h3>
            <p className="text-xs text-[#8B95A7] mt-0.5 tabular-nums">
              {storageEntries.length} installed games · {formatBytes(totalBytes)} indexed
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center p-0.5 rounded-lg bg-black/35 border border-white/[0.07] text-xs gap-0.5">
              <button
                onClick={() => setDriveFilter("ALL")}
                className={`px-2.5 py-1 rounded-md ${
                  driveFilter === "ALL" ? "bg-white/[0.12] text-white" : "text-[#8B95A7]"
                }`}
              >
                All Drives
              </button>
              {drives.map(([drv, info]) => (
                <button
                  key={drv}
                  onClick={() => setDriveFilter(drv)}
                  className={`px-2.5 py-1 rounded-md tabular-nums ${
                    driveFilter === drv ? "bg-white/[0.12] text-white" : "text-[#8B95A7]"
                  }`}
                >
                  {drv} ({formatBytes(info.bytes)})
                </button>
              ))}
            </div>
            <button
              onClick={() => void scanStorageSizes()}
              disabled={isScanningStorage}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.08] text-xs text-white transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isScanningStorage ? "animate-spin" : ""}`} />
              {isScanningStorage ? "Calculating..." : "Calculate Exact Sizes"}
            </button>
          </div>
        </div>

        {filteredStorage.length === 0 ? (
          <p className="text-xs text-[#6E788C] py-6 text-center">
            No installed game directories detected yet. Run a launcher scan first.
          </p>
        ) : (
          <div className="divide-y divide-white/[0.05] max-h-[340px] overflow-y-auto pr-1">
            {filteredStorage.map((e) => {
              const dormant =
                e.sizeBytes >= 20 * 1024 * 1024 * 1024 &&
                (!e.lastPlayedAt || e.lastPlayedAt < sixtyDaysAgo);
              return (
                <div
                  key={e.gameId}
                  onContextMenu={(ev) => openGameContextMenu(ev, e.gameId)}
                  className="py-2.5 flex items-center justify-between gap-4 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => openGameDetail(e.gameId)}
                        className="font-medium text-[#F4F5F7] hover:text-[#FF7152] truncate"
                      >
                        {e.title}
                      </button>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/[0.06] text-[#94A3B8]">
                        {e.drive}
                      </span>
                      {dormant && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-400/25">
                          Dormant 60d+
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#647087] font-mono truncate mt-0.5">
                      {e.installDir}
                    </div>
                  </div>
                  <div className="flex items-center gap-4 shrink-0 tabular-nums">
                    <span className="text-[#7D879A] hidden md:inline">
                      {formatRelativeTime(e.lastPlayedAt)}
                    </span>
                    <span className="font-semibold text-white w-20 text-right">
                      {formatBytes(e.sizeBytes)}
                    </span>
                    <button
                      onClick={() =>
                        void api
                          .openInstallFolder(e.gameId)
                          .catch((err) => showToast(String(err), "error"))
                      }
                      className="p-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.12] text-[#CBD5E1]"
                      title="Open folder"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => setUninstallConfirmGameId(e.gameId)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/12 hover:bg-rose-500/25 border border-rose-400/25 text-[11px] font-medium text-rose-300 transition-colors"
                      title={`Uninstall ${e.title}`}
                    >
                      <Trash2 className="w-3 h-3" />
                      Uninstall
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Save Backup & Mod Manager Hub (Live in v1.1!) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 p-5 rounded-2xl glass-panel space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                Save Game Snapshots
              </h3>
              <p className="text-[11px] text-[#7D879A] mt-0.5 font-mono truncate max-w-[440px]">
                Sync target: {settings?.saveBackupDir ?? "%LOCALAPPDATA%\\Kova\\backups"}
              </p>
            </div>
            <button
              onClick={() => void handleChooseSyncFolder()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-xs text-white"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              Change Sync Folder
            </button>
          </div>
          {recentSnapshots.length === 0 ? (
            <p className="text-xs text-[#647087] py-4 text-center">
              Open any game and click &ldquo;Snapshot Now&rdquo; (or press{" "}
              <kbd className="px-1 rounded bg-white/[0.07]">B</kbd>) to back up saves before modding.
            </p>
          ) : (
            <div className="divide-y divide-white/[0.05] max-h-44 overflow-y-auto pr-1">
              {recentSnapshots.slice(0, 8).map((s) => (
                <div key={s.id} className="py-2 flex items-center justify-between text-xs gap-3">
                  <div className="min-w-0">
                    <button
                      onClick={() => openGameDetail(s.gameId)}
                      className="font-medium text-white hover:text-[#FF7152] truncate block"
                    >
                      {s.gameTitle ?? "Game"} — {s.label}
                    </button>
                    <span className="text-[11px] text-[#7D879A]">
                      {formatRelativeTime(s.createdAt)}
                    </span>
                  </div>
                  <span className="tabular-nums text-[#CBD5E1] shrink-0">
                    <Archive className="w-3 h-3 inline mr-1 text-[#7D879A]" />
                    {formatBytes(s.sizeBytes)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-4 p-5 rounded-2xl glass-panel space-y-3">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <Wrench className="w-4 h-4 text-[#FF5A36]" />
            Detected Mod Managers
          </h3>
          {modManagers.length === 0 ? (
            <p className="text-xs text-[#647087] leading-relaxed">
              No Vortex, Mod Organizer 2, r2modman, Thunderstore, or Reloaded-II installation
              detected in standard folders.
            </p>
          ) : (
            <div className="space-y-2">
              {modManagers.map((mm) => (
                <button
                  key={mm.id}
                  onClick={() =>
                    void api
                      .openLocalPath(mm.executablePath)
                      .catch((err) => showToast(String(err), "error"))
                  }
                  className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl bg-white/[0.04] hover:bg-[#FF5A36]/14 border border-white/[0.07] text-xs text-white transition-colors"
                >
                  <span className="font-medium">{mm.name}</span>
                  <span className="text-[11px] text-[#FF7152]">Launch →</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
