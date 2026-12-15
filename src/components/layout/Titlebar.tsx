import { getCurrentWindow } from "@tauri-apps/api/window";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useShallow } from "zustand/react/shallow";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  Minus,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Search,
  Square,
  X,
} from "lucide-react";
import { formatLiveClock } from "@/lib/api";
import { AppLogo, BrandWordmark } from "@/components/icons/BrandIcons";
import { IconGrid, IconHeart, IconList } from "@/components/icons/FlatIcons";
import { useGameStore } from "@/store/useGameStore";

export function Titlebar() {
  const {
    activeSection,
    selectedGameId,
    activeSession,
    availableUpdate,
    updateDownload,
    startUpdateDownload,
    onlyInstalled,
    onlyFavorites,
    onlyNeverPlayed,
    onlyRecentlyAdded,
    statusFilter,
    navHistoryIndex,
    navHistoryLength,
    viewMode,
    isScanning,
    sidebarCollapsed,
    minimizeToTrayOnClose,
    setOnlyInstalled,
    setOnlyFavorites,
    setOnlyNeverPlayed,
    setOnlyRecentlyAdded,
    setStatusFilter,
    clearAllFilters,
    setViewMode,
    setCommandPaletteOpen,
    scanLaunchers,
    openGameDetail,
    setSection,
    goBack,
    goForward,
    toggleSidebarCollapsed,
  } = useGameStore(
    useShallow((s) => ({
      activeSection: s.activeSection,
      selectedGameId: s.selectedGameId,
      activeSession: s.activeSession,
      availableUpdate: s.availableUpdate,
      updateDownload: s.updateDownload,
      startUpdateDownload: s.startUpdateDownload,
      onlyInstalled: s.onlyInstalled,
      onlyFavorites: s.onlyFavorites,
      onlyNeverPlayed: s.onlyNeverPlayed,
      onlyRecentlyAdded: s.onlyRecentlyAdded,
      statusFilter: s.statusFilter,
      navHistoryIndex: s.navHistoryIndex,
      navHistoryLength: s.navHistory.length,
      viewMode: s.viewMode,
      isScanning: s.isScanning,
      sidebarCollapsed: s.sidebarCollapsed,
      minimizeToTrayOnClose: s.settings?.minimizeToTrayOnClose ?? true,
      setOnlyInstalled: s.setOnlyInstalled,
      setOnlyFavorites: s.setOnlyFavorites,
      setOnlyNeverPlayed: s.setOnlyNeverPlayed,
      setOnlyRecentlyAdded: s.setOnlyRecentlyAdded,
      setStatusFilter: s.setStatusFilter,
      clearAllFilters: s.clearAllFilters,
      setViewMode: s.setViewMode,
      setCommandPaletteOpen: s.setCommandPaletteOpen,
      scanLaunchers: s.scanLaunchers,
      openGameDetail: s.openGameDetail,
      setSection: s.setSection,
      goBack: s.goBack,
      goForward: s.goForward,
      toggleSidebarCollapsed: s.toggleSidebarCollapsed,
    }))
  );

  const appWindow = getCurrentWindow();
  const canGoBack = navHistoryIndex > 0;
  const canGoForward = navHistoryIndex < navHistoryLength - 1;
  const isAllActive =
    !onlyInstalled && !onlyFavorites && !onlyNeverPlayed && !onlyRecentlyAdded && !statusFilter;

  return (
    <header
      data-tauri-drag-region
      className="h-11 shrink-0 flex items-center justify-between px-2.5 border-b border-white/[0.06] sidebar-bg select-none z-30"
    >
      {/* Left: Brand Lockup + Sidebar Rail Toggle + Live Session / Update Pill */}
      <div data-tauri-drag-region className="flex items-center gap-1.5 min-w-[196px]">
        <button
          onClick={() => toggleSidebarCollapsed()}
          className="p-1.5 rounded-lg text-[#8E96A4] hover:text-white hover:bg-white/[0.05] btn-tactile"
          title={sidebarCollapsed ? "Expand sidebar ([)" : "Collapse sidebar ([)"}
        >
          {sidebarCollapsed ? (
            <PanelLeftOpen className="w-4 h-4" />
          ) : (
            <PanelLeftClose className="w-4 h-4" />
          )}
        </button>

        <button
          onClick={() => setSection("library")}
          className="flex items-center gap-2 px-1.5 py-1 rounded-lg hover:bg-white/[0.04] btn-tactile"
          title="Go to Home & Library"
        >
          <AppLogo size={22} />
          <BrandWordmark />
        </button>

        {/* Back / Forward Navigation History */}
        <div className="flex items-center gap-0.5 ml-0.5 pl-1 border-l border-white/[0.06]">
          <button
            onClick={() => goBack()}
            disabled={!canGoBack}
            className="p-1 rounded-md text-[#8E96A4] hover:text-white hover:bg-white/[0.06] disabled:opacity-30 disabled:pointer-events-none btn-tactile"
            title="Back (Alt+Left / Mouse Back)"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            onClick={() => goForward()}
            disabled={!canGoForward}
            className="p-1 rounded-md text-[#8E96A4] hover:text-white hover:bg-white/[0.06] disabled:opacity-30 disabled:pointer-events-none btn-tactile"
            title="Forward (Alt+Right / Mouse Forward)"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {activeSession && (
          <button
            onClick={() => openGameDetail(activeSession.gameId)}
            className="inline-flex items-center gap-2 h-7 px-2.5 rounded-full bg-[#2DD4BF]/12 border border-[#2DD4BF]/35 text-[#5EEAD4] hover:bg-[#2DD4BF]/20 btn-tactile ml-1 leading-none"
            title={`Tracking ${activeSession.gameTitle}`}
          >
            <span className="relative inline-flex items-center justify-center w-2 h-2 shrink-0">
              <span className="kova-pulse-ring absolute inline-flex h-full w-full rounded-full bg-[#2DD4BF]" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-[#2DD4BF]" />
            </span>
            <span className="max-w-[125px] truncate text-[12px] leading-none font-medium text-[#F4F5F7]">
              {activeSession.gameTitle}
            </span>
            <span className="tabular-nums text-[#2DD4BF] font-mono text-[12px] leading-none shrink-0">
              {formatLiveClock(activeSession.elapsedSeconds)}
            </span>
          </button>
        )}

        {(updateDownload || availableUpdate?.updateAvailable) && (
          <button
            type="button"
            disabled={Boolean(updateDownload)}
            onClick={() => {
              if (availableUpdate?.downloadUrl && /\.(exe|msi)$/i.test(availableUpdate.downloadUrl)) {
                void startUpdateDownload();
              } else if (availableUpdate?.downloadUrl) {
                void openUrl(availableUpdate.downloadUrl);
              } else {
                setSection("settings");
              }
            }}
            className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full text-[12px] leading-none font-semibold btn-tactile ml-1 border ${
              updateDownload
                ? "bg-[#FF5A36]/15 border-[#FF5A36]/40 text-[#FF8547]"
                : "bg-[#2DD4BF]/14 border-[#2DD4BF]/40 text-[#2DD4BF] hover:bg-[#2DD4BF]/22"
            }`}
            title={
              updateDownload
                ? updateDownload.phase === "launching"
                  ? "Launching installer and closing Kova..."
                  : `Downloading Kova v${availableUpdate?.latestVersion ?? ""} (${updateDownload.percent}%)`
                : `Click to download and install Kova v${availableUpdate?.latestVersion}`
            }
          >
            {updateDownload ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                <span className="tabular-nums">
                  {updateDownload.phase === "launching"
                    ? "Installing..."
                    : `Updating ${updateDownload.percent}%`}
                </span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span>Update v{availableUpdate?.latestVersion}</span>
              </>
            )}
          </button>
        )}
      </div>

      {/* Center: Command Palette Trigger */}
      <button
        onClick={() => setCommandPaletteOpen(true)}
        className="group flex items-center justify-between w-[350px] max-w-[36vw] h-8 px-3 rounded-lg bg-[#12151C] border border-white/[0.09] hover:border-white/[0.2] hover:bg-[#161A23] transition-colors text-left"
      >
        <span className="inline-flex items-center gap-2 text-[13px] leading-none text-[#9AA4B6] group-hover:text-[#E2E8F0] transition-colors truncate">
          <Search className="w-3.5 h-3.5 shrink-0 text-[#7A8294] group-hover:text-[#F4F5F7] transition-colors" />
          <span className="truncate">Search games or jump anywhere...</span>
        </span>
        <kbd className="inline-flex items-center h-5 px-1.5 text-[11px] leading-none font-mono font-medium rounded bg-white/[0.06] text-[#9AA4B6] border border-white/[0.09] shrink-0">
          Ctrl+K
        </kbd>
      </button>

      {/* Right: Flat Quick Filter Pills + View Toggle + Window Controls */}
      <div className="flex items-center gap-1.5">
        {!selectedGameId && (activeSection === "library" || activeSection === "recent") && (
          <>
            <div className="hidden xl:flex items-center p-0.5 rounded-lg bg-[#12151C] border border-white/[0.08] text-[12.5px] gap-0.5">
              <button
                onClick={() => clearAllFilters()}
                className={`inline-flex items-center justify-center h-7 px-2.5 rounded-md leading-none btn-tactile ${
                  isAllActive ? "pill-ember-active" : "text-[#9AA4B6] hover:text-white"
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
                className={`inline-flex items-center justify-center h-7 px-2.5 rounded-md leading-none btn-tactile ${
                  onlyInstalled ? "pill-ember-active" : "text-[#9AA4B6] hover:text-white"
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
                className={`inline-flex items-center justify-center h-7 px-2.5 rounded-md leading-none btn-tactile ${
                  statusFilter === "playing"
                    ? "pill-mint-active"
                    : "text-[#9AA4B6] hover:text-white"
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
                className={`inline-flex items-center justify-center gap-1.5 h-7 px-2.5 rounded-md leading-none btn-tactile ${
                  onlyFavorites ? "pill-ember-active" : "text-[#9AA4B6] hover:text-white"
                }`}
              >
                <IconHeart
                  className={`w-3.5 h-3.5 shrink-0 ${
                    onlyFavorites ? "text-[#FF5A36]" : "text-[#7A8294]"
                  }`}
                />
                <span>Favorites</span>
              </button>
              <button
                onClick={() => {
                  setStatusFilter(null);
                  setOnlyInstalled(false);
                  setOnlyFavorites(false);
                  setOnlyRecentlyAdded(false);
                  setOnlyNeverPlayed(!onlyNeverPlayed);
                }}
                className={`inline-flex items-center justify-center h-7 px-2.5 rounded-md leading-none btn-tactile ${
                  onlyNeverPlayed ? "pill-ember-active" : "text-[#9AA4B6] hover:text-white"
                }`}
                title="Games with 0m playtime"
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
                className={`inline-flex items-center justify-center h-7 px-2.5 rounded-md leading-none btn-tactile ${
                  onlyRecentlyAdded ? "pill-mint-active" : "text-[#9AA4B6] hover:text-white"
                }`}
                title="Recently added to Kova"
              >
                <span className="2xl:hidden">New</span>
                <span className="hidden 2xl:inline">Recently Added</span>
              </button>
            </div>

            <div className="flex items-center p-0.5 rounded-lg bg-[#12151C] border border-white/[0.08] gap-0.5">
              <button
                onClick={() => setViewMode("grid")}
                className={`inline-flex items-center justify-center w-7 h-7 rounded-md btn-tactile ${
                  viewMode === "grid" ? "pill-ember-active" : "text-[#7A8294] hover:text-white"
                }`}
                title="Grid view"
              >
                <IconGrid className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setViewMode("list")}
                className={`inline-flex items-center justify-center w-7 h-7 rounded-md btn-tactile ${
                  viewMode === "list" ? "pill-ember-active" : "text-[#7A8294] hover:text-white"
                }`}
                title="Compact list view"
              >
                <IconList className="w-3.5 h-3.5" />
              </button>
            </div>
          </>
        )}

        <button
          onClick={() => void scanLaunchers()}
          disabled={isScanning}
          className="p-1.5 rounded-lg bg-[#12151C] border border-white/[0.06] text-[#8E96A4] hover:text-white hover:border-[#FF5A36]/45 btn-tactile disabled:opacity-50"
          title="Scan PC launchers"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? "animate-spin text-[#FF5A36]" : ""}`} />
        </button>

        {/* Native frameless window buttons */}
        <div className="flex items-center ml-0.5 pl-1.5 border-l border-white/[0.06]">
          <button
            onClick={() => void appWindow.minimize()}
            className="w-7.5 h-7 flex items-center justify-center rounded-md text-[#8E96A4] hover:text-white hover:bg-white/[0.07] transition-colors"
            title="Minimize"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => void appWindow.toggleMaximize()}
            className="w-7.5 h-7 flex items-center justify-center rounded-md text-[#8E96A4] hover:text-white hover:bg-white/[0.07] transition-colors"
            title="Maximize"
          >
            <Square className="w-3 h-3" />
          </button>
          <button
            onClick={() => void appWindow.close()}
            className="w-7.5 h-7 flex items-center justify-center rounded-md text-[#8E96A4] hover:text-white hover:bg-rose-500/80 transition-colors"
            title={minimizeToTrayOnClose ? "Close (Minimizes to Tray)" : "Quit Kova"}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </header>
  );
}
