import { useEffect, useMemo, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { ExternalLink, Hourglass, Search } from "lucide-react";
import { api, formatPlaytime, getProviderMeta, resolveMediaUrl } from "@/lib/api";
import { playLaunchSound } from "@/lib/sounds";
import { AppLogo } from "@/components/icons/BrandIcons";
import { IconBolt, IconClock, IconGamepad, IconPlay, IconStop } from "@/components/icons/FlatIcons";
import type { ActiveSessionInfo, Game } from "@/types";

/**
 * Dedicated standalone floating Spotlight / Raycast window (`index.html?window=overlay`).
 * Renders on a transparent borderless always-on-top Tauri window directly over the desktop
 * with frosted glassy translucency — smooth fade transitions with zero snapping on launch,
 * plus 1-click Play & Open Details options on every row.
 */
export function StandaloneOverlayApp() {
  const [games, setGames] = useState<Game[]>([]);
  const [activeSession, setActiveSession] = useState<ActiveSessionInfo | null>(null);
  const [discordEnabled, setDiscordEnabled] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [soundsEnabled, setSoundsEnabled] = useState(true);
  const [shortcutLabel, setShortcutLabel] = useState("Ctrl+Alt+Space");
  const [query, setQuery] = useState("");
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [closing, setClosing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const loadSnapshot = async () => {
    try {
      const [gList, active, settings] = await Promise.all([
        api.listGames(false),
        api.getActiveSession(),
        api.getSettings(),
      ]);
      setGames(gList);
      setActiveSession(active);
      setDiscordEnabled(settings.discordRpcEnabled);
      setSoundsEnabled(settings.soundsEnabled);
      setShortcutLabel(settings.globalHotkey || "Ctrl+Alt+Space");
    } catch {
      // ignore transient error
    }
  };

  useEffect(() => {
    document.documentElement.classList.add("overlay-transparent");
    document.body.classList.add("overlay-transparent");
    void loadSnapshot();

    let disposed = false;
    let unlisten: (() => void) | null = null;
    void listen("overlay:opened", () => {
      if (disposed) return;
      setClosing(false);
      setErrorMsg(null);
      setQuery("");
      setSelectedIdx(0);
      void loadSnapshot();
      setTimeout(() => inputRef.current?.focus(), 20);
    }).then((u) => {
      if (disposed) u();
      else unlisten = u;
    });

    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        dismissSmooth();
      }
    };
    window.addEventListener("keydown", onEsc);
    const focusTimer = setTimeout(() => inputRef.current?.focus(), 35);

    return () => {
      disposed = true;
      clearTimeout(focusTimer);
      if (unlisten) unlisten();
      window.removeEventListener("keydown", onEsc);
    };
  }, []);

  const dismissSmooth = () => {
    if (closing) return;
    setClosing(true);
    setTimeout(() => {
      void api.hideOverlay();
      setClosing(false);
    }, 95);
  };

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const onlyGames = games.filter((g) => g.category === "game");
    if (!q) {
      const recent = [...onlyGames]
        .filter((g) => g.lastPlayedAt !== null)
        .sort(
          (a, b) =>
            (b.lastPlayedAt ?? 0) - (a.lastPlayedAt ?? 0) || b.totalSeconds - a.totalSeconds
        )
        .slice(0, 6);
      return recent.length > 0 ? recent : onlyGames.slice(0, 6);
    }
    return onlyGames
      .filter(
        (g) =>
          g.title.toLowerCase().includes(q) ||
          g.genres.some((gn) => gn.toLowerCase().includes(q)) ||
          g.sources.some((s) => s.provider.toLowerCase().includes(q))
      )
      .sort(
        (a, b) =>
          (b.lastPlayedAt ?? 0) - (a.lastPlayedAt ?? 0) || b.totalSeconds - a.totalSeconds
      )
      .slice(0, 6);
  }, [games, query]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query]);

  const handlePrimaryAction = (gameId: string) => {
    if (closing) return;
    setErrorMsg(null);
    const isPlaying = activeSession?.gameId === gameId;
    if (isPlaying) {
      setClosing(true);
      setTimeout(() => {
        void api
          .stopGame(gameId)
          .then(() => {
            setActiveSession(null);
            void api.hideOverlay();
            setClosing(false);
          })
          .catch((err) => {
            setClosing(false);
            setErrorMsg(`Could not stop game: ${String(err)}`);
          });
      }, 85);
      return;
    }

    setClosing(true);
    playLaunchSound(soundsEnabled);
    // Smooth 95ms fade-out BEFORE launching & hiding prevents OS focus-steal snapping
    setTimeout(() => {
      void api
        .launchGame(gameId)
        .then(() => {
          setClosing(false);
        })
        .catch((err) => {
          setClosing(false);
          setErrorMsg(`Launch failed: ${String(err)}`);
        });
    }, 95);
  };

  const handleOpenDetails = (gameId: string) => {
    if (closing) return;
    setClosing(true);
    setTimeout(() => {
      void api.openGameFromOverlay(gameId);
      setClosing(false);
    }, 85);
  };

  return (
    <div className="h-screen w-screen p-3 flex flex-col justify-start bg-transparent select-none">
      <div
        className={`w-full rounded-2xl glass-spotlight overflow-hidden flex flex-col transition-all duration-150 ease-out ${
          closing ? "opacity-0 scale-[0.975]" : "opacity-100 scale-100"
        }`}
      >
        {/* Spotlight Search Input */}
        <div
          data-tauri-drag-region
          className="flex items-center gap-3 px-4 py-3.5 border-b border-white/[0.09]"
        >
          <AppLogo size={26} />
          <Search className="w-4.5 h-4.5 text-[#8E96A4] shrink-0" />
          <input
            ref={inputRef}
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                dismissSmooth();
                return;
              }
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setSelectedIdx((i) => (results.length ? (i + 1) % results.length : 0));
                return;
              }
              if (e.key === "ArrowUp") {
                e.preventDefault();
                setSelectedIdx((i) =>
                  results.length ? (i - 1 + results.length) % results.length : 0
                );
                return;
              }
              if (e.key === "Enter") {
                e.preventDefault();
                const picked = results[selectedIdx];
                if (!picked) return;
                if (e.shiftKey) {
                  handleOpenDetails(picked.id);
                } else {
                  handlePrimaryAction(picked.id);
                }
                return;
              }
              if (!query && /^[1-6]$/.test(e.key) && !e.ctrlKey && !e.altKey && !e.metaKey) {
                const idx = parseInt(e.key, 10) - 1;
                if (results[idx]) {
                  e.preventDefault();
                  handlePrimaryAction(results[idx].id);
                }
              }
            }}
            placeholder="Quick Launch any game..."
            className="flex-1 bg-transparent text-[16px] text-white placeholder-[#94A0B4] outline-none font-medium"
          />
          <span className="inline-flex items-center gap-1.5 h-6 text-[11.5px] leading-none font-mono px-2 rounded-md bg-[#181C26] border border-white/[0.09] text-[#CBD5E1] shrink-0">
            <IconBolt className="w-3 h-3 text-[#FF5A36]" />
            <span>Launch</span>
          </span>
        </div>

        {/* Results List */}
        <div className="max-h-[346px] overflow-y-auto p-2 space-y-1 no-scrollbar">
          {activeSession && !query && <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/5 text-xs text-[#2dd4bf]">
            <span className="truncate">
              {activeSession.gameTitle} · {activeSession.isPausedIdle ? "Paused" : "Playing"} · {Math.floor(activeSession.elapsedSeconds / 60)} min active
            </span>
            {discordEnabled && <button className="shrink-0 text-white hover:text-[#ff896f]"
              disabled={refreshing} onClick={async () => {
                setRefreshing(true);
                setErrorMsg(null);
                try {
                  const status = await api.reconnectDiscordRpc();
                  if (status.state !== "connected") setErrorMsg(status.detail);
                } catch (e) { setErrorMsg(String(e)); }
                finally { setRefreshing(false); inputRef.current?.focus(); }
              }}>{refreshing ? "Reconnecting…" : "Refresh Discord"}</button>}
          </div>}
          {errorMsg && (
            <div className="mx-1.5 mb-1 px-3 py-2 rounded-xl bg-rose-500/15 border border-rose-400/35 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}

          {!query && results.length > 0 && (
            <div className="px-2.5 pt-1 pb-0.5 text-[11px] font-semibold uppercase tracking-wider text-[#9AA4B6] flex items-center justify-between">
              <span>Jump Back In</span>
              <span>
                {results.length === 1
                  ? "Press 1 to play"
                  : `Press 1–${results.length} to play`}
              </span>
            </div>
          )}

          {results.length === 0 ? (
            <div className="py-10 text-center text-sm text-[#9AA4B6]">
              {query.trim()
                ? <>No games match &ldquo;{query}&rdquo;</>
                : "No games indexed in Kova yet."}
            </div>
          ) : (
            results.map((game, idx) => {
              const isSelected = idx === selectedIdx;
              const isPlaying = activeSession?.gameId === game.id;
              const thumb = resolveMediaUrl(game.coverPath) ?? resolveMediaUrl(game.heroPath);
              const prov = getProviderMeta(game.sources[0]?.provider);

              return (
                <div
                  key={game.id}
                  onMouseEnter={() => setSelectedIdx(idx)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handlePrimaryAction(game.id)}
                  className={`relative flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl cursor-pointer transition-colors duration-150 ${
                    isSelected
                      ? "bg-[#181C26] border border-white/[0.12] before:content-[''] before:absolute before:left-0 before:top-2 before:bottom-2 before:w-[3px] before:rounded-r before:bg-[#FF5A36]"
                      : "border border-transparent hover:bg-white/[0.05]"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {!query && (
                      <kbd
                        className={`w-6 h-6 rounded-md inline-flex items-center justify-center text-[11.5px] leading-none font-mono font-semibold shrink-0 ${
                          isSelected
                            ? "bg-[#222736] text-white border border-white/[0.15]"
                            : "bg-white/[0.06] text-[#9AA4B6] border border-white/[0.09]"
                        }`}
                      >
                        {idx + 1}
                      </kbd>
                    )}
                    <div className="w-9 h-11 rounded-lg overflow-hidden shrink-0 bg-[#12151C] border-2 border-white/[0.1] flex items-center justify-center">
                      {thumb ? (
                        <img src={thumb} alt="" className="w-full h-full object-cover" />
                      ) : (
                        <IconGamepad className="w-4 h-4 text-[#7D879A]" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-[14.5px] font-semibold text-white truncate leading-snug">
                        {game.title}
                      </div>
                      <div className="text-[12.5px] text-[#9AA4B6] flex items-center gap-2 leading-none mt-1">
                        <span style={{ color: prov.color }}>{prov.label}</span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <IconClock className="w-3 h-3 text-[#2DD4BF] shrink-0" />
                          <span>{formatPlaytime(game.totalSeconds, true)}</span>
                        </span>
                        {game.hltbMainHours != null && game.hltbMainHours > 0 && (
                          <span className="inline-flex items-center gap-0.5 tabular-nums text-[#CBD5E1]">
                            <Hourglass className="w-3 h-3 text-[#FF8547] shrink-0" />
                            <span>~{game.hltbMainHours}h</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Direct Actions: Open Details + Instant Play */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleOpenDetails(game.id);
                      }}
                      className="inline-flex items-center justify-center gap-1.5 h-8 px-2.5 rounded-lg bg-[#1E2330] hover:bg-[#272D3D] border border-white/[0.1] text-[12.5px] leading-none font-medium text-[#E2E8F0] btn-tactile"
                      title="Open Details Page (Shift+Enter)"
                    >
                      <ExternalLink className="w-3 h-3 shrink-0" />
                      <span>Details</span>
                    </button>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={(e) => {
                        e.stopPropagation();
                        handlePrimaryAction(game.id);
                      }}
                      className={`inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-lg text-[12.5px] leading-none shrink-0 ${
                        isPlaying ? "bg-rose-500 hover:bg-rose-400 text-white font-semibold" : "btn-ember"
                      }`}
                    >
                      {isPlaying ? (
                        <>
                          <IconStop className="w-3 h-3 shrink-0" />
                          <span>Quit</span>
                        </>
                      ) : (
                        <>
                          <IconPlay className="w-3.5 h-3.5 shrink-0" />
                          <span>Play</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Glassy Footer */}
        <div className="px-4 py-2 border-t border-white/[0.1] bg-black/25 flex items-center justify-between text-[11.5px] text-[#9AA4B6]">
          <span>
            <kbd className="font-mono text-[#E2E8F0]">Enter</kbd> Play ·{" "}
            <kbd className="font-mono text-[#E2E8F0]">Shift+Enter</kbd> Details ·{" "}
            <kbd className="font-mono text-[#E2E8F0]">Esc</kbd> Close
          </span>
          <span className="font-mono text-[#CBD5E1]">{shortcutLabel}</span>
        </div>
      </div>
    </div>
  );
}
