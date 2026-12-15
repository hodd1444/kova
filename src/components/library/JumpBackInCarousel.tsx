import { memo, useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Clock, Hourglass, Keyboard, Play, Square, Zap } from "lucide-react";
import {
  formatPlaytime,
  formatRelativeTime,
  getGameAccent,
  getProviderMeta,
  resolveMediaUrl,
} from "@/lib/api";
import { LauncherLogo } from "@/components/icons/BrandIcons";
import { openGameContextMenu } from "@/components/context/ContextMenu";
import type { Game } from "@/types";

interface Props {
  games: Game[];
  activeGameId: string | null;
  altArmed: boolean;
  totalGamesCount: number;
  installedCount: number;
  totalPlaytimeSeconds: number;
  onOpenDetail: (gameId: string) => void;
  onLaunch: (gameId: string) => void;
  onHoverAccent?: (color: string | null) => void;
}

/**
 * Adaptive "Jump Back In" Spotlight + Instant Keyboard Quick-Launch Dock.
 * - Expands dramatically when Kova is maximized so your hero artwork & top 5 games feel cinematic.
 * - Emits hovered game accent colors for the subtle ambient Home backdrop glow.
 */
export const JumpBackInCarousel = memo(function JumpBackInCarousel({
  games,
  activeGameId,
  altArmed,
  totalGamesCount,
  installedCount,
  totalPlaytimeSeconds,
  onOpenDetail,
  onLaunch,
  onHoverAccent,
}: Props) {
  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(() => {
    const win = getCurrentWindow();
    const check = () => {
      void win
        .isMaximized()
        .then((m) => setIsMaximized(m || window.innerWidth >= 1650))
        .catch(() => setIsMaximized(window.innerWidth >= 1650));
    };
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, []);

  if (games.length === 0) return null;

  const heroGame = games[0];
  const dockGames = games.slice(1, 5);
  const overflowGames = games.slice(5, 9);

  const heroUrl = resolveMediaUrl(heroGame.heroPath) ?? resolveMediaUrl(heroGame.coverPath);
  const heroProvider = heroGame.sources[0]?.provider ?? "manual";
  const heroPlaying = activeGameId === heroGame.id;

  return (
    <section
      className="space-y-3"
      onMouseLeave={() => onHoverAccent?.(null)}
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg pill-ember-active">
            <Zap className="w-3.5 h-3.5" />
          </span>
          <h2 className="text-[16px] font-bold text-[#F4F5F7] tracking-tight">
            Jump Back In
          </h2>
          <span
            className={`kova-keycap hidden sm:inline-flex items-center gap-1.5 text-[12px] px-2.5 py-0.5 rounded-md border ${
              altArmed
                ? "pill-ember-active border-[#FF9C6E]"
                : "bg-white/[0.04] border-white/[0.08] text-[#9AA4B6]"
            }`}
          >
            <Keyboard className="w-3.5 h-3.5" />
            {altArmed ? (
              <span className="font-bold">Press 1–{games.length} to launch now</span>
            ) : (
              <span>
                <kbd className="font-mono text-[#E2E8F0]">Alt+1–{games.length}</kbd> or{" "}
                <kbd className="font-mono text-[#E2E8F0]">P</kbd> to launch
              </span>
            )}
          </span>
        </div>

        <div className="hidden md:flex items-center gap-3 text-[12.5px] text-[#9AA4B6] tabular-nums">
          <span>
            <strong className="text-[#F4F5F7] font-semibold">{installedCount}</strong> /{" "}
            {totalGamesCount} installed
          </span>
          <span className="w-1 h-1 rounded-full bg-white/[0.18]" />
          <span>
            <strong className="text-[#F4F5F7] font-semibold">
              {formatPlaytime(totalPlaytimeSeconds, true)}
            </strong>{" "}
            played
          </span>
        </div>
      </div>

      {/* Adaptive Bento: Scales up generously when Maximized */}
      <div
        className={`grid grid-cols-1 ${
          dockGames.length > 0 ? "xl:grid-cols-12" : ""
        } gap-3`}
      >
        {/* Featured #1 Spotlight Hero */}
        <div
          onMouseEnter={() => onHoverAccent?.(getGameAccent(heroGame))}
          onClick={() => onOpenDetail(heroGame.id)}
          onContextMenu={(e) => openGameContextMenu(e, heroGame.id)}
          style={{ ["--stagger-i" as string]: 0 }}
          className={`kova-stagger-item kova-hero-sheen group relative flex flex-col justify-between ${
            dockGames.length > 0 ? "xl:col-span-7" : ""
          } h-full ${
            isMaximized ? "min-h-[330px] 2xl:min-h-[370px]" : "min-h-[230px]"
          } rounded-2xl overflow-hidden cursor-pointer bg-[#12151C] border transition-colors ${
            heroPlaying
              ? "border-[#2DD4BF]/60"
              : altArmed
                ? "border-[#FF5A36]/65"
                : "border-white/[0.09] hover:border-[#FF5A36]/55"
          }`}
        >
          {heroUrl ? (
            <img
              src={heroUrl}
              alt={heroGame.title}
              decoding="async"
              draggable={false}
              className="absolute inset-0 w-full h-full object-cover group-hover:scale-[1.035] transition-transform duration-500 ease-out"
            />
          ) : (
            <div
              className="absolute inset-0"
              style={{
                background:
                  "radial-gradient(circle at 20% 20%, rgba(255,90,54,0.32), #12151C 68%)",
              }}
            />
          )}

          <div className="absolute inset-0 bg-gradient-to-t from-[#08090C] via-[#08090C]/50 to-black/15" />
          <div className="absolute inset-0 bg-gradient-to-r from-[#08090C]/88 via-[#08090C]/28 to-transparent" />

          {/* Top Bar */}
          <div className="relative z-10 p-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onLaunch(heroGame.id);
                }}
                title="Direct Launch (Alt+1)"
                className={`kova-keycap inline-flex items-center px-2.5 py-0.5 rounded-md border text-[11.5px] font-mono font-bold ${
                  altArmed
                    ? "kova-keycap-armed"
                    : "bg-black/75 border-white/[0.16] text-[#F4F5F7] hover:border-[#FF5A36]/60"
                }`}
              >
                Alt+1
              </button>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-black/70 border border-white/[0.1] text-[12px] text-[#E2E8F0]">
                <LauncherLogo provider={heroProvider} className="w-3.5 h-3.5 shrink-0" />
                {getProviderMeta(heroProvider).label}
              </span>
            </div>

            {heroPlaying ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#2DD4BF]/18 border border-[#2DD4BF]/45 text-[#5EEAD4] text-[12px] font-semibold">
                <span className="w-2 h-2 rounded-full bg-[#2DD4BF] animate-pulse" />
                Playing Now
              </span>
            ) : (
              <span className="px-2.5 py-1 rounded-md bg-black/70 border border-white/[0.1] text-[12px] text-[#E2E8F0]">
                Played {formatRelativeTime(heroGame.lastPlayedAt)}
              </span>
            )}
          </div>

          {/* Bottom Content: Flush bottom with bold typography & full-gradient Play CTA */}
          <div className="relative z-10 mt-auto px-5 pb-5 pt-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="min-w-0 space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#FF8547]">
                {heroPlaying ? "Active Session" : "Last Played"}
              </div>
              <h3
                className={`${
                  isMaximized ? "text-3xl 2xl:text-[36px]" : "text-2xl"
                } font-extrabold text-white tracking-tight leading-tight truncate`}
              >
                {heroGame.title}
              </h3>
              <div className="flex flex-wrap items-center gap-2 text-[13px] text-[#B4BDCC]">
                <span className="inline-flex items-center gap-1.5 tabular-nums font-semibold text-white">
                  <Clock className="w-3.5 h-3.5 text-[#2DD4BF]" />
                  {formatPlaytime(heroGame.totalSeconds, false)}
                </span>
                {heroGame.hltbMainHours && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-black/60 border border-white/[0.1] text-[11.5px] text-[#E2E8F0] tabular-nums">
                    <Hourglass className="w-3 h-3 text-[#FF8547]" />
                    ~{heroGame.hltbMainHours}h story
                  </span>
                )}
                {heroGame.genres.slice(0, 2).map((genre) => (
                  <span
                    key={genre}
                    className="px-2 py-0.5 rounded bg-white/[0.08] border border-white/[0.08] text-[11.5px] text-[#E2E8F0]"
                  >
                    {genre}
                  </span>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onLaunch(heroGame.id);
                }}
                className={`inline-flex items-center gap-2 ${
                  isMaximized ? "px-5 py-2.5 text-[14px]" : "px-4 py-2 text-[13px]"
                } rounded-xl font-bold ${
                  heroPlaying
                    ? "bg-rose-500 hover:bg-rose-400 text-white btn-tactile shadow-lg"
                    : "btn-ember"
                }`}
              >
                {heroPlaying ? (
                  <>
                    <Square className="w-4 h-4 fill-current" />
                    Quit
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4 fill-current" />
                    Play Now
                    <kbd className="ml-0.5 px-1.5 py-0.5 rounded bg-black/20 text-[10.5px] font-mono">
                      P
                    </kbd>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenDetail(heroGame.id);
                }}
                className={`${
                  isMaximized ? "px-4 py-2.5 text-[13.5px]" : "px-3.5 py-2 text-[13px]"
                } rounded-xl bg-white/[0.09] hover:bg-white/[0.16] border border-white/[0.12] font-medium text-white btn-tactile`}
              >
                Details
              </button>
            </div>
          </div>
        </div>

        {/* Right Quick-Launch Dock: Slots #2 – #5 (Grows significantly when Maximized!) */}
        {dockGames.length > 0 && (
          <div className="xl:col-span-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {dockGames.map((game, i) => {
              const slotNum = i + 2;
              const imgUrl = resolveMediaUrl(game.heroPath) ?? resolveMediaUrl(game.coverPath);
              const isPlaying = activeGameId === game.id;
              const prov = game.sources[0]?.provider ?? "manual";

              return (
                <div
                  key={game.id}
                  onMouseEnter={() => onHoverAccent?.(getGameAccent(game))}
                  onClick={() => onOpenDetail(game.id)}
                  onContextMenu={(e) => openGameContextMenu(e, game.id)}
                  style={{ ["--stagger-i" as string]: i + 1 }}
                  className={`kova-stagger-item kova-card-lift group relative ${
                    isMaximized ? "h-[160px] 2xl:h-[180px]" : "h-[110px]"
                  } rounded-xl overflow-hidden cursor-pointer bg-[#12151C] border transition-colors ${
                    isPlaying
                      ? "border-[#2DD4BF]/55"
                      : altArmed
                        ? "border-[#FF5A36]/55"
                        : "border-white/[0.08] hover:border-[#FF5A36]/55"
                  }`}
                >
                  {imgUrl ? (
                    <img
                      src={imgUrl}
                      alt={game.title}
                      loading="lazy"
                      decoding="async"
                      draggable={false}
                      className="absolute inset-0 w-full h-full object-cover group-hover:scale-[1.045] transition-transform duration-500 ease-out"
                    />
                  ) : (
                    <div
                      className="absolute inset-0"
                      style={{
                        background:
                          "radial-gradient(circle at 20% 25%, rgba(255,90,54,0.22), #12151C 72%)",
                      }}
                    />
                  )}

                  <div className="absolute inset-0 bg-gradient-to-t from-[#08090C]/95 via-[#08090C]/50 to-black/15" />

                  {/* Top Row */}
                  <div className="relative z-10 p-2.5 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onLaunch(game.id);
                      }}
                      title={`Direct Launch (Alt+${slotNum})`}
                      className={`kova-keycap px-2 py-0.5 rounded border text-[10.5px] font-mono font-bold ${
                        altArmed
                          ? "kova-keycap-armed"
                          : "bg-black/75 border-white/[0.15] text-[#F4F5F7] hover:border-[#FF5A36]/60"
                      }`}
                    >
                      Alt+{slotNum}
                    </button>

                    <span className="text-[11px] px-2 py-0.5 rounded bg-black/70 text-[#E2E8F0] tabular-nums">
                      {isPlaying ? (
                        <span className="text-[#2DD4BF] font-semibold">Playing</span>
                      ) : (
                        formatRelativeTime(game.lastPlayedAt)
                      )}
                    </span>
                  </div>

                  {/* Bottom Row: Flush title + hover-only full-gradient Play button */}
                  <div className="absolute inset-x-0 bottom-0 z-10 px-3 pb-2.5 flex items-end justify-between gap-2">
                    <div className="min-w-0">
                      <div
                        className={`${
                          isMaximized ? "text-[15px]" : "text-[13.5px]"
                        } font-bold text-white truncate`}
                      >
                        {game.title}
                      </div>
                      <div className="flex items-center gap-1.5 text-[11.5px] text-[#B4BDCC] tabular-nums mt-0.5">
                        <LauncherLogo provider={prov} className="w-3.5 h-3.5 shrink-0" />
                        <span>{formatPlaytime(game.totalSeconds, true)}</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onLaunch(game.id);
                      }}
                      title={isPlaying ? "Quit Game" : `Launch (Alt+${slotNum})`}
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-all duration-200 ${
                        isPlaying
                          ? "opacity-100 bg-rose-500 text-white btn-tactile"
                          : "opacity-0 translate-y-1 scale-95 group-hover:opacity-100 group-hover:translate-y-0 group-hover:scale-100 hover:!scale-105 pointer-events-none group-hover:pointer-events-auto btn-ember"
                      }`}
                    >
                      {isPlaying ? (
                        <Square className="w-3.5 h-3.5 fill-current" />
                      ) : (
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Slim Compact Quick-Launch Strip for Slots #6 – #9 */}
      {overflowGames.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {overflowGames.map((game, i) => {
            const slotNum = i + 6;
            const thumb = resolveMediaUrl(game.coverPath) ?? resolveMediaUrl(game.heroPath);
            const isPlaying = activeGameId === game.id;

            return (
              <div
                key={game.id}
                onMouseEnter={() => onHoverAccent?.(getGameAccent(game))}
                onClick={() => onOpenDetail(game.id)}
                onContextMenu={(e) => openGameContextMenu(e, game.id)}
                className={`group flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl bg-[#12151C] border transition-colors cursor-pointer ${
                  isPlaying
                    ? "border-[#2DD4BF]/50"
                    : altArmed
                      ? "border-[#FF5A36]/55"
                      : "border-white/[0.07] hover:border-[#FF5A36]/50 hover:bg-[#161A23]"
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-10 rounded-md overflow-hidden shrink-0 bg-[#181C26] border border-white/[0.08]">
                    {thumb && (
                      <img
                        src={thumb}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover"
                      />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold text-[#F4F5F7] truncate">
                      {game.title}
                    </div>
                    <div className="text-[11px] text-[#8E96A4] tabular-nums">
                      {formatPlaytime(game.totalSeconds, true)}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onLaunch(game.id);
                  }}
                  title={`Direct Launch (Alt+${slotNum})`}
                  className={`kova-keycap inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-mono font-bold shrink-0 ${
                    altArmed
                      ? "kova-keycap-armed"
                      : "bg-white/[0.06] border-white/[0.1] text-[#CBD5E1] group-hover:border-transparent group-hover:bg-[#FF5A36] group-hover:text-[#08090C]"
                  }`}
                >
                  <Play className="w-3 h-3 fill-current" />
                  {slotNum}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
});
