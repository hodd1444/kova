import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useShallow } from "zustand/react/shallow";
import { FilePlus2 } from "lucide-react";
import { Titlebar } from "@/components/layout/Titlebar";
import { Sidebar } from "@/components/layout/Sidebar";
import { ShortcutBar } from "@/components/layout/ShortcutBar";
import { LaunchSplash } from "@/components/layout/LaunchSplash";
import { LibraryView } from "@/components/library/LibraryView";
import { BulkActionBar } from "@/components/library/BulkActionBar";
import { ContextMenuHost } from "@/components/context/ContextMenu";
import { useKeyboardNav } from "@/hooks/useKeyboardNav";
import { api } from "@/lib/api";
import { playBackupSound } from "@/lib/sounds";
import { useGameStore } from "@/store/useGameStore";
import type {
  ActiveSessionInfo,
  SaveSnapshot,
  UpdateCheckResult,
  UpdateDownloadProgress,
} from "@/types";

const AnalyticsView = lazy(() => import("@/components/analytics/AnalyticsView").then(m => ({ default: m.AnalyticsView })));
const ToolboxView = lazy(() => import("@/components/toolbox/ToolboxView").then(m => ({ default: m.ToolboxView })));
const SettingsView = lazy(() => import("@/components/settings/SettingsView").then(m => ({ default: m.SettingsView })));
const GameDetailView = lazy(() => import("@/components/detail/GameDetailView").then(m => ({ default: m.GameDetailView })));
const ShortcutsModal = lazy(() => import("@/components/modals/ShortcutsModal").then(m => ({ default: m.ShortcutsModal })));
const AddManualGameModal = lazy(() => import("@/components/modals/AddManualGameModal").then(m => ({ default: m.AddManualGameModal })));
const MergeGameModal = lazy(() => import("@/components/modals/MergeGameModal").then(m => ({ default: m.MergeGameModal })));
const QuitGameModal = lazy(() => import("@/components/modals/QuitGameModal").then(m => ({ default: m.QuitGameModal })));
const UninstallGameModal = lazy(() => import("@/components/modals/UninstallGameModal").then(m => ({ default: m.UninstallGameModal })));
const LaunchProfilesModal = lazy(() => import("@/components/modals/LaunchProfilesModal").then(m => ({ default: m.LaunchProfilesModal })));
const OnboardingModal = lazy(() => import("@/components/onboarding/OnboardingModal").then(m => ({ default: m.OnboardingModal })));
const CommandPalette = lazy(() => import("@/components/palette/CommandPalette").then(m => ({ default: m.CommandPalette })));
export default function App() {
  const {
    activeSection,
    selectedGameId,
    settings,
    toast,
    commandPaletteOpen,
    shortcutsModalOpen,
    addManualModalOpen,
    mergeSourceGameId,
    quitConfirmGameId,
    uninstallConfirmGameId,
    profilesModalGameId,
    onboardingOpen,
    bootstrap,
    setActiveSession,
    refreshSingleGame,
    refreshGames,
    scanLaunchers,
    openGameDetail,
    setAvailableUpdate,
    setUpdateDownload,
    setDroppedExePath,
    setAddManualModalOpen,
    showToast,
  } = useGameStore(
    useShallow((s) => ({
      activeSection: s.activeSection,
      selectedGameId: s.selectedGameId,
      settings: s.settings,
      toast: s.toast,
      commandPaletteOpen: s.commandPaletteOpen,
      shortcutsModalOpen: s.shortcutsModalOpen,
      addManualModalOpen: s.addManualModalOpen,
      mergeSourceGameId: s.mergeSourceGameId,
      quitConfirmGameId: s.quitConfirmGameId,
      uninstallConfirmGameId: s.uninstallConfirmGameId,
      profilesModalGameId: s.profilesModalGameId,
      onboardingOpen: s.onboardingOpen,
      bootstrap: s.bootstrap,
      setActiveSession: s.setActiveSession,
      refreshSingleGame: s.refreshSingleGame,
      refreshGames: s.refreshGames,
      scanLaunchers: s.scanLaunchers,
      openGameDetail: s.openGameDetail,
      setAvailableUpdate: s.setAvailableUpdate,
      setUpdateDownload: s.setUpdateDownload,
      setDroppedExePath: s.setDroppedExePath,
      setAddManualModalOpen: s.setAddManualModalOpen,
      showToast: s.showToast,
    }))
  );

  const [hiddenInTray, setHiddenInTray] = useState(false);
  const [visibilityChecked, setVisibilityChecked] = useState(false);
  const [showSplash, setShowSplash] = useState(true);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const handleSplashDone = useCallback(() => setShowSplash(false), []);

  useKeyboardNav();

  useEffect(() => {
    let disposed = false;

    void api
      .isWindowHidden()
      .then((isHidden) => {
        if (disposed) return;
        if (isHidden) {
          setHiddenInTray(true);
          setShowSplash(false);
        }
        setVisibilityChecked(true);
      })
      .catch(() => {
        if (!disposed) setVisibilityChecked(true);
      });

    void bootstrap();

    const unlisteners: (() => void)[] = [];
    const register = (promise: Promise<() => void>) => {
      void promise
        .then((u) => {
          if (disposed) u();
          else unlisteners.push(u);
        })
        .catch(() => {});
    };

    register(
      listen<ActiveSessionInfo | null>("tracker:session-update", (ev) => {
        setActiveSession(ev.payload);
      })
    );
    register(
      listen<string>("tracker:session-ended", () => {
        void refreshGames();
      })
    );
    register(
      listen<string>("library:media-updated", (ev) => {
        if (ev.payload) void refreshSingleGame(ev.payload);
      })
    );
    register(
      listen("tray:trigger-scan", () => {
        void scanLaunchers();
      })
    );
    register(
      listen<string>("saves:backup-error", (ev) => showToast(`Auto-backup failed — ${ev.payload}`, "error"))
    );
    register(
      listen<SaveSnapshot>("saves:snapshot-created", (ev) => {
        playBackupSound(Boolean(useGameStore.getState().settings?.soundsEnabled));
        showToast(`Auto-backed up saves for ${ev.payload.gameTitle ?? "game"}`, "success");
      })
    );
    register(
      listen<boolean>("window:hidden-in-tray", (ev) => {
        setHiddenInTray(Boolean(ev.payload));
      })
    );
    register(
      listen<string>("kova:open-game-detail", (ev) => {
        if (ev.payload) {
          setHiddenInTray(false);
          openGameDetail(ev.payload);
        }
      })
    );
    register(
      listen<UpdateCheckResult>("kova:update-available", (ev) => {
        if (ev.payload?.updateAvailable) {
          setAvailableUpdate(ev.payload);
          showToast(`Kova v${ev.payload.latestVersion} is available!`, "success");
        }
      })
    );
    register(
      listen<UpdateDownloadProgress>("kova:update-download-progress", (ev) => {
        if (ev.payload) {
          setUpdateDownload(ev.payload);
        }
      })
    );

    // Native OS drag-and-drop for .exe / .lnk / .bat / .cmd custom game import
    register(
      getCurrentWindow().onDragDropEvent((ev) => {
        const payload = ev.payload;
        if (payload.type === "over" || payload.type === "enter") {
          setIsDraggingFile(true);
        } else if (payload.type === "leave") {
          setIsDraggingFile(false);
        } else if (payload.type === "drop") {
          setIsDraggingFile(false);
          const match = payload.paths.find((p) => /\.(exe|lnk|bat|cmd)$/i.test(p));
          if (match) {
            setDroppedExePath(match);
            setAddManualModalOpen(true);
          } else if (payload.paths.length > 0) {
            showToast("Drop a .exe, .lnk, .bat, or .cmd file to add a custom game", "info");
          }
        }
      })
    );

    return () => {
      disposed = true;
      for (const u of unlisteners) u();
    };
  }, [
    bootstrap,
    openGameDetail,
    refreshGames,
    refreshSingleGame,
    scanLaunchers,
    setActiveSession,
    setAddManualModalOpen,
    setAvailableUpdate,
    setUpdateDownload,
    setDroppedExePath,
    showToast,
  ]);

  if (hiddenInTray) {
    return <div className="h-screen w-screen app-bg" />;
  }

  const viewKey = selectedGameId ? `detail:${selectedGameId}` : activeSection;

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden app-bg text-[#F4F5F7]">
      {showSplash && visibilityChecked && !hiddenInTray && settings && (
        <LaunchSplash
          soundsEnabled={settings.soundsEnabled}
          reducedMotion={settings.reducedMotion}
          onDone={handleSplashDone}
        />
      )}

      <Titlebar />

      <div className="flex-1 flex min-h-0 overflow-hidden">
        <Sidebar />

        <main className="flex-1 min-w-0 min-h-0 relative overflow-hidden app-bg">
          <div key={viewKey} className="h-full w-full kova-view-enter">
            <Suspense fallback={<div className="p-6 text-sm text-gray-400">Loading…</div>}>
            {selectedGameId ? (
              <GameDetailView gameId={selectedGameId} />
            ) : activeSection === "analytics" ? (
              <AnalyticsView />
            ) : activeSection === "toolbox" ? (
              <ToolboxView />
            ) : activeSection === "settings" ? (
              <SettingsView />
            ) : (
              <LibraryView />
            )}
            </Suspense>
          </div>
        </main>
      </div>

      <ShortcutBar />

      {/* Conditionally mount overlays & modals so closed modals consume zero RAM / hooks */}
      {!selectedGameId &&
        (activeSection === "library" ||
          activeSection === "recent" ||
          activeSection === "software") && <BulkActionBar />}
      <Suspense fallback={null}>
      {commandPaletteOpen && <CommandPalette />}
      {shortcutsModalOpen && <ShortcutsModal />}
      {addManualModalOpen && <AddManualGameModal />}
      {mergeSourceGameId && <MergeGameModal />}
      {quitConfirmGameId && <QuitGameModal />}
      {uninstallConfirmGameId && <UninstallGameModal />}
      {profilesModalGameId && <LaunchProfilesModal />}
      {onboardingOpen && <OnboardingModal />}
      </Suspense>
      <ContextMenuHost />

      {/* Drag-and-Drop .exe / .lnk Import Overlay */}
      {isDraggingFile && (
        <div className="pointer-events-none fixed inset-3 z-50 rounded-2xl border-2 border-dashed border-[#FF5A36] bg-[#08090C]/82 backdrop-blur-sm flex items-center justify-center kova-backdrop-enter">
          <div className="px-8 py-6 rounded-2xl glass-modal text-center space-y-2.5 shadow-2xl">
            <div className="w-12 h-12 mx-auto rounded-xl bg-[#181C26] border border-white/[0.1] text-[#FF5A36] flex items-center justify-center">
              <FilePlus2 className="w-6 h-6" />
            </div>
            <div className="text-[16px] font-bold text-white">Drop executable to add to Kova</div>
            <div className="text-[12.5px] text-[#9AA4B6]">
              Supports <span className="font-mono text-[#FF8547]">.exe</span>,{" "}
              <span className="font-mono text-[#FF8547]">.lnk</span>,{" "}
              <span className="font-mono text-[#FF8547]">.bat</span>, and{" "}
              <span className="font-mono text-[#FF8547]">.cmd</span>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-11 right-5 z-50 pointer-events-none">
          <div
            key={toast.id}
            className={`kova-toast-enter px-4 py-2.5 rounded-xl text-[13px] font-medium shadow-2xl border ${
              toast.tone === "error"
                ? "bg-[#1F0F14] border-rose-500/45 text-rose-200"
                : toast.tone === "success"
                  ? "bg-[#0D1A19] border-[#2DD4BF]/40 text-[#99F6E4]"
                  : "bg-[#161922] border-white/[0.12] text-[#E2E8F0]"
            }`}
          >
            {toast.text}
          </div>
        </div>
      )}
    </div>
  );
}
