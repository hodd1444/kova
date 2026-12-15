import { useEffect, useMemo, useState } from "react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  Check,
  Edit3,
  ExternalLink,
  FileCode2,
  Film,
  FolderPlus,
  Gauge,
  Image as ImageIcon,
  Layers,
  Newspaper,
  Plus,
  RefreshCw,
  Save,
  Sliders,
  Trash2,
  Trophy,
  X,
} from "lucide-react";
import { api, formatBytes, formatRelativeTime, resolveMediaUrl } from "@/lib/api";
import { IconPlay } from "@/components/icons/FlatIcons";
import { useGameStore } from "@/store/useGameStore";
import type {
  ConfigFileInfo,
  Game,
  GameAchievementsResult,
  GameDetailMeta,
  GameNewsResult,
  LaunchProfile,
  LocalMediaItem,
} from "@/types";

const SOURCE_LABELS: Record<string, string> = {
  medal: "Medal.tv",
  steam: "Steam",
  gamebar: "Game Bar",
  nvidia: "NVIDIA",
  custom: "Custom",
};

/* ============================================================================
 * 1. MEDIA TAB — Screenshots & Clips Gallery (Steam + Medal.tv + Game Bar + NVIDIA)
 * ========================================================================== */
export function MediaTab({
  game,
  meta,
  onSaveMeta,
}: {
  game: Game;
  meta: GameDetailMeta;
  onSaveMeta: (patch: Partial<GameDetailMeta>) => Promise<void>;
}) {
  const { setCustomGameImage, showToast } = useGameStore();
  const [items, setItems] = useState<LocalMediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [sourceFilter, setSourceFilter] = useState<string>("all");
  const [lightbox, setLightbox] = useState<LocalMediaItem | null>(null);

  const customFolders = meta.customMediaFolders ?? [];

  const scan = async (folders = customFolders) => {
    setLoading(true);
    try {
      const list = await api.scanGameMedia(game.id, folders);
      setItems(list);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void scan(customFolders);
  }, [game.id, customFolders.join("|")]);

  const handleAddFolder = async () => {
    try {
      const picked = await openDialog({ directory: true, multiple: false });
      if (typeof picked === "string" && picked.trim()) {
        if (!customFolders.includes(picked)) {
          const next = [...customFolders, picked];
          await onSaveMeta({ customMediaFolders: next });
        }
      }
    } catch (err) {
      showToast(String(err), "error");
    }
  };

  const sourcesPresent = useMemo(() => {
    const s = new Set<string>();
    for (const item of items) s.add(item.source);
    return Array.from(s);
  }, [items]);

  const visible = useMemo(
    () => (sourceFilter === "all" ? items : items.filter((i) => i.source === sourceFilter)),
    [items, sourceFilter]
  );

  return (
    <div className="p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-[15px] font-semibold text-white flex items-center gap-2 leading-none">
            <Film className="w-4 h-4 text-[#9AA4B6]" />
            <span>Screenshots &amp; Clips</span>
            <span className="text-[12px] font-normal text-[#8E96A4] tabular-nums">
              ({items.length})
            </span>
          </h3>
          <p className="text-[12.5px] text-[#8E96A4] mt-1">
            Auto-scans Steam, Medal.tv, Windows Game Bar, NVIDIA, and any custom folder you add.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleAddFolder()}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#181C26] hover:bg-[#222736] border border-white/[0.09] text-[12.5px] leading-none text-[#CBD5E1] btn-tactile"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            <span>Add Folder</span>
          </button>
          <button
            type="button"
            onClick={() => void scan()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#181C26] hover:bg-[#222736] border border-white/[0.09] text-[12.5px] leading-none text-[#CBD5E1] btn-tactile"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Rescan</span>
          </button>
        </div>
      </div>

      {sourcesPresent.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSourceFilter("all")}
            className={`h-7 px-2.5 rounded-md text-[12px] leading-none border transition-colors ${
              sourceFilter === "all"
                ? "pill-ember-active"
                : "bg-white/[0.03] border-white/[0.07] text-[#9AA4B6] hover:text-white"
            }`}
          >
            All ({items.length})
          </button>
          {sourcesPresent.map((src) => (
            <button
              key={src}
              type="button"
              onClick={() => setSourceFilter(src)}
              className={`h-7 px-2.5 rounded-md text-[12px] leading-none border transition-colors ${
                sourceFilter === src
                  ? "pill-ember-active"
                  : "bg-white/[0.03] border-white/[0.07] text-[#9AA4B6] hover:text-white"
              }`}
            >
              {SOURCE_LABELS[src] ?? src} ({items.filter((i) => i.source === src).length})
            </button>
          ))}
        </div>
      )}

      {loading ? (
        <div className="py-12 text-center text-[13px] text-[#8E96A4]">
          Scanning Steam, Medal.tv, Game Bar &amp; NVIDIA folders...
        </div>
      ) : visible.length === 0 ? (
        <div className="py-12 text-center rounded-xl border border-dashed border-white/[0.09] space-y-2">
          <p className="text-[13.5px] text-[#9AA4B6]">
            No local screenshots or Medal/Game Bar clips found for {game.title} yet.
          </p>
          <p className="text-[12px] text-[#7D879A]">
            Click <strong className="text-[#CBD5E1]">Add Folder</strong> if your Medal.tv or capture clips live in a custom directory.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {visible.map((item) => {
            const mediaUrl = resolveMediaUrl(item.path);
            return (
              <div
                key={item.path}
                onClick={() => {
                  if (item.kind === "image") {
                    setLightbox(item);
                  } else {
                    void api.openLocalPath(item.path).catch((e) => showToast(String(e), "error"));
                  }
                }}
                className="group relative aspect-video rounded-xl overflow-hidden bg-[#0C0E13] border-2 border-white/[0.08] hover:border-white/[0.22] cursor-pointer transition-colors"
              >
                {item.kind === "image" && mediaUrl ? (
                  <img
                    src={mediaUrl}
                    alt={item.fileName}
                    loading="lazy"
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-[#141822] text-[#CBD5E1]">
                    <div className="w-10 h-10 rounded-full bg-white/[0.08] group-hover:bg-[#FF5A36] group-hover:text-[#08090C] flex items-center justify-center transition-colors">
                      <IconPlay className="w-4 h-4 ml-0.5" />
                    </div>
                    <span className="text-[11.5px] px-3 truncate max-w-full text-[#9AA4B6]">
                      {item.fileName}
                    </span>
                  </div>
                )}

                <div className="absolute top-2 left-2 px-2 py-0.5 rounded bg-[#08090C]/80 border border-white/[0.1] text-[10.5px] font-medium text-[#E2E8F0]">
                  {SOURCE_LABELS[item.source] ?? item.source}
                </div>

                <div className="absolute inset-x-0 bottom-0 px-2.5 py-1.5 bg-gradient-to-t from-[#08090C]/95 to-transparent flex items-center justify-between text-[11px] text-[#CBD5E1]">
                  <span className="truncate">{formatRelativeTime(item.modifiedAt)}</span>
                  <span className="tabular-nums text-[#9AA4B6] shrink-0">
                    {formatBytes(item.sizeBytes)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Lightbox for Images */}
      {lightbox && (
        <div
          className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-6"
          onClick={() => setLightbox(null)}
        >
          <div
            className="max-w-5xl w-full rounded-2xl bg-[var(--bg-surface)] border border-white/[0.12] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[13.5px] font-semibold text-white truncate">
                  {lightbox.fileName}
                </div>
                <div className="text-[11.5px] text-[#8E96A4]">
                  {SOURCE_LABELS[lightbox.source] ?? lightbox.source} · {formatBytes(lightbox.sizeBytes)}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={async () => {
                    await setCustomGameImage(game.id, "hero", lightbox.path);
                    showToast("Updated hero banner", "success");
                  }}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#181C26] hover:bg-[#222736] border border-white/[0.1] text-[12px] text-white"
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  Set as Banner
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await setCustomGameImage(game.id, "cover", lightbox.path);
                    showToast("Updated cover art", "success");
                  }}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#181C26] hover:bg-[#222736] border border-white/[0.1] text-[12px] text-white"
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  Set as Cover
                </button>
                <button
                  type="button"
                  onClick={() => void api.openLocalPath(lightbox.path)}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#181C26] hover:bg-[#222736] border border-white/[0.1] text-[12px] text-[#CBD5E1]"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open
                </button>
                <button
                  type="button"
                  onClick={() => setLightbox(null)}
                  className="p-1.5 rounded-lg text-[#9AA4B6] hover:text-white hover:bg-white/[0.08]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="bg-black flex items-center justify-center max-h-[75vh]">
              {resolveMediaUrl(lightbox.path) && (
                <img
                  src={resolveMediaUrl(lightbox.path)!}
                  alt={lightbox.fileName}
                  className="max-h-[75vh] w-auto object-contain"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
 * 2. PROGRESS TAB — Custom Goals Checklist + Steam Global Achievements
 * ========================================================================== */
export function ProgressTab({
  game,
  meta,
  onSaveMeta,
}: {
  game: Game;
  meta: GameDetailMeta;
  onSaveMeta: (patch: Partial<GameDetailMeta>) => Promise<void>;
}) {
  const goals = meta.goals ?? [];
  const [addingGoal, setAddingGoal] = useState(false);
  const [goalInput, setGoalInput] = useState("");
  const [achResult, setAchResult] = useState<GameAchievementsResult | null>(null);
  const [loadingAch, setLoadingAch] = useState(true);

  const loadAchievements = async () => {
    setLoadingAch(true);
    try {
      const res = await api.fetchGameAchievements(game.id);
      setAchResult(res);
    } catch {
      setAchResult(null);
    } finally {
      setLoadingAch(false);
    }
  };

  useEffect(() => {
    void loadAchievements();
  }, [game.id]);

  const doneCount = goals.filter((g) => g.done).length;
  const pct = goals.length > 0 ? Math.round((doneCount / goals.length) * 100) : 0;

  const handleAddGoal = async () => {
    const trimmed = goalInput.trim();
    if (!trimmed) return;
    const next = [...goals, { id: `${Date.now()}`, text: trimmed, done: false }];
    await onSaveMeta({ goals: next });
    setGoalInput("");
    setAddingGoal(false);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 lg:divide-x divide-white/[0.07]">
      {/* Left: Personal Goals & Checklist (works for ALL launchers) */}
      <div className="lg:col-span-6 p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-[15px] font-semibold text-white leading-none">
              Personal Goals &amp; Checklist
            </h3>
            <p className="text-[12.5px] text-[#8E96A4] mt-1">
              Track bosses, collectibles, or custom milestones for any game.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setAddingGoal((v) => !v)}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#181C26] hover:bg-[#222736] border border-white/[0.09] text-[12.5px] leading-none text-[#CBD5E1] btn-tactile"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Goal</span>
          </button>
        </div>

        {goals.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[12px] text-[#9AA4B6] tabular-nums">
              <span>
                {doneCount} of {goals.length} completed
              </span>
              <span className="text-[#2DD4BF] font-semibold">{pct}%</span>
            </div>
            <div className="h-2 rounded-full bg-white/[0.06] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#2DD4BF] transition-all duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        )}

        {addingGoal && (
          <div className="flex items-center gap-2">
            <input
              autoFocus
              value={goalInput}
              onChange={(e) => setGoalInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void handleAddGoal();
                if (e.key === "Escape") setAddingGoal(false);
              }}
              placeholder="e.g. Beat final boss without summons..."
              className="flex-1 h-9 px-3 rounded-lg bg-[#0C0E13] border border-[#FF5A36]/55 text-[13px] text-white placeholder-[#6E7789] outline-none"
            />
            <button
              type="button"
              onClick={() => void handleAddGoal()}
              className="btn-ember h-9 px-3.5 rounded-lg text-[12.5px]"
            >
              Add
            </button>
          </div>
        )}

        {goals.length === 0 ? (
          <p className="text-[13px] text-[#7D879A] py-2">
            No goals added yet — click <strong className="text-[#CBD5E1]">Add Goal</strong> to start a checklist.
          </p>
        ) : (
          <div className="divide-y divide-white/[0.05]">
            {goals.map((g) => (
              <div key={g.id} className="group flex items-center justify-between gap-3 py-2.5">
                <button
                  type="button"
                  onClick={() =>
                    void onSaveMeta({
                      goals: goals.map((item) =>
                        item.id === g.id ? { ...item, done: !item.done } : item
                      ),
                    })
                  }
                  className="flex items-center gap-3 min-w-0 text-left flex-1"
                >
                  <span
                    className={`w-4.5 h-4.5 rounded flex items-center justify-center border shrink-0 transition-colors ${
                      g.done
                        ? "bg-[#2DD4BF] border-[#2DD4BF] text-[#08090C]"
                        : "bg-[#0C0E13] border-white/[0.2] text-transparent"
                    }`}
                  >
                    <Check className="w-3 h-3 stroke-[3]" />
                  </span>
                  <span
                    className={`text-[13.5px] truncate ${
                      g.done ? "line-through text-[#7D879A]" : "text-[#E2E8F0]"
                    }`}
                  >
                    {g.text}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void onSaveMeta({ goals: goals.filter((item) => item.id !== g.id) })
                  }
                  className="opacity-0 group-hover:opacity-100 text-[#7D879A] hover:text-rose-400 p-1"
                  title="Remove goal"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Right: Steam Global Achievements */}
      <div className="lg:col-span-6 p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-[15px] font-semibold text-white flex items-center gap-2 leading-none">
              <Trophy className="w-4 h-4 text-[#FF8547]" />
              <span>Achievements</span>
              {achResult && achResult.totalCount > 0 && (
                <span className="text-[12px] font-normal text-[#8E96A4] tabular-nums">
                  ({achResult.totalCount})
                </span>
              )}
            </h3>
            <p className="text-[12.5px] text-[#8E96A4] mt-1">
              {achResult?.sourceLabel ?? "Global achievement rarity from Steam"}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadAchievements()}
            disabled={loadingAch}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#181C26] hover:bg-[#222736] border border-white/[0.09] text-[12.5px] leading-none text-[#CBD5E1] btn-tactile"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingAch ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>

        {loadingAch ? (
          <div className="py-10 text-center text-[13px] text-[#8E96A4]">
            Fetching achievements...
          </div>
        ) : !achResult || achResult.items.length === 0 ? (
          <p className="text-[13px] text-[#7D879A] py-2">
            No public Steam achievement data found for this title. Use the Personal Goals checklist on the left to track progress!
          </p>
        ) : (
          <div className="divide-y divide-white/[0.05] max-h-[380px] overflow-y-auto pr-1">
            {achResult.items.slice(0, 60).map((ach) => (
              <div key={ach.apiName} className="py-2.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[13px]">
                  <span className="text-[#E2E8F0] font-medium truncate">{ach.displayName}</span>
                  <span
                    className={`text-[12px] tabular-nums shrink-0 ${
                      ach.globalPercent < 10 ? "text-[#2DD4BF] font-semibold" : "text-[#9AA4B6]"
                    }`}
                  >
                    {ach.globalPercent.toFixed(1)}%
                  </span>
                </div>
                <div className="h-1 rounded-full bg-white/[0.06] overflow-hidden">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.max(2, Math.min(100, ach.globalPercent))}%`,
                      backgroundColor: ach.globalPercent < 10 ? "#2DD4BF" : "#64748B",
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
 * 3. TWEAKS TAB — Config File Viewer/Editor + Launch Tweaks & Profiles
 * ========================================================================== */
export function TweaksTab({
  game,
  profiles,
  meta,
  onSaveMeta,
}: {
  game: Game;
  profiles: LaunchProfile[];
  meta: GameDetailMeta;
  onSaveMeta: (patch: Partial<GameDetailMeta>) => Promise<void>;
}) {
  const { setProfilesModalGameId, showToast } = useGameStore();
  const [files, setFiles] = useState<ConfigFileInfo[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(true);
  const [selectedFile, setSelectedFile] = useState<ConfigFileInfo | null>(null);
  const [fileContent, setFileContent] = useState("");
  const [editingFile, setEditingFile] = useState(false);
  const [savingFile, setSavingFile] = useState(false);

  const [editingTweaks, setEditingTweaks] = useState(false);
  const [tweaksDraft, setTweaksDraft] = useState(meta.tweaks ?? {});

  useEffect(() => {
    setTweaksDraft(meta.tweaks ?? {});
  }, [game.id, meta.tweaks]);

  useEffect(() => {
    let cancelled = false;
    setLoadingFiles(true);
    void api
      .listGameConfigFiles(game.id)
      .then((list) => {
        if (!cancelled) setFiles(list);
      })
      .catch(() => {
        if (!cancelled) setFiles([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingFiles(false);
      });
    return () => {
      cancelled = true;
    };
  }, [game.id]);

  const openConfigFile = async (f: ConfigFileInfo) => {
    setSelectedFile(f);
    setEditingFile(false);
    try {
      const txt = await api.readGameConfigFile(f.path);
      setFileContent(txt);
    } catch (err) {
      showToast(String(err), "error");
      setFileContent("");
    }
  };

  const handleSaveConfig = async () => {
    if (!selectedFile) return;
    setSavingFile(true);
    try {
      const bak = await api.saveGameConfigFile(selectedFile.path, fileContent, true);
      showToast(bak ? "Config saved (backup created)" : "Config saved", "success");
      setEditingFile(false);
    } catch (err) {
      showToast(String(err), "error");
    } finally {
      setSavingFile(false);
    }
  };

  const tweaks = meta.tweaks ?? {};

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 lg:divide-x divide-white/[0.07]">
      {/* Left: Launch Profiles & Tweak Reminders */}
      <div className="lg:col-span-5 p-6 space-y-6">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[15px] font-semibold text-white flex items-center gap-2 leading-none">
              <Layers className="w-4 h-4 text-[#9AA4B6]" />
              <span>Launch Profiles</span>
            </h3>
            <button
              type="button"
              onClick={() => setProfilesModalGameId(game.id)}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#181C26] hover:bg-[#222736] border border-white/[0.09] text-[12.5px] leading-none text-[#CBD5E1] btn-tactile"
            >
              Manage Profiles
            </button>
          </div>
          {profiles.length === 0 ? (
            <p className="text-[13px] text-[#7D879A]">
              No custom launch profiles yet. Create one for custom arguments, High Performance power mode, or pre-launch apps.
            </p>
          ) : (
            <div className="divide-y divide-white/[0.05]">
              {profiles.map((p) => (
                <div key={p.id} className="py-2 flex items-center justify-between text-[13px]">
                  <span className="text-[#E2E8F0] font-medium">{p.name}</span>
                  <span className="text-[12px] text-[#8E96A4] font-mono truncate max-w-[180px]">
                    {p.launchArgs || (p.isDefault ? "Default" : "Custom")}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="pt-5 border-t border-white/[0.07] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[15px] font-semibold text-white flex items-center gap-2 leading-none">
              <Sliders className="w-4 h-4 text-[#9AA4B6]" />
              <span>Tweak Notes</span>
            </h3>
            <button
              type="button"
              onClick={() => setEditingTweaks((v) => !v)}
              className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-lg bg-[#181C26] hover:bg-[#222736] border border-white/[0.09] text-[12px] leading-none text-[#CBD5E1]"
            >
              <Edit3 className="w-3 h-3" />
              <span>{editingTweaks ? "Cancel" : "Edit"}</span>
            </button>
          </div>

          {!editingTweaks ? (
            <div className="divide-y divide-white/[0.05] text-[13px]">
              {[
                { label: "Display Mode", val: tweaks.displayMode },
                { label: "FPS Cap", val: tweaks.fpsCap },
                { label: "HDR / VSync", val: [tweaks.hdr, tweaks.vsync].filter(Boolean).join(" · ") },
                { label: "Launch Args", val: tweaks.launchArgsNote },
              ].map((row) => (
                <div key={row.label} className="py-2 flex items-center justify-between gap-3">
                  <span className="text-[#8E96A4]">{row.label}</span>
                  <span className="text-[#E2E8F0] font-medium text-right">
                    {row.val || "—"}
                  </span>
                </div>
              ))}
              {tweaks.fixNotes && (
                <p className="pt-3 text-[13px] text-[#C4CCD9] leading-relaxed whitespace-pre-wrap">
                  {tweaks.fixNotes}
                </p>
              )}
            </div>
          ) : (
            <div className="grid gap-2.5 text-[13px]">
              <input
                value={tweaksDraft.displayMode ?? ""}
                onChange={(e) => setTweaksDraft({ ...tweaksDraft, displayMode: e.target.value })}
                placeholder="Display Mode (e.g. Borderless Windowed)"
                className="px-3 py-2 rounded-lg bg-[#0C0E13] border border-white/[0.1] text-white outline-none focus:border-[#FF5A36]/60"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  value={tweaksDraft.fpsCap ?? ""}
                  onChange={(e) => setTweaksDraft({ ...tweaksDraft, fpsCap: e.target.value })}
                  placeholder="FPS Cap (e.g. 120)"
                  className="px-3 py-2 rounded-lg bg-[#0C0E13] border border-white/[0.1] text-white outline-none focus:border-[#FF5A36]/60"
                />
                <input
                  value={tweaksDraft.hdr ?? ""}
                  onChange={(e) => setTweaksDraft({ ...tweaksDraft, hdr: e.target.value })}
                  placeholder="HDR (e.g. Auto HDR On)"
                  className="px-3 py-2 rounded-lg bg-[#0C0E13] border border-white/[0.1] text-white outline-none focus:border-[#FF5A36]/60"
                />
              </div>
              <input
                value={tweaksDraft.launchArgsNote ?? ""}
                onChange={(e) => setTweaksDraft({ ...tweaksDraft, launchArgsNote: e.target.value })}
                placeholder="Launch args reminder (e.g. -dx12 -skipintro)"
                className="px-3 py-2 rounded-lg bg-[#0C0E13] border border-white/[0.1] text-white font-mono outline-none focus:border-[#FF5A36]/60"
              />
              <textarea
                rows={3}
                value={tweaksDraft.fixNotes ?? ""}
                onChange={(e) => setTweaksDraft({ ...tweaksDraft, fixNotes: e.target.value })}
                placeholder="Config fixes, ultrawide patches, shader tips..."
                className="px-3 py-2 rounded-lg bg-[#0C0E13] border border-white/[0.1] text-white outline-none focus:border-[#FF5A36]/60"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={async () => {
                    await onSaveMeta({ tweaks: tweaksDraft });
                    setEditingTweaks(false);
                  }}
                  className="btn-ember h-8 px-4 rounded-lg text-[12.5px]"
                >
                  Save Tweaks
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right: Detected Config Files (.ini / .cfg / .json) */}
      <div className="lg:col-span-7 p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-[15px] font-semibold text-white flex items-center gap-2 leading-none">
              <FileCode2 className="w-4 h-4 text-[#9AA4B6]" />
              <span>Config Files</span>
              <span className="text-[12px] font-normal text-[#8E96A4] tabular-nums">
                ({files.length})
              </span>
            </h3>
            <p className="text-[12.5px] text-[#8E96A4] mt-1">
              Click a config file to inspect or edit — Kova automatically creates a `.kova.bak` backup before saving.
            </p>
          </div>
        </div>

        {loadingFiles ? (
          <div className="py-8 text-[13px] text-[#8E96A4]">Scanning config files...</div>
        ) : files.length === 0 ? (
          <p className="text-[13px] text-[#7D879A]">
            No editable `.ini` / `.cfg` / `.json` config files detected in this game&apos;s install or config folders.
          </p>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-1.5">
              {files.map((f) => (
                <button
                  key={f.path}
                  type="button"
                  onClick={() => void openConfigFile(f)}
                  className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border text-[12px] font-mono transition-colors ${
                    selectedFile?.path === f.path
                      ? "pill-ember-active"
                      : "bg-[#0C0E13] border-white/[0.08] text-[#CBD5E1] hover:border-white/[0.2]"
                  }`}
                >
                  <span>{f.fileName}</span>
                  <span className="text-[10.5px] text-[#7D879A]">{formatBytes(f.sizeBytes)}</span>
                </button>
              ))}
            </div>

            {selectedFile && (
              <div className="rounded-xl bg-[#0C0E13] border border-white/[0.09] overflow-hidden">
                <div className="px-3.5 py-2.5 border-b border-white/[0.07] flex items-center justify-between gap-2">
                  <span className="text-[12px] font-mono text-[#9AA4B6] truncate">
                    {selectedFile.path}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    {editingFile ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setEditingFile(false)}
                          className="h-7 px-2.5 rounded-md bg-[#181C26] text-[12px] text-[#CBD5E1]"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={savingFile}
                          onClick={() => void handleSaveConfig()}
                          className="btn-ember inline-flex items-center gap-1.5 h-7 px-3 rounded-md text-[12px]"
                        >
                          <Save className="w-3 h-3" />
                          Save + Backup
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setEditingFile(true)}
                        className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md bg-[#181C26] hover:bg-[#222736] border border-white/[0.09] text-[12px] text-[#E2E8F0]"
                      >
                        <Edit3 className="w-3 h-3" />
                        Edit File
                      </button>
                    )}
                  </div>
                </div>
                {editingFile ? (
                  <textarea
                    value={fileContent}
                    onChange={(e) => setFileContent(e.target.value)}
                    rows={12}
                    spellCheck={false}
                    className="w-full p-3.5 bg-transparent text-[12px] font-mono text-[#E2E8F0] outline-none resize-y leading-relaxed"
                  />
                ) : (
                  <pre className="p-3.5 text-[12px] font-mono text-[#CBD5E1] max-h-72 overflow-auto whitespace-pre-wrap break-all leading-relaxed">
                    {fileContent || "(empty file)"}
                  </pre>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
 * 5. NEWS TAB — Patch Notes & Updates (Steam + Cross-Launcher Universal Feed)
 * ========================================================================== */
export function NewsTab({ game }: { game: Game }) {
  const [result, setResult] = useState<GameNewsResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [onlyPatches, setOnlyPatches] = useState(false);

  const loadNews = async () => {
    setLoading(true);
    try {
      const res = await api.fetchGameNews(game.id);
      setResult(res);
    } catch {
      setResult(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadNews();
  }, [game.id]);

  const items = useMemo(() => {
    const all = result?.items ?? [];
    return onlyPatches ? all.filter((i) => i.isPatchNote) : all;
  }, [result, onlyPatches]);

  return (
    <div className="p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-[15px] font-semibold text-white flex items-center gap-2 leading-none">
            <Newspaper className="w-4 h-4 text-[#9AA4B6]" />
            <span>Patch Notes &amp; News</span>
          </h3>
          <p className="text-[12.5px] text-[#8E96A4] mt-1">
            {result?.sourceLabel ?? "Fetching official updates & changelogs..."}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setOnlyPatches((v) => !v)}
            className={`h-8 px-3 rounded-lg border text-[12.5px] leading-none transition-colors ${
              onlyPatches
                ? "pill-mint-active"
                : "bg-[#181C26] border-white/[0.09] text-[#9AA4B6] hover:text-white"
            }`}
          >
            Patch Notes Only
          </button>
          <button
            type="button"
            onClick={() => void loadNews()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#181C26] hover:bg-[#222736] border border-white/[0.09] text-[12.5px] leading-none text-[#CBD5E1] btn-tactile"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="py-12 text-center text-[13px] text-[#8E96A4]">
          Loading patch notes &amp; announcements...
        </div>
      ) : items.length === 0 ? (
        <div className="py-12 text-center rounded-xl border border-dashed border-white/[0.09] text-[13px] text-[#8E96A4]">
          No recent {onlyPatches ? "patch notes" : "news items"} found for {game.title}.
        </div>
      ) : (
        <div className="divide-y divide-white/[0.06]">
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => void openUrl(item.url)}
              className="w-full text-left py-4 first:pt-1 hover:bg-white/[0.02] px-2 -mx-2 rounded-lg transition-colors group space-y-1.5"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  {item.isPatchNote && (
                    <span className="px-2 py-0.5 rounded bg-[#2DD4BF]/14 border border-[#2DD4BF]/30 text-[#2DD4BF] text-[10.5px] font-semibold shrink-0">
                      Patch
                    </span>
                  )}
                  <span className="text-[14px] font-semibold text-white group-hover:text-[#FF7152] transition-colors truncate">
                    {item.title}
                  </span>
                </div>
                <ExternalLink className="w-3.5 h-3.5 text-[#7D879A] group-hover:text-white shrink-0" />
              </div>
              <div className="flex items-center gap-2 text-[12px] text-[#8E96A4]">
                <span>{item.feedLabel}</span>
                {item.date > 0 && (
                  <>
                    <span className="text-white/20">·</span>
                    <span>
                      {new Date(item.date * 1000).toLocaleDateString(undefined, {
                        year: "numeric",
                        month: "short",
                        day: "numeric",
                      })}
                    </span>
                  </>
                )}
              </div>
              {item.snippet && (
                <p className="text-[13px] text-[#9AA4B6] line-clamp-2 leading-relaxed">
                  {item.snippet}
                </p>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ============================================================================
 * 6. PERFORMANCE TAB — Saved Graphics Settings & Hardware Benchmark Notes
 * ========================================================================== */
export function PerformanceTab({
  game,
  meta,
  onSaveMeta,
}: {
  game: Game;
  meta: GameDetailMeta;
  onSaveMeta: (patch: Partial<GameDetailMeta>) => Promise<void>;
}) {
  const perf = meta.performance ?? {};
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(perf);

  useEffect(() => {
    setDraft(meta.performance ?? {});
    setEditing(false);
  }, [game.id, meta.performance]);

  const field =
    "w-full px-3 py-2 rounded-lg bg-[#0C0E13] border border-white/[0.1] text-[13px] text-white placeholder-[#6E7789] outline-none focus:border-[#FF5A36]/60";

  return (
    <div className="p-6 space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-[15px] font-semibold text-white flex items-center gap-2 leading-none">
            <Gauge className="w-4 h-4 text-[#9AA4B6]" />
            <span>Performance &amp; Graphics Notes</span>
          </h3>
          <p className="text-[12.5px] text-[#8E96A4] mt-1">
            Remember your tuned graphics preset, DLSS/FSR mode, resolution, and average FPS if you reinstall later.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            if (editing) {
              setDraft(perf);
              setEditing(false);
            } else {
              setEditing(true);
            }
          }}
          className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#181C26] hover:bg-[#222736] border border-white/[0.09] text-[12.5px] leading-none text-[#CBD5E1] btn-tactile"
        >
          {editing ? (
            <>
              <X className="w-3.5 h-3.5" />
              <span>Cancel</span>
            </>
          ) : (
            <>
              <Edit3 className="w-3.5 h-3.5" />
              <span>Edit Settings</span>
            </>
          )}
        </button>
      </div>

      {!editing ? (
        <div className="space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 border border-white/[0.07] rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-white/[0.07] bg-[var(--bg-surface)]">
            {[
              { label: "Graphics Preset", value: perf.preset },
              { label: "Resolution", value: perf.resolution },
              { label: "Upscaling", value: perf.upscaling },
              { label: "Target FPS", value: perf.targetFps },
              { label: "Avg FPS", value: perf.avgFps },
              { label: "GPU / Driver", value: perf.gpuDriver },
            ].map((item) => (
              <div key={item.label} className="px-4 py-3">
                <div className="text-[11.5px] text-[#8E96A4]">{item.label}</div>
                <div className="text-[14.5px] font-semibold text-white mt-0.5 truncate">
                  {item.value || "—"}
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-1.5">
            <div className="text-[12.5px] font-medium text-[#9AA4B6]">Optimization Notes</div>
            {perf.notes?.trim() ? (
              <p className="text-[13.5px] text-[#D4DCE8] leading-relaxed whitespace-pre-wrap">
                {perf.notes}
              </p>
            ) : (
              <p className="text-[13px] text-[#7D879A]">
                No performance notes recorded yet — click <strong className="text-[#CBD5E1]">Edit Settings</strong> to save your ideal config.
              </p>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-3 max-w-3xl">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[12px] text-[#9AA4B6] mb-1">Graphics Preset</label>
              <input
                value={draft.preset ?? ""}
                onChange={(e) => setDraft({ ...draft, preset: e.target.value })}
                placeholder="e.g. High / Ultra RT"
                className={field}
              />
            </div>
            <div>
              <label className="block text-[12px] text-[#9AA4B6] mb-1">Resolution</label>
              <input
                value={draft.resolution ?? ""}
                onChange={(e) => setDraft({ ...draft, resolution: e.target.value })}
                placeholder="e.g. 2560×1440"
                className={field}
              />
            </div>
            <div>
              <label className="block text-[12px] text-[#9AA4B6] mb-1">Upscaling</label>
              <input
                value={draft.upscaling ?? ""}
                onChange={(e) => setDraft({ ...draft, upscaling: e.target.value })}
                placeholder="e.g. DLSS Quality + FG"
                className={field}
              />
            </div>
            <div>
              <label className="block text-[12px] text-[#9AA4B6] mb-1">Target FPS</label>
              <input
                value={draft.targetFps ?? ""}
                onChange={(e) => setDraft({ ...draft, targetFps: e.target.value })}
                placeholder="e.g. 120 FPS"
                className={field}
              />
            </div>
            <div>
              <label className="block text-[12px] text-[#9AA4B6] mb-1">Average FPS</label>
              <input
                value={draft.avgFps ?? ""}
                onChange={(e) => setDraft({ ...draft, avgFps: e.target.value })}
                placeholder="e.g. 114 FPS"
                className={field}
              />
            </div>
            <div>
              <label className="block text-[12px] text-[#9AA4B6] mb-1">GPU / Driver</label>
              <input
                value={draft.gpuDriver ?? ""}
                onChange={(e) => setDraft({ ...draft, gpuDriver: e.target.value })}
                placeholder="e.g. RTX 4070 · 566.14"
                className={field}
              />
            </div>
          </div>

          <div>
            <label className="block text-[12px] text-[#9AA4B6] mb-1">Optimization Notes</label>
            <textarea
              rows={3}
              value={draft.notes ?? ""}
              onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
              placeholder="e.g. Turn Volumetrics to Medium for +18% FPS with zero visual loss..."
              className={field}
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setDraft(perf);
                setEditing(false);
              }}
              className="h-8 px-3 rounded-lg bg-[#181C26] text-[12.5px] text-[#CBD5E1]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={async () => {
                await onSaveMeta({ performance: draft });
                setEditing(false);
              }}
              className="btn-ember h-8 px-4 rounded-lg text-[12.5px]"
            >
              Save Performance Notes
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
