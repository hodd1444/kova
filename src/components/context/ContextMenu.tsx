import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { create } from "zustand";
import { useShallow } from "zustand/react/shallow";
import {
  ChevronRight,
  Dices,
  ExternalLink,
  Eye,
  EyeOff,
  FolderOpen,
  Gamepad2,
  GitMerge,
  HardDrive,
  Heart,
  LayoutGrid,
  Play,
  RefreshCw,
  Search,
  Square,
  Tag as TagIcon,
  Trash2,
} from "lucide-react";
import { IconTag } from "@/components/icons/FlatIcons";
import { api, GAME_CATEGORIES, GAME_STATUSES, getStatusMeta } from "@/lib/api";
import { useGameStore } from "@/store/useGameStore";
import type { Game, GameCategory, GameStatus, Tag } from "@/types";

export type ContextMenuTarget =
  | { kind: "game"; gameId: string }
  | { kind: "tag"; tag: Tag }
  | { kind: "workspace" };

interface ContextMenuState {
  open: boolean;
  x: number;
  y: number;
  target: ContextMenuTarget | null;
  openMenu: (x: number, y: number, target: ContextMenuTarget) => void;
  closeMenu: () => void;
}

export const useContextMenuStore = create<ContextMenuState>((set) => ({
  open: false,
  x: 0,
  y: 0,
  target: null,
  openMenu: (x, y, target) => set({ open: true, x, y, target }),
  closeMenu: () => set({ open: false, target: null }),
}));

export function openGameContextMenu(e: React.MouseEvent, gameId: string) {
  e.preventDefault();
  e.stopPropagation();
  useContextMenuStore.getState().openMenu(e.clientX, e.clientY, { kind: "game", gameId });
}

export function openTagContextMenu(e: React.MouseEvent, tag: Tag) {
  e.preventDefault();
  e.stopPropagation();
  useContextMenuStore.getState().openMenu(e.clientX, e.clientY, { kind: "tag", tag });
}

export function ContextMenuHost() {
  const { open, x, y, target, openMenu, closeMenu } = useContextMenuStore();
  const menuRef = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<{
    left: number;
    top: number;
    origin: string;
    ready: boolean;
  }>({ left: x, top: y, origin: "top left", ready: false });
  const [submenu, setSubmenu] = useState<"status" | "category" | "tags" | null>(null);

  // Globally suppress WebView2 browser context menu ("Save as", "Inspect", "Print", etc.)
  // while keeping native copy/paste inside text inputs and textareas.
  useEffect(() => {
    const onGlobalContextMenu = (e: MouseEvent) => {
      const el = e.target as HTMLElement | null;
      if (
        el &&
        (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)
      ) {
        return;
      }
      // Suppress workspace context menu when a modal or onboarding wizard is open
      const st = useGameStore.getState();
      if (
        st.onboardingOpen ||
        st.commandPaletteOpen ||
        st.shortcutsModalOpen ||
        st.addManualModalOpen ||
        st.mergeSourceGameId ||
        st.quitConfirmGameId ||
        st.uninstallConfirmGameId ||
        st.profilesModalGameId
      ) {
        e.preventDefault();
        return;
      }
      e.preventDefault();
      openMenu(e.clientX, e.clientY, { kind: "workspace" });
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeMenu();
    };
    const onClose = () => closeMenu();

    window.addEventListener("contextmenu", onGlobalContextMenu);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onClose);
    window.addEventListener("blur", onClose);
    return () => {
      window.removeEventListener("contextmenu", onGlobalContextMenu);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onClose);
      window.removeEventListener("blur", onClose);
    };
  }, [closeMenu, openMenu]);

  useEffect(() => {
    setSubmenu(null);
  }, [open, target, x, y]);

  // Measure synchronously before paint, flip around cursor near screen edges,
  // and anchor transform-origin directly to the cursor corner.
  useLayoutEffect(() => {
    if (!open || !menuRef.current) {
      setLayout((prev) => (prev.ready ? { ...prev, ready: false } : prev));
      return;
    }
    const rect = menuRef.current.getBoundingClientRect();
    const pad = 8;
    const flipX = x + rect.width + pad > window.innerWidth;
    const flipY = y + rect.height + pad > window.innerHeight;

    const rawLeft = flipX ? x - rect.width : x;
    const rawTop = flipY ? y - rect.height : y;

    const left = Math.max(pad, Math.min(rawLeft, window.innerWidth - rect.width - pad));
    const top = Math.max(pad, Math.min(rawTop, window.innerHeight - rect.height - pad));
    const origin = `${flipY ? "bottom" : "top"} ${flipX ? "right" : "left"}`;

    setLayout({ left, top, origin, ready: true });
  }, [open, x, y, target]);

  if (!open || !target) return null;

  return (
    <div
      className="fixed inset-0 z-[100]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) closeMenu();
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        closeMenu();
      }}
    >
      <div
        ref={menuRef}
        key={`${x}-${y}-${target.kind}`}
        style={{
          left: layout.left,
          top: layout.top,
          transformOrigin: layout.origin,
          visibility: layout.ready ? "visible" : "hidden",
        }}
        className={`fixed w-[244px] rounded-xl glass-modal p-1.5 text-[12.5px] select-none ${
          layout.ready ? "ctx-menu-pop" : ""
        }`}
      >
        {target.kind === "game" && (
          <GameMenuItems
            gameId={target.gameId}
            submenu={submenu}
            setSubmenu={setSubmenu}
            menuLeft={layout.left}
            onClose={closeMenu}
          />
        )}
        {target.kind === "tag" && (
          <TagMenuItems tag={target.tag} onClose={closeMenu} />
        )}
        {target.kind === "workspace" && <WorkspaceMenuItems onClose={closeMenu} />}
      </div>
    </div>
  );
}

