import { useState } from "react";
import { Edit3, Plus, Star, X } from "lucide-react";
import type { Game, PlaySession } from "@/types";
import { useGameStore } from "@/store/useGameStore";

export function GameJournal({
  game,
  sessions,
  embedded = false,
}: {
  game: Game;
  sessions: PlaySession[];
  embedded?: boolean;
}) {
  const [journal, set] = useState(game.journal);
  const [editing, setEditing] = useState(false);
  const [session, select] = useState("");
  const [date, setDate] = useState("");
  const [saving, busy] = useState(false);
  const update = useGameStore((s) => s.updateGame);
  const field =
    "rounded-lg border border-white/[0.1] bg-[var(--bg-surface)] px-3 py-2 text-[13px] text-white min-w-0 outline-none focus:border-[#FF5A36]/60";

  const hasChanges = JSON.stringify(journal) !== JSON.stringify(game.journal);
  const hasContent =
    journal.rating > 0 ||
    journal.review.trim().length > 0 ||
    journal.completions.length > 0 ||
    journal.milestones.some((m) => m.trim().length > 0);

  const handleSave = async () => {
    busy(true);
    try {
      await update(game.id, { journal });
      setEditing(false);
    } finally {
      busy(false);
    }
  };

  return (
    <div className={embedded ? "space-y-3" : "glass-panel rounded-2xl p-5 space-y-3"}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <h3 className="text-[14px] font-semibold text-white leading-none">Play Journal</h3>
          <div className="inline-flex items-center gap-0.5" aria-label={`Rating ${journal.rating} of 5`}>
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => {
                  const next = { ...journal, rating: journal.rating === n ? 0 : n };
                  set(next);
                  if (!editing) {
                    void update(game.id, { journal: next });
                  }
                }}
                className="p-0.5 transition-colors"
                title={`Rate ${n} star${n > 1 ? "s" : ""}`}
              >
                <Star
                  className={`w-3.5 h-3.5 ${
                    n <= journal.rating
                      ? "text-[#FF5A36] fill-[#FF5A36]"
                      : "text-[#4B5568] hover:text-[#9AA4B6]"
                  }`}
                />
              </button>
            ))}
          </div>
          {journal.completions.length > 0 && (
            <span className="text-[12px] text-[#9AA4B6] tabular-nums">
              {journal.completions.length}{" "}
              {journal.completions.length === 1 ? "completion" : "completions"}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            if (editing) {
              set(game.journal);
              setEditing(false);
            } else {
              setEditing(true);
            }
          }}
          className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-lg bg-[#181C26] hover:bg-[#222736] border border-white/[0.08] text-[12px] leading-none text-[#CBD5E1] btn-tactile"
        >
          {editing ? (
            <>
              <X className="w-3 h-3" />
              <span>Cancel</span>
            </>
          ) : (
            <>
              <Edit3 className="w-3 h-3" />
              <span>Edit</span>
            </>
          )}
        </button>
      </div>

      {/* Clean read-only view (no open textboxes until Edit is clicked) */}
      {!editing ? (
        <div className="space-y-2.5 text-[13px] text-[#C4CCD9]">
          {journal.review.trim() ? (
            <p className="leading-relaxed whitespace-pre-wrap">{journal.review}</p>
          ) : !hasContent ? (
            <p className="text-[#7D879A] text-[13px]">
              No journal entries yet — rate this game or click Edit to log a review, playthroughs, or milestones.
            </p>
          ) : null}

          {journal.completions.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {journal.completions.map((d, i) => (
                <span
                  key={i}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#181C26] border border-white/[0.08] text-[12px] text-[#CBD5E1] tabular-nums"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-[#2DD4BF]" />
                  <span>#{i + 1} · {d}</span>
                </span>
              ))}
            </div>
          )}

          {journal.milestones.some((m) => m.trim().length > 0) && (
            <ul className="list-disc list-inside space-y-1 text-[12.5px] text-[#9AA4B6]">
              {journal.milestones
                .filter((m) => m.trim().length > 0)
                .map((m, i) => (
                  <li key={i}>{m}</li>
                ))}
            </ul>
          )}
        </div>
      ) : (
        <div className="grid gap-3 text-[13px] text-[#CBD5E1]">
          <textarea
            className={field}
            rows={3}
            placeholder="Write a short review or thoughts..."
            value={journal.review}
            onChange={(e) => set({ ...journal, review: e.target.value })}
          />

          <div className="space-y-1.5">
            <label className="text-[12px] font-medium text-[#9AA4B6]">Completions</label>
            <div className="flex flex-wrap items-center gap-2">
              {journal.completions.map((d, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() =>
                    set({ ...journal, completions: journal.completions.filter((_, j) => i !== j) })
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#181C26] border border-white/[0.1] text-[12px] text-[#E2E8F0] hover:border-rose-400/50"
                >
                  #{i + 1} {d} ×
                </button>
              ))}
              <input
                aria-label="Completion date"
                type="date"
                className={field}
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
              <button
                type="button"
                disabled={!date}
                onClick={() => {
                  set({ ...journal, completions: [...journal.completions, date] });
                  setDate("");
                }}
                className="inline-flex items-center gap-1 h-9 px-3 rounded-lg bg-[#181C26] hover:bg-[#222736] border border-white/[0.1] text-[12.5px] text-[#E2E8F0] disabled:opacity-40"
              >
                <Plus className="w-3.5 h-3.5" />
                Add playthrough
              </button>
            </div>
          </div>

          <textarea
            className={field}
            rows={2}
            placeholder="Milestones, one per line..."
            value={journal.milestones.join("\n")}
            onChange={(e) => set({ ...journal, milestones: e.target.value.split("\n") })}
          />

          {!!sessions.length && (
            <select
              className={field}
              aria-label="Choose session"
              value={session}
              onChange={(e) => select(e.target.value)}
            >
              <option value="">Add or edit a session note…</option>
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {new Date(s.startedAt * 1000).toLocaleString()}{" "}
                  {journal.sessionNotes[s.id] ? "· Note" : ""}
                </option>
              ))}
            </select>
          )}
          {session && (
            <textarea
              className={field}
              rows={2}
              placeholder="Session notes..."
              value={journal.sessionNotes[session] ?? ""}
              onChange={(e) =>
                set({
                  ...journal,
                  sessionNotes: { ...journal.sessionNotes, [session]: e.target.value },
                })
              }
            />
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              className="btn-ember h-8 px-4 rounded-lg text-[12.5px] disabled:opacity-40"
              disabled={saving || !hasChanges}
              onClick={() => void handleSave()}
            >
              Save journal
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
