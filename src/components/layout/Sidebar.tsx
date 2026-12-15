import { useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  AppWindow,
  BarChart3,
  Clock,
  Gamepad2,
  LayoutGrid,
  Plus,
  Settings,
  Tag as TagIcon,
  Wrench,
} from "lucide-react";
import { GAME_STATUSES, PROVIDERS } from "@/lib/api";
import { LauncherLogo } from "@/components/icons/BrandIcons";
import { openTagContextMenu } from "@/components/context/ContextMenu";
import { useGameStore } from "@/store/useGameStore";
import type { NavSection } from "@/types";

const NAV_ITEMS: { id: NavSection; label: string; icon: typeof LayoutGrid; keyHint: string }[] = [
  { id: "library", label: "Home & Library", icon: LayoutGrid, keyHint: "1" },
  { id: "recent", label: "Last Played", icon: Clock, keyHint: "2" },
  { id: "analytics", label: "Analytics", icon: BarChart3, keyHint: "3" },
  { id: "toolbox", label: "Toolbox", icon: Wrench, keyHint: "4" },
  { id: "software", label: "Apps & Tools", icon: AppWindow, keyHint: "5" },
];

const TAG_PALETTE = ["#FF5A36", "#2DD4BF", "#F59E0B", "#FB7185", "#14B8A6", "#FF8547"];

