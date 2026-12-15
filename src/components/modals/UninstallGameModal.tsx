import { useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { HardDrive, Trash2, X } from "lucide-react";
import { formatBytes, getProviderMeta } from "@/lib/api";
import { useGameStore } from "@/store/useGameStore";

export function UninstallGameModal() {
  const {
    games,
    uninstallConfirmGameId,
    setUninstallConfirmGameId,
    uninstallGame,
    deleteGame,
  } = useGameStore(
    useShallow((s) => ({
      games: s.games,
      uninstallConfirmGameId: s.uninstallConfirmGameId,
      setUninstallConfirmGameId: s.setUninstallConfirmGameId,
      uninstallGame: s.uninstallGame,
      deleteGame: s.deleteGame,
    }))
  );
  const [running, setRunning] = useState(false);
  const [launchedUninstaller, setLaunchedUninstaller] = useState(false);

  const game = games.find((g) => g.id === uninstallConfirmGameId);
  if (!uninstallConfirmGameId || !game) return null;

  const provider = getProviderMeta(game.sources[0]?.provider);

  const handleClose = () => {
    setLaunchedUninstaller(false);
    setUninstallConfirmGameId(null);
  };

  const handleTriggerUninstall = async () => {
    setRunning(true);
    const ok = await uninstallGame(game.id);
    setRunning(false);
    if (ok) {
      setLaunchedUninstaller(true);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 kova-backdrop-enter"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="w-[460px] max-w-[92vw] rounded-2xl glass-modal p-6 space-y-5 kova-modal-enter">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center text-amber-400 shrink-0 mt-0.5">
              <Trash2 className="w-4.5 h-4.5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">Uninstall {game.title}</h2>
              <p className="text-xs text-[#8B95A7] mt-1 leading-relaxed">
                {launchedUninstaller
                  ? "The native uninstaller has been launched. Once it finishes, you can remove this entry from your Kova library (or re-scan later)."
                  : `Kova will launch the native ${provider.label} / Windows uninstaller so files and registry entries are cleaned up safely.`}
              </p>
            </div>
          </div>
          <button onClick={handleClose} className="text-[#7D879A] hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-3.5 py-2.5 rounded-xl bg-black/35 border border-white/[0.08] space-y-1 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-[#8B95A7] flex items-center gap-1.5">
              <HardDrive className="w-3.5 h-3.5" />
              Disk Space
            </span>
            <span className="font-semibold text-white tabular-nums">
              {formatBytes(game.installSizeBytes)}
            </span>
          </div>
          {game.installDir && (
            <div className="text-[11px] font-mono text-[#6E788C] truncate">{game.installDir}</div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            onClick={handleClose}
            className="px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs text-[#CBD5E1]"
          >
            {launchedUninstaller ? "Done" : "Cancel"}
          </button>

          {launchedUninstaller ? (
            <button
              onClick={() => {
                setLaunchedUninstaller(false);
                void deleteGame(game.id);
              }}
              className="px-4 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-xs font-semibold text-white"
            >
              Remove from Library
            </button>
          ) : (
            <button
              onClick={() => void handleTriggerUninstall()}
              disabled={running}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-xs font-semibold text-white disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {running ? "Opening Uninstaller..." : "Launch Uninstaller"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
