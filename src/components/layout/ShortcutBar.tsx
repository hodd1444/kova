import { useShallow } from "zustand/react/shallow";
import { useGameStore } from "@/store/useGameStore";

function KeyPill({ children, armed = false }: { children: string; armed?: boolean }) {
  return (
    <kbd
      className={`kova-keycap px-1.5 py-0.5 text-[9.5px] font-medium rounded border font-mono ${
        armed
          ? "kova-keycap-armed"
          : "bg-white/[0.06] text-[#CBD5E1] border-white/[0.08]"
      }`}
    >
      {children}
    </kbd>
  );
}

export function ShortcutBar() {
  const {
    selectedGameId,
    activeGameId,
    commandPaletteOpen,
    activeSection,
    gameCount,
    altQuickLaunchArmed,
    globalHotkey,
    setShortcutsModalOpen,
  } = useGameStore(
    useShallow((s) => ({
      selectedGameId: s.selectedGameId,
      activeGameId: s.activeSession?.gameId ?? null,
      commandPaletteOpen: s.commandPaletteOpen,
      activeSection: s.activeSection,
      gameCount: s.games.length,
      altQuickLaunchArmed: s.altQuickLaunchArmed,
      globalHotkey: s.settings?.globalHotkey || "Ctrl+Alt+Space",
      setShortcutsModalOpen: s.setShortcutsModalOpen,
    }))
  );

  const isDetailRunning = Boolean(selectedGameId && activeGameId === selectedGameId);

  return (
    <footer className="h-7.5 shrink-0 px-3.5 border-t border-white/[0.06] sidebar-bg flex items-center justify-between text-[11.5px] text-[#8E96A4] select-none">
      <div className="flex items-center gap-3.5 overflow-hidden">
        {commandPaletteOpen ? (
          <>
            <span className="flex items-center gap-1.5">
              <KeyPill>↑↓</KeyPill> Select
            </span>
            <span className="flex items-center gap-1.5">
              <KeyPill>Enter</KeyPill> Open / Run
            </span>
            <span className="flex items-center gap-1.5">
              <KeyPill>Shift+Enter</KeyPill> Instant Play
            </span>
            <span className="flex items-center gap-1.5">
              <KeyPill>Esc</KeyPill> Close
            </span>
          </>
        ) : selectedGameId ? (
          <>
            <span className="flex items-center gap-1.5">
              <KeyPill>Enter</KeyPill> {isDetailRunning ? "Quit Game" : "Play"}
            </span>
            <span className="flex items-center gap-1.5">
              <KeyPill>N</KeyPill> Notes
            </span>
            <span className="flex items-center gap-1.5">
              <KeyPill>B</KeyPill> Backup Save
            </span>
            <span className="flex items-center gap-1.5">
              <KeyPill>F</KeyPill> Favorite
            </span>
            <span className="flex items-center gap-1.5">
              <KeyPill>S</KeyPill> Status
            </span>
            <span className="flex items-center gap-1.5">
              <KeyPill>Esc</KeyPill> Back
            </span>
          </>
        ) : activeSection === "library" || activeSection === "recent" ? (
          <>
            <span className="flex items-center gap-1.5 shrink-0">
              <KeyPill armed={altQuickLaunchArmed}>Alt+1–9</KeyPill> Direct Launch
            </span>
            <span className="flex items-center gap-1.5 shrink-0">
              <KeyPill>P</KeyPill> Resume Last
            </span>
            <span className="hidden md:flex items-center gap-1.5 shrink-0">
              <KeyPill>{globalHotkey}</KeyPill> Global Overlay
            </span>
            <span className="hidden lg:flex items-center gap-1.5 shrink-0">
              <KeyPill>Shift+Enter</KeyPill> Play
            </span>
            <span className="flex items-center gap-1.5 shrink-0">
              <KeyPill>/</KeyPill> Search
            </span>
          </>
        ) : (
          <>
            <span className="flex items-center gap-1.5">
              <KeyPill armed={altQuickLaunchArmed}>Alt+1–9</KeyPill> Direct Launch
            </span>
            <span className="flex items-center gap-1.5">
              <KeyPill>{globalHotkey}</KeyPill> Global Overlay
            </span>
            <span className="flex items-center gap-1.5">
              <KeyPill>1–5</KeyPill> Views
            </span>
          </>
        )}
      </div>

      <div className="flex items-center gap-3 shrink-0 tabular-nums text-[#8E96A4]">
        <button
          type="button"
          onClick={() => setShortcutsModalOpen(true)}
          className="inline-flex items-center gap-1.5 text-[#8E96A4] hover:text-white transition-colors"
          title="Keyboard & Mouse Shortcuts (?)"
        >
          <KeyPill>?</KeyPill>
          <span>Shortcuts</span>
        </button>
        <span>{gameCount} indexed</span>
      </div>
    </footer>
  );
}
