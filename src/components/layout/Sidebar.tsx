import { useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { Plus } from "lucide-react";
import { GAME_STATUSES, PROVIDERS } from "@/lib/api";
import { LauncherLogo } from "@/components/icons/BrandIcons";
import {
  IconChart,
  IconClock,
  IconGrid,
  IconHome,
  IconPlusSquare,
  IconSettings,
  IconTag,
  IconToolbox,
} from "@/components/icons/FlatIcons";
import { openTagContextMenu } from "@/components/context/ContextMenu";
import { useGameStore } from "@/store/useGameStore";
import type { NavSection } from "@/types";

const NAV_ITEMS: { id: NavSection; label: string; icon: typeof IconHome; keyHint: string }[] = [
  { id: "library", label: "Home & Library", icon: IconHome, keyHint: "1" },
  { id: "recent", label: "Last Played", icon: IconClock, keyHint: "2" },
  { id: "analytics", label: "Analytics", icon: IconChart, keyHint: "3" },
  { id: "toolbox", label: "Toolbox", icon: IconToolbox, keyHint: "4" },
  { id: "software", label: "Apps & Tools", icon: IconGrid, keyHint: "5" },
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
                  collapsed ? "justify-center px-0 py-2" : "justify-between px-3 py-2"
                } rounded-lg text-[13.5px] leading-none btn-tactile ${
                  isActive
                    ? "nav-ember-active"
                    : "text-[#9AA4B6] hover:text-[#F4F5F7] hover:bg-white/[0.04]"
                }`}
              >
                <span className="inline-flex items-center gap-2.5 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? "text-[#F4F5F7]" : "text-[#7D879A]"
                    }`}
                  />
                  {!collapsed && <span className="truncate leading-normal">{item.label}</span>}
                </span>
                {!collapsed && item.id === "software" && softwareCount > 0 && (
                  <span
                    className={`text-[11.5px] tabular-nums ${
                      isActive ? "text-[#CBD5E1]" : "text-[#7D879A]"
                    }`}
                  >
                    {softwareCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Sources (only populated launchers to eliminate clutter) */}
        {PROVIDERS.some((p) => (sourceCounts.get(p.id) ?? 0) > 0 || sourceFilter === p.id) && (
          <div className="pt-2 border-t border-white/[0.05]">
            {!collapsed && (
              <div className="px-3 mb-1.5 text-[11px] font-semibold tracking-[0.11em] uppercase text-[#7D879A]">
                Sources
              </div>
            )}
            <div className="space-y-0.5">
              {PROVIDERS.map((p) => {
                const count = sourceCounts.get(p.id) ?? 0;
                const isSelected = activeSection === "library" && sourceFilter === p.id;
                if (count === 0 && !isSelected) return null;
                return (
                  <button
                    key={p.id}
                    onClick={() => setSourceFilter(isSelected ? null : p.id)}
                    title={collapsed ? `${p.label} (${count})` : undefined}
                    className={`w-full flex items-center ${
                      collapsed ? "justify-center px-0 py-1.5" : "justify-between px-3 py-1.5"
                    } rounded-lg text-[13px] leading-none btn-tactile ${
                      isSelected
                        ? "nav-ember-active"
                        : "text-[#9AA4B6] hover:text-[#F4F5F7] hover:bg-white/[0.04]"
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5 min-w-0">
                      <LauncherLogo
                        provider={p.id}
                        monochrome
                        className={`w-4 h-4 shrink-0 ${
                          isSelected ? "text-[#F4F5F7]" : "text-[#7D879A]"
                        }`}
                      />
                      {!collapsed && <span className="truncate leading-normal">{p.label}</span>}
                    </span>
                    {!collapsed && count > 0 && (
                      <span
                        className={`text-[11.5px] tabular-nums ${
                          isSelected ? "text-[#CBD5E1]" : "text-[#7D879A]"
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

        {/* Status (only populated statuses to keep sidebar calm) */}
        {!collapsed &&
          GAME_STATUSES.some((st) => (statusCounts.get(st.id) ?? 0) > 0 || statusFilter === st.id) && (
            <div className="pt-2 border-t border-white/[0.05]">
              <div className="px-3 mb-1.5 text-[11px] font-semibold tracking-[0.11em] uppercase text-[#7D879A]">
                Status
              </div>
              <div className="space-y-0.5">
                {GAME_STATUSES.map((st) => {
                  const count = statusCounts.get(st.id) ?? 0;
                  const isSelected = activeSection === "library" && statusFilter === st.id;
                  if (count === 0 && !isSelected) return null;
                  return (
                    <button
                      key={st.id}
                      onClick={() => setStatusFilter(isSelected ? null : st.id)}
                      className={`w-full flex items-center justify-between px-3 py-1.5 rounded-lg text-[13px] leading-none btn-tactile ${
                        isSelected
                          ? "nav-ember-active"
                          : "text-[#9AA4B6] hover:text-[#F4F5F7] hover:bg-white/[0.04]"
                      }`}
                    >
                      <span className="inline-flex items-center gap-2.5">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: st.color }}
                        />
                        <span className="leading-normal">{st.label}</span>
                      </span>
                      {count > 0 && (
                        <span
                          className={`text-[11.5px] tabular-nums ${
                            isSelected ? "text-[#CBD5E1]" : "text-[#7D879A]"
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
          <div className="pt-2 border-t border-white/[0.05]">
            <div className="px-3 mb-1 flex items-center justify-between">
              <span className="text-[11px] font-semibold tracking-[0.11em] uppercase text-[#7D879A]">
                Tags
              </span>
              <button
                onClick={() => {
                  tagSubmittedRef.current = false;
                  setAddingTag(true);
                }}
                className="text-[#6B7385] hover:text-[#F4F5F7] transition-colors"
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
            {tags.length > 0 && (
              <div className="space-y-0.5">
                {tags.map((t) => {
                  const isSelected = activeSection === "library" && tagFilter === t.id;
                  return (
                    <button
                      key={t.id}
                      onClick={() => setTagFilter(isSelected ? null : t.id)}
                      onContextMenu={(e) => openTagContextMenu(e, t)}
                      className={`w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-[12.5px] btn-tactile ${
                        isSelected
                          ? "nav-ember-active"
                          : "text-[#8E96A4] hover:text-[#F4F5F7] hover:bg-white/[0.04]"
                      }`}
                    >
                      <IconTag
                        className="w-3.5 h-3.5 shrink-0"
                        style={{ color: t.color }}
                      />
                      <span className="truncate">{t.name}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Quick Actions (V3 clean flat actions) */}
      <div className="p-2 border-t border-white/[0.06] space-y-0.5">
        <button
          onClick={() => setAddManualModalOpen(true)}
          title={collapsed ? "Add Custom Game" : undefined}
          className={`w-full flex items-center ${
            collapsed ? "justify-center px-0" : "gap-2.5 px-3"
          } py-2 rounded-lg text-[13px] leading-none text-[#9AA4B6] hover:text-[#F4F5F7] hover:bg-white/[0.04] btn-tactile`}
        >
          <IconPlusSquare className="w-4 h-4 text-[#7D879A] shrink-0" />
          {!collapsed && <span className="leading-normal">Add Custom Game</span>}
        </button>
        <button
          onClick={() => setSection("settings")}
          title={collapsed ? "Settings" : undefined}
          className={`w-full flex items-center ${
            collapsed ? "justify-center px-0" : "gap-2.5 px-3"
          } py-2 rounded-lg text-[13px] leading-none btn-tactile ${
            activeSection === "settings"
              ? "nav-ember-active"
              : "text-[#9AA4B6] hover:text-[#F4F5F7] hover:bg-white/[0.04]"
          }`}
        >
          <IconSettings
            className={`w-4 h-4 shrink-0 ${
              activeSection === "settings" ? "text-[#F4F5F7]" : "text-[#7D879A]"
            }`}
          />
          {!collapsed && <span className="leading-normal">Settings</span>}
        </button>
      </div>
    </aside>
  );
}