function GameMenuItems({
  gameId,
  submenu,
  setSubmenu,
  menuLeft,
  onClose,
}: {
  gameId: string;
  submenu: "status" | "category" | "tags" | null;
  setSubmenu: (s: "status" | "category" | "tags" | null) => void;
  menuLeft: number;
  onClose: () => void;
}) {
  const {
    games,
    tags,
    activeSession,
    launchGame,
    openGameDetail,
    updateGame,
    toggleGameTag,
    createTag,
    fetchGameMedia,
    setMergeSourceGameId,
    setQuitConfirmGameId,
    setUninstallConfirmGameId,
    showToast,
  } = useGameStore(
    useShallow((s) => ({
      games: s.games,
      tags: s.tags,
      activeSession: s.activeSession,
      launchGame: s.launchGame,
      openGameDetail: s.openGameDetail,
      updateGame: s.updateGame,
      toggleGameTag: s.toggleGameTag,
      createTag: s.createTag,
      fetchGameMedia: s.fetchGameMedia,
      setMergeSourceGameId: s.setMergeSourceGameId,
      setQuitConfirmGameId: s.setQuitConfirmGameId,
      setUninstallConfirmGameId: s.setUninstallConfirmGameId,
      showToast: s.showToast,
    }))
  );

  const [newTagInput, setNewTagInput] = useState("");
  const game: Game | undefined = games.find((g) => g.id === gameId);
  if (!game) return null;

  const isRunning = activeSession?.gameId === game.id;
  const openSubLeft = menuLeft + 440 > window.innerWidth;
  const gameTagIds = new Set(game.tags.map((t) => t.id));
  const TAG_COLORS = ["#FF5A36", "#2DD4BF", "#F59E0B", "#FB7185", "#14B8A6", "#FF8547"];

  const handleQuickCreateTag = async () => {
    const trimmed = newTagInput.trim();
    if (!trimmed) return;
    const existing = tags.find((t) => t.name.toLowerCase() === trimmed.toLowerCase());
    if (existing) {
      if (!gameTagIds.has(existing.id)) {
        await toggleGameTag(game.id, existing.id);
      }
      setNewTagInput("");
      return;
    }
    const color = TAG_COLORS[tags.length % TAG_COLORS.length];
    const created = await createTag(trimmed, color);
    if (created) {
      await toggleGameTag(game.id, created.id);
    }
    setNewTagInput("");
  };

  return (
    <div className="space-y-0.5">
      {/* Header Title */}
      <div className="px-2.5 py-1.5 text-[11px] font-semibold text-[#94A3B8] truncate border-b border-white/[0.07] mb-1">
        {game.title}
      </div>

      {/* Primary Play / Quit */}
      {isRunning ? (
        <MenuBtn
          icon={Square}
          label="Quit Game..."
          iconClass="text-rose-400 fill-rose-400"
          labelClass="text-rose-300 font-medium"
          onClick={() => {
            onClose();
            setQuitConfirmGameId(game.id);
          }}
        />
      ) : (
        <MenuBtn
          icon={Play}
          label="Launch Game"
          iconClass="text-[#FF5A36] fill-[#FF5A36]"
          labelClass="text-white font-medium"
          onClick={() => {
            onClose();
            void launchGame(game.id);
          }}
        />
      )}

      <MenuBtn
        icon={ExternalLink}
        label="Open Details"
        onClick={() => {
          onClose();
          openGameDetail(game.id);
        }}
      />

      <MenuDivider />

      {/* Favorite */}
      <MenuBtn
        icon={Heart}
        label={game.isFavorite ? "Remove from Favorites" : "Add to Favorites"}
        iconClass={game.isFavorite ? "text-rose-400 fill-rose-400" : "text-[#8B95A7]"}
        onClick={() => {
          onClose();
          void updateGame(game.id, { isFavorite: !game.isFavorite });
        }}
      />

      {/* Status Submenu */}
      <div
        className="relative"
        onMouseEnter={() => setSubmenu("status")}
      >
        <button
          type="button"
          onClick={() => setSubmenu(submenu === "status" ? null : "status")}
          className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[#E2E8F0] hover:bg-white/[0.09] transition-colors"
        >
          <span className="flex items-center gap-2.5">
            <span
              className="w-2.5 h-2.5 rounded-full ml-0.5"
              style={{ backgroundColor: getStatusMeta(game.status).color }}
            />
            <span>Status</span>
          </span>
          <ChevronRight className="w-3.5 h-3.5 text-[#6E788C]" />
        </button>

        {submenu === "status" && (
          <div
            className={`absolute top-0 w-44 rounded-xl glass-modal p-1.5 space-y-0.5 z-10 ${
              openSubLeft ? "right-full mr-1.5" : "left-full ml-1.5"
            }`}
          >
            {GAME_STATUSES.map((st) => (
              <button
                key={st.id}
                onClick={() => {
                  onClose();
                  void updateGame(game.id, { status: st.id as GameStatus });
                }}
                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                  game.status === st.id
                    ? "bg-[#FF5A36]/16 text-white font-medium"
                    : "text-[#CBD5E1] hover:bg-white/[0.08]"
                }`}
              >
                <span className="flex items-center gap-2">
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: st.color }}
                  />
                  {st.label}
                </span>
                {game.status === st.id && <span className="text-[10px] text-[#FF7152]">✓</span>}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Tags Submenu */}
      <div
        className="relative"
        onMouseEnter={() => setSubmenu("tags")}
      >
        <button
          type="button"
          onClick={() => setSubmenu(submenu === "tags" ? null : "tags")}
          className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[#E2E8F0] hover:bg-white/[0.09] transition-colors"
        >
          <span className="flex items-center gap-2.5">
            <IconTag className="w-3.5 h-3.5 text-[#8B95A7]" />
            <span>Tags</span>
          </span>
          <span className="flex items-center gap-1.5">
            {game.tags.length > 0 && (
              <span className="text-[11px] text-[#8E96A4] tabular-nums">{game.tags.length}</span>
            )}
            <ChevronRight className="w-3.5 h-3.5 text-[#6E788C]" />
          </span>
        </button>

        {submenu === "tags" && (
          <div
            className={`absolute top-0 w-52 rounded-xl glass-modal p-1.5 space-y-1 z-10 ${
              openSubLeft ? "right-full mr-1.5" : "left-full ml-1.5"
            }`}
            onMouseDown={(e) => e.stopPropagation()}
          >
            {tags.length > 0 ? (
              <div className="max-h-48 overflow-y-auto space-y-0.5 no-scrollbar">
                {tags.map((t) => {
                  const hasTag = gameTagIds.has(t.id);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => void toggleGameTag(game.id, t.id)}
                      className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                        hasTag
                          ? "bg-[#1C202B] text-white font-medium"
                          : "text-[#CBD5E1] hover:bg-white/[0.08]"
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <IconTag
                          className="w-3.5 h-3.5 shrink-0"
                          style={{ color: t.color }}
                        />
                        <span className="truncate">{t.name}</span>
                      </span>
                      {hasTag && <span className="text-[11px] text-[#FF7152] shrink-0">✓</span>}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="px-2.5 py-1 text-[11.5px] text-[#7D879A]">No tags yet</div>
            )}

            <div className="pt-1 border-t border-white/[0.08]">
              <input
                value={newTagInput}
                onChange={(e) => setNewTagInput(e.target.value)}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void handleQuickCreateTag();
                  }
                }}
                placeholder="New tag + Enter..."
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#0C0E13] border border-white/[0.1] focus:border-[#FF5A36]/60 text-[12px] text-white placeholder-[#7D879A] outline-none"
              />
            </div>
          </div>
        )}
      </div>

      {/* Category Submenu */}
      <div
        className="relative"
        onMouseEnter={() => setSubmenu("category")}
      >
        <button
          type="button"
          onClick={() => setSubmenu(submenu === "category" ? null : "category")}
          className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[#E2E8F0] hover:bg-white/[0.09] transition-colors"
        >
          <span className="flex items-center gap-2.5">
            <Gamepad2 className="w-3.5 h-3.5 text-[#8B95A7]" />
            <span>Classify As</span>
          </span>
          <ChevronRight className="w-3.5 h-3.5 text-[#6E788C]" />
        </button>

        {submenu === "category" && (
          <div
            className={`absolute top-0 w-40 rounded-xl glass-modal p-1.5 space-y-0.5 z-10 ${
              openSubLeft ? "right-full mr-1.5" : "left-full ml-1.5"
            }`}
          >
            {GAME_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                onClick={() => {
                  onClose();
                  void updateGame(game.id, {
                    category: cat.id as GameCategory,
                    excludeFromTracking: cat.id !== "game" ? true : game.excludeFromTracking,
                  });
                }}
                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                  game.category === cat.id
                    ? "bg-[#FF5A36]/16 text-white font-medium"
                    : "text-[#CBD5E1] hover:bg-white/[0.08]"
                }`}
              >
                <span>{cat.label}</span>
                {game.category === cat.id && <span className="text-[10px] text-[#FF7152]">✓</span>}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Exclude from Tracking */}
      <MenuBtn
        icon={game.excludeFromTracking ? Eye : EyeOff}
        label={game.excludeFromTracking ? "Enable Playtime Tracking" : "Exclude from Tracking"}
        iconClass={game.excludeFromTracking ? "text-emerald-400" : "text-amber-400"}
        onClick={() => {
          onClose();
          const next = !game.excludeFromTracking;
          void updateGame(game.id, { excludeFromTracking: next });
          showToast(
            next
              ? `Excluded ${game.title} from tracking`
              : `Re-enabled tracking for ${game.title}`,
            "info"
          );
        }}
      />

      <MenuDivider />

      {game.installDir && (
        <MenuBtn
          icon={FolderOpen}
          label="Open Install Folder"
          onClick={() => {
            onClose();
            void api.openInstallFolder(game.id).catch((err) => showToast(String(err), "error"));
          }}
        />
      )}

      <MenuBtn
        icon={RefreshCw}
        label="Refresh Artwork"
        onClick={() => {
          onClose();
          void fetchGameMedia(game.id, true);
        }}
      />

      <MenuBtn
        icon={GitMerge}
        label="Merge Duplicate..."
        onClick={() => {
          onClose();
          setMergeSourceGameId(game.id);
        }}
      />

      <MenuDivider />

      {game.isInstalled && (
        <MenuBtn
          icon={HardDrive}
          label="Uninstall from PC..."
          iconClass="text-amber-400"
          labelClass="text-amber-300"
          onClick={() => {
            onClose();
            setUninstallConfirmGameId(game.id);
          }}
        />
      )}

      <MenuBtn
        icon={EyeOff}
        label="Hide from Library"
        iconClass="text-rose-400"
        labelClass="text-rose-300"
        onClick={() => {
          onClose();
          void updateGame(game.id, { isHidden: true });
        }}
      />
    </div>
  );
}

function TagMenuItems({ tag, onClose }: { tag: Tag; onClose: () => void }) {
  const { setTagFilter, deleteTag } = useGameStore(
    useShallow((s) => ({ setTagFilter: s.setTagFilter, deleteTag: s.deleteTag }))
  );
  return (
    <div className="space-y-0.5">
      <div className="px-2.5 py-1.5 text-[11px] font-semibold text-[#94A3B8] truncate border-b border-white/[0.07] mb-1">
        #{tag.name}
      </div>
      <MenuBtn
        icon={TagIcon}
        label="Filter Library by Tag"
        onClick={() => {
          onClose();
          setTagFilter(tag.id);
        }}
      />
      <MenuBtn
        icon={Trash2}
        label="Delete Tag"
        iconClass="text-rose-400"
        labelClass="text-rose-300"
        onClick={() => {
          onClose();
          void deleteTag(tag.id);
        }}
      />
    </div>
  );
}

function WorkspaceMenuItems({ onClose }: { onClose: () => void }) {
  const {
    games,
    viewMode,
    scanLaunchers,
    setCommandPaletteOpen,
    setAddManualModalOpen,
    setViewMode,
    openGameDetail,
    showToast,
  } = useGameStore(
    useShallow((s) => ({
      games: s.games,
      viewMode: s.viewMode,
      scanLaunchers: s.scanLaunchers,
      setCommandPaletteOpen: s.setCommandPaletteOpen,
      setAddManualModalOpen: s.setAddManualModalOpen,
      setViewMode: s.setViewMode,
      openGameDetail: s.openGameDetail,
      showToast: s.showToast,
    }))
  );

  return (
    <div className="space-y-0.5">
      <MenuBtn
        icon={Search}
        label="Command Palette (Ctrl+K)"
        onClick={() => {
          onClose();
          setCommandPaletteOpen(true);
        }}
      />
      <MenuBtn
        icon={RefreshCw}
        label="Scan PC Launchers"
        onClick={() => {
          onClose();
          void scanLaunchers();
        }}
      />
      <MenuBtn
        icon={Gamepad2}
        label="Add Custom Game..."
        onClick={() => {
          onClose();
          setAddManualModalOpen(true);
        }}
      />
      <MenuDivider />
      <MenuBtn
        icon={Dices}
        label="Pick Random Backlog Game"
        onClick={() => {
          onClose();
          const pool = games.filter(
            (g) => g.category === "game" && g.status === "backlog" && g.isInstalled
          );
          const list = pool.length > 0 ? pool : games.filter((g) => g.category === "game");
          if (list.length === 0) {
            showToast("No games in library yet", "info");
            return;
          }
          const pick = list[Math.floor(Math.random() * list.length)];
          openGameDetail(pick.id);
          showToast(`Tonight's pick: ${pick.title}`, "success");
        }}
      />
      <MenuBtn
        icon={LayoutGrid}
        label={viewMode === "grid" ? "Switch to Compact List" : "Switch to Cover Grid"}
        onClick={() => {
          onClose();
          setViewMode(viewMode === "grid" ? "list" : "grid");
        }}
      />
      <MenuDivider />
      <MenuBtn
        icon={EyeOff}
        label="Hide to System Tray"
        onClick={() => {
          onClose();
          void api.hideToTray();
        }}
      />
    </div>
  );
}

function MenuBtn({
  icon: Icon,
  label,
  iconClass = "text-[#8B95A7]",
  labelClass = "text-[#E2E8F0]",
  onClick,
}: {
  icon: typeof Play;
  label: string;
  iconClass?: string;
  labelClass?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg hover:bg-white/[0.09] transition-colors text-left"
    >
      <Icon className={`w-3.5 h-3.5 shrink-0 ${iconClass}`} />
      <span className={`truncate ${labelClass}`}>{label}</span>
    </button>
  );
}

function MenuDivider() {
  return <div className="my-1 border-t border-white/[0.08]" />;
}
