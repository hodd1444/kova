import { useEffect, useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  BarChart3,
  Dices,
  EyeOff,
  Gamepad2,
  HardDrive,
  Play,
  RefreshCw,
  Search,
  Settings,
} from "lucide-react";
import { api, formatPlaytime, getGameAccent, getProviderMeta, resolveMediaUrl } from "@/lib/api";
import { useGameStore } from "@/store/useGameStore";
import type { Game } from "@/types";

interface ActionItem {
  id: string;
  label: string;
  subtitle: string;
  icon: typeof RefreshCw;
  run: () => void;
}

type PaletteRow =
  | { kind: "game"; game: Game }
  | { kind: "action"; action: ActionItem };

export function CommandPalette() {
  const {
    games,
    commandPaletteOpen,
    setCommandPaletteOpen,
    openGameDetail,
    launchGame,
    scanLaunchers,
    setAddManualModalOpen,
    setSection,
    showToast,
  } = useGameStore(
    useShallow((s) => ({
      games: s.games,
      commandPaletteOpen: s.commandPaletteOpen,
      setCommandPaletteOpen: s.setCommandPaletteOpen,
      openGameDetail: s.openGameDetail,
      launchGame: s.launchGame,
      scanLaunchers: s.scanLaunchers,
      setAddManualModalOpen: s.setAddManualModalOpen,
      setSection: s.setSection,
      showToast: s.showToast,
    }))
  );

  const [query, setQuery] = useState("");
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const selectedRowRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (commandPaletteOpen) {
      setQuery("");
      setSelectedIdx(0);
      const t = setTimeout(() => inputRef.current?.focus(), 10);
      return () => clearTimeout(t);
    }
  }, [commandPaletteOpen]);

  useEffect(() => {
    selectedRowRef.current?.scrollIntoView({ block: "nearest" });
  }, [selectedIdx]);

  const actions: ActionItem[] = useMemo(
    () => [
      {
        id: "scan",
        label: "Scan Installed Launchers",
        subtitle: "Steam, Epic, Xbox, Battle.net, Ubisoft, EA, Riot",
        icon: RefreshCw,
        run: () => {
          setCommandPaletteOpen(false);
          void scanLaunchers();
        },
      },
      {
        id: "random-backlog",
        label: "Pick Random Backlog Game",
        subtitle: "Let Kova choose what to play next",
        icon: Dices,
        run: () => {
          setCommandPaletteOpen(false);
          const onlyGames = games.filter((g) => g.category === "game");
          const pool = onlyGames.filter((g) => g.status === "backlog" && g.isInstalled);
          const candidates = pool.length > 0 ? pool : onlyGames;
          if (candidates.length === 0) {
            showToast("No games in library yet", "info");
            return;
          }
          const pick = candidates[Math.floor(Math.random() * candidates.length)];
          openGameDetail(pick.id);
          showToast(`Tonight's pick: ${pick.title}`, "success");
        },
      },
      {
        id: "add-manual",
        label: "Add Custom / Standalone Game",
        subtitle: "Link any .exe with custom launch arguments",
        icon: Gamepad2,
        run: () => {
          setCommandPaletteOpen(false);
          setAddManualModalOpen(true);
        },
      },
      {
        id: "storage",
        label: "Audit Disk Storage",
        subtitle: "Find largest & dormant installed games",
        icon: HardDrive,
        run: () => {
          setCommandPaletteOpen(false);
          setSection("toolbox");
        },
      },
      {
        id: "analytics",
        label: "Open Playtime Analytics",
        subtitle: "Charts, daily activity heatmap & session log",
        icon: BarChart3,
        run: () => {
          setCommandPaletteOpen(false);
          setSection("analytics");
        },
      },
      {
        id: "tray",
        label: "Hide to System Tray",
        subtitle: "Keep tracking games silently in background",
        icon: EyeOff,
        run: () => {
          setCommandPaletteOpen(false);
          void api.hideToTray();
        },
      },
      {
        id: "settings",
        label: "Open Settings",
        subtitle: "Tray behavior, SteamGridDB key & launchers",
        icon: Settings,
        run: () => {
          setCommandPaletteOpen(false);
          setSection("settings");
        },
      },
    ],
    [games, openGameDetail, scanLaunchers, setAddManualModalOpen, setCommandPaletteOpen, setSection, showToast]
  );

  const rows: PaletteRow[] = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matchedGames = games
      .filter((g) => {
        if (!q) return true;
        return (
          g.title.toLowerCase().includes(q) ||
          g.genres.some((gn) => gn.toLowerCase().includes(q)) ||
          g.sources.some((s) => s.provider.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => (b.lastPlayedAt ?? 0) - (a.lastPlayedAt ?? 0) || b.totalSeconds - a.totalSeconds)
      .slice(0, q ? 8 : 5)
      .map((game): PaletteRow => ({ kind: "game", game }));

    const matchedActions = actions
      .filter((a) => !q || a.label.toLowerCase().includes(q) || a.subtitle.toLowerCase().includes(q))
      .slice(0, q ? 5 : 4)
      .map((action): PaletteRow => ({ kind: "action", action }));

    return [...matchedGames, ...matchedActions];
  }, [actions, games, query]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query]);

  if (!commandPaletteOpen) return null;

  const executeRow = (row: PaletteRow | undefined, instantPlay: boolean) => {
    if (!row) return;
    if (row.kind === "game") {
      setCommandPaletteOpen(false);
      if (instantPlay) {
        void launchGame(row.game.id);
      } else {
        openGameDetail(row.game.id);
      }
    } else {
      row.action.run();
    }
  };

  const gameCount = rows.filter((r) => r.kind === "game").length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] bg-black/65 kova-backdrop-enter"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setCommandPaletteOpen(false);
      }}
    >
      <div className="w-[620px] max-w-[92vw] rounded-2xl glass-modal overflow-hidden kova-modal-enter">
        {/* Search Input */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-white/[0.08]">
          <Search className="w-4 h-4 text-[#FF5A36] shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setSelectedIdx((i) => (rows.length ? (i + 1) % rows.length : 0));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setSelectedIdx((i) => (rows.length ? (i - 1 + rows.length) % rows.length : 0));
              } else if (e.key === "Enter") {
                e.preventDefault();
                executeRow(rows[selectedIdx], e.shiftKey);
              } else if (e.key === "Escape") {
                e.preventDefault();
                setCommandPaletteOpen(false);
              }
            }}
            placeholder="Search games, launchers, and actions..."
            className="flex-1 bg-transparent text-[15px] text-white placeholder-[#687387] outline-none"
          />
          <kbd className="text-[10px] px-1.5 py-0.5 rounded bg-white/[0.06] text-[#8B95A7] border border-white/[0.08]">
            Esc
          </kbd>
        </div>

        {/* Results */}
        <div className="max-h-[430px] overflow-y-auto p-2 space-y-1">
          {rows.length === 0 ? (
            <div className="py-10 text-center text-sm text-[#7D879A]">
              No matching games or actions for &ldquo;{query}&rdquo;
            </div>
          ) : (
            rows.map((row, idx) => {
              const isSelected = idx === selectedIdx;
              const showActionsHeader = row.kind === "action" && idx === gameCount;

              return (
                <div key={row.kind === "game" ? row.game.id : row.action.id}>
                  {showActionsHeader && (
                    <div className="px-2.5 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[#647087]">
                      Quick Actions
                    </div>
                  )}
                  {row.kind === "game" ? (
                    <div
                      ref={isSelected ? selectedRowRef : undefined}
                      role="option"
                      aria-selected={isSelected}
                      tabIndex={-1}
                      onMouseEnter={() => setSelectedIdx(idx)}
                      onClick={(e) => executeRow(row, e.shiftKey)}
                      className={`w-full flex items-center justify-between px-2.5 py-2 rounded-xl transition-colors text-left cursor-pointer ${
                        isSelected
                          ? "bg-[#FF5A36]/15 border border-[#FF5A36]/35"
                          : "border border-transparent hover:bg-white/[0.04]"
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className="w-8 h-10 rounded-md overflow-hidden shrink-0 flex items-center justify-center border border-white/[0.08]"
                          style={{
                            backgroundColor: `${getGameAccent(row.game)}22`,
                          }}
                        >
                          {resolveMediaUrl(row.game.coverPath) ? (
                            <img
                              src={resolveMediaUrl(row.game.coverPath)!}
                              alt=""
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Gamepad2
                              className="w-4 h-4"
                              style={{ color: getGameAccent(row.game) }}
                            />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-[13.5px] font-medium text-[#F3F5F9] truncate">
                            {row.game.title}
                          </div>
                          <div className="text-[11px] text-[#8B95A7] flex items-center gap-1.5">
                            <span>{getProviderMeta(row.game.sources[0]?.provider).label}</span>
                            <span>·</span>
                            <span className="tabular-nums">
                              {formatPlaytime(row.game.totalSeconds, false)}
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {isSelected ? (
                          <span className="text-[11px] text-[#FF8566]">
                            Enter Open · Shift+Enter Play
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setCommandPaletteOpen(false);
                              void launchGame(row.game.id);
                            }}
                            className="p-1.5 rounded-lg bg-white/[0.06] hover:bg-[#FF5A36] hover:text-[#08090C] text-white transition-colors"
                            title="Launch"
                          >
                            <Play className="w-3 h-3 fill-current" />
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div
                      ref={isSelected ? selectedRowRef : undefined}
                      role="option"
                      aria-selected={isSelected}
                      tabIndex={-1}
                      onMouseEnter={() => setSelectedIdx(idx)}
                      onClick={() => executeRow(row, false)}
                      className={`w-full flex items-center justify-between px-2.5 py-2 rounded-xl transition-colors text-left cursor-pointer ${
                        isSelected
                          ? "bg-[#FF5A36]/15 border border-[#FF5A36]/35"
                          : "border border-transparent hover:bg-white/[0.04]"
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-[#FF7152] shrink-0">
                          <row.action.icon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-[13px] font-medium text-[#F3F5F9]">
                            {row.action.label}
                          </div>
                          <div className="text-[11px] text-[#7D879A] truncate">
                            {row.action.subtitle}
                          </div>
                        </div>
                      </div>
                      <span className="text-[11px] text-[#647087] shrink-0">Enter</span>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Palette Footer */}
        <div className="px-4 py-2 border-t border-white/[0.07] bg-black/25 flex items-center justify-between text-[11px] text-[#6E788C]">
          <span>{games.length} games indexed</span>
          <span>Shift+Enter to launch instantly</span>
        </div>
      </div>
    </div>
  );
}
