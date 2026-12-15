import { GameJournal } from "./GameJournal";
import { useEffect, useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  ArrowLeft,
  ChevronDown,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FolderOpen,
  GitMerge,
  HardDrive,
  ImagePlus,
  Layers,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import {
  IconClock,
  IconGamepad,
  IconHeart,
  IconPlay,
  IconStop,
  IconTag,
} from "@/components/icons/FlatIcons";
import {
  api,
  formatBytes,
  formatDurationDetailed,
  formatPlaytime,
  formatRelativeTime,
  GAME_CATEGORIES,
  GAME_STATUSES,
  getGameAccent,
  getProviderMeta,
  getStatusMeta,
  resolveMediaUrl,
} from "@/lib/api";
import { LauncherLogo } from "@/components/icons/BrandIcons";
import { HltbCard } from "@/components/detail/HltbCard";
import { SaveBackupCard } from "@/components/detail/SaveBackupCard";
import {
  MediaTab,
  NewsTab,
  PerformanceTab,
  ProgressTab,
  TweaksTab,
} from "@/components/detail/GameDetailTabs";
import { useGameStore } from "@/store/useGameStore";
import type {
  GameCategory,
  GameDetailMeta,
  GameStatus,
  LaunchProfile,
  PlaySession,
} from "@/types";

type DetailTab = "overview" | "media" | "progress" | "tweaks" | "news" | "performance";

interface Props {
  gameId: string;
}

export function GameDetailView({ gameId }: Props) {
  const {
    games,
    tags,
    activeSession,
    openGameDetail,
    launchGame,
    updateGame,
    deleteGame,
    fetchGameMedia,
    setCustomGameImage,
    setCustomGameImageBytes,
    setPrimarySource,
    toggleGameTag,
    createTag,
    addManualSession,
    deleteSession,
    setMergeSourceGameId,
    setQuitConfirmGameId,
    setUninstallConfirmGameId,
    setProfilesModalGameId,
    showToast,
  } = useGameStore(
    useShallow((s) => ({
      games: s.games,
      tags: s.tags,
      activeSession: s.activeSession,
      openGameDetail: s.openGameDetail,
      launchGame: s.launchGame,
      updateGame: s.updateGame,
      deleteGame: s.deleteGame,
      fetchGameMedia: s.fetchGameMedia,
      setCustomGameImage: s.setCustomGameImage,
      setCustomGameImageBytes: s.setCustomGameImageBytes,
      setPrimarySource: s.setPrimarySource,
      toggleGameTag: s.toggleGameTag,
      createTag: s.createTag,
      addManualSession: s.addManualSession,
      deleteSession: s.deleteSession,
      setMergeSourceGameId: s.setMergeSourceGameId,
      setQuitConfirmGameId: s.setQuitConfirmGameId,
      setUninstallConfirmGameId: s.setUninstallConfirmGameId,
      setProfilesModalGameId: s.setProfilesModalGameId,
      showToast: s.showToast,
    }))
  );

  const game = games.find((g) => g.id === gameId);
  const [sessions, setSessions] = useState<PlaySession[]>([]);
  const [profiles, setProfiles] = useState<LaunchProfile[]>([]);
  const [notesDraft, setNotesDraft] = useState("");
  const [activeTab, setActiveTab] = useState<DetailTab>("overview");
  const [detailMeta, setDetailMeta] = useState<GameDetailMeta>({});
  const [editingNotes, setEditingNotes] = useState(false);
  const [editingInfo, setEditingInfo] = useState(false);
  const [showTagEditor, setShowTagEditor] = useState(false);
  const [showSourceMenu, setShowSourceMenu] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showLogSession, setShowLogSession] = useState(false);
  const [logMinutes, setLogMinutes] = useState("60");
  const [editingImported, setEditingImported] = useState(false);
  const [importedHoursInput, setImportedHoursInput] = useState("0");
  const [newTagInput, setNewTagInput] = useState("");
  const [extras, setExtras] = useState<Awaited<ReturnType<typeof api.getStoreExtras>>>(null);
  const [refreshingArt, setRefreshingArt] = useState(false);

  useEffect(() => {
    let stale = false;
    if (!refreshingArt) void api.getStoreExtras(gameId).then(value => {
      if (!stale) setExtras(value);
    }).catch(() => { if (!stale) setExtras(null); });
    return () => { stale = true; };
  }, [gameId, refreshingArt, game?.updatedAt]);
  const notesRef = useRef<HTMLTextAreaElement>(null);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const sourceMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!game) return;
    setNotesDraft(game.notesMarkdown);
    setActiveTab("overview");
    setEditingNotes(false);
    setEditingInfo(false);
    setShowTagEditor(false);
    setImportedHoursInput((game.importedSeconds / 3600).toFixed(1));
    let cancelled = false;
    void api
      .getGameDetailMeta(game.id)
      .then((m) => {
        if (!cancelled) setDetailMeta(m ?? {});
      })
      .catch(() => {
        if (!cancelled) setDetailMeta({});
      });
    return () => {
      cancelled = true;
    };
  }, [game?.id]);

  const handleSaveDetailMeta = async (patch: Partial<GameDetailMeta>) => {
    if (!game) return;
    const next: GameDetailMeta = { ...detailMeta, ...patch };
    setDetailMeta(next);
    try {
      await api.saveGameDetailMeta(game.id, next);
    } catch (err) {
      showToast(`Save failed: ${String(err)}`, "error");
    }
  };

  useEffect(() => {
    if (!game) return;
    let cancelled = false;
    void api
      .listSessions(game.id, 60)
      .then((list) => {
        if (!cancelled) setSessions(list);
      })
      .catch(() => {});
    void api
      .listLaunchProfiles(game.id)
      .then((list) => {
        if (!cancelled) setProfiles(list);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [game?.id, game?.trackedSeconds]);

  useEffect(() => {
    const onProfilesUpdated = () => {
      if (game) void api.listLaunchProfiles(game.id).then(setProfiles).catch(() => {});
    };
    window.addEventListener("kova:profiles-updated", onProfilesUpdated);
    return () => window.removeEventListener("kova:profiles-updated", onProfilesUpdated);
  }, [game?.id]);

  // Close dropdown menus cleanly on outside click
  useEffect(() => {
    if (!showMoreMenu && !showSourceMenu) return;
    const onDocDown = (e: MouseEvent) => {
      if (showMoreMenu && moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setShowMoreMenu(false);
      }
      if (
        showSourceMenu &&
        sourceMenuRef.current &&
        !sourceMenuRef.current.contains(e.target as Node)
      ) {
        setShowSourceMenu(false);
      }
    };
    document.addEventListener("mousedown", onDocDown);
    return () => document.removeEventListener("mousedown", onDocDown);
  }, [showMoreMenu, showSourceMenu]);

  // Listen for 'N' shortcut custom event to open & focus notes
  useEffect(() => {
    const handler = () => {
      setActiveTab("overview");
      setEditingNotes(true);
      setTimeout(() => notesRef.current?.focus(), 20);
    };
    window.addEventListener("kova:focus-notes", handler);
    return () => window.removeEventListener("kova:focus-notes", handler);
  }, []);

  // Ctrl+V clipboard image paste -> instantly replace cover art
  useEffect(() => {
    if (!game?.id) return;
    const targetGameId = game.id;
    const onPaste = (e: ClipboardEvent) => {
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
        return;
      }
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.type.startsWith("image/")) {
          const blob = item.getAsFile();
          if (!blob) continue;
          e.preventDefault();
          void blob
            .arrayBuffer()
            .then((buf) => {
              const bytes = Array.from(new Uint8Array(buf));
              return setCustomGameImageBytes(targetGameId, "cover", bytes);
            })
            .catch((err) => showToast(`Paste failed: ${String(err)}`, "error"));
          return;
        }
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [game?.id, setCustomGameImageBytes, showToast]);

  const { last7Days, heatmapDays, monthSessionsCount } = useMemo(() => {
    const byDate = new Map<string, number>();
    const nowSec = Math.floor(Date.now() / 1000);
    let monthCount = 0;

    for (const s of sessions) {
      if (nowSec - s.startedAt <= 30 * 86400) monthCount++;
      const d = new Date(s.startedAt * 1000);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
        d.getDate()
      ).padStart(2, "0")}`;
      byDate.set(key, (byDate.get(key) ?? 0) + s.durationSeconds);
    }

    const today = new Date();
    const last7: { label: string; seconds: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
        d.getDate()
      ).padStart(2, "0")}`;
      last7.push({
        label: d.toLocaleDateString(undefined, { weekday: "short" }),
        seconds: byDate.get(key) ?? 0,
      });
    }

    const heat: { date: string; seconds: number }[] = [];
    for (let i = 97; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
        d.getDate()
      ).padStart(2, "0")}`;
      heat.push({ date: key, seconds: byDate.get(key) ?? 0 });
    }

    return { last7Days: last7, heatmapDays: heat, monthSessionsCount: monthCount };
  }, [sessions]);

  if (!game) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-3 text-sm text-[#8B95A7]">
        <span>Game not found.</span>
        <button
          type="button"
          onClick={() => openGameDetail(null)}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.1] text-xs text-white btn-tactile"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Library
        </button>
      </div>
    );
  }

  const accent = getGameAccent(game);
  const heroUrl = resolveMediaUrl(game.heroPath) ?? resolveMediaUrl(game.coverPath);
  const coverUrl = resolveMediaUrl(game.coverPath);
  const primarySource = game.sources[0];
  const providerMeta = getProviderMeta(primarySource?.provider);
  const statusMeta = getStatusMeta(game.status);
  const isPlayingNow = activeSession?.gameId === game.id;
  const maxBarSec = Math.max(1800, ...last7Days.map((d) => d.seconds));

  const saveNotes = () => {
    if (notesDraft !== game.notesMarkdown) {
      void updateGame(game.id, { notesMarkdown: notesDraft });
    }
  };

  const handlePickCustomArt = async (kind: "cover" | "hero") => {
    const selected = await openDialog({
      multiple: false,
      filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "webp"] }],
    });
    if (typeof selected === "string") {
      await setCustomGameImage(game.id, kind, selected);
    }
  };

  const handleLogSession = async () => {
    const mins = parseInt(logMinutes, 10);
    if (isNaN(mins) || mins <= 0) return;
    const secs = mins * 60;
    const now = Math.floor(Date.now() / 1000);
    await addManualSession({
      gameId: game.id,
      startedAt: now - secs,
      durationSeconds: secs,
      sourceProvider: primarySource?.provider ?? null,
    });
    const updated = await api.listSessions(game.id, 60);
    setSessions(updated);
    setShowLogSession(false);
  };

  const handleSaveImportedHours = async () => {
    const hrs = parseFloat(importedHoursInput);
    if (!isNaN(hrs) && hrs >= 0) {
      await updateGame(game.id, { importedSeconds: Math.round(hrs * 3600) });
    }
    setEditingImported(false);
  };

  const handleAddInlineTag = async () => {
    const name = newTagInput.trim();
    if (!name) return;
    const tag = await createTag(name, accent);
    if (tag) {
      if (!game.tags.some((t) => t.id === tag.id)) {
        await toggleGameTag(game.id, tag.id);
      }
      setNewTagInput("");
    }
  };

  const encodedTitle = encodeURIComponent(game.title);
  const steamSource = game.sources.find((s) => s.provider === "steam");
  const quickLinks = [
    {
      label: "PCGamingWiki",
      url: `https://www.pcgamingwiki.com/w/index.php?search=${encodedTitle}`,
    },
    {
      label: "HowLongToBeat",
      url: `https://howlongtobeat.com/?q=${encodedTitle}`,
    },
    {
      label: steamSource ? "SteamDB" : "Steam Store",
      url: steamSource
        ? `https://steamdb.info/app/${steamSource.externalId}/`
        : `https://store.steampowered.com/search/?term=${encodedTitle}`,
    },
    {
      label: "Nexus Mods",
      url: `https://www.nexusmods.com/search/?RH_ModList=nav:true,home:false,type:0,user_id:0,game_id:0,advfilt:true,search%5Bfilename%5D:${encodedTitle}`,
    },
  ];

  return (
    <div className="h-full w-full overflow-y-auto stable-scroll app-bg pb-10">
      <div className="w-full min-h-full">
        {/* Full-Bleed Unified Sheet Fading Seamlessly from Hero Banner */}
        <div className="w-full">
          {/* Seamless Full-Width Hero Banner Zone */}
          <div className="relative min-h-[300px] w-full flex flex-col justify-between px-6 pt-4 pb-6 gap-8">
            <div className="absolute inset-0 overflow-hidden pointer-events-none">
              {heroUrl ? (
                <img
                  src={heroUrl}
                  alt={game.title}
                  className="w-full h-full object-cover object-center"
                />
              ) : (
                <div className="w-full h-full bg-[var(--bg-surface)]" />
              )}
              <div
                className="absolute inset-0"
                style={{
                  background:
                    "linear-gradient(to top, var(--bg-obsidian) 0%, color-mix(in srgb, var(--bg-obsidian) 76%, transparent) 48%, color-mix(in srgb, var(--bg-obsidian) 22%, transparent) 100%)",
                }}
              />
              <div
                className="absolute inset-0"
                style={{
                  background:
                    "linear-gradient(to right, color-mix(in srgb, var(--bg-obsidian) 82%, transparent) 0%, transparent 65%)",
                }}
              />
            </div>

            {/* Top Controls Inside Hero Banner */}
            <div className="relative z-20 flex items-center justify-between gap-3">
              <button
                onClick={() => openGameDetail(null)}
                className="inline-flex items-center gap-2 h-8 px-3 rounded-lg bg-[#08090C]/75 hover:bg-[#08090C]/90 border border-white/[0.12] text-[13px] leading-none font-medium text-[#E2E8F0] hover:text-white btn-tactile"
              >
                <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                <span>Library</span>
                <kbd className="text-[10.5px] px-1.5 py-0.5 rounded bg-white/[0.08] text-[#9AA4B6] font-mono">
                  Esc
                </kbd>
              </button>

              <button
                onClick={() => void handlePickCustomArt("hero")}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#08090C]/75 hover:bg-[#08090C]/90 border border-white/[0.12] text-[12.5px] leading-none text-[#CBD5E1] hover:text-white btn-tactile"
                title="Set custom hero banner"
              >
                <ImagePlus className="w-3.5 h-3.5 shrink-0" />
                <span>Change Banner</span>
              </button>
            </div>

            {/* Hero Foreground: Cover + Title + Actions + Status */}
            <div className="relative z-20 flex flex-wrap items-end justify-between gap-5">
              <div className="flex items-end gap-5 min-w-0 flex-1">
                {/* Crisp 2:3 Cover Poster */}
                <div
                  onClick={() => void handlePickCustomArt("cover")}
                  title="Click to pick cover art — or press Ctrl+V to paste an image from clipboard"
                  className="group relative w-[112px] h-[166px] rounded-xl overflow-hidden shrink-0 border-2 border-white/[0.14] cursor-pointer bg-[#141822]"
                >
                  {coverUrl ? (
                    <img src={coverUrl} alt={game.title} className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-[#181C26]">
                      <IconGamepad className="w-8 h-8 text-[#5C6474]" />
                    </div>
                  )}
                  <div className="opacity-0 group-hover:opacity-100 transition-opacity absolute inset-0 bg-black/75 flex flex-col items-center justify-center text-[11.5px] text-white gap-1 px-2 text-center">
                    <ImagePlus className="w-4 h-4 text-[#FF8547]" />
                    <span className="font-semibold">Change Cover</span>
                    <span className="text-[10px] text-[#9AA4B6]">or Ctrl+V</span>
                  </div>
                </div>

                {/* Title, Subtitle, Tags & Action Row */}
                <div className="space-y-3 min-w-0 flex-1 pb-0.5">
                  <div className="space-y-1.5">
                    <h1 className="text-3xl font-bold tracking-tight text-white truncate">
                      {game.title}
                    </h1>
                    <div className="flex flex-wrap items-center gap-2 text-[13px] text-[#9AA4B6] leading-none">
                      <span className="inline-flex items-center gap-1.5 text-[#CBD5E1] font-medium">
                        <LauncherLogo
                          provider={primarySource?.provider ?? "manual"}
                          monochrome
                          className="w-3.5 h-3.5 text-[#9AA4B6]"
                        />
                        <span>{providerMeta.label}</span>
                      </span>
                      {game.developer && (
                        <>
                          <span className="text-white/20">·</span>
                          <span>{game.developer}</span>
                        </>
                      )}
                      {extras?.releaseDate && (
                        <>
                          <span className="text-white/20">·</span>
                          <span>{extras.releaseDate}</span>
                        </>
                      )}
                      {game.excludeFromTracking && (
                        <span
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-400/30 text-amber-300 text-[11.5px] font-medium"
                          title="Excluded from background playtime tracking"
                        >
                          <EyeOff className="w-3 h-3" />
                          Untracked
                        </span>
                      )}
                    </div>

                    {/* Inline Tags + Click-to-Add Tag Editor */}
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      {game.genres.slice(0, 2).map((g) => (
                        <span
                          key={g}
                          className="inline-flex items-center h-6 px-2.5 rounded-md bg-white/[0.06] text-[12px] leading-none text-[#CBD5E1]"
                        >
                          {g}
                        </span>
                      ))}
                      {game.tags.map((tag) => (
                        <button
                          key={tag.id}
                          type="button"
                          onClick={() => void toggleGameTag(game.id, tag.id)}
                          title="Click to remove tag"
                          className="inline-flex items-center gap-1.5 h-6 px-2.5 rounded-md bg-[#181C26] border border-white/[0.1] text-[12px] leading-none text-[#E2E8F0] hover:border-rose-400/50 transition-colors"
                        >
                          <IconTag className="w-3 h-3 shrink-0" style={{ color: tag.color }} />
                          <span>{tag.name}</span>
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setShowTagEditor((v) => !v)}
                        className="inline-flex items-center gap-1 h-6 px-2 rounded-md bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-[12px] leading-none text-[#9AA4B6] hover:text-white transition-colors"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Tag</span>
                      </button>
                    </div>
                  </div>

                  {/* Primary Action Row */}
                  <div className="flex flex-wrap items-center gap-2 relative">
                    {isPlayingNow ? (
                      <button
                        onClick={() => setQuitConfirmGameId(game.id)}
                        className="inline-flex items-center justify-center gap-2 h-10 px-5 rounded-lg bg-rose-500 hover:bg-rose-400 text-[13.5px] leading-none font-bold text-white transition-colors"
                      >
                        <IconStop className="w-3.5 h-3.5 shrink-0" />
                        <span>Running · Quit</span>
                      </button>
                    ) : (
                      <div ref={sourceMenuRef} className="relative inline-flex rounded-lg">
                        <button
                          onClick={() => void launchGame(game.id, primarySource?.id)}
                          className="inline-flex items-center justify-center gap-2 h-10 px-5 text-[13.5px] leading-none btn-ember rounded-l-lg"
                        >
                          <IconPlay className="w-3.5 h-3.5 shrink-0" />
                          <span>Play</span>
                          {profiles.find((p) => p.isDefault) && (
                            <span className="text-[11.5px] opacity-80 font-medium">
                              · {profiles.find((p) => p.isDefault)?.name}
                            </span>
                          )}
                        </button>
                        <button
                          onClick={() => setShowSourceMenu((v) => !v)}
                          className="inline-flex items-center justify-center h-10 px-2.5 rounded-r-lg btn-ember border-l border-black/20"
                          title="Launch Profiles & Sources"
                        >
                          <ChevronDown className="w-4 h-4" />
                        </button>

                        {showSourceMenu && (
                          <div className="absolute top-11 left-0 w-64 rounded-xl glass-modal p-1.5 z-50 space-y-0.5">
                            {profiles.length > 0 && (
                              <>
                                <div className="px-2 py-1 text-[10.5px] uppercase tracking-wider text-[#7D879A]">
                                  Launch Profiles
                                </div>
                                {profiles.map((prof) => (
                                  <button
                                    key={prof.id}
                                    onClick={() => {
                                      setShowSourceMenu(false);
                                      void launchGame(game.id, undefined, prof.id);
                                    }}
                                    className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[12.5px] text-white hover:bg-white/[0.08]"
                                  >
                                    <span className="flex items-center gap-2 truncate">
                                      <IconPlay className="w-3 h-3 text-[#2DD4BF] shrink-0" />
                                      <span className="truncate">{prof.name}</span>
                                    </span>
                                    <span className="flex items-center gap-1 shrink-0">
                                      {prof.highPerformancePower && (
                                        <Zap className="w-3 h-3 text-amber-400" />
                                      )}
                                      {prof.isDefault && (
                                        <span className="text-[10.5px] text-[#FF7152]">Default</span>
                                      )}
                                    </span>
                                  </button>
                                ))}
                                <div className="my-1 border-t border-white/[0.08]" />
                              </>
                            )}

                            {game.sources.length > 1 && (
                              <>
                                <div className="px-2 py-1 text-[10.5px] uppercase tracking-wider text-[#7D879A]">
                                  Launcher Sources
                                </div>
                                {game.sources.map((src) => (
                                  <button
                                    key={src.id}
                                    onClick={async () => {
                                      setShowSourceMenu(false);
                                      await setPrimarySource(game.id, src.id);
                                      void launchGame(game.id, src.id);
                                    }}
                                    className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[12.5px] text-white hover:bg-white/[0.08]"
                                  >
                                    <span className="flex items-center gap-2">
                                      <LauncherLogo
                                        provider={src.provider}
                                        monochrome
                                        className="w-3.5 h-3.5 text-[#9AA4B6]"
                                      />
                                      {getProviderMeta(src.provider).label}
                                    </span>
                                    {src.isPrimary && (
                                      <span className="text-[10.5px] text-[#FF7152]">Default</span>
                                    )}
                                  </button>
                                ))}
                                <div className="my-1 border-t border-white/[0.08]" />
                              </>
                            )}

                            <button
                              onClick={() => {
                                setShowSourceMenu(false);
                                setProfilesModalGameId(game.id);
                              }}
                              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[12.5px] text-[#FF7152] hover:bg-[#FF5A36]/14"
                            >
                              <Layers className="w-3.5 h-3.5" />
                              Manage Launch Profiles &amp; Automation...
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    <button
                      onClick={() => void updateGame(game.id, { isFavorite: !game.isFavorite })}
                      className={`inline-flex items-center justify-center gap-1.5 h-10 px-3.5 rounded-lg border text-[13px] leading-none font-medium transition-colors btn-tactile ${
                        game.isFavorite
                          ? "bg-[#1C202B] border-[#FF5A36]/45 text-white"
                          : "bg-[#181C26]/90 border-white/[0.1] text-[#CBD5E1] hover:bg-[#222736]"
                      }`}
                      title="Favorite (F)"
                    >
                      <IconHeart
                        className={`w-4 h-4 shrink-0 ${
                          game.isFavorite ? "text-[#FF5A36]" : "text-[#8E96A4]"
                        }`}
                      />
                      <span>{game.isFavorite ? "Favorited" : "Favorite"}</span>
                    </button>

                    {game.installDir && (
                      <button
                        onClick={() =>
                          void api
                            .openInstallFolder(game.id)
                            .catch((e) => showToast(String(e), "error"))
                        }
                        className="inline-flex items-center justify-center gap-1.5 h-10 px-3.5 rounded-lg bg-[#181C26]/90 hover:bg-[#222736] border border-white/[0.1] text-[13px] leading-none font-medium text-[#CBD5E1] transition-colors btn-tactile"
                        title="Open Install Folder"
                      >
                        <FolderOpen className="w-4 h-4 shrink-0 text-[#8E96A4]" />
                        <span>Folder</span>
                      </button>
                    )}

                    <button
                      onClick={() => setEditingInfo((v) => !v)}
                      className={`inline-flex items-center justify-center gap-1.5 h-10 px-3.5 rounded-lg border text-[13px] leading-none font-medium transition-colors btn-tactile ${
                        editingInfo
                          ? "bg-[#1E2330] border-white/[0.2] text-white"
                          : "bg-[#181C26]/90 hover:bg-[#222736] border-white/[0.1] text-[#CBD5E1]"
                      }`}
                      title="Edit game metadata"
                    >
                      <Edit3 className="w-3.5 h-3.5 shrink-0 text-[#8E96A4]" />
                      <span>Edit Info</span>
                    </button>

                    {/* More Options Dropdown */}
                    <div ref={moreMenuRef} className="relative">
                      <button
                        onClick={() => setShowMoreMenu((v) => !v)}
                        className={`inline-flex items-center justify-center w-10 h-10 rounded-lg border transition-colors ${
                          showMoreMenu
                            ? "bg-[#222736] border-white/[0.2] text-white"
                            : "bg-[#181C26]/90 hover:bg-[#222736] border-white/[0.1] text-[#CBD5E1]"
                        }`}
                        title="More actions"
                      >
                        <MoreHorizontal className="w-4 h-4" />
                      </button>

                      {showMoreMenu && (
                        <div className="absolute top-11 right-0 w-60 rounded-xl glass-modal p-1.5 z-50 space-y-0.5 text-[12.5px]">
                          <button
                            onClick={() => {
                              setShowMoreMenu(false);
                              const next = !game.excludeFromTracking;
                              void updateGame(game.id, { excludeFromTracking: next });
                              showToast(
                                next
                                  ? `Excluded ${game.title} from playtime tracking`
                                  : `Re-enabled playtime tracking for ${game.title}`,
                                "info"
                              );
                            }}
                            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[#E2E8F0] hover:bg-white/[0.08] text-left"
                          >
                            {game.excludeFromTracking ? (
                              <>
                                <Eye className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                <span>Enable Playtime Tracking</span>
                              </>
                            ) : (
                              <>
                                <EyeOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                <span>Exclude from Tracking</span>
                              </>
                            )}
                          </button>

                          <button
                            onClick={async () => {
                              setShowMoreMenu(false);
                              setRefreshingArt(true);
                              await fetchGameMedia(game.id, true);
                              setRefreshingArt(false);
                            }}
                            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[#E2E8F0] hover:bg-white/[0.08] text-left"
                          >
                            <RefreshCw
                              className={`w-3.5 h-3.5 shrink-0 ${refreshingArt ? "animate-spin" : ""}`}
                            />
                            <span>Refresh Artwork &amp; Metadata</span>
                          </button>

                          <button
                            onClick={() => {
                              setShowMoreMenu(false);
                              setMergeSourceGameId(game.id);
                            }}
                            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[#E2E8F0] hover:bg-white/[0.08] text-left"
                          >
                            <GitMerge className="w-3.5 h-3.5 shrink-0" />
                            <span>Merge Duplicate Entry</span>
                          </button>

                          <button
                            onClick={() => {
                              setShowMoreMenu(false);
                              void updateGame(game.id, { isHidden: true });
                            }}
                            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[#CBD5E1] hover:bg-white/[0.08] text-left"
                          >
                            <EyeOff className="w-3.5 h-3.5 shrink-0 text-[#8B95A7]" />
                            <span>Hide from Library</span>
                          </button>

                          <div className="my-1 border-t border-white/[0.08]" />

                          {game.isInstalled && (
                            <button
                              onClick={() => {
                                setShowMoreMenu(false);
                                setUninstallConfirmGameId(game.id);
                              }}
                              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-amber-300 hover:bg-amber-500/15 text-left"
                            >
                              <HardDrive className="w-3.5 h-3.5 shrink-0" />
                              <span>Uninstall from PC...</span>
                            </button>
                          )}

                          <button
                            onClick={() => {
                              setShowMoreMenu(false);
                              void deleteGame(game.id);
                            }}
                            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-rose-400 hover:bg-rose-500/15 text-left"
                          >
                            <Trash2 className="w-3.5 h-3.5 shrink-0" />
                            <span>Remove from Kova</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Right-Side Status & Category Selectors (sized strictly to selected label, zero awkward gap) */}
              <div className="flex items-center gap-2 shrink-0 pb-0.5">
                <div className="relative inline-grid items-center h-9 rounded-lg bg-[#181C26]/95 border border-white/[0.1] hover:border-white/[0.2] transition-colors">
                  <span
                    aria-hidden="true"
                    className="col-start-1 row-start-1 invisible pl-7 pr-8 text-[13px] font-medium whitespace-nowrap"
                  >
                    {statusMeta.label}
                  </span>
                  <span
                    className="pointer-events-none absolute left-3 w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: statusMeta.color }}
                  />
                  <select
                    value={game.status}
                    onChange={(e) =>
                      void updateGame(game.id, { status: e.target.value as GameStatus })
                    }
                    aria-label="Game status"
                    className="col-start-1 row-start-1 w-full min-w-0 h-full appearance-none bg-transparent pl-7 pr-8 text-[13px] leading-none font-medium outline-none cursor-pointer"
                    style={{ color: statusMeta.color }}
                  >
                    {GAME_STATUSES.map((st) => (
                      <option key={st.id} value={st.id} className="bg-[#131722] text-white">
                        {st.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    className="pointer-events-none absolute right-2.5 w-3.5 h-3.5 opacity-80"
                    style={{ color: statusMeta.color }}
                  />
                </div>

                <div className="relative inline-grid items-center h-9 rounded-lg bg-[#181C26]/95 border border-white/[0.1] hover:border-white/[0.2] transition-colors">
                  <span
                    aria-hidden="true"
                    className="col-start-1 row-start-1 invisible pl-3 pr-8 text-[13px] font-medium whitespace-nowrap"
                  >
                    {GAME_CATEGORIES.find((c) => c.id === game.category)?.label ?? game.category}
                  </span>
                  <select
                    value={game.category}
                    onChange={(e) => {
                      const cat = e.target.value as GameCategory;
                      void updateGame(game.id, {
                        category: cat,
                        excludeFromTracking: cat !== "game" ? true : game.excludeFromTracking,
                      });
                    }}
                    aria-label="Classify entry"
                    className="col-start-1 row-start-1 w-full min-w-0 h-full appearance-none bg-transparent pl-3 pr-8 text-[13px] leading-none font-medium text-[#E2E8F0] outline-none cursor-pointer"
                  >
                    {GAME_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id} className="bg-[#131722] text-white">
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-2.5 w-3.5 h-3.5 text-[#9AA4B6]" />
                </div>
              </div>
            </div>

            {/* Inline Tag Drawer (only shown when user clicks + Tag) */}
            {showTagEditor && (
              <div className="relative z-20 mt-4 pt-3 border-t border-white/[0.08] flex flex-wrap items-center gap-2">
                {tags.map((tag) => {
                  const active = game.tags.some((t) => t.id === tag.id);
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      onClick={() => void toggleGameTag(game.id, tag.id)}
                      className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md text-[12px] border transition-colors ${
                        active
                          ? "bg-[#1C202B] border-[#FF5A36]/50 text-white font-medium"
                          : "bg-white/[0.04] border-white/[0.08] text-[#9AA4B6] hover:text-white"
                      }`}
                    >
                      <IconTag className="w-3 h-3" style={{ color: tag.color }} />
                      <span>{tag.name}</span>
                    </button>
                  );
                })}
                <div className="inline-flex items-center gap-1.5">
                  <input
                    autoFocus
                    value={newTagInput}
                    onChange={(e) => setNewTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void handleAddInlineTag();
                      if (e.key === "Escape") setShowTagEditor(false);
                    }}
                    placeholder="New tag..."
                    className="h-7 w-36 px-2.5 rounded-md bg-[#0C0E13] border border-white/[0.12] text-[12px] text-white placeholder-[#7D879A] outline-none focus:border-[#FF5A36]/60"
                  />
                  <button
                    type="button"
                    onClick={() => void handleAddInlineTag()}
                    className="h-7 px-2.5 rounded-md bg-[#1C202B] hover:bg-[#252B3B] border border-white/[0.1] text-[12px] text-white"
                  >
                    Add
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowTagEditor(false)}
                    className="p-1 text-[#8E96A4] hover:text-white"
                    title="Close"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Unified 5-Column Metric Strip (Concept 3) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 border-y border-white/[0.07] divide-y sm:divide-y-0 sm:divide-x divide-white/[0.07] bg-[var(--bg-sidebar)]">
            <div
              onClick={() => setEditingImported(true)}
              title="Click to adjust historical / imported playtime"
              className="px-6 py-3.5 cursor-pointer hover:bg-white/[0.02] transition-colors"
            >
              <div className="text-[11.5px] font-medium text-[#8E96A4]">Playtime</div>
              {editingImported ? (
                <div className="flex items-center gap-1.5 mt-1" onClick={(e) => e.stopPropagation()}>
                  <input
                    autoFocus
                    type="number"
                    step="0.5"
                    value={importedHoursInput}
                    onChange={(e) => setImportedHoursInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void handleSaveImportedHours();
                      if (e.key === "Escape") setEditingImported(false);
                    }}
                    onBlur={() => void handleSaveImportedHours()}
                    className="w-20 px-2 py-0.5 rounded bg-[#0C0E13] border border-[#FF5A36] text-[14px] text-white tabular-nums outline-none"
                  />
                  <span className="text-[12px] text-[#8E96A4]">h base</span>
                </div>
              ) : (
                <div className="text-[17px] font-bold text-white tabular-nums mt-0.5">
                  {formatPlaytime(game.totalSeconds, true)}
                </div>
              )}
            </div>

            <div className="px-6 py-3.5">
              <div className="text-[11.5px] font-medium text-[#8E96A4]">Last Played</div>
              <div className="text-[17px] font-bold text-white mt-0.5">
                {formatRelativeTime(game.lastPlayedAt)}
              </div>
            </div>

            <div className="px-6 py-3.5">
              <div className="text-[11.5px] font-medium text-[#8E96A4]">Last 30 Days</div>
              <div className="text-[17px] font-bold text-white tabular-nums mt-0.5">
                {monthSessionsCount} {monthSessionsCount === 1 ? "session" : "sessions"}
              </div>
            </div>

            <div className="px-6 py-3.5">
              <div className="text-[11.5px] font-medium text-[#8E96A4]">HowLongToBeat</div>
              <div className="text-[17px] font-bold text-white tabular-nums mt-0.5">
                {game.hltbMainHours ? `~${game.hltbMainHours}h` : "—"}
              </div>
            </div>

            <div className="px-6 py-3.5">
              <div className="text-[11.5px] font-medium text-[#8E96A4]">Install Size</div>
              <div className="flex items-center gap-2 text-[17px] font-bold text-white tabular-nums mt-0.5">
                {game.isInstalled && (
                  <span className="w-2 h-2 rounded-full bg-[#2DD4BF] shrink-0" title="Installed" />
                )}
                <span>{game.installSizeBytes ? formatBytes(game.installSizeBytes) : "—"}</span>
              </div>
            </div>
          </div>

          {/* Concept 1 Clean Flat Tab Bar inside the Unified Sheet */}
          <nav
            aria-label="Game detail sections"
            className="flex items-center gap-1 px-5 border-b border-white/[0.07] bg-[var(--bg-sidebar)] overflow-x-auto no-scrollbar"
          >
            {(
              [
                { id: "overview", label: "Overview" },
                { id: "media", label: "Media & Clips" },
                { id: "progress", label: "Progress" },
                { id: "tweaks", label: "Tweaks & Config" },
                { id: "news", label: "Patch Notes" },
                { id: "performance", label: "Performance" },
              ] as { id: DetailTab; label: string }[]
            ).map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative h-11 px-3.5 text-[13px] font-medium whitespace-nowrap transition-colors ${
                    active
                      ? "text-white font-semibold"
                      : "text-[#8E96A4] hover:text-[#E2E8F0]"
                  }`}
                >
                  {tab.label}
                  {active && (
                    <span className="absolute inset-x-2.5 bottom-0 h-[2px] rounded-full bg-[#FF5A36]" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Active Tab Content inside the Same Unified Surface */}
          {activeTab === "media" ? (
            <MediaTab game={game} meta={detailMeta} onSaveMeta={handleSaveDetailMeta} />
          ) : activeTab === "progress" ? (
            <ProgressTab game={game} meta={detailMeta} onSaveMeta={handleSaveDetailMeta} />
          ) : activeTab === "tweaks" ? (
            <TweaksTab
              game={game}
              profiles={profiles}
              meta={detailMeta}
              onSaveMeta={handleSaveDetailMeta}
            />
          ) : activeTab === "news" ? (
            <NewsTab game={game} />
          ) : activeTab === "performance" ? (
            <PerformanceTab game={game} meta={detailMeta} onSaveMeta={handleSaveDetailMeta} />
          ) : (
          /* Seamless Two-Column Overview Body Inside the Same Unified Surface (Concept 2) */
          <div className="grid grid-cols-1 lg:grid-cols-12 lg:divide-x divide-white/[0.07]">
            {/* Left Column (7 cols): Edit Info (on-demand), Description, Notes, Journal, Activity & Sessions */}
            <div className="lg:col-span-7 divide-y divide-white/[0.07]">
              {/* On-Demand Edit Game Info Form */}
              {editingInfo && (
                <div className="p-6 space-y-3 bg-[var(--bg-surface)]">
                  <div className="flex items-center justify-between">
                    <h3 className="text-[14px] font-semibold text-white">Edit Game Information</h3>
                    <button
                      type="button"
                      onClick={() => setEditingInfo(false)}
                      className="text-[12px] text-[#9AA4B6] hover:text-white"
                    >
                      Close
                    </button>
                  </div>
                  <form
                    key={game.id}
                    className="grid gap-2.5 text-[13px]"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const data = new FormData(e.currentTarget);
                      const field = (name: string) => String(data.get(name) ?? "").trim();
                      void updateGame(game.id, {
                        developer: field("developer"),
                        description: field("description"),
                        genres: field("genres")
                          .split(",")
                          .map((g) => g.trim())
                          .filter(Boolean),
                      });
                      setEditingInfo(false);
                    }}
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        aria-label="Developer"
                        name="developer"
                        placeholder="Developer"
                        defaultValue={game.developer ?? ""}
                        className="px-3 py-2 rounded-lg bg-[#0C0E13] border border-white/[0.1] text-white outline-none focus:border-[#FF5A36]/60"
                      />
                      <input
                        aria-label="Genres"
                        name="genres"
                        placeholder="Genres (comma separated)"
                        defaultValue={game.genres.join(", ")}
                        className="px-3 py-2 rounded-lg bg-[#0C0E13] border border-white/[0.1] text-white outline-none focus:border-[#FF5A36]/60"
                      />
                    </div>
                    <textarea
                      aria-label="Description"
                      name="description"
                      rows={3}
                      placeholder="Description..."
                      defaultValue={game.description ?? ""}
                      className="px-3 py-2 rounded-lg bg-[#0C0E13] border border-white/[0.1] text-white outline-none focus:border-[#FF5A36]/60"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingInfo(false)}
                        className="h-8 px-3 rounded-lg bg-[#181C26] text-[#CBD5E1] text-[12.5px]"
                      >
                        Cancel
                      </button>
                      <button className="btn-ember h-8 px-4 rounded-lg text-[12.5px]">
                        Save information
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {/* About / Description & Screenshots */}
              {(game.description || (extras && (extras.publisher || extras.screenshots.length > 0))) && (
                <div className="p-6 space-y-3">
                  {game.description && (
                    <p className="text-[13.5px] text-[#C4CCD9] leading-relaxed">
                      {game.description}
                    </p>
                  )}
                  {extras && !!extras.screenshots.length && (
                    <details className="text-[12.5px] text-[#9AA4B6]">
                      <summary className="cursor-pointer hover:text-white select-none">
                        Screenshots ({extras.screenshots.length})
                      </summary>
                      <div className="grid grid-cols-2 gap-2.5 mt-3">
                        {extras.screenshots.map((url, i) => (
                          <button
                            key={url}
                            onClick={() => void openUrl(url)}
                            className="rounded-lg overflow-hidden border border-white/[0.08] hover:border-white/[0.2] transition-colors"
                          >
                            <img
                              className="w-full h-full object-cover"
                              src={url}
                              loading="lazy"
                              alt={`${game.title} screenshot ${i + 1}`}
                            />
                          </button>
                        ))}
                      </div>
                    </details>
                  )}
                </div>
              )}

              {/* Personal Notes (Clean Prose by Default; Textbox Only When Editing) */}
              <div className="p-6 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[14px] font-semibold text-white leading-none">
                    Personal Notes
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      if (editingNotes) {
                        saveNotes();
                        setEditingNotes(false);
                      } else {
                        setEditingNotes(true);
                        setTimeout(() => notesRef.current?.focus(), 20);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-lg bg-[#181C26] hover:bg-[#222736] border border-white/[0.08] text-[12px] leading-none text-[#CBD5E1] btn-tactile"
                  >
                    <Edit3 className="w-3 h-3" />
                    <span>{editingNotes ? "Done" : "Edit"}</span>
                  </button>
                </div>

                {editingNotes ? (
                  <textarea
                    ref={notesRef}
                    value={notesDraft}
                    onChange={(e) => setNotesDraft(e.target.value)}
                    onBlur={() => {
                      saveNotes();
                      setEditingNotes(false);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") {
                        saveNotes();
                        setEditingNotes(false);
                      }
                    }}
                    rows={4}
                    placeholder="Where you left off, boss tips, build ideas, mod load order, keybinds..."
                    className="w-full rounded-xl bg-[#0C0E13] border border-[#FF5A36]/55 p-3 text-[13px] text-[#E2E8F0] placeholder-[#6E7789] outline-none resize-y leading-relaxed"
                  />
                ) : (
                  <div
                    onClick={() => {
                      setEditingNotes(true);
                      setTimeout(() => notesRef.current?.focus(), 20);
                    }}
                    className="cursor-pointer rounded-lg py-1 text-[13.5px] leading-relaxed group"
                    title="Click or press N to edit notes"
                  >
                    {notesDraft.trim() ? (
                      <p className="text-[#D4DCE8] whitespace-pre-wrap">{notesDraft}</p>
                    ) : (
                      <p className="text-[#7D879A] group-hover:text-[#9AA4B6] transition-colors">
                        No notes yet — click Edit or press <kbd className="font-mono text-[#CBD5E1]">N</kbd> to jot down builds, boss tips, or reminders.
                      </p>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap gap-1.5 pt-1">
                  {quickLinks.map((lk) => (
                    <button
                      key={lk.label}
                      onClick={() => void openUrl(lk.url)}
                      className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.07] text-[12px] leading-none text-[#CBD5E1] transition-colors"
                    >
                      <ExternalLink className="w-3 h-3 text-[#8E96A4] shrink-0" />
                      <span>{lk.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Play Journal (Embedded Flat Read-Only Until Edit) */}
              <div className="p-6">
                <GameJournal key={game.id} game={game} sessions={sessions} embedded />
              </div>

              {/* Recent Sessions & Playtime Activity */}
              <div className="p-6 space-y-5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[14px] font-semibold text-white leading-none">
                    Sessions &amp; Activity
                  </h3>
                  <button
                    onClick={() => setShowLogSession((v) => !v)}
                    className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-lg bg-[#181C26] hover:bg-[#222736] border border-white/[0.08] text-[12px] leading-none text-[#CBD5E1] transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" />
                    <span>Log Session</span>
                  </button>
                </div>

                {showLogSession && (
                  <div className="p-3 rounded-xl bg-[#0C0E13] border border-white/[0.09] flex flex-wrap items-center gap-2.5 text-[12.5px]">
                    <span className="text-[#9AA4B6]">Duration (minutes):</span>
                    <input
                      autoFocus
                      type="number"
                      min={1}
                      value={logMinutes}
                      onChange={(e) => setLogMinutes(e.target.value)}
                      className="w-20 h-8 px-2.5 rounded-md bg-[#141822] border border-white/[0.12] text-white tabular-nums outline-none"
                    />
                    <button
                      onClick={() => void handleLogSession()}
                      className="btn-ember h-8 px-3.5 rounded-md text-[12.5px]"
                    >
                      Save
                    </button>
                    <button
                      onClick={() => setShowLogSession(false)}
                      className="text-[#8E96A4] hover:text-white px-1.5"
                    >
                      Cancel
                    </button>
                  </div>
                )}

                {/* 7-Day Flat Bar Chart */}
                <div className="grid grid-cols-7 gap-3 items-end h-24 pt-1">
                  {last7Days.map((d, i) => {
                    const pct =
                      d.seconds > 0 ? Math.max(12, Math.round((d.seconds / maxBarSec) * 100)) : 5;
                    return (
                      <div key={i} className="flex flex-col items-center gap-1.5 h-full justify-end">
                        <div
                          className="w-full max-w-[32px] rounded-t-md transition-all"
                          title={`${d.label}: ${formatDurationDetailed(d.seconds)}`}
                          style={{
                            height: `${pct}%`,
                            backgroundColor:
                              d.seconds > 0 ? "#2DD4BF" : "rgba(255,255,255,0.06)",
                            opacity: d.seconds > 0 ? 0.85 : 1,
                          }}
                        />
                        <span className="text-[11.5px] text-[#8E96A4]">{d.label}</span>
                      </div>
                    );
                  })}
                </div>

                {/* 14-Week Mini Contribution Heatmap */}
                <div className="grid grid-flow-col grid-rows-7 gap-1.5 overflow-x-auto pb-1">
                  {heatmapDays.map((cell) => {
                    const intensity =
                      cell.seconds === 0
                        ? 0
                        : cell.seconds < 1800
                          ? 0.3
                          : cell.seconds < 5400
                            ? 0.55
                            : cell.seconds < 10800
                              ? 0.8
                              : 1;
                    return (
                      <div
                        key={cell.date}
                        title={`${cell.date}: ${
                          cell.seconds > 0 ? formatDurationDetailed(cell.seconds) : "No sessions"
                        }`}
                        className="w-3.5 h-3.5 rounded-[3px]"
                        style={{
                          backgroundColor: intensity === 0 ? "rgba(255,255,255,0.05)" : "#2DD4BF",
                          opacity: intensity === 0 ? 1 : intensity,
                        }}
                      />
                    );
                  })}
                </div>

                {/* Recent Sessions Flat Hairline List */}
                <div className="pt-3 border-t border-white/[0.06]">
                  {sessions.length === 0 ? (
                    <p className="text-[13px] text-[#7D879A]">
                      {game.excludeFromTracking
                        ? "Background playtime tracking is disabled for this entry."
                        : "No tracked sessions yet. Launch the game—Kova tracks hours automatically."}
                    </p>
                  ) : (
                    <div className="divide-y divide-white/[0.05] max-h-56 overflow-y-auto pr-1">
                      {sessions.slice(0, 10).map((s) => (
                        <div
                          key={s.id}
                          className="group flex items-center justify-between py-2.5 text-[13px]"
                        >
                          <div className="flex items-center gap-2.5 text-[#CBD5E1]">
                            <IconClock className="w-3.5 h-3.5 text-[#7D879A] shrink-0" />
                            <span>{formatRelativeTime(s.startedAt)}</span>
                            <span className="text-white/20">·</span>
                            <span className="text-[#9AA4B6]">
                              {new Date(s.startedAt * 1000).toLocaleDateString(undefined, {
                                month: "short",
                                day: "numeric",
                              })}
                            </span>
                            {s.isManual && (
                              <span className="text-[11px] px-1.5 py-0.5 rounded bg-white/[0.06] text-[#9AA4B6]">
                                Manual
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="tabular-nums font-medium text-white">
                              {formatDurationDetailed(s.durationSeconds)}
                            </span>
                            <button
                              onClick={async () => {
                                await deleteSession(s.id);
                                setSessions((prev) => prev.filter((x) => x.id !== s.id));
                              }}
                              className="opacity-0 group-hover:opacity-100 text-[#7D879A] hover:text-rose-400 transition-opacity"
                              title="Delete session"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Right Column (5 cols): HLTB, Save Backups & Storage/Launch Rows */}
            <div className="lg:col-span-5 divide-y divide-white/[0.07]">
              {game.category === "game" && (
                <div className="p-6">
                  <HltbCard game={game} embedded />
                </div>
              )}

              <div className="p-6">
                <SaveBackupCard game={game} accent={accent} embedded />
              </div>

              {/* Storage & Launch Sources */}
              <div className="p-6 space-y-3.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-[14px] font-semibold text-white flex items-center gap-2 leading-none">
                    <HardDrive className="w-4 h-4 text-[#8E96A4] shrink-0" />
                    <span>Storage &amp; Launch</span>
                  </h3>
                  {game.isInstalled && (
                    <button
                      onClick={() => setUninstallConfirmGameId(game.id)}
                      className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md bg-rose-500/12 hover:bg-rose-500/22 border border-rose-400/25 text-[12px] leading-none text-rose-300 transition-colors"
                    >
                      <Trash2 className="w-3 h-3 shrink-0" />
                      <span>Uninstall</span>
                    </button>
                  )}
                </div>

                <div className="text-[12px] text-[#9AA4B6] font-mono break-all bg-[var(--bg-surface)] rounded-lg px-3 py-2 border border-white/[0.06]">
                  {game.installDir ?? primarySource?.executablePath ?? "Launcher-managed install"}
                </div>

                <div className="divide-y divide-white/[0.05]">
                  {game.sources.map((src) => (
                    <div
                      key={src.id}
                      className="flex items-center justify-between py-2 text-[12.5px] gap-3"
                    >
                      <span className="font-medium flex items-center gap-2 text-[#E2E8F0] shrink-0">
                        <LauncherLogo
                          provider={src.provider}
                          monochrome
                          className="w-3.5 h-3.5 text-[#9AA4B6]"
                        />
                        {getProviderMeta(src.provider).label}
                      </span>
                      <span className="text-[11.5px] text-[#7D879A] truncate font-mono">
                        {src.launchUri ?? src.executablePath ?? src.externalId}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
          )}
        </div>
      </div>
    </div>
  );
}
