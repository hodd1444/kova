import { CouchMode } from "./CouchMode";
import { Collections } from "./Collections";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  Check,
  CheckSquare,
  Clock,
  Gamepad2,
  Heart,
  Hourglass,
  Play,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Square,
  X,
} from "lucide-react";
import {
  formatBytes,
  formatPlaytime,
  formatRelativeTime,
  getGameAccent,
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
    setSearchQuery,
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
      setSearchQuery: s.setSearchQuery,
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

  const [hoveredSpotlightAccent, setHoveredSpotlightAccent] = useState<string | null>(null);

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

  const ambientAccent = useMemo(() => {
    if (hoveredSpotlightAccent) return hoveredSpotlightAccent;
    if (jumpBackIn.length > 0) return getGameAccent(jumpBackIn[0]);
    return null;
  }, [hoveredSpotlightAccent, jumpBackIn]);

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
          <div className="w-14 h-14 mx-auto rounded-2xl pill-ember-active flex items-center justify-center">
            <Gamepad2 className="w-7 h-7" />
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
      {/* Subtle Ambient Spotlight Backdrop Glow (zero runtime blur, pure soft radial wash) */}
      {ambientAccent && jumpBackIn.length > 0 && (
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-[340px] transition-opacity duration-500"
          style={{
            background: `radial-gradient(ellipse 68% 60% at 32% 0%, ${ambientAccent}28 0%, transparent 72%)`,
          }}
        />
      )}

      <div className="relative z-10 px-4 sm:px-5 py-4 space-y-6">
        {/* Adaptive Spotlight + Quick-Launch Dock */}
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
            onHoverAccent={setHoveredSpotlightAccent}
          />
        )}

        {/* Library Header + Inline Filter + Density S/M/L + Sort */}
        <section className="space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="text-[16px] font-bold text-[#F4F5F7] tracking-tight">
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
              <span className="text-[12px] px-2.5 py-0.5 rounded-full bg-white/[0.06] text-[#9AA4B6] tabular-nums font-medium">
                {filtered.length}
              </span>

              {activeSection === "recent" && filtered.length > 0 && (
                <span className="text-[12px] text-[#9AA4B6] hidden sm:inline">
                  Press <kbd className="font-mono text-[#FF8547]">Alt+1–9</kbd> to launch directly
                </span>
              )}

              {hasFilters && (
                <button
                  onClick={() => clearAllFilters()}
                  className="inline-flex items-center gap-1 text-[12px] px-2.5 py-0.5 rounded-full pill-ember-active btn-tactile"
                >
                  <X className="w-3.5 h-3.5" />
                  Clear filters
                </button>
              )}
            </div>

            {/* Right Controls: Inline Search + Select + S/M/L Density + Sort */}
            <div className="flex items-center gap-2 flex-wrap">
              {/* Inline Live Library Filter */}
              <div className="relative flex items-center">
                <Search className="w-3.5 h-3.5 text-[#7A8294] absolute left-2.5 pointer-events-none" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter library..."
                  className="w-36 sm:w-44 focus:w-56 transition-[width] duration-200 pl-8 pr-7 py-1.5 rounded-lg bg-[#12151C] border border-white/[0.08] focus:border-[#FF5A36]/60 text-[12.5px] text-white placeholder-[#6B7385] outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="absolute right-2 text-[#7A8294] hover:text-white"
                    title="Clear search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <button
                onClick={() => setSelectionMode(!selectionMode)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border btn-tactile text-[12.5px] ${
                  selectionMode
                    ? "pill-ember-active border-transparent"
                    : "bg-[#12151C] border-white/[0.08] text-[#9AA4B6] hover:text-white"
                }`}
                title="Multi-select games for batch editing (or Ctrl+Click any card)"
              >
                <CheckSquare className="w-3.5 h-3.5" />
                {selectionMode ? "Done" : "Select"}
              </button>

              {selectionMode && filtered.length > 0 && (
                <button
                  onClick={() => selectManyGames(filtered.map((g) => g.id))}
                  className="px-2.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[12.5px] text-[#CBD5E1] btn-tactile"
                >
                  Select All
                </button>
              )}

              {/* Poster Grid Density S / M / L */}
              {viewMode === "grid" && (
                <div
                  className="hidden sm:flex items-center p-0.5 rounded-lg bg-[#12151C] border border-white/[0.08] text-[11px] font-bold gap-0.5"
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
                      className={`w-6 h-6 rounded-md btn-tactile ${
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
                <>
                  <SlidersHorizontal className="w-3.5 h-3.5 text-[#687082] ml-0.5 hidden sm:inline" />
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as SortOption)}
                    className="bg-[#12151C] border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-[12.5px] text-[#E2E8F0] outline-none hover:border-[#FF5A36]/45 transition-colors"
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
                </>
              )}
            </div>
          </div>

          {activeSection === "library" && <div className="flex items-center justify-between gap-3">
            <Collections />
            <button disabled={!filtered.some(g => g.isInstalled)} onClick={() => setCouch(true)}
              className="flex shrink-0 items-center gap-2 text-xs text-[#b8c2d4] hover:text-white">
              <Gamepad2 className="w-4 h-4"/> Couch mode
            </button>
          </div>}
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
                <Heart className={`w-3 h-3 ${onlyFavorites ? "fill-current" : "text-[#FF5A36]"}`} />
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
                        <Heart
                          className={`w-3.5 h-3.5 ${game.isFavorite ? "fill-current" : ""}`}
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
                            <Square className="w-3 h-3 fill-current" />
                            Quit
                          </>
                        ) : (
                          <>
                            <Play className="w-3 h-3 fill-current" />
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
  const primaryProvider = getProviderMeta(game.sources[0]?.provider);

  return (
    <div
      ref={cardRef}
      onClick={(e) => onSelect(game.id, idx, e)}
      onContextMenu={(e) => openGameContextMenu(e, game.id)}
      className={`kova-card-lift group relative aspect-[2/3] rounded-xl overflow-hidden cursor-pointer bg-[#12151C] poster-card-opt border transition-colors ${
        isPlayingNow
          ? "border-[#2DD4BF]/70 ring-1 ring-[#2DD4BF]/35"
          : isFocused
            ? "border-[#FF5A36] ring-2 ring-[#FF5A36]/45"
            : isSelected
              ? "border-[#FF5A36]/80 ring-1 ring-[#FF5A36]/35"
              : "border-white/[0.08] hover:border-[#FF5A36]/60"
      }`}
    >
      {coverUrl ? (
        <img
          src={coverUrl}
          alt={game.title}
          loading="lazy"
          decoding="async"
          className="w-full h-full object-cover group-hover:scale-[1.045] transition-transform duration-500 ease-out"
        />
      ) : (
        <div
          className="w-full h-full flex flex-col items-center justify-center p-3 text-center"
          style={{
            background:
              "linear-gradient(155deg, rgba(255,90,54,0.22) 0%, #12151C 65%, #08090C 100%)",
          }}
        >
          <Gamepad2 className="w-8 h-8 mb-2.5 text-[#FF5A36]/85" />
          <span className="text-[13px] font-semibold text-white leading-snug line-clamp-3">
            {game.title}
          </span>
        </div>
      )}

      {/* Rich bottom vignette */}
      <div className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-[#08090C] via-[#08090C]/72 to-transparent pointer-events-none" />

      {/* Top corner badges */}
      <div className="absolute top-2 left-2 right-2 flex items-center justify-between pointer-events-none">
        {selectionMode || isSelected ? (
          <span
            className={`w-5.5 h-5.5 rounded-md flex items-center justify-center border shadow ${
              isSelected
                ? "pill-ember-active border-[#FF9C6E]"
                : "bg-black/75 border-white/35 text-transparent"
            }`}
          >
            <Check className="w-3.5 h-3.5 stroke-[2.5]" />
          </span>
        ) : isPlayingNow ? (
          <span className="px-2 py-0.5 rounded-md pill-mint-active text-[10.5px] font-bold uppercase tracking-wide shadow">
            Playing
          </span>
        ) : quickSlot !== null ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onPlay(game.id);
            }}
            className={`kova-keycap pointer-events-auto px-2 py-0.5 rounded-md border text-[10.5px] font-mono font-bold ${
              altArmed
                ? "kova-keycap-armed"
                : "bg-black/80 border-white/[0.15] text-[#F4F5F7]"
            }`}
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
            className={`pointer-events-auto w-7.5 h-7.5 rounded-lg flex items-center justify-center transition-all duration-150 btn-tactile ${
              game.isFavorite
                ? "pill-ember-active shadow-[0_4px_14px_-2px_rgba(255,90,54,0.75)] ring-1 ring-[#FF9C6E]/60"
                : "bg-black/68 border border-white/[0.18] text-white/80 opacity-80 group-hover:opacity-100 hover:bg-[#FF5A36]/22 hover:border-[#FF5A36]/75 hover:text-[#FF7152] shadow-md"
            }`}
            title={game.isFavorite ? "Remove from Favorites (F)" : "Add to Favorites (F)"}
          >
            <Heart
              className={`w-4 h-4 transition-transform ${
                game.isFavorite ? "fill-current scale-105" : ""
              }`}
            />
          </button>
        )}

        <span
          className="px-1.5 py-0.5 rounded-md bg-black/80 border border-white/[0.12] text-[10px] font-bold tracking-wider"
          style={{ color: primaryProvider.color }}
        >
          {primaryProvider.short}
        </span>
      </div>

      {/* Bottom Metadata + Flush Inline Hover-Only Full-Gradient Play Button */}
      <div className="absolute inset-x-0 bottom-0 p-2.5 flex items-end justify-between gap-2">
        <div className="min-w-0 flex-1 pointer-events-none">
          <div className="text-[13.5px] font-bold text-white truncate drop-shadow">
            {game.title}
          </div>
          <div className="flex items-center gap-1 mt-0.5 flex-wrap">
            {game.totalSeconds > 0 && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/78 border border-white/[0.08] text-[11px] tabular-nums text-[#E2E8F0]">
                <Clock className="w-3 h-3 text-[#2DD4BF]" />
                {formatPlaytime(game.totalSeconds, true)}
              </span>
            )}
            {game.hltbMainHours != null && game.hltbMainHours > 0 && (
              <span
                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-black/78 border border-white/[0.08] text-[10.5px] tabular-nums text-[#E2E8F0]"
                title={`HowLongToBeat Main Story: ~${game.hltbMainHours}h`}
              >
                <Hourglass className="w-2.5 h-2.5 text-[#FF8547]" />
                {game.hltbMainHours}h
              </span>
            )}
            {game.sources.length > 1 && (
              <span className="px-1.5 py-0.5 rounded bg-black/78 text-[10.5px] text-[#9AA4B6]">
                +{game.sources.length - 1}
              </span>
            )}
          </div>
        </div>

        {/* Flush bottom-right full-gradient Play / Quit button (hover-only unless running) */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onPlay(game.id);
          }}
          className={`w-9.5 h-9.5 rounded-xl flex items-center justify-center shrink-0 transition-all duration-200 ${
            isPlayingNow
              ? "opacity-100 bg-rose-500 text-white btn-tactile shadow-lg"
              : "opacity-0 translate-y-1 scale-95 group-hover:opacity-100 group-hover:translate-y-0 group-hover:scale-100 hover:!scale-105 pointer-events-none group-hover:pointer-events-auto btn-ember"
          }`}
          title={isPlayingNow ? "Quit Game (Shift+Enter)" : "Play (Shift+Enter)"}
        >
          {isPlayingNow ? (
            <Square className="w-3.5 h-3.5 fill-current" />
          ) : (
            <Play className="w-4 h-4 fill-current ml-0.5" />
          )}
        </button>
      </div>
    </div>
  );
});
