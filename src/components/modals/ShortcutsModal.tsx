import { Keyboard, X } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { useGameStore } from "@/store/useGameStore";

interface ShortcutItem {
  keys: string[];
  label: string;
}

interface ShortcutGroup {
  title: string;
  accent: string;
  items: ShortcutItem[];
}

export function ShortcutsModal() {
  const { setShortcutsModalOpen, globalHotkey } = useGameStore(
    useShallow((s) => ({
      setShortcutsModalOpen: s.setShortcutsModalOpen,
      globalHotkey: s.settings?.globalHotkey || "Ctrl+Alt+Space",
    }))
  );

  const groups: ShortcutGroup[] = [
    {
      title: "Quick Launch",
      accent: "#FF5A36",
      items: [
        { keys: ["Alt", "1–9"], label: "Direct launch 1st–9th recently played game" },
        { keys: ["Hold Alt"], label: "Highlight quick-launch keycap badges" },
        { keys: ["P"], label: "Instantly resume #1 last-played game" },
        { keys: [globalHotkey], label: "Summon floating Spotlight overlay anywhere" },
        { keys: ["Shift", "Enter"], label: "Launch focused library game immediately" },
      ],
    },
    {
      title: "Navigation & History",
      accent: "#2DD4BF",
      items: [
        { keys: ["Alt", "←"], label: "Go back (or Mouse Back side button)" },
        { keys: ["Alt", "→"], label: "Go forward (or Mouse Forward side button)" },
        { keys: ["Ctrl", "K"], label: "Open Command Palette (or press /)" },
        { keys: ["1–5"], label: "Switch views (Library, Recent, Analytics, Toolbox, Apps)" },
        { keys: ["["], label: "Collapse / expand sidebar rail" },
        { keys: ["?"], label: "Toggle this shortcuts cheat sheet" },
      ],
    },
    {
      title: "Library Grid",
      accent: "#FF8547",
      items: [
        { keys: ["↑ ↓ ← →"], label: "Spatial grid navigation (or H J K L)" },
        { keys: ["Enter"], label: "Open focused game details" },
        { keys: ["F"], label: "Toggle Favorite on focused game" },
        { keys: ["Ctrl", "Click"], label: "Multi-select cards for batch editing" },
        { keys: ["Drop .exe"], label: "Drag & drop .exe or .lnk onto Kova to import" },
      ],
    },
    {
      title: "Game Detail View",
      accent: "#5EEAD4",
      items: [
        { keys: ["Enter"], label: "Play game (or Quit if running)" },
        { keys: ["Ctrl", "V"], label: "Paste custom cover art from clipboard" },
        { keys: ["F"], label: "Toggle Favorite" },
        { keys: ["S"], label: "Cycle play status" },
        { keys: ["N"], label: "Jump to Markdown notes" },
        { keys: ["B"], label: "Create save game backup snapshot" },
        { keys: ["Esc"], label: "Return to Library (or Backspace for History Back)" },
      ],
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/68 p-4 kova-backdrop-enter"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setShortcutsModalOpen(false);
      }}
    >
      <div className="w-[780px] max-w-[94vw] max-h-[86vh] rounded-2xl glass-modal flex flex-col overflow-hidden kova-modal-enter">
        {/* Header */}
        <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#181C26] border border-white/[0.08] text-[#F4F5F7] flex items-center justify-center shrink-0">
              <Keyboard className="w-4.5 h-4.5" />
            </div>
            <div>
              <h2 className="text-[15px] font-bold text-white tracking-tight">
                Keyboard &amp; Mouse Shortcuts
              </h2>
              <p className="text-[12px] text-[#8E96A4]">
                Navigate, launch, and manage your entire library without lifting your hands
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShortcutsModalOpen(false)}
            className="p-1.5 rounded-lg text-[#8E96A4] hover:text-white hover:bg-white/[0.08] btn-tactile"
            title="Close (Esc or ?)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 2-Column Shortcut Grid */}
        <div className="p-6 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-5">
          {groups.map((group) => (
            <div
              key={group.title}
              className="p-4 rounded-xl bg-white/[0.025] border border-white/[0.07] space-y-3"
            >
              <div className="flex items-center gap-2">
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: group.accent }}
                />
                <h3 className="text-[12px] font-bold uppercase tracking-wider text-[#E2E8F0]">
                  {group.title}
                </h3>
              </div>
              <div className="space-y-2">
                {group.items.map((item) => (
                  <div
                    key={item.label}
                    className="flex items-center justify-between gap-3 text-[12.5px]"
                  >
                    <span className="text-[#B8C2D4] leading-snug">{item.label}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      {item.keys.map((k, idx) => (
                        <span key={k} className="inline-flex items-center gap-1">
                          {idx > 0 && <span className="text-[10px] text-[#5C6474]">+</span>}
                          <kbd className="px-1.5 py-0.5 rounded-md bg-white/[0.08] border border-white/[0.14] text-[11px] font-mono font-semibold text-white">
                            {k}
                          </kbd>
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-white/[0.06] bg-black/25 flex items-center justify-between text-[11.5px] text-[#7A8294]">
          <span>Tip: Press ? anytime (outside text fields) to toggle this reference.</span>
          <button
            type="button"
            onClick={() => setShortcutsModalOpen(false)}
            className="px-3 py-1 rounded-lg bg-white/[0.07] hover:bg-white/[0.13] text-white font-medium btn-tactile"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
