import { CouchMode } from "./CouchMode";
import { Collections } from "./Collections";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  Check,
  ChevronDown,
  Hourglass,
  Plus,
  RefreshCw,
  X,
} from "lucide-react";
import {
  IconCheckSquare,
  IconClock,
  IconGamepad,
  IconHeart,
  IconPlay,
  IconStop,
} from "@/components/icons/FlatIcons";
import {
  formatBytes,
  formatPlaytime,
  formatRelativeTime,
  getProviderMeta,
  getStatusMeta,
  resolveMediaUrl,
} from "@/lib/api";
import {
  selectFilteredGames,
  selectRecentlyPlayedGames,
  useGameStore,
} from "@/store/useGameStore";
import { openGameContextMenu } from "@/components/context/ContextMenu";
import { JumpBackInCarousel } from "@/components/library/JumpBackInCarousel";
import type { Game, GridDensity, SortOption } from "@/types";

const GRID_DENSITY_CLASSES: Record<GridDensity, string> = {
  compact:
    "grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 2xl:grid-cols-9 gap-2.5",
  comfortable:
    "grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7 gap-3",
  large:
    "grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-5 gap-4",
};

export function LibraryView() {
  const {
    games,
    activeSection,
    activeGameId,
    focusedIndex,
    focusViaKeyboard,
    altQuickLaunchArmed,
    viewMode,
    gridDensity,
    sortBy,
    sourceFilter,
    statusFilter,
    tagFilter,
    onlyFavorites,
    onlyInstalled,
    onlyNeverPlayed,
    onlyRecentlyAdded,
    searchQuery,
    isLoading,
    isScanning,
    openGameDetail,
    launchGame,
    setFocusedIndex,
    setSortBy,
    setGridDensity,
    setOnlyInstalled,
    setOnlyFavorites,
    setOnlyNeverPlayed,
    setOnlyRecentlyAdded,
    setStatusFilter,
    clearAllFilters,
    scanLaunchers,
    setAddManualModalOpen,
    updateGame,
    tags,
    selectionMode,
    selectedIds,
    setSelectionMode,
    toggleSelectGame,
    selectManyGames,
  } = useGameStore(
    useShallow((s) => ({
      games: s.games,
      activeSection: s.activeSection,
      activeGameId: s.activeSession?.gameId ?? null,
      focusedIndex: s.focusedIndex,
      focusViaKeyboard: s.focusViaKeyboard,
      altQuickLaunchArmed: s.altQuickLaunchArmed,
      viewMode: s.viewMode,
      gridDensity: s.gridDensity,
      sortBy: s.sortBy,
      sourceFilter: s.sourceFilter,
      statusFilter: s.statusFilter,
      tagFilter: s.tagFilter,
      onlyFavorites: s.onlyFavorites,
      onlyInstalled: s.onlyInstalled,
      onlyNeverPlayed: s.onlyNeverPlayed,
      onlyRecentlyAdded: s.onlyRecentlyAdded,
      searchQuery: s.searchQuery,
      isLoading: s.isLoading,
      isScanning: s.isScanning,
      openGameDetail: s.openGameDetail,
      launchGame: s.launchGame,
      setFocusedIndex: s.setFocusedIndex,
      setSortBy: s.setSortBy,
      setGridDensity: s.setGridDensity,
      setOnlyInstalled: s.setOnlyInstalled,
      setOnlyFavorites: s.setOnlyFavorites,
      setOnlyNeverPlayed: s.setOnlyNeverPlayed,
      setOnlyRecentlyAdded: s.setOnlyRecentlyAdded,
      setStatusFilter: s.setStatusFilter,
      clearAllFilters: s.clearAllFilters,
      scanLaunchers: s.scanLaunchers,
      setAddManualModalOpen: s.setAddManualModalOpen,
      updateGame: s.updateGame,
      tags: s.tags,
      selectionMode: s.selectionMode,
      selectedIds: s.selectedIds,
      setSelectionMode: s.setSelectionMode,
      toggleSelectGame: s.toggleSelectGame,
      selectManyGames: s.selectManyGames,
    }))
  );

  const [couch, setCouch] = useState(false);
  const rule = useGameStore(s => s.rule);
  const filtered = useMemo(
    () => selectFilteredGames(useGameStore.getState()),
    [
      games,
      activeSection,
      sourceFilter,
      statusFilter,
      tagFilter,
      onlyFavorites,
      onlyInstalled,
      onlyNeverPlayed,
      onlyRecentlyAdded,
      searchQuery,
      rule,
      sortBy,
    ]
  );

  const hasFilters = Boolean(rule ||
    sourceFilter ||
      statusFilter ||
      tagFilter ||
      onlyFavorites ||
      onlyInstalled ||
      onlyNeverPlayed ||
      onlyRecentlyAdded ||
      searchQuery.trim()
  );

  const jumpBackIn = useMemo(() => {
    if (activeSection !== "library" || hasFilters) return [];
    return selectRecentlyPlayedGames(games, 9);
  }, [activeSection, games, hasFilters]);

  const libraryStats = useMemo(() => {
    let totalGames = 0;
    let installed = 0;
    let totalSec = 0;
    for (const g of games) {
      if (g.category !== "game") continue;
      totalGames += 1;
      if (g.isInstalled) installed += 1;
      totalSec += g.totalSeconds;
    }
    return { totalGames, installed, totalSec };
  }, [games]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const focusedCardRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (focusViaKeyboard) {
      focusedCardRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }, [focusedIndex, focusViaKeyboard]);

  const handleCardSelect = useCallback(
    (gameId: string, idx: number, e: React.MouseEvent) => {
      setFocusedIndex(idx, false);
      if (selectionMode || e.ctrlKey || e.metaKey) {
        toggleSelectGame(gameId);
      } else {
        openGameDetail(gameId);
      }
    },
    [openGameDetail, selectionMode, setFocusedIndex, toggleSelectGame]
  );

  const handleCardPlay = useCallback(
    (gameId: string) => {
      void launchGame(gameId);
    },
    [launchGame]
  );

  const handleCardToggleFav = useCallback(
    (gameId: string, nextFav: boolean) => {
      void updateGame(gameId, { isFavorite: nextFav });
    },
    [updateGame]
  );

  const activeTagName = tags.find((t) => t.id === tagFilter)?.name;

  if (isLoading) {
    return (
      <div className="h-full overflow-y-auto px-5 py-4 space-y-5">
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-3">
          <div className="xl:col-span-7 h-[240px] rounded-2xl bg-[#12151C] relative overflow-hidden kova-shimmer" />
          <div className="xl:col-span-5 grid grid-cols-2 gap-3">
            {[0, 1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-[114px] rounded-xl bg-[#12151C] relative overflow-hidden kova-shimmer"
              />
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7 gap-3">
          {[0, 1, 2, 3, 4, 5, 6].map((n) => (
            <div
              key={n}
              className="aspect-[2/3] rounded-xl bg-[#12151C] relative overflow-hidden kova-shimmer"
            />
          ))}
        </div>
      </div>
    );
  }

  if (games.length === 0) {
    return (
      <div className="h-full flex items-center justify-center p-8">
        <div className="max-w-md w-full text-center p-8 rounded-2xl glass-panel space-y-4 kova-modal-enter">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[#181C26] border border-white/[0.08] text-[#FF5A36] flex items-center justify-center">
            <IconGamepad className="w-7 h-7" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-xl font-bold text-white tracking-tight">Welcome to Kova</h2>
            <p className="text-sm text-[#8E96A4] leading-relaxed">
              Scan your PC to automatically detect games from Steam, Epic, Xbox Game Pass,
              Battle.net, Ubisoft, EA, and Riot—or add any standalone game manually.
            </p>
          </div>
          <div className="flex items-center justify-center gap-3 pt-1">
            <button
              onClick={() => void scanLaunchers()}
              disabled={isScanning}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl btn-ember text-sm disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${isScanning ? "animate-spin" : ""}`} />
              {isScanning ? "Scanning PC..." : "Scan Launchers"}
            </button>
            <button
              onClick={() => setAddManualModalOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.08] text-white text-sm font-medium btn-tactile"
            >
              <Plus className="w-4 h-4" />
              Add Custom .exe
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto relative">
      <div className="relative z-10 px-4 sm:px-5 py-4 space-y-5">
        {/* Clean Flat Spotlight + 2x2 Recent Dock */}
        {jumpBackIn.length > 0 && (
          <JumpBackInCarousel
            games={jumpBackIn}
            activeGameId={activeGameId}
            altArmed={altQuickLaunchArmed}
            totalGamesCount={libraryStats.totalGames}
            installedCount={libraryStats.installed}
            totalPlaytimeSeconds={libraryStats.totalSec}
            onOpenDetail={openGameDetail}
            onLaunch={handleCardPlay}
          />
        )}

        {/* Single Unified Library Header: Title + Select + S/M/L + Sort + Collections + Couch Mode */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-[16px] font-bold text-[#F4F5F7] tracking-tight leading-none">
                {activeSection === "recent"
                  ? "Last Played"
                  : activeSection === "software"
                    ? "Apps & Tools"
                    : sourceFilter
                      ? `${getProviderMeta(sourceFilter).label} Games`
                      : statusFilter
                        ? `${getStatusMeta(statusFilter).label}`
                        : activeTagName
                          ? `#${activeTagName}`
                          : onlyFavorites
                            ? "Favorites"
                            : onlyNeverPlayed
                              ? "Never Played"
                              : onlyRecentlyAdded
                                ? "Recently Added"
                                : "All Games"}
              </h2>
              <span className="inline-flex items-center h-6 text-[12px] leading-none px-2 rounded-md bg-white/[0.06] text-[#9AA4B6] tabular-nums font-medium">
                {filtered.length}
              </span>

              {hasFilters && (
                <button
                  onClick={() => clearAllFilters()}
                  className="inline-flex items-center gap-1 h-6 text-[12px] leading-none px-2.5 rounded-md bg-[#1C202B] border border-white/[0.1] text-[#E2E8F0] hover:bg-[#252B3B] btn-tactile"
                >
                  <X className="w-3 h-3 shrink-0" />
                  <span>Clear filters</span>
                </button>
              )}
            </div>

            {/* Right Controls: Select + S/M/L + Sort + Collections + Couch mode */}
            <div className="flex items-center gap-2 flex-wrap">
              <button
                onClick={() => setSelectionMode(!selectionMode)}
                className={`inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-lg border btn-tactile text-[12.5px] leading-none ${
                  selectionMode
                    ? "pill-ember-active"
                    : "bg-[#12151C] border-white/[0.09] text-[#9AA4B6] hover:text-white"
                }`}
                title="Multi-select games for batch editing (or Ctrl+Click any card)"
              >
                <IconCheckSquare className="w-3.5 h-3.5 shrink-0" />
                <span>{selectionMode ? "Done" : "Select"}</span>
              </button>

              {selectionMode && filtered.length > 0 && (
                <button
                  onClick={() => selectManyGames(filtered.map((g) => g.id))}
                  className="inline-flex items-center h-8 px-3 rounded-lg bg-[#181C26] hover:bg-[#222736] border border-white/[0.09] text-[12.5px] leading-none text-[#CBD5E1] btn-tactile"
                >
                  Select All
                </button>
              )}

              {/* Poster Grid Density S / M / L */}
              {viewMode === "grid" && (
                <div
                  className="hidden sm:flex items-center h-8 p-0.5 rounded-lg bg-[#12151C] border border-white/[0.09] text-[11.5px] font-semibold gap-0.5"
                  title="Poster grid density"
                >
                  {(
                    [
                      { id: "compact", label: "S" },
                      { id: "comfortable", label: "M" },
                      { id: "large", label: "L" },
                    ] as { id: GridDensity; label: string }[]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setGridDensity(opt.id)}
                      className={`inline-flex items-center justify-center w-6.5 h-6.5 rounded-md leading-none btn-tactile ${
                        gridDensity === opt.id
                          ? "pill-ember-active"
                          : "text-[#8E96A4] hover:text-white"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}

              {activeSection !== "recent" && (
                <div className="relative inline-flex items-center">
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as SortOption)}
                    className="appearance-none h-8 bg-[#12151C] border border-white/[0.09] rounded-lg pl-3 pr-8 text-[12.5px] leading-none text-[#CBD5E1] outline-none hover:border-white/[0.2] transition-colors cursor-pointer"
                  >
                    <option value="recent">Sort: Recently Played</option>
                    <option value="playtime">Sort: Most Played</option>
                    <option value="least">Sort: Least Played</option>
                    <option value="oldest">Sort: Longest Untouched</option>
                    <option value="shortest">Sort: Shortest to Beat (HLTB)</option>
                    <option value="title">Sort: Alphabetical</option>
                    <option value="size">Sort: Install Size</option>
                    <option value="added">Sort: Date Added</option>
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-2.5 w-3.5 h-3.5 text-[#8E96A4]" />
                </div>
              )}

              {activeSection === "library" && <Collections />}

              {activeSection === "library" && (
                <button
                  disabled={!filtered.some((g) => g.isInstalled)}
                  onClick={() => setCouch(true)}
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 h-8 px-2.5 rounded-lg text-[12.5px] leading-none text-[#9AA4B6] hover:text-white hover:bg-white/[0.05] disabled:opacity-40 btn-tactile"
                  title="Launch Couch Mode"
                >
                  <IconGamepad className="w-3.5 h-3.5 shrink-0" />
                  <span>Couch mode</span>
                </button>
              )}
            </div>
          </div>

          {couch && <CouchMode games={filtered.filter(g => g.isInstalled)} close={() => setCouch(false)}/>}
          {/* Responsive Quick-Filter Chips for viewports below xl (< 1280px, e.g. 1024x680) */}
          {(activeSection === "library" || activeSection === "recent") && (
            <div className="flex xl:hidden items-center flex-wrap gap-1.5 text-[12px]">
              <button
                onClick={() => clearAllFilters()}
                className={`px-2.5 py-1 rounded-lg border btn-tactile ${
                  !onlyInstalled &&
                  !onlyFavorites &&
                  !onlyNeverPlayed &&
                  !onlyRecentlyAdded &&
                  !statusFilter
                    ? "pill-ember-active border-transparent"
                    : "bg-[#12151C] border-white/[0.08] text-[#8E96A4] hover:text-white"
                }`}
              >
                All
              </button>
              <button
                onClick={() => {
                  setOnlyFavorites(false);
                  setOnlyNeverPlayed(false);
                  setOnlyRecentlyAdded(false);
                  setStatusFilter(null);
                  setOnlyInstalled(!onlyInstalled);
                }}
                className={`px-2.5 py-1 rounded-lg border btn-tactile ${
                  onlyInstalled
                    ? "pill-ember-active border-transparent"
                    : "bg-[#12151C] border-white/[0.08] text-[#8E96A4] hover:text-white"
                }`}
              >
                Installed
              </button>
              <button
                onClick={() => {
                  setOnlyFavorites(false);
                  setOnlyInstalled(false);
                  setOnlyNeverPlayed(false);
                  setOnlyRecentlyAdded(false);
                  setStatusFilter(statusFilter === "playing" ? null : "playing");
                }}
                className={`px-2.5 py-1 rounded-lg border btn-tactile ${
                  statusFilter === "playing"
                    ? "pill-mint-active border-transparent"
                    : "bg-[#12151C] border-white/[0.08] text-[#8E96A4] hover:text-white"
                }`}
              >
                Playing
              </button>
              <button
                onClick={() => {
                  setStatusFilter(null);
                  setOnlyInstalled(false);
                  setOnlyNeverPlayed(false);
                  setOnlyRecentlyAdded(false);
                  setOnlyFavorites(!onlyFavorites);
                }}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border btn-tactile ${
                  onlyFavorites
                    ? "pill-ember-active border-transparent"
                    : "bg-[#12151C] border-white/[0.08] text-[#8E96A4] hover:text-white"
                }`}
              >
                <IconHeart className={`w-3 h-3 ${onlyFavorites ? "text-[#FF5A36]" : "text-[#7A8294]"}`} />
                Favorites
              </button>
              <button
                onClick={() => {
                  setStatusFilter(null);
                  setOnlyInstalled(false);
                  setOnlyFavorites(false);
                  setOnlyRecentlyAdded(false);
                  setOnlyNeverPlayed(!onlyNeverPlayed);
                }}
                className={`px-2.5 py-1 rounded-lg border btn-tactile ${
                  onlyNeverPlayed
                    ? "pill-ember-active border-transparent"
                    : "bg-[#12151C] border-white/[0.08] text-[#8E96A4] hover:text-white"
                }`}
              >
                Never Played
              </button>
              <button
                onClick={() => {
                  setStatusFilter(null);
                  setOnlyInstalled(false);
                  setOnlyFavorites(false);
                  setOnlyNeverPlayed(false);
                  setOnlyRecentlyAdded(!onlyRecentlyAdded);
                }}
                className={`px-2.5 py-1 rounded-lg border btn-tactile ${
                  onlyRecentlyAdded
                    ? "pill-mint-active border-transparent"
                    : "bg-[#12151C] border-white/[0.08] text-[#8E96A4] hover:text-white"
                }`}
              >
                Recently Added
              </button>
            </div>
          )}

          {/* Empty State */}
          {filtered.length === 0 ? (
            <div className="py-16 text-center rounded-2xl border border-dashed border-white/[0.09] text-sm text-[#8E96A4] space-y-2">
              <p>
                {hasFilters
                  ? "No games match your current filters."
                  : activeSection === "recent"
                    ? "No recently played games yet. Launch a game to see it here."
                    : activeSection === "software"
                      ? "No apps or tools classified yet."
                      : "No games in your library yet."}
              </p>
              {hasFilters && (
                <button
                  onClick={() => clearAllFilters()}
                  className="text-sm text-[#FF7152] hover:text-[#FF8C70] underline"
                >
                  Reset filters
                </button>
              )}
            </div>
          ) : viewMode === "grid" ? (
            /* Adaptive Density 2:3 Cover Art Grid */
            <div
              id="game-library-grid"
              className={`grid ${GRID_DENSITY_CLASSES[gridDensity]} pb-6`}
            >
              {filtered.map((game, idx) => (
                <GamePosterCard
                  key={game.id}
                  game={game}
                  idx={idx}
                  quickSlot={activeSection === "recent" && !hasFilters && idx < 9 ? idx + 1 : null}
                  altArmed={altQuickLaunchArmed}
                  isFocused={focusViaKeyboard && idx === focusedIndex}
                  isPlayingNow={activeGameId === game.id}
                  isSelected={selectedSet.has(game.id)}
                  selectionMode={selectionMode}
                  cardRef={idx === focusedIndex ? focusedCardRef : undefined}
                  onSelect={handleCardSelect}
                  onPlay={handleCardPlay}
                  onToggleFav={handleCardToggleFav}
                />
              ))}
            </div>
          ) : (
            /* Compact Keyboard-Friendly List View */
            <div className="rounded-xl border border-white/[0.07] bg-[#12151C]/90 divide-y divide-white/[0.05] overflow-hidden">
              {filtered.map((game, idx) => {
                const isFocused = focusViaKeyboard && idx === focusedIndex;
                const isPlayingNow = activeGameId === game.id;
                const provider = getProviderMeta(game.sources[0]?.provider);
                const status = getStatusMeta(game.status);
                const quickSlot =
                  activeSection === "recent" && !hasFilters && idx < 9 ? idx + 1 : null;
                const isSelected = selectedSet.has(game.id);

                return (
                  <div
                    key={game.id}
                    ref={idx === focusedIndex ? focusedCardRef : undefined}
                    onClick={(e) => handleCardSelect(game.id, idx, e)}
                    onContextMenu={(e) => openGameContextMenu(e, game.id)}
                    className={`flex items-center justify-between px-4 py-2.5 cursor-pointer transition-colors ${
                      isSelected
                        ? "bg-[#FF5A36]/18"
                        : isFocused
                          ? "bg-[#FF5A36]/14"
                          : "hover:bg-white/[0.03]"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {(selectionMode || isSelected) && (
                        <span
                          className={`w-4.5 h-4.5 rounded flex items-center justify-center border shrink-0 ${
                            isSelected
                              ? "pill-ember-active border-[#FF9C6E]"
                              : "bg-black/50 border-white/30 text-transparent"
                          }`}
                        >
                          <Check className="w-3 h-3 stroke-[2.5]" />
                        </span>
                      )}
                      {quickSlot !== null && (
                        <kbd
                          className={`kova-keycap px-1.5 py-0.5 rounded text-[11px] font-mono border shrink-0 ${
                            altQuickLaunchArmed
                              ? "kova-keycap-armed"
                              : "bg-white/[0.06] border-white/[0.1] text-[#CBD5E1]"
                          }`}
                        >
                          Alt+{quickSlot}
                        </kbd>
                      )}
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: status.color }}
                      />
                      <span className="text-[14px] font-semibold text-[#F4F5F7] truncate">
                        {game.title}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCardToggleFav(game.id, !game.isFavorite);
                        }}
                        className={`p-1 rounded-md transition-colors shrink-0 ${
                          game.isFavorite
                            ? "text-[#FF5A36] hover:text-[#FF8547]"
                            : "text-[#687082] hover:text-[#FF7152]"
                        }`}
                        title={game.isFavorite ? "Remove from Favorites (F)" : "Add to Favorites (F)"}
                      >
                        <IconHeart
                          className={`w-3.5 h-3.5 ${game.isFavorite ? "text-[#FF5A36]" : "text-[#5C6474]"}`}
                        />
                      </button>
                      <span
                        className="text-[11px] font-semibold px-2 py-0.5 rounded bg-white/[0.06] shrink-0"
                        style={{ color: provider.color }}
                      >
                        {provider.label}
                      </span>
                      {game.hltbMainHours != null && game.hltbMainHours > 0 && (
                        <span className="hidden lg:inline-flex items-center gap-1 text-[11.5px] text-[#9AA4B6] tabular-nums">
                          <Hourglass className="w-3 h-3 text-[#FF8547]" />
                          ~{game.hltbMainHours}h
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-5 shrink-0 text-[12.5px] text-[#9AA4B6] tabular-nums">
                      <span className="hidden sm:inline w-18 text-right">
                        {formatBytes(game.installSizeBytes)}
                      </span>
                      <span className="hidden md:inline w-24 text-right">
                        {formatRelativeTime(game.lastPlayedAt)}
                      </span>
                      <span className="w-16 text-right text-[#F4F5F7] font-semibold">
                        {formatPlaytime(game.totalSeconds, true)}
                      </span>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCardPlay(game.id);
                        }}
                        className={`px-3 py-1.5 rounded-lg text-[12px] font-bold flex items-center gap-1 ${
                          isPlayingNow ? "bg-rose-500 text-white btn-tactile" : "btn-ember"
                        }`}
                      >
                        {isPlayingNow ? (
                          <>
                            <IconStop className="w-3 h-3" />
                            Quit
                          </>
                        ) : (
                          <>
                            <IconPlay className="w-3 h-3" />
                            Play
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

interface PosterCardProps {
  game: Game;
  idx: number;
  quickSlot: number | null;
  altArmed: boolean;
  isFocused: boolean;
  isPlayingNow: boolean;
  isSelected: boolean;
  selectionMode: boolean;
  cardRef?: React.RefObject<HTMLDivElement | null>;
  onSelect: (gameId: string, idx: number, e: React.MouseEvent) => void;
  onPlay: (gameId: string) => void;
  onToggleFav: (gameId: string, nextFav: boolean) => void;
}

const GamePosterCard = memo(function GamePosterCard({
  game,
  idx,
  quickSlot,
  altArmed,
  isFocused,
  isPlayingNow,
  isSelected,
  selectionMode,
  cardRef,
  onSelect,
  onPlay,
  onToggleFav,
}: PosterCardProps) {
  const coverUrl = resolveMediaUrl(game.coverPath) ?? resolveMediaUrl(game.heroPath);

  return (
    <div
      ref={cardRef}
      onClick={(e) => onSelect(game.id, idx, e)}
      onContextMenu={(e) => openGameContextMenu(e, game.id)}
      className={`kova-card-lift group relative aspect-[2/3] rounded-xl overflow-hidden cursor-pointer bg-[#12151C] poster-card-opt border-2 transition-colors ${
        isPlayingNow
          ? "border-[#2DD4BF]/70"
          : isFocused
            ? "border-[#FF5A36]"
            : isSelected
              ? "border-[#FF5A36]/80"
              : "border-white/[0.09] hover:border-white/[0.24]"
      }`}
    >
      {coverUrl ? (
        <img
          src={coverUrl}
          alt={game.title}
          loading="lazy"
          decoding="async"
          className="w-full h-full object-cover group-hover:scale-[1.035] transition-transform duration-500 ease-out"
        />
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-center p-3 text-center bg-[#12151C]">
          <IconGamepad className="w-8 h-8 mb-2.5 text-[#5C6474]" />
          <span className="text-[13px] font-semibold text-white leading-snug line-clamp-3">
            {game.title}
          </span>
        </div>
      )}

      {/* Clean bottom vignette */}
      <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#08090C]/95 via-[#08090C]/65 to-transparent pointer-events-none" />

      {/* Top-left: Selection checkbox, Playing badge, Alt quick-slot (when armed), or borderless flat Heart */}
      <div className="absolute top-2 left-2 right-2 flex items-center justify-between pointer-events-none">
        {selectionMode || isSelected ? (
          <span
            className={`w-5 h-5 rounded-md flex items-center justify-center border ${
              isSelected
                ? "bg-[#FF5A36] border-[#FF5A36] text-[#08090C]"
                : "bg-black/75 border-white/35 text-transparent"
            }`}
          >
            <Check className="w-3.5 h-3.5 stroke-[2.5]" />
          </span>
        ) : isPlayingNow ? (
          <span className="px-2 py-0.5 rounded-md bg-[#08090C]/85 border border-[#2DD4BF]/40 text-[#2DD4BF] text-[10px] font-bold uppercase tracking-wide">
            Playing
          </span>
        ) : quickSlot !== null && altArmed ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onPlay(game.id);
            }}
            className="kova-keycap kova-keycap-armed pointer-events-auto px-1.5 py-0.5 rounded border text-[10px] font-mono font-bold"
            title={`Direct Launch (Alt+${quickSlot})`}
          >
            Alt+{quickSlot}
          </button>
        ) : (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleFav(game.id, !game.isFavorite);
            }}
            className={`pointer-events-auto p-1 rounded-md transition-opacity duration-150 btn-tactile ${
              game.isFavorite
                ? "text-[#FF5A36] opacity-100 drop-shadow"
                : "text-white/75 opacity-0 group-hover:opacity-90 hover:text-[#FF5A36] drop-shadow"
            }`}
            title={game.isFavorite ? "Remove from Favorites (F)" : "Add to Favorites (F)"}
          >
            <IconHeart className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Bottom Metadata + Hover-Only Flat Play Button */}
      <div className="absolute inset-x-0 bottom-0 p-2.5 flex items-end justify-between gap-2">
        <div className="min-w-0 flex-1 pointer-events-none">
          <div className="text-[13.5px] font-semibold text-white truncate leading-snug">
            {game.title}
          </div>
          {game.totalSeconds > 0 && (
            <div className="flex items-center gap-1 mt-1 text-[11.5px] leading-none tabular-nums text-[#A8B2C4]">
              <IconClock className="w-3 h-3 text-[#8E96A4] shrink-0" />
              <span>{formatPlaytime(game.totalSeconds, true)}</span>
            </div>
          )}
        </div>

        {/* Flush bottom-right flat Play / Quit button (hover-only unless running) */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onPlay(game.id);
          }}
          className={`w-8.5 h-8.5 rounded-lg flex items-center justify-center shrink-0 transition-all duration-150 ${
            isPlayingNow
              ? "opacity-100 bg-rose-500 text-white btn-tactile"
              : "opacity-0 group-hover:opacity-100 pointer-events-none group-hover:pointer-events-auto btn-ember"
          }`}
          title={isPlayingNow ? "Quit Game (Shift+Enter)" : "Play (Shift+Enter)"}
        >
          {isPlayingNow ? (
            <IconStop className="w-3.5 h-3.5" />
          ) : (
            <IconPlay className="w-3.5 h-3.5 ml-0.5" />
          )}
        </button>
      </div>
    </div>
  );
});
