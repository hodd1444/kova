import { EyeOff, X } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { GAME_CATEGORIES, GAME_STATUSES } from "@/lib/api";
import { useGameStore } from "@/store/useGameStore";
import type { GameCategory, GameStatus } from "@/types";

export function BulkActionBar() {
  const { selectedIds, tags, bulkUpdateGames, clearSelection } = useGameStore(
    useShallow((s) => ({
      selectedIds: s.selectedIds,
      tags: s.tags,
      bulkUpdateGames: s.bulkUpdateGames,
      clearSelection: s.clearSelection,
    }))
  );
  if (selectedIds.length === 0) return null;

  return (
    <div className="fixed bottom-11 left-1/2 -translate-x-1/2 z-40">
      <div className="kova-toast-enter flex flex-wrap items-center gap-2 px-4 py-2.5 rounded-2xl glass-modal text-xs shadow-2xl">
        <span className="px-2 py-0.5 rounded-md bg-[#FF5A36]/18 text-[#FF8566] font-semibold tabular-nums">
          {selectedIds.length} selected
        </span>

        {/* Batch Status */}
        <select
          defaultValue=""
          onChange={(e) => {
            if (!e.target.value) return;
            void bulkUpdateGames(selectedIds, { status: e.target.value as GameStatus });
            e.target.value = "";
          }}
          className="px-2.5 py-1.5 rounded-lg bg-white/[0.06] border border-white/[0.08] text-[#E2E8F0] outline-none cursor-pointer"
        >
          <option value="" className="bg-[#131722]">Set Status...</option>
          {GAME_STATUSES.map((s) => (
            <option key={s.id} value={s.id} className="bg-[#131722]">
              {s.label}
            </option>
          ))}
        </select>

        {/* Batch Classify */}
        <select
          defaultValue=""
          onChange={(e) => {
            if (!e.target.value) return;
            void bulkUpdateGames(selectedIds, { category: e.target.value as GameCategory });
            e.target.value = "";
          }}
          className="px-2.5 py-1.5 rounded-lg bg-white/[0.06] border border-white/[0.08] text-[#E2E8F0] outline-none cursor-pointer"
        >
          <option value="" className="bg-[#131722]">Classify...</option>
          {GAME_CATEGORIES.map((c) => (
            <option key={c.id} value={c.id} className="bg-[#131722]">
              {c.label}
            </option>
          ))}
        </select>

        {/* Batch Add Tag */}
        {tags.length > 0 && (
          <select
            defaultValue=""
            onChange={(e) => {
              if (!e.target.value) return;
              void bulkUpdateGames(selectedIds, { addTagId: e.target.value });
              e.target.value = "";
            }}
            className="px-2.5 py-1.5 rounded-lg bg-white/[0.06] border border-white/[0.08] text-[#E2E8F0] outline-none cursor-pointer"
          >
            <option value="" className="bg-[#131722]">Add Tag...</option>
            {tags.map((t) => (
              <option key={t.id} value={t.id} className="bg-[#131722]">
                #{t.name}
              </option>
            ))}
          </select>
        )}

        <button
          onClick={() => void bulkUpdateGames(selectedIds, { excludeFromTracking: true })}
          className="px-2.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-amber-300"
        >
          Exclude Tracking
        </button>

        <button
          onClick={() => void bulkUpdateGames(selectedIds, { isHidden: true })}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/25 text-rose-300"
        >
          <EyeOff className="w-3.5 h-3.5" />
          Hide
        </button>

        <button
          onClick={() => clearSelection()}
          className="p-1.5 rounded-lg text-[#8B95A7] hover:text-white hover:bg-white/[0.08]"
          title="Clear selection (Esc)"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
