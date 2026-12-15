import { useEffect } from "react";
import { GAME_STATUSES } from "@/lib/api";
import { useContextMenuStore } from "@/components/context/ContextMenu";
import {
  selectFilteredGames,
  selectRecentlyPlayedGames,
  useGameStore,
} from "@/store/useGameStore";
import type { GameStatus } from "@/types";

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

function getGridColumnCount(): number {
  const grid = document.getElementById("game-library-grid");
  if (!grid) return 1;
  const style = window.getComputedStyle(grid);
  const cols = style.gridTemplateColumns.split(" ").filter(Boolean).length;
  return Math.max(1, cols);
}

/**
 * Global keyboard-first controller for Kova:
 * - Alt+1..9   : Direct launch 1st–9th most recently played game from anywhere!
 * - Hold Alt   : Illuminates quick-launch keycap badges on Jump Back In cards
 * - P          : Instant resume #1 last-played game (from Library / Recent)
 * - [          : Toggle compact sidebar rail
 * - Ctrl+K / / : Open Command Palette
 * - 1-5        : Switch primary views (Library, Recent, Analytics, Toolbox, Apps)
 * - Esc        : Close modals or return from Detail View to Library
 * - Arrows/HJKL: 2D spatial grid navigation
 * - Enter      : Open focused game (in Library) or Play (in Detail)
 * - Shift+Enter: Instant launch focused game from Library
 * - F / S / N / B : Favorite, Status, Notes, Save Backup
 */
