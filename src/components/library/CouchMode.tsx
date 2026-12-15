import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { resolveMediaUrl, formatPlaytime } from "@/lib/api";
import { useGameStore } from "@/store/useGameStore";
import type { Game } from "@/types";

export function CouchMode({ games, close }: { games: Game[]; close: () => void }) {
  const [index, setIndex] = useState(0);
  const position = Math.min(index, games.length - 1);
  const game = games[position];
  const last = useRef("");
  const launch = useGameStore(s => s.launchGame);
  const active = useGameStore(s => s.activeSession?.gameId);
  const move = (delta: number) => setIndex((position + delta + games.length) % games.length);
  const play = () => { if (game && game.id !== active) { close(); void launch(game.id); } };
  useEffect(() => {
    const win = getCurrentWindow();
    const previous = win.isFullscreen();
    void previous.then(() => win.setFullscreen(true)).catch(() => {});
    return () => { void previous.then(v => win.setFullscreen(v)).catch(() => {}); };
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Tab") return;
      e.stopImmediatePropagation();
      if (e.key === "Escape") close();
      if (e.key === "ArrowLeft") move(-1);
      if (e.key === "ArrowRight") move(1);
      if (e.key === "Enter" && !e.repeat) { e.preventDefault(); play(); }
    };
    window.addEventListener("keydown", key, true);
    const timer = window.setInterval(() => {
      if (!document.hasFocus()) return;
      const pad = navigator.getGamepads?.().find(p => p?.mapping === "standard");
      if (!pad) return;
      const pressed = (i: number) => pad.buttons[i]?.pressed;
      const action = pressed(1) ? "back" : pressed(0) ? "play" :
        pressed(14) || pad.axes[0] < -0.65 ? "left" :
        pressed(15) || pad.axes[0] > 0.65 ? "right" : "";
      if (last.current === action) return;
      last.current = action;
      if (action === "back") close();
      if (action === "play") play();
      if (action === "left") move(-1);
      if (action === "right") move(1);
    }, 40);
    return () => { clearInterval(timer); window.removeEventListener("keydown", key, true); };
  });
  const image = game && resolveMediaUrl(game.heroPath ?? game.coverPath);
  return createPortal(<div role="dialog" aria-modal="true" aria-label="Couch mode" className="fixed inset-0 z-[999] bg-[#090b10] text-white flex items-end">
    {image && <img className="absolute inset-0 w-full h-full object-cover opacity-65" alt="" src={image}/>}
    <div className="absolute inset-0 bg-gradient-to-t from-black via-black/40 to-transparent"/>
    <button className="absolute top-10 right-12 rounded-full bg-black/70 px-6 py-3" onClick={close}>B / Esc · Exit</button>
    {game && <div className="relative w-full p-[7vw] space-y-6">
      <div className="tracking-widest text-[#ff896f] font-bold">KOVA　 /　 {position+1} OF {games.length}</div>
      <h1 className="text-6xl font-bold">{game.title}</h1>
      <p className="text-2xl">{formatPlaytime(game.totalSeconds,true)} played</p>
      <div className="flex items-center gap-8 text-xl">
        <button onClick={() => move(-1)}>← Previous</button>
        <button disabled={active === game.id} className="btn-ember px-10 py-4 rounded-full" onClick={play}>{active === game.id ? "Running" : "A / Enter · Play"}</button>
        <button onClick={() => move(1)}>Next →</button>
      </div>
    </div>}
  </div>, document.body);
}
