import { memo, useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  formatPlaytime,
  formatRelativeTime,
  resolveMediaUrl,
} from "@/lib/api";
import { IconBolt, IconClock, IconPlay, IconStop } from "@/components/icons/FlatIcons";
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
}

/**
 * Clean, flat "Jump Back In" Spotlight + 2x2 Recent Dock.
 * Reserving Signal Ember strictly for the single primary Play Now CTA.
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

  const heroUrl = resolveMediaUrl(heroGame.heroPath) ?? resolveMediaUrl(heroGame.coverPath);
  const heroPlaying = activeGameId === heroGame.id;

  return (
    <section className="space-y-3">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-[#181C26] border border-white/[0.08] text-[#9AA4B6]">
            <IconBolt className="w-3.5 h-3.5" />
          </span>
          <h2 className="text-[16px] font-bold text-[#F4F5F7] tracking-tight leading-none">
            Jump Back In
          </h2>
          {altArmed && (
            <span className="inline-flex items-center gap-1.5 text-[12px] leading-none px-2 py-1 rounded-md bg-[#FF5A36]/15 border border-[#FF5A36]/40 text-[#FF7152] font-medium">
              Press 1–{games.length} to launch
            </span>
          )}
        </div>

        <div className="hidden md:flex items-center gap-3 text-[12.5px] text-[#9AA4B6] tabular-nums leading-none">
          <span>
            <strong className="text-[#F4F5F7] font-semibold">{installedCount}</strong> /{" "}
            {totalGamesCount} installed
          </span>
          <span className="w-1 h-1 rounded-full bg-white/[0.16]" />
          <span>
            <strong className="text-[#F4F5F7] font-semibold">
              {formatPlaytime(totalPlaytimeSeconds, true)}
            </strong>{" "}
            played
          </span>
        </div>
      </div>

      {/* Hero + 2x2 Recent Grid */}
      <div
        className={`grid grid-cols-1 ${
          dockGames.length > 0 ? "xl:grid-cols-12" : ""
        } gap-3`}
      >
        {/* Featured #1 Spotlight Hero */}
        <div
          onClick={() => onOpenDetail(heroGame.id)}
          onContextMenu={(e) => openGameContextMenu(e, heroGame.id)}
          style={{ ["--stagger-i" as string]: 0 }}
          className={`kova-stagger-item group relative flex flex-col justify-between ${
            dockGames.length > 0 ? "xl:col-span-7" : ""
          } h-full ${
            isMaximized ? "min-h-[300px] 2xl:min-h-[330px]" : "min-h-[225px]"
          } rounded-xl overflow-hidden cursor-pointer bg-[#12151C] border-2 transition-colors ${
            heroPlaying
              ? "border-[#2DD4BF]/55"
              : altArmed
                ? "border-[#FF5A36]/65"
                : "border-white/[0.1] hover:border-white/[0.22]"
          }`}
        >
          {heroUrl ? (
            <img
              src={heroUrl}
              alt={heroGame.title}
              decoding="async"
              draggable={false}
              className="absolute inset-0 w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500 ease-out"
            />
          ) : (
            <div className="absolute inset-0 bg-[#12151C]" />
          )}

          <div className="absolute inset-0 bg-gradient-to-t from-[#08090C]/95 via-[#08090C]/45 to-black/15" />
          <div className="absolute inset-0 bg-gradient-to-r from-[#08090C]/85 via-[#08090C]/25 to-transparent" />

          {/* Top Bar: Minimal shortcut number on left, quiet status on right */}
          <div className="relative z-10 p-3.5 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onLaunch(heroGame.id);
              }}
              title="Direct Launch (Alt+1)"
              className={`kova-keycap inline-flex items-center justify-center h-6 min-w-6 px-1.5 rounded-md border text-[11px] leading-none font-mono font-semibold ${
                altArmed
                  ? "kova-keycap-armed"
                  : "bg-[#08090C]/70 border-white/[0.12] text-[#B4BDCC] hover:text-white hover:border-white/[0.25]"
              }`}
            >
              {altArmed ? "Alt+1" : "1"}
            </button>

            {heroPlaying ? (
              <span className="inline-flex items-center gap-1.5 h-6 px-2.5 rounded-md bg-[#0C0E13]/85 border border-[#2DD4BF]/40 text-[#2DD4BF] text-[12px] leading-none font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-[#2DD4BF]" />
                <span>Playing Now</span>
              </span>
            ) : (
              <span className="inline-flex items-center h-6 px-2.5 rounded-md bg-[#08090C]/75 border border-white/[0.1] text-[12px] leading-none text-[#CBD5E1]">
                Played {formatRelativeTime(heroGame.lastPlayedAt)}
              </span>
            )}
          </div>

          {/* Bottom Content: Clean title + single flat Signal Ember Play Now CTA */}
          <div className="relative z-10 mt-auto px-5 pb-4 pt-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="min-w-0 space-y-1">
              <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#FF7152] leading-none">
                {heroPlaying ? "Active Session" : "Last Played"}
              </div>
              <h3
                className={`${
                  isMaximized ? "text-2xl 2xl:text-[30px]" : "text-2xl"
                } font-bold text-white tracking-tight leading-tight truncate`}
              >
                {heroGame.title}
              </h3>
              <div className="flex items-center gap-1.5 text-[13px] text-[#C4CCD9] tabular-nums leading-none pt-0.5">
                <IconClock className="w-3.5 h-3.5 text-[#8E96A4] shrink-0" />
                <span>{formatPlaytime(heroGame.totalSeconds, false)}</span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onLaunch(heroGame.id);
                }}
                className={`inline-flex items-center justify-center gap-2 leading-none ${
                  isMaximized ? "h-10 px-4.5 text-[14px]" : "h-9 px-4 text-[13.5px]"
                } rounded-lg font-bold ${
                  heroPlaying
                    ? "bg-rose-500 hover:bg-rose-400 text-white btn-tactile"
                    : "btn-ember"
                }`}
              >
                {heroPlaying ? (
                  <>
                    <IconStop className="w-3.5 h-3.5 shrink-0" />
                    <span>Quit</span>
                  </>
                ) : (
                  <>
                    <IconPlay className="w-3.5 h-3.5 shrink-0" />
                    <span>Play Now</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenDetail(heroGame.id);
                }}
                className={`inline-flex items-center justify-center leading-none ${
                  isMaximized ? "h-10 px-4 text-[13.5px]" : "h-9 px-3.5 text-[13px]"
                } rounded-lg bg-[#181C26]/90 hover:bg-[#222736] border border-white/[0.12] font-medium text-[#E2E8F0] btn-tactile`}
              >
                Details
              </button>
            </div>
          </div>
        </div>

        {/* Right 2x2 Recent Dock: Slots #2 – #5 */}
        {dockGames.length > 0 && (
          <div className="xl:col-span-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {dockGames.map((game, i) => {
              const slotNum = i + 2;
              const imgUrl = resolveMediaUrl(game.heroPath) ?? resolveMediaUrl(game.coverPath);
              const isPlaying = activeGameId === game.id;

              return (
                <div
                  key={game.id}
                  onClick={() => onOpenDetail(game.id)}
                  onContextMenu={(e) => openGameContextMenu(e, game.id)}
                  style={{ ["--stagger-i" as string]: i + 1 }}
                  className={`kova-stagger-item kova-card-lift group relative ${
                    isMaximized ? "h-[144px] 2xl:h-[159px]" : "h-[106px]"
                  } rounded-xl overflow-hidden cursor-pointer bg-[#12151C] border-2 transition-colors ${
                    isPlaying
                      ? "border-[#2DD4BF]/55"
                      : altArmed
                        ? "border-[#FF5A36]/60"
                        : "border-white/[0.1] hover:border-white/[0.22]"
                  }`}
                >
                  {imgUrl ? (
                    <img
                      src={imgUrl}
                      alt={game.title}
                      loading="lazy"
                      decoding="async"
                      draggable={false}
                      className="absolute inset-0 w-full h-full object-cover group-hover:scale-[1.035] transition-transform duration-500 ease-out"
                    />
                  ) : (
                    <div className="absolute inset-0 bg-[#12151C]" />
                  )}

                  <div className="absolute inset-0 bg-gradient-to-t from-[#08090C]/95 via-[#08090C]/45 to-black/15" />

                  {/* Top Row */}
                  <div className="relative z-10 p-2.5 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onLaunch(game.id);
                      }}
                      title={`Direct Launch (Alt+${slotNum})`}
                      className={`kova-keycap inline-flex items-center justify-center h-5.5 min-w-5.5 px-1.5 rounded border text-[10.5px] leading-none font-mono font-semibold ${
                        altArmed
                          ? "kova-keycap-armed"
                          : "bg-[#08090C]/70 border-white/[0.12] text-[#B4BDCC] hover:text-white hover:border-white/[0.25]"
                      }`}
                    >
                      {altArmed ? `Alt+${slotNum}` : slotNum}
                    </button>

                    <span className="inline-flex items-center h-5.5 px-2 rounded bg-[#08090C]/75 text-[11px] leading-none text-[#CBD5E1] tabular-nums">
                      {isPlaying ? (
                        <span className="text-[#2DD4BF] font-semibold">Playing</span>
                      ) : (
                        formatRelativeTime(game.lastPlayedAt)
                      )}
                    </span>
                  </div>

                  {/* Bottom Row */}
                  <div className="absolute inset-x-0 bottom-0 z-10 px-3 pb-2.5 flex items-end justify-between gap-2">
                    <div className="min-w-0">
                      <div
                        className={`${
                          isMaximized ? "text-[14.5px]" : "text-[13.5px]"
                        } font-semibold text-white truncate leading-snug`}
                      >
                        {game.title}
                      </div>
                      <div className="flex items-center gap-1 text-[11.5px] text-[#A8B2C4] tabular-nums leading-none mt-1">
                        <IconClock className="w-3 h-3 shrink-0 text-[#8E96A4]" />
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
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-all duration-150 ${
                        isPlaying
                          ? "opacity-100 bg-rose-500 text-white btn-tactile"
                          : "opacity-0 group-hover:opacity-100 pointer-events-none group-hover:pointer-events-auto btn-ember"
                      }`}
                    >
                      {isPlaying ? (
                        <IconStop className="w-3 h-3" />
                      ) : (
                        <IconPlay className="w-3.5 h-3.5 ml-0.5" />
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
});