export function useKeyboardNav() {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const state = useGameStore.getState();

      // Block global shortcuts during onboarding wizard
      if (state.onboardingOpen) return;

      const modalOpen = Boolean(
        state.commandPaletteOpen ||
          state.shortcutsModalOpen ||
          state.addManualModalOpen ||
          state.mergeSourceGameId ||
          state.quitConfirmGameId ||
          state.uninstallConfirmGameId ||
          state.profilesModalGameId
      );

      // Escape dismisses open context menu first without leaking into underlying views
      if (e.key === "Escape" && useContextMenuStore.getState().open) {
        e.preventDefault();
        useContextMenuStore.getState().closeMenu();
        return;
      }

      // Arm quick-launch badges when holding Alt (outside modals & typing)
      if (e.key === "Alt" && !modalOpen && !isTypingTarget(e.target)) {
        if (!state.altQuickLaunchArmed) {
          state.setAltQuickLaunchArmed(true);
        }
        return;
      }

      // Always allow Ctrl+K to toggle Command Palette
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        state.setCommandPaletteOpen(!state.commandPaletteOpen);
        return;
      }

      // Back/Forward History (Alt+Left / Alt+Right / BrowserBack / BrowserForward)
      if (!modalOpen && !isTypingTarget(e.target)) {
        if ((e.altKey && e.key === "ArrowLeft") || e.key === "BrowserBack") {
          e.preventDefault();
          state.setAltQuickLaunchArmed(false);
          state.goBack();
          return;
        }
        if ((e.altKey && e.key === "ArrowRight") || e.key === "BrowserForward") {
          e.preventDefault();
          state.setAltQuickLaunchArmed(false);
          state.goForward();
          return;
        }
      }

      if (e.altKey && !e.ctrlKey && !e.metaKey && !isTypingTarget(e.target) && !modalOpen) {
        const digitMatch = /^Digit([1-9])$/.exec(e.code);
        const digit = digitMatch ? parseInt(digitMatch[1], 10) : /^[1-9]$/.test(e.key) ? parseInt(e.key, 10) : 0;
        if (digit >= 1 && digit <= 9) {
          e.preventDefault();
          const recent = selectRecentlyPlayedGames(state.games, 9);
          const target = recent[digit - 1];
          state.setAltQuickLaunchArmed(false);
          if (target) {
            void state.launchGame(target.id);
          } else {
            state.showToast(`No recent game in slot ${digit}`, "info");
          }
          return;
        }
      }

      // Toggle Keyboard Shortcuts Cheat Sheet with '?'
      if (
        e.key === "?" &&
        !e.ctrlKey &&
        !e.altKey &&
        !e.metaKey &&
        !isTypingTarget(e.target) &&
        !state.commandPaletteOpen &&
        !state.addManualModalOpen &&
        !state.mergeSourceGameId &&
        !state.quitConfirmGameId &&
        !state.uninstallConfirmGameId &&
        !state.profilesModalGameId
      ) {
        e.preventDefault();
        state.setShortcutsModalOpen(!state.shortcutsModalOpen);
        return;
      }

      // Let Command Palette & modals handle their own keys
      if (modalOpen) {
        if (e.key === "Escape") {
          state.setCommandPaletteOpen(false);
          state.setShortcutsModalOpen(false);
          state.setDroppedExePath(null);
          state.setAddManualModalOpen(false);
          state.setMergeSourceGameId(null);
          state.setQuitConfirmGameId(null);
          state.setUninstallConfirmGameId(null);
          state.setProfilesModalGameId(null);
        }
        return;
      }

      // Escape out of inputs blurs them cleanly
      if (isTypingTarget(e.target)) {
        if (e.key === "Escape" && e.target instanceof HTMLElement) {
          e.target.blur();
        }
        return;
      }

      // Ignore modified combos (Ctrl+F, Ctrl+S, Ctrl+C, etc.) for single-key shortcuts below
      const noMods = !e.ctrlKey && !e.altKey && !e.metaKey;

      // '/' opens Command Palette immediately
      if (noMods && e.key === "/") {
        e.preventDefault();
        state.setCommandPaletteOpen(true);
        return;
      }

      // '[' toggles responsive compact sidebar rail
      if (noMods && e.key === "[") {
        e.preventDefault();
        state.toggleSidebarCollapsed();
        return;
      }

      // View shortcuts 1-5
      if (noMods) {
        if (e.key === "1") {
          state.setSection("library");
          return;
        }
        if (e.key === "2") {
          state.setSection("recent");
          return;
        }
        if (e.key === "3") {
          state.setSection("analytics");
          return;
        }
        if (e.key === "4") {
          state.setSection("toolbox");
          return;
        }
        if (e.key === "5") {
          state.setSection("software");
          return;
        }
      }

      // Game Detail View hotkeys
      if (state.selectedGameId) {
        const game = state.games.find((g) => g.id === state.selectedGameId);
        if (!game) return;

        if (!noMods) return;

        if (e.key === "Escape") {
          e.preventDefault();
          state.openGameDetail(null);
          return;
        }
        if (e.key === "Backspace") {
          e.preventDefault();
          if (state.navHistoryIndex > 0) {
            state.goBack();
          } else {
            state.openGameDetail(null);
          }
          return;
        }
        if (e.key === "Enter") {
          e.preventDefault();
          void state.launchGame(game.id);
          return;
        }
        if (e.key.toLowerCase() === "f") {
          e.preventDefault();
          void state.updateGame(game.id, { isFavorite: !game.isFavorite });
          return;
        }
        if (e.key.toLowerCase() === "n") {
          e.preventDefault();
          window.dispatchEvent(new CustomEvent("kova:focus-notes"));
          return;
        }
        if (e.key.toLowerCase() === "b") {
          e.preventDefault();
          window.dispatchEvent(new CustomEvent("kova:snapshot-save"));
          return;
        }
        if (e.key.toLowerCase() === "s") {
          e.preventDefault();
          const idx = GAME_STATUSES.findIndex((s) => s.id === game.status);
          const next = GAME_STATUSES[(idx + 1) % GAME_STATUSES.length].id as GameStatus;
          void state.updateGame(game.id, { status: next });
          return;
        }
        return;
      }

      if (!noMods) return;

      // Escape clears bulk selection in Library
      if (e.key === "Escape" && (state.selectionMode || state.selectedIds.length > 0)) {
        e.preventDefault();
        state.clearSelection();
        return;
      }

      // 'P' instantly resumes #1 last-played game from Library / Recent
      if (
        e.key.toLowerCase() === "p" &&
        (state.activeSection === "library" || state.activeSection === "recent")
      ) {
        const latest = selectRecentlyPlayedGames(state.games, 1)[0];
        if (latest) {
          e.preventDefault();
          void state.launchGame(latest.id);
          return;
        }
      }

      // Library / Recent / Software Grid Navigation
      if (
        state.activeSection === "library" ||
        state.activeSection === "recent" ||
        state.activeSection === "software"
      ) {
        const list = selectFilteredGames(state);
        if (list.length === 0) return;

        const cols = state.viewMode === "grid" ? getGridColumnCount() : 1;
        const cur = Math.min(state.focusedIndex, list.length - 1);

        if (e.key === "ArrowRight" || e.key.toLowerCase() === "l") {
          e.preventDefault();
          state.setFocusedIndex(Math.min(list.length - 1, cur + 1), true);
        } else if (e.key === "ArrowLeft" || e.key.toLowerCase() === "h") {
          e.preventDefault();
          state.setFocusedIndex(Math.max(0, cur - 1), true);
        } else if (e.key === "ArrowDown" || e.key.toLowerCase() === "j") {
          e.preventDefault();
          state.setFocusedIndex(Math.min(list.length - 1, cur + cols), true);
        } else if (e.key === "ArrowUp" || e.key.toLowerCase() === "k") {
          e.preventDefault();
          state.setFocusedIndex(Math.max(0, cur - cols), true);
        } else if (e.key === "Enter") {
          e.preventDefault();
          const targetGame = list[cur];
          if (!targetGame) return;
          if (e.shiftKey) {
            void state.launchGame(targetGame.id);
          } else {
            state.openGameDetail(targetGame.id);
          }
        } else if (e.key.toLowerCase() === "f") {
          e.preventDefault();
          const targetGame = list[cur];
          if (targetGame) {
            void state.updateGame(targetGame.id, { isFavorite: !targetGame.isFavorite });
          }
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === "Alt" && useGameStore.getState().altQuickLaunchArmed) {
        useGameStore.getState().setAltQuickLaunchArmed(false);
      }
    };

    const onBlur = () => {
      if (useGameStore.getState().altQuickLaunchArmed) {
        useGameStore.getState().setAltQuickLaunchArmed(false);
      }
    };

    // Mouse side buttons (Back = button 3, Forward = button 4)
    const onMouseUp = (e: MouseEvent) => {
      if (e.button !== 3 && e.button !== 4) return;
      const state = useGameStore.getState();
      const anyModal = Boolean(
        state.onboardingOpen ||
          state.commandPaletteOpen ||
          state.shortcutsModalOpen ||
          state.addManualModalOpen ||
          state.mergeSourceGameId ||
          state.quitConfirmGameId ||
          state.uninstallConfirmGameId ||
          state.profilesModalGameId
      );
      if (anyModal) return;
      e.preventDefault();
      if (e.button === 3) {
        state.goBack();
      } else if (e.button === 4) {
        state.goForward();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    window.addEventListener("mouseup", onMouseUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, []);
}
