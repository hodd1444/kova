import { useEffect, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { AlertTriangle, Square, X } from "lucide-react";
import { formatLiveClock } from "@/lib/api";
import { useGameStore } from "@/store/useGameStore";

export function QuitGameModal() {
  const { games, activeSession, quitConfirmGameId, setQuitConfirmGameId, stopGame } = useGameStore(
    useShallow((s) => ({
      games: s.games,
      activeSession: s.activeSession,
      quitConfirmGameId: s.quitConfirmGameId,
      setQuitConfirmGameId: s.setQuitConfirmGameId,
      stopGame: s.stopGame,
    }))
  );
  const [stopping, setStopping] = useState(false);

  const game = games.find((g) => g.id === quitConfirmGameId);

  useEffect(() => {
    if (!quitConfirmGameId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setQuitConfirmGameId(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [quitConfirmGameId, setQuitConfirmGameId]);

  if (!quitConfirmGameId || !game) return null;

  const isTracked = activeSession?.gameId === game.id;

  const handleConfirm = async () => {
    setStopping(true);
    await stopGame(game.id);
    setStopping(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 kova-backdrop-enter"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setQuitConfirmGameId(null);
      }}
    >
      <div className="w-[430px] max-w-[92vw] rounded-2xl glass-modal p-6 space-y-5 kova-modal-enter">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-rose-500/15 border border-rose-400/30 flex items-center justify-center text-rose-400 shrink-0 mt-0.5">
              <AlertTriangle className="w-4.5 h-4.5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">
                Quit {game.title}?
              </h2>
              <p className="text-xs text-[#8B95A7] mt-1 leading-relaxed">
                This game is currently running. Stopping it from Kova will terminate the
                game process immediately—any unsaved progress may be lost.
              </p>
            </div>
          </div>
          <button
            onClick={() => setQuitConfirmGameId(null)}
            className="text-[#7D879A] hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {isTracked && activeSession && (
          <div className="px-3.5 py-2.5 rounded-xl bg-black/35 border border-white/[0.08] flex items-center justify-between text-xs">
            <span className="flex items-center gap-2 text-[#5EEAD4]">
              <span className="w-2 h-2 rounded-full bg-[#2DD4BF] animate-pulse" />
              Active Session
            </span>
            <span className="tabular-nums font-semibold text-white">
              {formatLiveClock(activeSession.elapsedSeconds)}
            </span>
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-1">
          <button
            onClick={() => setQuitConfirmGameId(null)}
            className="px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs font-medium text-[#E2E8F0] transition-colors"
          >
            Keep Playing (Esc)
          </button>
          <button
            onClick={() => void handleConfirm()}
            disabled={stopping}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-xs font-semibold text-white transition-colors shadow-[0_0_20px_rgba(244,63,94,0.35)] disabled:opacity-50"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
            {stopping ? "Stopping..." : "Quit Game"}
          </button>
        </div>
      </div>
    </div>
  );
}
