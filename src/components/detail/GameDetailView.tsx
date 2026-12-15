import { GameJournal } from "./GameJournal";
import { useEffect, useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  ArrowLeft,
  ChevronDown,
  Clock,
  ExternalLink,
  Eye,
  EyeOff,
  FolderOpen,
  Gamepad2,
  GitMerge,
  HardDrive,
  Heart,
  ImagePlus,
  Layers,
  MoreHorizontal,
  Play,
  Plus,
  RefreshCw,
  Square,
  Tag as TagIcon,
  Trash2,
  Zap,
} from "lucide-react";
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
import { useGameStore } from "@/store/useGameStore";
import type { GameCategory, GameStatus, LaunchProfile, PlaySession } from "@/types";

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
    setImportedHoursInput((game.importedSeconds / 3600).toFixed(1));
  }, [game?.id]);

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

  // Listen for 'N' shortcut custom event to focus notes
  useEffect(() => {
    const handler = () => notesRef.current?.focus();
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
    <div className="h-full overflow-y-auto relative app-bg">
      {/* Subtle Adaptive Ambient Top Glow */}
      <div
        className="pointer-events-none absolute top-0 inset-x-0 h-[440px] opacity-25"
        style={{
          background: `radial-gradient(ellipse 70% 55% at 35% 15%, ${accent}, transparent 75%)`,
        }}
      />

      {/* Full-Bleed Cinematic Hero Container (normal flex flow so responsive wrapping never overlaps top controls!) */}
      <div className="relative min-h-[340px] w-full z-20 flex flex-col justify-between px-6 pt-4 pb-5 gap-6">
        {/* Clipped Background Artwork Layer */}
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          {heroUrl ? (
            <img
              src={heroUrl}
              alt={game.title}
              className="w-full h-full object-cover object-center scale-[1.01]"
            />
          ) : (
            <div
              className="w-full h-full"
              style={{
                background: `linear-gradient(135deg, ${accent}40 0%, #141926 55%, var(--bg-obsidian) 100%)`,
              }}
            />
          )}
          {/* Cinematic Gradient Fade to Theme Canvas */}
          <div
            className="absolute inset-0"
            style={{
              background:
                "linear-gradient(to top, var(--bg-obsidian) 0%, rgba(8,9,12,0.58) 55%, rgba(8,9,12,0.28) 100%)",
            }}
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#08090C]/80 via-transparent to-transparent" />
        </div>

        {/* Top Back Button + Hero Edit */}
        <div className="relative flex items-center justify-between z-10">
          <button
            onClick={() => openGameDetail(null)}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-black/75 hover:bg-black/90 border border-white/[0.12] text-xs font-medium text-[#E2E8F0] btn-tactile"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Library
            <kbd className="text-[10px] px-1 rounded bg-white/[0.08] text-[#94A3B8]">Esc</kbd>
          </button>

          <button
            onClick={() => void handlePickCustomArt("hero")}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-black/70 hover:bg-black/88 border border-white/[0.1] text-[11px] text-[#CBD5E1] btn-tactile"
            title="Set custom hero banner"
          >
            <ImagePlus className="w-3.5 h-3.5" />
            Banner
          </button>
        </div>

        {/* Lower Hero Overlay: Cover Art + Title + Action Bar + Right Stat Cards */}
        <div className="relative flex flex-wrap items-end justify-between gap-5 z-20">
          <div className="flex items-end gap-5 min-w-0 flex-1">
            {/* Overlapping 2:3 Cover Poster */}
            <div
              onClick={() => void handlePickCustomArt("cover")}
              title="Click to pick cover art — or press Ctrl+V to paste an image from clipboard"
              className="group relative w-[122px] h-[182px] rounded-xl overflow-hidden shrink-0 border border-white/[0.15] shadow-2xl cursor-pointer bg-[#131722]"
            >
              {coverUrl ? (
                <img src={coverUrl} alt={game.title} className="w-full h-full object-cover" />
              ) : (
                <div
                  className="w-full h-full flex items-center justify-center"
                  style={{ background: `linear-gradient(155deg, ${accent}44, #131722)` }}
                >
                  <Gamepad2 className="w-9 h-9" style={{ color: accent }} />
                </div>
              )}
              <div className="opacity-0 group-hover:opacity-100 transition-opacity absolute inset-0 bg-black/70 flex flex-col items-center justify-center text-[11px] text-white gap-1 px-2 text-center">
                <ImagePlus className="w-4 h-4 text-[#FF8547]" />
                <span className="font-semibold">Change Cover</span>
                <span className="text-[10px] text-[#9AA4B6]">or Ctrl+V paste</span>
              </div>
            </div>

            {/* Title, Pills & Play/Quit Action Bar */}
            <div className="space-y-3 min-w-0 pb-1">
              <div className="space-y-1.5">
                <h1 className="text-3xl font-bold tracking-tight text-white drop-shadow-sm truncate">
                  {game.title}
                </h1>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-black/55 border border-white/[0.12] font-medium"
                    style={{ color: providerMeta.color }}
                  >
                    <LauncherLogo provider={primarySource?.provider ?? "manual"} className="w-3.5 h-3.5" />
                    {providerMeta.label}
                  </span>

                  {/* Category Classification Selector */}
                  <select
                    value={game.category}
                    onChange={(e) => {
                      const cat = e.target.value as GameCategory;
                      void updateGame(game.id, {
                        category: cat,
                        excludeFromTracking: cat !== "game" ? true : game.excludeFromTracking,
                      });
                    }}
                    title="Classify as Game, Software, or Tool"
                    className="px-2 py-0.5 rounded-full bg-black/55 border border-white/[0.12] text-xs font-medium text-[#CBD5E1] outline-none cursor-pointer"
                  >
                    {GAME_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id} className="bg-[#131722] text-white">
                        {c.label}
                      </option>
                    ))}
                  </select>

                  {/* Clickable Status Selector */}
                  <select
                    value={game.status}
                    onChange={(e) =>
                      void updateGame(game.id, { status: e.target.value as GameStatus })
                    }
                    className="px-2.5 py-0.5 rounded-full bg-black/55 border border-white/[0.12] text-xs font-medium outline-none cursor-pointer"
                    style={{ color: statusMeta.color }}
                  >
                    {GAME_STATUSES.map((st) => (
                      <option key={st.id} value={st.id} className="bg-[#131722] text-white">
                        ● {st.label}
                      </option>
                    ))}
                  </select>

                  {game.excludeFromTracking && (
                    <span
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/30 text-amber-300 text-[11px] font-medium"
                      title="Excluded from background playtime tracking"
                    >
                      <EyeOff className="w-3 h-3" />
                      Untracked
                    </span>
                  )}

                  {game.genres.slice(0, 2).map((g) => (
                    <span
                      key={g}
                      className="px-2 py-0.5 rounded-full bg-white/[0.07] text-[#CBD5E1] border border-white/[0.08]"
                    >
                      {g}
                    </span>
                  ))}

                  {game.installSizeBytes ? (
                    <span className="text-[#94A3B8] tabular-nums">
                      Installed · {formatBytes(game.installSizeBytes)}
                    </span>
                  ) : null}
                </div>
              </div>

              {/* Action Controls */}
              <div className="flex items-center gap-2 relative">
                {isPlayingNow ? (
                  /* Running state -> Quit with confirmation (prevents double-starting!) */
                  <button
                    onClick={() => setQuitConfirmGameId(game.id)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-rose-500 hover:bg-rose-400 text-sm font-semibold text-white transition-all shadow-[0_0_24px_-4px_rgba(244,63,94,0.65)]"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                    Running · Quit
                    <span className="text-[11px] opacity-80 font-normal">(Enter)</span>
                  </button>
                ) : (
                  <div ref={sourceMenuRef} className="relative inline-flex rounded-xl shadow-lg">
                    <button
                      onClick={() => void launchGame(game.id, primarySource?.id)}
                      className="inline-flex items-center gap-2 px-5 py-2.5 text-sm btn-ember rounded-l-xl"
                    >
                      <Play className="w-4 h-4 fill-current" />
                      Play
                      {profiles.find((p) => p.isDefault) && (
                        <span className="text-[11px] opacity-80 font-medium">
                          · {profiles.find((p) => p.isDefault)?.name}
                        </span>
                      )}
                      <span className="text-[11px] opacity-75 font-mono">(Enter)</span>
                    </button>
                    <button
                      onClick={() => setShowSourceMenu((v) => !v)}
                      className="px-2.5 rounded-r-xl btn-ember border-l border-black/20"
                      title="Launch Profiles & Sources"
                    >
                      <ChevronDown className="w-4 h-4" />
                    </button>

                    {showSourceMenu && (
                      <div className="absolute top-12 left-0 w-64 rounded-xl glass-modal p-1.5 z-50 space-y-0.5">
                        {profiles.length > 0 && (
                          <>
                            <div className="px-2 py-1 text-[10px] uppercase tracking-wider text-[#7D879A]">
                              Launch Profiles
                            </div>
                            {profiles.map((prof) => (
                              <button
                                key={prof.id}
                                onClick={() => {
                                  setShowSourceMenu(false);
                                  void launchGame(game.id, undefined, prof.id);
                                }}
                                className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs text-white hover:bg-white/[0.08]"
                              >
                                <span className="flex items-center gap-2 truncate">
                                  <Play className="w-3 h-3 text-emerald-400 fill-current shrink-0" />
                                  <span className="truncate">{prof.name}</span>
                                </span>
                                <span className="flex items-center gap-1 shrink-0">
                                  {prof.highPerformancePower && (
                                    <Zap className="w-3 h-3 text-amber-400" />
                                  )}
                                  {prof.isDefault && (
                                    <span className="text-[10px] text-[#FF7152]">Default</span>
                                  )}
                                </span>
                              </button>
                            ))}
                            <div className="my-1 border-t border-white/[0.08]" />
                          </>
                        )}

                        {game.sources.length > 1 && (
                          <>
                            <div className="px-2 py-1 text-[10px] uppercase tracking-wider text-[#7D879A]">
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
                                className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs text-white hover:bg-white/[0.08]"
                              >
                                <span className="flex items-center gap-2">
                                  <LauncherLogo provider={src.provider} className="w-3.5 h-3.5" />
                                  {getProviderMeta(src.provider).label}
                                </span>
                                {src.isPrimary && (
                                  <span className="text-[10px] text-[#FF7152]">Default</span>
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
                          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-[#FF7152] hover:bg-[#FF5A36]/14"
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
                  className={`p-2.5 rounded-xl border transition-colors ${
                    game.isFavorite
                      ? "bg-rose-500/18 border-rose-400/35 text-rose-400"
                      : "bg-white/[0.06] border-white/[0.1] text-[#CBD5E1] hover:bg-white/[0.12]"
                  }`}
                  title="Favorite (F)"
                >
                  <Heart className={`w-4 h-4 ${game.isFavorite ? "fill-current" : ""}`} />
                </button>

                {game.installDir && (
                  <button
                    onClick={() =>
                      void api
                        .openInstallFolder(game.id)
                        .catch((e) => showToast(String(e), "error"))
                    }
                    className="p-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-[#CBD5E1] transition-colors"
                    title="Open Install Folder"
                  >
                    <FolderOpen className="w-4 h-4" />
                  </button>
                )}

                {/* More Options Dropdown (now unclipped and cleanly z-50!) */}
                <div ref={moreMenuRef} className="relative">
                  <button
                    onClick={() => setShowMoreMenu((v) => !v)}
                    className={`p-2.5 rounded-xl border transition-colors ${
                      showMoreMenu
                        ? "bg-white/[0.15] border-white/[0.25] text-white"
                        : "bg-white/[0.06] hover:bg-white/[0.12] border-white/[0.1] text-[#CBD5E1]"
                    }`}
                    title="More actions"
                  >
                    <MoreHorizontal className="w-4 h-4" />
                  </button>

                  {showMoreMenu && (
                    <div className="absolute top-12 left-0 w-60 rounded-xl glass-modal p-1.5 z-50 space-y-0.5 text-xs">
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
                        <span>Refresh Artwork & Metadata</span>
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

          {/* Right Side Stat Readout Cards */}
          <div className="flex items-center gap-2.5 shrink-0 pb-1">
            <div
              onClick={() => setEditingImported(true)}
              title="Click to adjust historical / imported playtime"
              className="px-4 py-2.5 rounded-xl glass-panel cursor-pointer hover:border-white/[0.18] transition-colors"
            >
              {editingImported ? (
                <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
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
                    className="w-16 px-1.5 py-0.5 rounded bg-black/50 border border-[#FF5A36] text-sm text-white tabular-nums outline-none"
                  />
                  <span className="text-xs text-[#8B95A7]">h base</span>
                </div>
              ) : (
                <div className="text-lg font-bold text-white tabular-nums">
                  {formatPlaytime(game.totalSeconds, true)}
                </div>
              )}
              <div className="text-[11px] text-[#8B95A7]">Total Playtime</div>
            </div>

            <div className="px-4 py-2.5 rounded-xl glass-panel">
              <div className="text-lg font-bold text-white">
                {formatRelativeTime(game.lastPlayedAt)}
              </div>
              <div className="text-[11px] text-[#8B95A7]">Last Played</div>
            </div>

            <div className="px-4 py-2.5 rounded-xl glass-panel">
              <div className="text-lg font-bold text-white tabular-nums">
                {monthSessionsCount} {monthSessionsCount === 1 ? "session" : "sessions"}
              </div>
              <div className="text-[11px] text-[#8B95A7]">Last 30 Days</div>
            </div>
          </div>
        </div>
      </div>

      {/* Main 2-Column Bento Grid */}
      <div className="px-6 py-5 grid grid-cols-1 lg:grid-cols-12 gap-5 pb-10 relative z-10">
        {/* Left Column (7 cols): Playtime Activity + Description + Sessions */}
        <div className="lg:col-span-7 space-y-5">
          {extras && <div className="space-y-2 text-xs text-[#b8c2d4]">
            <div>{[extras.publisher, extras.releaseDate].filter(Boolean).join(" · ")}</div>
            {!!extras.screenshots.length && <details>
              <summary className="cursor-pointer">Screenshots · {extras.screenshots.length}</summary>
              <div className="grid grid-cols-2 gap-2 mt-2">
                {extras.screenshots.map((url,i) => <button key={url} onClick={() => void openUrl(url)}>
                  <img className="rounded-lg" src={url} loading="lazy" alt={`${game.title} screenshot ${i+1}`}/>
                </button>)}
              </div>
            </details>}
          </div>}
          {game.description && (
            <div className="p-4 rounded-2xl glass-panel text-[13.5px] text-[#B8C2D4] leading-relaxed">
              {game.description}
              {game.developer && (
                <div className="mt-2 text-xs text-[#7D879A]">Developer: {game.developer}</div>
              )}
            </div>
          )}

          {/* Playtime Activity Card */}
          <div className="p-5 rounded-2xl glass-panel space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Playtime Activity</h3>
              <button
                onClick={() => setShowLogSession((v) => !v)}
                className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[#CBD5E1] transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Log Session
              </button>
            </div>

            {showLogSession && (
              <div className="p-3 rounded-xl bg-black/35 border border-white/[0.08] flex items-center gap-3 text-xs">
                <span className="text-[#94A3B8]">Duration (minutes):</span>
                <input
                  type="number"
                  min={1}
                  value={logMinutes}
                  onChange={(e) => setLogMinutes(e.target.value)}
                  className="w-20 px-2 py-1 rounded-md bg-[#131722] border border-white/[0.12] text-white tabular-nums outline-none"
                />
                <button
                  onClick={() => void handleLogSession()}
                  className="px-3 py-1 rounded-md font-semibold text-slate-950"
                  style={{ backgroundColor: accent }}
                >
                  Save
                </button>
                <button
                  onClick={() => setShowLogSession(false)}
                  className="text-[#8B95A7] hover:text-white"
                >
                  Cancel
                </button>
              </div>
            )}

            {/* 7-Day Bar Chart */}
            <div className="grid grid-cols-7 gap-3 items-end h-28 pt-2">
              {last7Days.map((d, i) => {
                const pct =
                  d.seconds > 0 ? Math.max(12, Math.round((d.seconds / maxBarSec) * 100)) : 4;
                return (
                  <div key={i} className="flex flex-col items-center gap-2 h-full justify-end">
                    <div
                      className="w-full max-w-[34px] rounded-t-md transition-all"
                      title={`${d.label}: ${formatDurationDetailed(d.seconds)}`}
                      style={{
                        height: `${pct}%`,
                        background:
                          d.seconds > 0
                            ? `linear-gradient(to top, ${accent}, ${accent}88)`
                            : "rgba(255,255,255,0.06)",
                      }}
                    />
                    <span className="text-[11px] text-[#7D879A]">{d.label}</span>
                  </div>
                );
              })}
            </div>

            {/* 14-Week Mini Contribution Heatmap */}
            <div className="pt-1">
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
                      className="w-3.5 h-3.5 rounded-[3px] transition-transform hover:scale-125"
                      style={{
                        backgroundColor: intensity === 0 ? "rgba(255,255,255,0.05)" : accent,
                        opacity: intensity === 0 ? 1 : intensity,
                      }}
                    />
                  );
                })}
              </div>
            </div>

            {/* Recent Sessions */}
            <div className="space-y-2 pt-2 border-t border-white/[0.06]">
              <div className="text-xs font-medium text-[#8B95A7]">Recent Sessions</div>
              {sessions.length === 0 ? (
                <p className="text-xs text-[#647087] py-2">
                  {game.excludeFromTracking
                    ? "Background playtime tracking is disabled for this entry."
                    : "No tracked sessions yet. Launch the game—Kova tracks hours automatically in the background."}
                </p>
              ) : (
                <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
                  {sessions.slice(0, 10).map((s) => (
                    <div
                      key={s.id}
                      className="group flex items-center justify-between px-3 py-2 rounded-lg bg-white/[0.025] hover:bg-white/[0.05] text-xs"
                    >
                      <div className="flex items-center gap-2.5 text-[#CBD5E1]">
                        <Clock className="w-3.5 h-3.5 text-[#6E788C]" />
                        <span>{formatRelativeTime(s.startedAt)}</span>
                        <span className="text-[#647087]">·</span>
                        <span className="text-[#8B95A7]">
                          {new Date(s.startedAt * 1000).toLocaleDateString(undefined, {
                            month: "short",
                            day: "numeric",
                          })}
                        </span>
                        {s.isManual && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/[0.06] text-[#94A3B8]">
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
                          className="opacity-0 group-hover:opacity-100 text-[#6E788C] hover:text-rose-400 transition-opacity"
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

        {/* Right Column (5 cols): HLTB + Gamer's Toolbox Bento Cards */}
        <div className="lg:col-span-5 space-y-4">
          {game.category === "game" && <HltbCard game={game} />}
          <details className="glass-panel rounded-2xl p-5 text-xs text-[#b8c2d4]">
            <summary className="cursor-pointer text-sm font-semibold text-white">Edit game information</summary>
            <form key={game.id} className="mt-3 grid gap-2" onSubmit={e => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              const field = (name:string) => String(data.get(name) ?? "").trim();
              void updateGame(game.id, { developer: field("developer"), description: field("description"),
                genres: field("genres").split(",").map(g => g.trim()).filter(Boolean) });
            }}>
              <input aria-label="Developer" name="developer" placeholder="Developer" defaultValue={game.developer ?? ""} className="p-2 rounded-lg bg-black/30"/>
              <input aria-label="Genres" name="genres" placeholder="Genres, comma separated" defaultValue={game.genres.join(", ")} className="p-2 rounded-lg bg-black/30"/>
              <textarea aria-label="Description" name="description" rows={4} placeholder="Description" defaultValue={game.description ?? ""} className="p-2 rounded-lg bg-black/30"/>
              <button className="btn-ember p-2 rounded-lg">Save information</button>
            </form>
          </details>
          <GameJournal key={game.id} game={game} sessions={sessions} />
          {/* Game Notes & Quick Links */}
          <div className="p-5 rounded-2xl glass-panel space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Game Notes & Links</h3>
              <span className="text-[10px] text-[#6E788C] font-mono">Press N to edit</span>
            </div>
            <textarea
              ref={notesRef}
              value={notesDraft}
              onChange={(e) => setNotesDraft(e.target.value)}
              onBlur={saveNotes}
              rows={4}
              placeholder="Where you left off, boss tips, build ideas, mod load order, keybinds..."
              className="w-full rounded-xl bg-black/35 border border-white/[0.08] focus:border-[#FF5A36]/55 p-3 text-xs text-[#E2E8F0] placeholder-[#5A6478] outline-none resize-y leading-relaxed"
            />
            <div className="flex flex-wrap gap-1.5">
              {quickLinks.map((lk) => (
                <button
                  key={lk.label}
                  onClick={() => void openUrl(lk.url)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.11] border border-white/[0.07] text-[11px] text-[#CBD5E1] transition-colors"
                >
                  <ExternalLink className="w-3 h-3 text-[#7D879A]" />
                  {lk.label}
                </button>
              ))}
            </div>
          </div>

          {/* Save Backups + Config & Mod Manager Quick-Links */}
          <SaveBackupCard game={game} accent={accent} />

          {/* Storage & Launch Sources */}
          <div className="p-5 rounded-2xl glass-panel space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-[#8B95A7]" />
                Storage & Launch
              </h3>
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium tabular-nums text-[#CBD5E1]">
                  {formatBytes(game.installSizeBytes)}
                </span>
                {game.isInstalled && (
                  <button
                    onClick={() => setUninstallConfirmGameId(game.id)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/12 hover:bg-rose-500/25 border border-rose-400/25 text-[11px] text-rose-300 transition-colors"
                  >
                    <Trash2 className="w-3 h-3" />
                    Uninstall
                  </button>
                )}
              </div>
            </div>
            <div className="text-xs text-[#8B95A7] font-mono break-all bg-black/30 rounded-lg px-3 py-2 border border-white/[0.06]">
              {game.installDir ?? primarySource?.executablePath ?? "Launcher-managed install"}
            </div>
            <div className="space-y-1.5">
              {game.sources.map((src) => (
                <div
                  key={src.id}
                  className="flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg bg-white/[0.03] border border-white/[0.05]"
                >
                  <span
                    className="font-medium flex items-center gap-1.5"
                    style={{ color: getProviderMeta(src.provider).color }}
                  >
                    <LauncherLogo provider={src.provider} className="w-3.5 h-3.5" />
                    {getProviderMeta(src.provider).label}
                  </span>
                  <span className="text-[11px] text-[#7D879A] truncate max-w-[210px] font-mono">
                    {src.launchUri ?? src.executablePath ?? src.externalId}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Tags Card */}
          <div className="p-5 rounded-2xl glass-panel space-y-3">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <TagIcon className="w-4 h-4 text-[#8B95A7]" />
              Tags
            </h3>
            <div className="flex flex-wrap gap-1.5">
              {tags.map((tag) => {
                const active = game.tags.some((t) => t.id === tag.id);
                return (
                  <button
                    key={tag.id}
                    onClick={() => void toggleGameTag(game.id, tag.id)}
                    className={`px-2.5 py-1 rounded-full text-xs border transition-colors ${
                      active
                        ? "text-white font-medium"
                        : "bg-white/[0.03] border-white/[0.08] text-[#8B95A7] hover:text-white"
                    }`}
                    style={
                      active
                        ? {
                            backgroundColor: `${tag.color}28`,
                            borderColor: `${tag.color}66`,
                          }
                        : undefined
                    }
                  >
                    {tag.name}
                  </button>
                );
              })}
            </div>
            <div className="flex gap-2">
              <input
                value={newTagInput}
                onChange={(e) => setNewTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void handleAddInlineTag();
                }}
                placeholder="Add new tag..."
                className="flex-1 px-3 py-1.5 rounded-lg bg-black/35 border border-white/[0.08] text-xs text-white placeholder-[#5A6478] outline-none focus:border-[#FF5A36]/55"
              />
              <button
                onClick={() => void handleAddInlineTag()}
                className="px-3 py-1.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] text-xs text-white"
              >
                Add
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