export function Sidebar() {
  const {
    games,
    tags,
    activeSection,
    selectedGameId,
    sourceFilter,
    statusFilter,
    tagFilter,
    sidebarCollapsed,
    setSection,
    setSourceFilter,
    setStatusFilter,
    setTagFilter,
    clearAllFilters,
    setAddManualModalOpen,
    createTag,
  } = useGameStore(
    useShallow((s) => ({
      games: s.games,
      tags: s.tags,
      activeSection: s.activeSection,
      selectedGameId: s.selectedGameId,
      sourceFilter: s.sourceFilter,
      statusFilter: s.statusFilter,
      tagFilter: s.tagFilter,
      sidebarCollapsed: s.sidebarCollapsed,
      setSection: s.setSection,
      setSourceFilter: s.setSourceFilter,
      setStatusFilter: s.setStatusFilter,
      setTagFilter: s.setTagFilter,
      clearAllFilters: s.clearAllFilters,
      setAddManualModalOpen: s.setAddManualModalOpen,
      createTag: s.createTag,
    }))
  );

  const [addingTag, setAddingTag] = useState(false);
  const [newTagName, setNewTagName] = useState("");
  const tagSubmittedRef = useRef(false);

  const collapsed = sidebarCollapsed;

  const { softwareCount, sourceCounts, statusCounts } = useMemo(() => {
    const srcMap = new Map<string, number>();
    const stMap = new Map<string, number>();
    let soft = 0;
    for (const g of games) {
      if (g.category !== "game") {
        soft += 1;
        continue;
      }
      stMap.set(g.status, (stMap.get(g.status) ?? 0) + 1);
      for (const s of g.sources) {
        srcMap.set(s.provider, (srcMap.get(s.provider) ?? 0) + 1);
      }
    }
    return { softwareCount: soft, sourceCounts: srcMap, statusCounts: stMap };
  }, [games]);

  const handleCreateTag = async () => {
    if (tagSubmittedRef.current) return;
    tagSubmittedRef.current = true;
    const trimmed = newTagName.trim();
    if (!trimmed) {
      setAddingTag(false);
      return;
    }
    const color = TAG_PALETTE[tags.length % TAG_PALETTE.length];
    await createTag(trimmed, color);
    setNewTagName("");
    setAddingTag(false);
  };

  return (
    <aside
      className={`${
        collapsed ? "w-[56px]" : "w-[206px]"
      } shrink-0 h-full flex flex-col border-r border-white/[0.06] sidebar-bg select-none transition-[width] duration-200 ease-out`}
    >
      <div className="flex-1 overflow-y-auto px-2 py-2.5 space-y-4 no-scrollbar">
        {/* Primary Navigation */}
        <nav className="space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive =
              activeSection === item.id &&
              !selectedGameId &&
              !(item.id === "library" && (sourceFilter || statusFilter || tagFilter));
            return (
              <button
                key={item.id}
                onClick={() => {
                  if (item.id === "library") clearAllFilters();
                  setSection(item.id);
                }}
                title={collapsed ? `${item.label} (${item.keyHint})` : undefined}
                className={`w-full flex items-center ${
                  collapsed ? "justify-center px-0 py-2" : "justify-between px-2.5 py-2"
                } rounded-lg text-[13.5px] btn-tactile ${
                  isActive
                    ? "nav-ember-active"
                    : "text-[#8E96A4] hover:text-[#F4F5F7] hover:bg-white/[0.045]"
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Icon
                    className={`w-3.5 h-3.5 shrink-0 ${
                      isActive ? "text-[#08090C]" : "text-[#687082]"
                    }`}
                  />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </span>
                {!collapsed &&
                  (item.id === "software" && softwareCount > 0 ? (
                    <span
                      className={`text-[10.5px] tabular-nums ${
                        isActive ? "text-[#08090C]/75 font-bold" : "text-[#6B7385]"
                      }`}
                    >
                      {softwareCount}
                    </span>
                  ) : (
                    <span
                      className={`text-[10px] font-mono ${
                        isActive ? "text-[#08090C]/70 font-bold" : "text-[#5C6474]"
                      }`}
                    >
                      {item.keyHint}
                    </span>
                  ))}
              </button>
            );
          })}
        </nav>

        {/* Sources */}
        <div>
          {!collapsed && (
            <div className="px-2.5 mb-1 text-[10.5px] font-semibold tracking-[0.12em] uppercase text-[#687182]">
              Sources
            </div>
          )}
          <div className="space-y-0.5">
            {PROVIDERS.map((p) => {
              const count = sourceCounts.get(p.id) ?? 0;
              const isSelected = activeSection === "library" && sourceFilter === p.id;
              if (collapsed && count === 0 && !isSelected) return null;
              return (
                <button
                  key={p.id}
                  onClick={() => setSourceFilter(isSelected ? null : p.id)}
                  title={collapsed ? `${p.label} (${count})` : undefined}
                  className={`w-full flex items-center ${
                    collapsed ? "justify-center px-0 py-1.5" : "justify-between px-2.5 py-1.5"
                  } rounded-lg text-[13px] btn-tactile ${
                    isSelected
                      ? "pill-ember-active"
                      : "text-[#9AA4B6] hover:text-[#F4F5F7] hover:bg-white/[0.04]"
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <LauncherLogo
                      provider={p.id}
                      className="w-3.5 h-3.5 shrink-0 transition-opacity"
                      style={{ opacity: count > 0 || isSelected ? 1 : 0.36 }}
                    />
                    {!collapsed && <span>{p.label}</span>}
                  </span>
                  {!collapsed && count > 0 && (
                    <span
                      className={`text-[10.5px] tabular-nums ${
                        isSelected ? "text-[#08090C]/75 font-bold" : "text-[#6B7385]"
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Status */}
        {!collapsed && (
          <div>
            <div className="px-2.5 mb-1 text-[10.5px] font-semibold tracking-[0.12em] uppercase text-[#687182]">
              Status
            </div>
            <div className="space-y-0.5">
              {GAME_STATUSES.map((st) => {
                const count = statusCounts.get(st.id) ?? 0;
                const isSelected = activeSection === "library" && statusFilter === st.id;
                return (
                  <button
                    key={st.id}
                    onClick={() => setStatusFilter(isSelected ? null : st.id)}
                    className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[12.5px] btn-tactile ${
                      isSelected
                        ? "pill-ember-active"
                        : "text-[#8E96A4] hover:text-[#E2E8F0] hover:bg-white/[0.035]"
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: isSelected ? "#08090C" : st.color }}
                      />
                      <span>{st.label}</span>
                    </span>
                    {count > 0 && (
                      <span
                        className={`text-[10.5px] tabular-nums ${
                          isSelected ? "text-[#08090C]/75 font-bold" : "text-[#6B7385]"
                        }`}
                      >
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Custom Tags */}
        {!collapsed && (
          <div>
            <div className="px-2.5 mb-1 flex items-center justify-between">
              <span className="text-[9.5px] font-semibold tracking-[0.12em] uppercase text-[#5C6474]">
                Tags
              </span>
              <button
                onClick={() => {
                  tagSubmittedRef.current = false;
                  setAddingTag(true);
                }}
                className="text-[#6B7385] hover:text-[#FF7152] transition-colors"
                title="Create tag"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
            {addingTag && (
              <div className="px-1.5 mb-1.5">
                <input
                  autoFocus
                  value={newTagName}
                  onChange={(e) => setNewTagName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void handleCreateTag();
                    }
                    if (e.key === "Escape") {
                      tagSubmittedRef.current = true;
                      setAddingTag(false);
                      setNewTagName("");
                    }
                  }}
                  onBlur={() => void handleCreateTag()}
                  placeholder="Tag name..."
                  className="w-full px-2 py-1 text-xs rounded-md bg-[#12151C] border border-[#FF5A36]/55 text-white outline-none"
                />
              </div>
            )}
            <div className="space-y-0.5">
              {tags.map((t) => {
                const isSelected = activeSection === "library" && tagFilter === t.id;
                return (
                  <button
                    key={t.id}
                    onClick={() => setTagFilter(isSelected ? null : t.id)}
                    onContextMenu={(e) => openTagContextMenu(e, t)}
                    className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[12.5px] btn-tactile ${
                      isSelected
                        ? "pill-ember-active"
                        : "text-[#8E96A4] hover:text-[#E2E8F0] hover:bg-white/[0.035]"
                    }`}
                  >
                    <TagIcon
                      className="w-3.5 h-3.5 shrink-0"
                      style={{ color: isSelected ? "#08090C" : t.color }}
                    />
                    <span className="truncate">{t.name}</span>
                  </button>
                );
              })}
              {tags.length === 0 && !addingTag && (
                <p className="px-2.5 py-0.5 text-[11px] text-[#505868]">
                  Click + to add tags
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Quick Actions */}
      <div className="p-2 border-t border-white/[0.06] space-y-1">
        <button
          onClick={() => setAddManualModalOpen(true)}
          title={collapsed ? "Add Custom Game" : undefined}
          className={`w-full flex items-center ${
            collapsed ? "justify-center px-0" : "gap-2 px-2.5"
          } py-1.5 rounded-lg text-[12.5px] text-[#CBD5E1] bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] btn-tactile`}
        >
          <Gamepad2 className="w-3.5 h-3.5 text-[#FF5A36] shrink-0" />
          {!collapsed && <span>Add Custom Game</span>}
        </button>
        <button
          onClick={() => setSection("settings")}
          title={collapsed ? "Settings" : undefined}
          className={`w-full flex items-center ${
            collapsed ? "justify-center px-0" : "gap-2 px-2.5"
          } py-1.5 rounded-lg text-[12.5px] btn-tactile ${
            activeSection === "settings"
              ? "nav-ember-active"
              : "text-[#8E96A4] hover:text-white hover:bg-white/[0.045]"
          }`}
        >
          <Settings
            className={`w-3.5 h-3.5 shrink-0 ${
              activeSection === "settings" ? "text-[#08090C]" : ""
            }`}
          />
          {!collapsed && <span>Settings</span>}
        </button>
      </div>
    </aside>
  );
}
