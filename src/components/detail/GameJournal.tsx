import { useState } from "react";
import type { Game, PlaySession } from "@/types";
import { useGameStore } from "@/store/useGameStore";

export function GameJournal({ game, sessions }: { game: Game; sessions: PlaySession[] }) {
  const [journal, set] = useState(game.journal);
  const [session, select] = useState("");
  const [date, setDate] = useState("");
  const [saving, busy] = useState(false);
  const update = useGameStore(s => s.updateGame);
  const field = "rounded-lg border border-white/10 bg-[#151922] px-3 py-2 text-white min-w-0";
  return <details className="glass-panel rounded-2xl p-5 text-xs text-[#b8c2d4]">
    <summary className="cursor-pointer text-sm font-semibold text-white">Play journal · {game.journal.completions.length} completions</summary>
    <div className="mt-4 grid gap-3">
      <label>Rating <select className={field} value={journal.rating} onChange={e => set({...journal, rating: Number(e.target.value)})}>
        {[0,1,2,3,4,5].map(n => <option key={n} value={n}>{n ? "★".repeat(n) : "Unrated"}</option>)}
      </select></label>
      <textarea className={field} placeholder="Your review" value={journal.review} onChange={e => set({...journal, review:e.target.value})} />
      <label>Completions</label>
      <div className="flex flex-wrap items-center gap-2">
        {journal.completions.map((d,i) => <button key={i} onClick={() => set({...journal, completions:journal.completions.filter((_,j) => i !== j)})}>#{i+1} {d} ×</button>)}
        <input aria-label="Completion date" type="date" className={field} value={date} onChange={e => setDate(e.target.value)}/>
        <button disabled={!date} onClick={() => { set({...journal, completions:[...journal.completions,date]}); setDate(""); }}>+ Add playthrough</button>
      </div>
      <textarea className={field} placeholder="Milestones, one per line" value={journal.milestones.join("\n")} onChange={e => set({...journal, milestones:e.target.value.split("\n")})}/>
      {!!sessions.length && <select className={field} aria-label="Choose session" value={session} onChange={e => select(e.target.value)}>
        <option value="">Add or edit a session note…</option>
        {sessions.map(s => <option key={s.id} value={s.id}>{new Date(s.startedAt*1000).toLocaleString()} {journal.sessionNotes[s.id] ? "· Note" : ""}</option>)}
      </select>}
      {session && <textarea className={field} placeholder="Session notes" value={journal.sessionNotes[session] ?? ""} onChange={e => set({...journal, sessionNotes:{...journal.sessionNotes,[session]:e.target.value}})}/>}
      <button className="btn-ember rounded-lg p-2" disabled={saving || JSON.stringify(journal) === JSON.stringify(game.journal)}
        onClick={async () => { busy(true); try { await update(game.id, {journal}); } finally { busy(false); } }}>Save journal</button>
    </div>
  </details>;
}
