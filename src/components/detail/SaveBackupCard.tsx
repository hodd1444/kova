import { useEffect, useRef, useState } from "react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import {
  Archive,
  FileCog,
  FolderOpen,
  FolderPlus,
  Loader2,
  Pin,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  Wrench,
  X,
} from "lucide-react";
import { api, formatBytes, formatRelativeTime } from "@/lib/api";
import { useGameStore } from "@/store/useGameStore";
import type { Game, ModManagerInfo, SaveConfig, SaveSnapshot } from "@/types";

export function SaveBackupCard({
  game,
  accent: _accent,
  embedded = false,
}: {
  game: Game;
  accent: string;
  embedded?: boolean;
}) {
  const showToast = useGameStore((s) => s.showToast);
  const [config, setConfig] = useState<SaveConfig | null>(null);
  const [snapshots, setSnapshots] = useState<SaveSnapshot[]>([]);
  const [modManagers, setModManagers] = useState<ModManagerInfo[]>([]);
  const [detecting, setDetecting] = useState(false);
  const [backingUp, setBackingUp] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [importPaths, setImportPaths] = useState<string[]>([]);
  const [preview, setPreview] = useState<string[]>([]);
  const [confirmRestore, setConfirmRestore] = useState<SaveSnapshot | null>(null);
  const [showManagePaths, setShowManagePaths] = useState(false);

  const loadAll = async () => {
    try {
      const [cfg, snaps, mods] = await Promise.all([
        api.getSaveConfig(game.id),
        api.listSaveSnapshots(game.id),
        api.detectModManagers(),
      ]);
      setConfig(cfg);
      setSnapshots(snaps);
      setModManagers(mods);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadAll();
  }, [game.id]);

  const snapshotHandlerRef = useRef<() => void>(() => {});

  // Listen for keyboard shortcut 'B' to take a quick snapshot (stable listener)
  useEffect(() => {
    const onShortcut = () => {
      snapshotHandlerRef.current();
    };
    window.addEventListener("kova:snapshot-save", onShortcut);
    return () => window.removeEventListener("kova:snapshot-save", onShortcut);
  }, []);

  const handleAutoDetect = async () => {
    setDetecting(true);
    try {
      const detected = await api.detectGameSavePaths(game.id);
      const cur = config ?? {
        gameId: game.id,
        paths: [],
        configPaths: [],
        autoBackupOnExit: false,
        maxSnapshots: 10,
      };
      const mergedPaths = Array.from(new Set([...cur.paths, ...detected.savePaths]));
      const mergedCfgs = Array.from(new Set([...cur.configPaths, ...detected.configPaths]));
      const saved = await api.saveSaveConfig({
        ...cur,
        paths: mergedPaths,
        configPaths: mergedCfgs,
      });
      setConfig(saved);
      if (detected.savePaths.length > 0 || detected.configPaths.length > 0) {
        showToast(
          `Detected ${detected.savePaths.length} save & ${detected.configPaths.length} config folder(s)`,
          "success"
        );
      } else {
        showToast("No standard save folder auto-detected — click + Folder to pick manually", "info");
        setShowManagePaths(true);
      }
    } catch (err) {
      showToast(`Detection failed: ${String(err)}`, "error");
    } finally {
      setDetecting(false);
    }
  };

  const handleAddFolder = async () => {
    const picked = await openDialog({ directory: true, multiple: false });
    if (typeof picked !== "string") return;
    const cur = config ?? {
      gameId: game.id,
      paths: [],
      configPaths: [],
      autoBackupOnExit: false,
      maxSnapshots: 10,
    };
    if (cur.paths.includes(picked)) return;
    const saved = await api.saveSaveConfig({ ...cur, paths: [...cur.paths, picked] });
    setConfig(saved);
    showToast("Save folder added", "success");
  };

  const handleRemovePath = async (p: string) => {
    if (!config) return;
    const saved = await api.saveSaveConfig({
      ...config,
      paths: config.paths.filter((x) => x !== p),
    });
    setConfig(saved);
  };

  const handleToggleAutoBackup = async () => {
    if (!config) return;
    const saved = await api.saveSaveConfig({
      ...config,
      autoBackupOnExit: !config.autoBackupOnExit,
    });
    setConfig(saved);
  };

  const handleSnapshot = async () => {
    if (backingUp) return;
    if (!config || config.paths.length === 0) {
      await handleAutoDetect();
      return;
    }
    setBackingUp(true);
    try {
      const snap = await api.createSaveSnapshot(game.id, "Manual Snapshot");
      setSnapshots(await api.listSaveSnapshots(game.id));
      showToast(`Saved snapshot (${formatBytes(snap.sizeBytes)})`, "success");
    } catch (err) {
      showToast(String(err), "error");
    } finally {
      setBackingUp(false);
    }
  };
  snapshotHandlerRef.current = () => {
    void handleSnapshot();
  };

  const handleRestore = async (snap: SaveSnapshot) => {
    setRestoringId(snap.id);
    setConfirmRestore(null);
    try {
      await api.restoreSaveSnapshot(game.id, snap.id);
      const refreshed = await api.listSaveSnapshots(game.id);
      setSnapshots(refreshed);
      showToast("Save restored successfully", "success");
    } catch (err) {
      showToast(`Restore failed: ${String(err)}`, "error");
    } finally {
      setRestoringId(null);
    }
  };

  const latest = snapshots[0];

  return (
    <div className="space-y-5">
      {/* Save Backups Section */}
      <div className={embedded ? "space-y-3.5" : "p-5 rounded-2xl glass-panel space-y-3.5"}>
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-[14px] font-semibold text-white flex items-center gap-2 leading-none">
              <ShieldCheck className="w-4 h-4 text-[#2DD4BF] shrink-0" />
              <span>Save Backups</span>
            </h3>
            <p className="text-[12px] text-[#9AA4B6] mt-1">
              {latest
                ? `Last snapshot: ${formatRelativeTime(latest.createdAt)} (${formatBytes(latest.sizeBytes)})`
                : config && config.paths.length > 0
                  ? `${config.paths.length} save folder(s) linked`
                  : "No save folder linked yet"}
            </p>
          </div>
          <button
            onClick={() => void handleSnapshot()}
            disabled={backingUp}
            className={`inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-lg text-[12.5px] leading-none disabled:opacity-50 shrink-0 ${
              embedded
                ? "bg-[#181C26] hover:bg-[#222736] border border-white/[0.1] text-[#E2E8F0] font-medium btn-tactile"
                : "btn-ember"
            }`}
            title="Create snapshot now (B)"
          >
            {backingUp ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Archive className="w-3.5 h-3.5" />
            )}
            {backingUp ? "Zipping..." : "Snapshot Now"}
          </button>
        </div>

        {/* Action Strip: Detect, Add Folder, Auto-Backup Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => void handleAutoDetect()}
              disabled={detecting}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.11] border border-white/[0.07] text-[#CBD5E1]"
            >
              <Search className={`w-3 h-3 ${detecting ? "animate-spin" : ""}`} />
              Auto-Detect
            </button>
            <button disabled={!config} title="Open a Ludusavi backup --preview --api JSON report" className="text-[#2dd4bf]"
              onClick={async () => {
                const file = await openDialog({multiple:false, filters:[{name:"Ludusavi preview", extensions:["json"]}]});
                if (typeof file !== "string") return;
                try {
                  const paths = await api.ludusaviPreview(game.id, file);
                  setImportPaths(paths);
                  if (!paths.length) showToast("No matching local save files", "info");
                } catch (e) { showToast(String(e), "error"); }
              }}>Ludusavi</button>
            <button
              onClick={() => void handleAddFolder()}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.11] border border-white/[0.07] text-[#CBD5E1]"
            >
              <FolderPlus className="w-3 h-3" />
              Add Folder
            </button>
            {config && config.paths.length > 0 && (
              <button
                onClick={() => setShowManagePaths((v) => !v)}
                className="px-2 py-1 rounded-lg text-[#8B95A7] hover:text-white"
              >
                {showManagePaths ? "Hide Paths" : `Paths (${config.paths.length})`}
              </button>
            )}
          </div>

          {config && config.paths.length > 0 && (
            <label className="flex items-center gap-1.5 cursor-pointer text-[#94A3B8]">
              <input
                type="checkbox"
                checked={config.autoBackupOnExit}
                onChange={() => void handleToggleAutoBackup()}
                className="accent-[#FF5A36] rounded"
              />
              Auto-backup on exit
            </label>
          )}
        </div>

        {config && importPaths.length > 0 && <div className="space-y-2 bg-white/5 rounded-xl p-3 text-xs text-[#b8c2d4]">
          <p>Review files to include in future backups</p>
          <ul className="max-h-28 overflow-auto break-all">{importPaths.map(p => <li key={p}>{p}</li>)}</ul>
          <button className="text-[#2dd4bf] mr-4" onClick={async () => {
            try {
              const normalize = (p:string) => p.replaceAll("/", "\\").toLowerCase().replace(/\\+$/, "");
              const extra = importPaths.filter(p => !config.paths.some(root => normalize(p) === normalize(root) || normalize(p).startsWith(normalize(root)+"\\")));
              setConfig(await api.saveSaveConfig({...config, paths:[...config.paths,...extra]}));
              setImportPaths([]);
              showToast(`Added ${extra.length} files`, "success");
            } catch (e) { showToast(String(e), "error"); }
          }}>Add files</button>
          <button onClick={() => setImportPaths([])}>Cancel</button>
        </div>}
        {/* Configured Save Folders */}
        {showManagePaths && config && config.paths.length > 0 && (
          <div className="space-y-1.5 pt-1">
            {config.paths.map((p) => (
              <div
                key={p}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-black/35 border border-white/[0.06] text-[11px]"
              >
                <button
                  onClick={() => void api.openLocalPath(p).catch((e) => showToast(String(e), "error"))}
                  className="font-mono text-[#CBD5E1] hover:text-[#FF7152] truncate text-left"
                  title="Open save folder"
                >
                  {p}
                </button>
                <button
                  onClick={() => void handleRemovePath(p)}
                  className="text-[#6E788C] hover:text-rose-400 shrink-0"
                  title="Remove path"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Restore Confirmation Inline Banner */}
        {confirmRestore && (
          <div className="p-3 rounded-xl bg-amber-500/12 border border-amber-400/30 text-xs space-y-2">
            <div className="text-amber-200 font-medium">
              Restore &ldquo;{confirmRestore.label}&rdquo; ({formatRelativeTime(confirmRestore.createdAt)})?
            </div>
            <p className="text-[11px] text-amber-200/75">
              Verified {preview.length} files. Files absent from this snapshot will be kept.
            </p>
            <ul className="max-h-32 overflow-auto text-[11px] break-all">
              {preview.map(path => <li key={path}>{path}</li>)}
            </ul>
            <p className="text-[11px] text-amber-200/75">
              Kova will back up existing saves before overwriting them. If the backup fails, the restore stops.
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setConfirmRestore(null)}
                className="px-2.5 py-1 rounded-md bg-white/[0.08] text-[#E2E8F0]"
              >
                Cancel
              </button>
              <button
                onClick={() => void handleRestore(confirmRestore)}
                className="px-3 py-1 rounded-md bg-amber-400 text-slate-950 font-semibold"
              >
                Restore Now
              </button>
            </div>
          </div>
        )}

        {/* Snapshots List */}
        {snapshots.length > 0 && (
          <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1 pt-1 border-t border-white/[0.06]">
            {snapshots.map((s) => (
              <div
                key={s.id}
                className="group flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white/[0.025] hover:bg-white/[0.05] text-xs"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    {s.isPinned && <Pin className="w-3 h-3 text-amber-400 shrink-0" />}
                    <span className="text-[#E2E8F0] font-medium truncate">{s.label}</span>
                  </div>
                  <div className="text-[10.5px] text-[#7D879A] tabular-nums">
                    {formatRelativeTime(s.createdAt)} · {formatBytes(s.sizeBytes)}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={async () => {
                      const updated = await api.togglePinSnapshot(s.id);
                      setSnapshots((prev) => prev.map((x) => (x.id === s.id ? updated : x)));
                    }}
                    className={`p-1 rounded hover:bg-white/[0.08] ${
                      s.isPinned ? "text-amber-400" : "text-[#6E788C] opacity-0 group-hover:opacity-100"
                    }`}
                    title={s.isPinned ? "Unpin" : "Pin (never auto-pruned)"}
                  >
                    <Pin className="w-3 h-3" />
                  </button>
                  <button
                    onClick={async () => {
                      setRestoringId(s.id);
                      setConfirmRestore(null);
                      try {
                        setPreview(await api.previewSnapshot(game.id, s.id));
                        setConfirmRestore(s);
                      } catch (e) { showToast(String(e), "error"); }
                      finally { setRestoringId(null); }
                    }}
                    disabled={!!restoringId}
                    className="p-1 rounded text-sky-400 hover:bg-sky-500/15"
                    title="Verify and preview restore"
                  >
                    <RotateCcw className={`w-3.5 h-3.5 ${restoringId === s.id ? "animate-spin" : ""}`} />
                  </button>
                  <button
                    onClick={async () => {
                      await api.deleteSaveSnapshot(s.id);
                      setSnapshots((prev) => prev.filter((x) => x.id !== s.id));
                    }}
                    className="p-1 rounded text-[#6E788C] hover:text-rose-400 opacity-0 group-hover:opacity-100"
                    title="Delete snapshot"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Configs, Saves & Mod Manager Quick-Links */}
      {((config && (config.paths.length > 0 || config.configPaths.length > 0)) ||
        modManagers.length > 0) && (
        <div
          className={
            embedded
              ? "pt-4 border-t border-white/[0.07] space-y-3"
              : "p-5 rounded-2xl glass-panel space-y-3"
          }
        >
          <h3 className="text-[13.5px] font-semibold text-white flex items-center gap-2 leading-none">
            <Wrench className="w-3.5 h-3.5 text-[#8B95A7] shrink-0" />
            <span>Quick Paths &amp; Mod Managers</span>
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {config?.paths[0] && (
              <button
                onClick={() =>
                  void api
                    .openLocalPath(config.paths[0])
                    .catch((e) => showToast(String(e), "error"))
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.11] border border-white/[0.07] text-[11px] text-[#E2E8F0]"
              >
                <FolderOpen className="w-3.5 h-3.5 text-emerald-400" />
                Save Folder
              </button>
            )}
            {config?.configPaths[0] && (
              <button
                onClick={() =>
                  void api
                    .openLocalPath(config.configPaths[0])
                    .catch((e) => showToast(String(e), "error"))
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.11] border border-white/[0.07] text-[11px] text-[#E2E8F0]"
              >
                <FileCog className="w-3.5 h-3.5 text-sky-400" />
                Config Folder
              </button>
            )}
            {modManagers.map((mm) => (
              <button
                key={mm.id}
                onClick={() =>
                  void api
                    .openLocalPath(mm.executablePath)
                    .catch((e) => showToast(String(e), "error"))
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#FF5A36]/12 hover:bg-[#FF5A36]/20 border border-[#FF5A36]/25 text-[11px] text-[#FF8566]"
              >
                <Wrench className="w-3 h-3" />
                {mm.name}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
