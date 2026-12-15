import { useEffect, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Check, Edit3, ExternalLink, Hourglass, RefreshCw } from "lucide-react";
import { useGameStore } from "@/store/useGameStore";
import type { Game } from "@/types";

export function HltbCard({ game, embedded = false }: { game: Game; embedded?: boolean }) {
  const fetchGameHltb = useGameStore((s) => s.fetchGameHltb);
  const setGameHltb = useGameStore((s) => s.setGameHltb);

  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState(false);
  const [mainIn, setMainIn] = useState("");
  const [extraIn, setExtraIn] = useState("");
  const [compIn, setCompIn] = useState("");

  // Lazily fetch HLTB once for regular games if never fetched before
  useEffect(() => {
    if (game.category !== "game" || game.hltbFetchedAt !== null) return;
    let cancelled = false;
    setLoading(true);
    void fetchGameHltb(game.id, false).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [game.id, game.category, game.hltbFetchedAt, fetchGameHltb]);

  const startEdit = () => {
    setMainIn(game.hltbMainHours != null ? String(game.hltbMainHours) : "");
    setExtraIn(game.hltbExtraHours != null ? String(game.hltbExtraHours) : "");
    setCompIn(game.hltbCompHours != null ? String(game.hltbCompHours) : "");
    setEditing(true);
  };

  const handleSaveManual = async (e: React.FormEvent) => {
    e.preventDefault();
    const parse = (v: string) => {
      const n = parseFloat(v.trim());
      return Number.isFinite(n) && n > 0 ? Math.round(n * 10) / 10 : null;
    };
    await setGameHltb(game.id, parse(mainIn), parse(extraIn), parse(compIn));
    setEditing(false);
  };

  const handleRefresh = async () => {
    setLoading(true);
    await fetchGameHltb(game.id, true);
    setLoading(false);
  };

  const playedHours = game.totalSeconds / 3600;
  const targetHours = game.hltbMainHours ?? game.hltbExtraHours ?? null;
  const progressPct = targetHours
    ? Math.min(100, Math.round((playedHours / targetHours) * 100))
    : null;

  const hltbUrl = `https://howlongtobeat.com/?q=${encodeURIComponent(game.title)}`;

  return (
    <div className={embedded ? "space-y-3" : "p-4 rounded-2xl glass-panel space-y-3"}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[14px] font-semibold text-white flex items-center gap-2 leading-none">
          <Hourglass className="w-3.5 h-3.5 text-[#FF8547] shrink-0" />
          <span>HowLongToBeat</span>
        </h3>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => void handleRefresh()}
            disabled={loading}
            className="p-1.5 rounded-lg text-[#8E96A4] hover:text-white hover:bg-white/[0.06] btn-tactile"
            title="Fetch from HowLongToBeat"
          >
            <RefreshCw className={`w-3 h-3 ${loading ? "animate-spin text-[#FF5A36]" : ""}`} />
          </button>
          <button
            type="button"
            onClick={() => (editing ? setEditing(false) : startEdit())}
            className="p-1.5 rounded-lg text-[#8E96A4] hover:text-white hover:bg-white/[0.06] btn-tactile"
            title="Edit completion hours manually"
          >
            <Edit3 className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => void openUrl(hltbUrl)}
            className="p-1.5 rounded-lg text-[#8E96A4] hover:text-[#FF7152] hover:bg-white/[0.06] btn-tactile"
            title="Open on HowLongToBeat.com"
          >
            <ExternalLink className="w-3 h-3" />
          </button>
        </div>
      </div>

      {editing ? (
        <form onSubmit={(e) => void handleSaveManual(e)} className="space-y-2.5 text-xs">
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="text-[10px] text-[#8E96A4]">Main (hrs)</label>
              <input
                type="number"
                step="0.5"
                min="0"
                value={mainIn}
                onChange={(e) => setMainIn(e.target.value)}
                placeholder="e.g. 18"
                className="w-full mt-0.5 px-2 py-1 rounded-lg bg-black/40 border border-white/[0.1] focus:border-[#FF5A36] text-white outline-none tabular-nums"
              />
            </div>
            <div>
              <label className="text-[10px] text-[#8E96A4]">Main+Extra</label>
              <input
                type="number"
                step="0.5"
                min="0"
                value={extraIn}
                onChange={(e) => setExtraIn(e.target.value)}
                placeholder="e.g. 32"
                className="w-full mt-0.5 px-2 py-1 rounded-lg bg-black/40 border border-white/[0.1] focus:border-[#FF5A36] text-white outline-none tabular-nums"
              />
            </div>
            <div>
              <label className="text-[10px] text-[#8E96A4]">100%</label>
              <input
                type="number"
                step="0.5"
                min="0"
                value={compIn}
                onChange={(e) => setCompIn(e.target.value)}
                placeholder="e.g. 55"
                className="w-full mt-0.5 px-2 py-1 rounded-lg bg-black/40 border border-white/[0.1] focus:border-[#FF5A36] text-white outline-none tabular-nums"
              />
            </div>
          </div>
          <div className="flex justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="px-2.5 py-1 rounded-lg bg-white/[0.06] text-[#CBD5E1] text-[11px]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg btn-ember text-[11px]"
            >
              <Check className="w-3 h-3" />
              Save
            </button>
          </div>
        </form>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            <StatTile label="Main Story" hours={game.hltbMainHours} highlight />
            <StatTile label="Main + Extra" hours={game.hltbExtraHours} />
            <StatTile label="Completionist" hours={game.hltbCompHours} />
          </div>

          {progressPct !== null && targetHours && (
            <div className="space-y-1 pt-0.5">
              <div className="flex items-center justify-between text-[10.5px] tabular-nums">
                <span className="text-[#8E96A4]">
                  Story Progress ({playedHours.toFixed(1)}h / {targetHours}h)
                </span>
                <span className="font-semibold text-[#2DD4BF]">{progressPct}%</span>
              </div>
              <div className="h-1.5 rounded-full bg-white/[0.07] overflow-hidden">
                <div
                  className="kova-bar-grow h-full rounded-full"
                  style={{
                    width: `${progressPct}%`,
                    backgroundImage: "linear-gradient(90deg, #FF8547 0%, #FF5A36 55%, #2DD4BF 100%)",
                  }}
                />
              </div>
            </div>
          )}

          {!loading &&
            game.hltbMainHours === null &&
            game.hltbExtraHours === null &&
            game.hltbCompHours === null && (
              <div className="text-[11px] text-[#7A8294] flex items-center justify-between">
                <span>No estimate cached yet.</span>
                <button
                  type="button"
                  onClick={startEdit}
                  className="text-[#FF7152] hover:underline"
                >
                  Enter manually
                </button>
              </div>
            )}
        </>
      )}
    </div>
  );
}

function StatTile({
  label,
  hours,
  highlight = false,
}: {
  label: string;
  hours: number | null;
  highlight?: boolean;
}) {
  return (
    <div
      className={`px-2.5 py-2 rounded-xl border text-center ${
        highlight
          ? "bg-[#FF5A36]/10 border-[#FF5A36]/25"
          : "bg-black/30 border-white/[0.06]"
      }`}
    >
      <div className="text-[9.5px] uppercase tracking-wider text-[#8E96A4] truncate">{label}</div>
      <div
        className={`text-sm font-bold tabular-nums mt-0.5 ${
          hours != null ? (highlight ? "text-[#FF8547]" : "text-white") : "text-[#5C6474]"
        }`}
      >
        {hours != null ? `${hours}h` : "—"}
      </div>
    </div>
  );
}
