import { titleKey } from "@/lib/collections";
import { useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { GitMerge, X } from "lucide-react";
import { formatPlaytime, getProviderMeta } from "@/lib/api";
import { useGameStore } from "@/store/useGameStore";

export function MergeGameModal() {
  const { games, mergeSourceGameId, setMergeSourceGameId, mergeGames } = useGameStore(
    useShallow((s) => ({
      games: s.games,
      mergeSourceGameId: s.mergeSourceGameId,
      setMergeSourceGameId: s.setMergeSourceGameId,
      mergeGames: s.mergeGames,
    }))
  );
  const [query, setQuery] = useState("");

  if (!mergeSourceGameId) return null;
  const primary = games.find((g) => g.id === mergeSourceGameId);
  if (!primary) return null;

  const candidates = games
    .filter((g) => g.id !== primary.id)
    .filter((g) => !query.trim() || g.title.toLowerCase().includes(query.toLowerCase()))
    .sort((a,b) => Number(titleKey(b.title) === titleKey(primary.title)) - Number(titleKey(a.title) === titleKey(primary.title)))
    .slice(0, 12);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 kova-backdrop-enter"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setMergeSourceGameId(null);
      }}
    >
      <div className="w-[480px] max-w-[92vw] rounded-2xl glass-modal p-6 space-y-4 kova-modal-enter">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <GitMerge className="w-4 h-4 text-[#FF5A36]" />
            <div>
              <h2 className="text-sm font-semibold text-white">
                Merge Duplicate into &ldquo;{primary.title}&rdquo;
              </h2>
              <p className="text-[11px] text-[#7D879A]">
                Combines launchers, play sessions, tags, and hours into one unified card
              </p>
            </div>
          </div>
          <button
            onClick={() => setMergeSourceGameId(null)}
            className="text-[#7D879A] hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search duplicate game to merge in..."
          className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.1] focus:border-[#FF5A36] text-xs text-white outline-none"
        />

        <div className="max-h-64 overflow-y-auto space-y-1">
          {candidates.map((c) => (
            <button
              key={c.id}
              onClick={() => void mergeGames(primary.id, c.id)}
              className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-white/[0.03] hover:bg-[#FF5A36]/14 border border-white/[0.06] text-left text-xs transition-colors"
            >
              <div>
                <div className="font-medium text-white">{c.title}</div>
                <div className="text-[11px] text-[#7D879A]">
                  {getProviderMeta(c.sources[0]?.provider).label} ·{" "}
                  {formatPlaytime(c.totalSeconds, true)}
                </div>
              </div>
              <span className="text-[11px] text-[#FF7152] font-medium">Merge</span>
            </button>
          ))}
          {candidates.length === 0 && (
            <div className="py-6 text-center text-xs text-[#6E788C]">No other games found</div>
          )}
        </div>
      </div>
    </div>
  );
}
