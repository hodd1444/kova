import { useShallow } from "zustand/react/shallow";
import { useGameStore } from "@/store/useGameStore";

function KeyPill({ children, armed = false }: { children: string; armed?: boolean }) {
  return (
    <kbd
      className={`kova-keycap inline-flex items-center justify-center h-[20px] px-1.5 text-[10.5px] font-medium rounded border font-mono leading-none ${
        armed
          ? "kova-keycap-armed"
          : "bg-[var(--bg-surface)] text-[#CBD5E1] border-white/[0.1]"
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
    <footer className="h-8 shrink-0 px-3.5 border-t border-white/[0.06] sidebar-bg flex items-center justify-between text-[12px] text-[#9AA4B6] select-none">
      <div className="flex items-center gap-3.5 overflow-hidden">
        {commandPaletteOpen ? (
          <>
            <span className="inline-flex items-center gap-1.5 h-5">
              <KeyPill>↑↓</KeyPill>
              <span className="leading-normal -translate-y-[0.5px]">Select</span>
            </span>
            <span className="inline-flex items-center gap-1.5 h-5">
              <KeyPill>Enter</KeyPill>
              <span className="leading-normal -translate-y-[0.5px]">Open / Run</span>
            </span>
            <span className="inline-flex items-center gap-1.5 h-5">
              <KeyPill>Shift+Enter</KeyPill>
              <span className="leading-normal -translate-y-[0.5px]">Instant Play</span>
            </span>
            <span className="inline-flex items-center gap-1.5 h-5">
              <KeyPill>Esc</KeyPill>
              <span className="leading-normal -translate-y-[0.5px]">Close</span>
            </span>
          </>
        ) : selectedGameId ? (
          <>
            <span className="inline-flex items-center gap-1.5 h-5">
              <KeyPill>Enter</KeyPill>
              <span className="leading-normal -translate-y-[0.5px]">
                {isDetailRunning ? "Quit Game" : "Play"}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5 h-5">
              <KeyPill>N</KeyPill>
              <span className="leading-normal -translate-y-[0.5px]">Notes</span>
            </span>
            <span className="inline-flex items-center gap-1.5 h-5">
              <KeyPill>B</KeyPill>
              <span className="leading-normal -translate-y-[0.5px]">Backup Save</span>
            </span>
            <span className="inline-flex items-center gap-1.5 h-5">
              <KeyPill>F</KeyPill>
              <span className="leading-normal -translate-y-[0.5px]">Favorite</span>
            </span>
            <span className="inline-flex items-center gap-1.5 h-5">
              <KeyPill>S</KeyPill>
              <span className="leading-normal -translate-y-[0.5px]">Status</span>
            </span>
            <span className="inline-flex items-center gap-1.5 h-5">
              <KeyPill>Esc</KeyPill>
              <span className="leading-normal -translate-y-[0.5px]">Back</span>
            </span>
          </>
        ) : activeSection === "library" || activeSection === "recent" ? (
          <>
            <span className="inline-flex items-center gap-1.5 h-5 shrink-0">
              <KeyPill armed={altQuickLaunchArmed}>Alt+1–9</KeyPill>
              <span className="leading-normal -translate-y-[0.5px]">Direct Launch</span>
            </span>
            <span className="inline-flex items-center gap-1.5 h-5 shrink-0">
              <KeyPill>P</KeyPill>
              <span className="leading-normal -translate-y-[0.5px]">Resume Last</span>
            </span>
            <span className="hidden md:inline-flex items-center gap-1.5 h-5 shrink-0">
              <KeyPill>{globalHotkey}</KeyPill>
              <span className="leading-normal -translate-y-[0.5px]">Global Overlay</span>
            </span>
            <span className="hidden lg:inline-flex items-center gap-1.5 h-5 shrink-0">
              <KeyPill>Shift+Enter</KeyPill>
              <span className="leading-normal -translate-y-[0.5px]">Play</span>
            </span>
            <span className="inline-flex items-center gap-1.5 h-5 shrink-0">
              <KeyPill>/</KeyPill>
              <span className="leading-normal -translate-y-[0.5px]">Search</span>
            </span>
          </>
        ) : (
          <>
            <span className="inline-flex items-center gap-1.5 h-5">
              <KeyPill armed={altQuickLaunchArmed}>Alt+1–9</KeyPill>
              <span className="leading-normal -translate-y-[0.5px]">Direct Launch</span>
            </span>
            <span className="inline-flex items-center gap-1.5 h-5">
              <KeyPill>{globalHotkey}</KeyPill>
              <span className="leading-normal -translate-y-[0.5px]">Global Overlay</span>
            </span>
            <span className="inline-flex items-center gap-1.5 h-5">
              <KeyPill>1–5</KeyPill>
              <span className="leading-normal -translate-y-[0.5px]">Views</span>
            </span>
          </>
        )}
      </div>

      <div className="flex items-center gap-3 shrink-0 tabular-nums text-[#9AA4B6]">
        <button
          type="button"
          onClick={() => setShortcutsModalOpen(true)}
          className="inline-flex items-center gap-1.5 h-5 text-[#9AA4B6] hover:text-white transition-colors"
          title="Keyboard & Mouse Shortcuts (?)"
        >
          <KeyPill>?</KeyPill>
          <span className="leading-normal -translate-y-[0.5px]">Shortcuts</span>
        </button>
        <span className="text-[#8E96A4] leading-normal -translate-y-[0.5px]">
          {gameCount} indexed
        </span>
      </div>
    </footer>
  );
}
