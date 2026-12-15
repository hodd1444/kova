import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useShallow } from "zustand/react/shallow";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Sparkles,
} from "lucide-react";
import { AppLogo, LauncherLogo } from "@/components/icons/BrandIcons";
import { api } from "@/lib/api";
import { useGameStore } from "@/store/useGameStore";
import type { LauncherStatus, ScanProgressEvent, ScanReport } from "@/types";

type Step = "detect" | "scanning" | "preferences";

export function OnboardingModal() {
  const {
    onboardingOpen,
    setOnboardingOpen,
    settings,
    saveSettings,
    scanLaunchers,
    games,
  } = useGameStore(
    useShallow((s) => ({
      onboardingOpen: s.onboardingOpen,
      setOnboardingOpen: s.setOnboardingOpen,
      settings: s.settings,
      saveSettings: s.saveSettings,
      scanLaunchers: s.scanLaunchers,
      games: s.games,
    }))
  );

  const [step, setStep] = useState<Step>("detect");
  const [detecting, setDetecting] = useState(true);
  const [launchers, setLaunchers] = useState<LauncherStatus[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Live scanning state
  const [progress, setProgress] = useState<ScanProgressEvent | null>(null);
  const [completedLog, setCompletedLog] = useState<string[]>([]);
  const [scanReport, setScanReport] = useState<ScanReport | null>(null);

  // Step 3 preferences
  const [hideOnLaunch, setHideOnLaunch] = useState(true);
  const [restoreOnExit, setRestoreOnExit] = useState(true);
  const [startWithWindows, setStartWithWindows] = useState(false);
  const [soundsEnabled, setSoundsEnabled] = useState(true);
  const [sgdbKey, setSgdbKey] = useState("");

  useEffect(() => {
    if (!onboardingOpen) return;
    setStep("detect");
    setDetecting(true);
    setProgress(null);
    setCompletedLog([]);
    setScanReport(null);

    if (settings) {
      setHideOnLaunch(settings.hideToTrayOnLaunch);
      setRestoreOnExit(settings.restoreFromTrayOnExit);
      setStartWithWindows(settings.startWithWindows);
      setSoundsEnabled(settings.soundsEnabled);
      setSgdbKey(settings.steamgriddbApiKey ?? "");
    }

    void api
      .detectLaunchers()
      .then((list) => {
        setLaunchers(list);
        const installed = list.filter((l) => l.installed).map((l) => l.id);
        setSelectedIds(installed.length > 0 ? installed : list.map((l) => l.id));
        setDetecting(false);
      })
      .catch(() => setDetecting(false));
  }, [onboardingOpen]);

  useEffect(() => {
    if (!onboardingOpen) return;
    let disposed = false;
    let unlisten: (() => void) | null = null;
    void listen<ScanProgressEvent>("scan:progress", (ev) => {
      if (disposed) return;
      setProgress(ev.payload);
      setCompletedLog((prev) =>
        prev.includes(ev.payload.label) ? prev : [...prev, ev.payload.label]
      );
    }).then((u) => {
      if (disposed) u();
      else unlisten = u;
    });
    return () => {
      disposed = true;
      if (unlisten) unlisten();
    };
  }, [onboardingOpen]);

  if (!onboardingOpen) return null;

  const toggleLauncher = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleStartScan = async () => {
    const base = settings ?? {
      minimizeToTrayOnClose: true,
      hideToTrayOnLaunch: true,
      restoreFromTrayOnExit: true,
      startWithWindows: false,
      idlePauseMinutes: 15,
      hasCompletedOnboarding: false,
      theme: "obsidian" as const,
      reducedMotion: false,
      discordRpcEnabled: true,
      discordRpcShowIdle: false,
      discordRpcShowPlaytime: true,
      globalHotkeyEnabled: true,
      globalHotkey: "Ctrl+Alt+Space",
      soundsEnabled,
      gridDensity: "comfortable" as const,
      sidebarCollapsed: false,
      windowWidth: null,
      windowHeight: null,
      windowX: null,
      windowY: null,
      windowMaximized: false,
      checkUpdatesOnStartup: true,
      updateRepo: "hodd1444/kova",
      saveBackupDir: null,
      steamgriddbApiKey: null,
      steamApiKey: null,
      steamId: null,
      enabledProviders: selectedIds,
    };

    // Save selected launchers before scanning
    await saveSettings(
      {
        ...base,
        enabledProviders: [...selectedIds, "manual"],
      },
      true
    );

    setStep("scanning");
    setCompletedLog([]);
    const report = await scanLaunchers();
    setScanReport(report);
    setTimeout(() => setStep("preferences"), 500);
  };

  const handleFinish = async () => {
    const base = settings ?? {
      minimizeToTrayOnClose: true,
      hideToTrayOnLaunch: hideOnLaunch,
      restoreFromTrayOnExit: restoreOnExit,
      startWithWindows,
      idlePauseMinutes: 15,
      hasCompletedOnboarding: true,
      theme: "obsidian" as const,
      reducedMotion: false,
      discordRpcEnabled: true,
      discordRpcShowIdle: false,
      discordRpcShowPlaytime: true,
      globalHotkeyEnabled: true,
      globalHotkey: "Ctrl+Alt+Space",
      soundsEnabled,
      gridDensity: "comfortable" as const,
      sidebarCollapsed: false,
      windowWidth: null,
      windowHeight: null,
      windowX: null,
      windowY: null,
      windowMaximized: false,
      checkUpdatesOnStartup: true,
      updateRepo: "hodd1444/kova",
      saveBackupDir: null,
      steamgriddbApiKey: null,
      steamApiKey: null,
      steamId: null,
      enabledProviders: [...selectedIds, "manual"],
    };

    await saveSettings(
      {
        ...base,
        hideToTrayOnLaunch: hideOnLaunch,
        restoreFromTrayOnExit: restoreOnExit,
        startWithWindows,
        soundsEnabled,
        steamgriddbApiKey: sgdbKey.trim() || null,
        hasCompletedOnboarding: true,
      },
      true
    );
    setOnboardingOpen(false);
  };

  const gameOnlyCount = games.filter((g) => g.category === "game").length;
  const softwareCount = games.filter((g) => g.category !== "game").length;

  const stepIndex = step === "detect" ? 1 : step === "scanning" ? 2 : 3;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#06070A]/85 p-4 sm:p-6 kova-backdrop-enter">
      <div className="w-[660px] max-w-[95vw] max-h-[92vh] rounded-2xl glass-modal flex flex-col overflow-hidden kova-modal-enter">
        {/* Top Progress Header */}
        <div className="px-6 py-4 border-b border-white/[0.08] bg-white/[0.02] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <AppLogo size={34} />
            <div>
              <h1 className="text-[15px] font-bold text-white tracking-tight">
                Welcome to Kova
              </h1>
              <p className="text-[11px] text-[#8B95A7]">
                Step {stepIndex} of 3 ·{" "}
                {step === "detect"
                  ? "Select Your Launchers"
                  : step === "scanning"
                    ? "Indexing Library & Playtime"
                    : "Final Preferences"}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {[1, 2, 3].map((n) => (
              <span
                key={n}
                className={`h-1.5 rounded-full transition-all ${
                  n === stepIndex
                    ? "w-7 bg-[#FF5A36]"
                    : n < stepIndex
                      ? "w-3 bg-[#2DD4BF]"
                      : "w-3 bg-white/[0.12]"
                }`}
              />
            ))}
          </div>
        </div>

        {/* Step 1: Detect & Choose Launchers */}
        {step === "detect" && (
          <div className="p-6 space-y-5 overflow-y-auto flex-1">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-white">
                Which PC launchers should we connect?
              </h2>
              <p className="text-xs text-[#8B95A7] leading-relaxed">
                We checked your PC for installed storefronts. Kova will import your installed
                games, pull offline Steam playtime, filter out background services, and classify
                utilities like Wallpaper Engine automatically.
              </p>
            </div>

            {detecting ? (
              <div className="py-12 flex flex-col items-center justify-center gap-3 text-xs text-[#8E96A4]">
                <Loader2 className="w-6 h-6 text-[#FF5A36] animate-spin" />
                <span>Checking installed launchers on your PC...</span>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {launchers.map((l) => {
                  const selected = selectedIds.includes(l.id);
                  return (
                    <button
                      key={l.id}
                      onClick={() => toggleLauncher(l.id)}
                      className={`flex items-center justify-between px-3.5 py-3 rounded-xl border text-left transition-all ${
                        selected
                          ? "bg-[#FF5A36]/14 border-[#FF5A36]/45 text-white"
                          : "bg-black/25 border-white/[0.07] text-[#8E96A4] hover:border-white/[0.16]"
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <LauncherLogo provider={l.id} className="w-6 h-6 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">{l.displayName}</div>
                          <div className="text-[11px] text-[#7D879A]">
                            {l.installed ? (
                              <span className="text-emerald-400">
                                Detected · {l.detectedGames}{" "}
                                {l.detectedGames === 1 ? "item" : "items"}
                              </span>
                            ) : (
                              "Not detected"
                            )}
                          </div>
                        </div>
                      </div>
                      <div
                        className={`w-5 h-5 rounded-md flex items-center justify-center border shrink-0 ${
                          selected
                            ? "bg-[#FF5A36] border-[#FF7152] text-[#08090C]"
                            : "border-white/[0.18]"
                        }`}
                      >
                        {selected && <Check className="w-3.5 h-3.5" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-white/[0.07]">
              <button
                onClick={() => void handleFinish()}
                className="text-xs text-[#7D879A] hover:text-white transition-colors"
              >
                Skip setup for now
              </button>
              <button
                onClick={() => void handleStartScan()}
                disabled={detecting || selectedIds.length === 0}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl btn-ember text-xs disabled:opacity-50"
              >
                Scan {selectedIds.length} {selectedIds.length === 1 ? "Launcher" : "Launchers"}
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Step 2: Live Scan Progress */}
        {step === "scanning" && (
          <div className="p-6 space-y-5 overflow-y-auto flex-1">
            <div className="flex items-center gap-3">
              <Loader2 className="w-5 h-5 text-[#FF5A36] animate-spin shrink-0" />
              <div>
                <h2 className="text-base font-semibold text-white">
                  {progress?.label ?? "Scanning selected launchers..."}
                </h2>
                <p className="text-xs text-[#8B95A7]">
                  {progress?.detail ?? "Reading local manifests and offline playtime data"}
                </p>
              </div>
            </div>

            {/* Progress Bar */}
            <div className="space-y-1.5">
              <div className="h-2 w-full rounded-full bg-white/[0.07] overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#FF5A36] to-[#2DD4BF] transition-all duration-300"
                  style={{
                    width: `${
                      progress
                        ? Math.max(
                            12,
                            Math.round((progress.step / Math.max(1, progress.totalSteps)) * 100)
                          )
                        : 15
                    }%`,
                  }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-[#7D879A] tabular-nums">
                <span>
                  {progress
                    ? `Launcher ${progress.step} of ${progress.totalSteps}`
                    : "Initializing..."}
                </span>
                <span>{progress?.foundSoFar ?? 0} entries indexed</span>
              </div>
            </div>

            {/* Step-by-step live checklist */}
            <div className="rounded-xl bg-black/35 border border-white/[0.07] p-3.5 space-y-2 max-h-52 overflow-y-auto">
              {completedLog.map((line, i) => {
                const isLatest = i === completedLog.length - 1 && !scanReport;
                return (
                  <div key={line} className="flex items-center gap-2.5 text-xs">
                    {isLatest ? (
                      <Loader2 className="w-3.5 h-3.5 text-[#FF5A36] animate-spin shrink-0" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#2DD4BF] shrink-0" />
                    )}
                    <span className={isLatest ? "text-white font-medium" : "text-[#94A3B8]"}>
                      {line}
                    </span>
                  </div>
                );
              })}
              <div className="flex items-center gap-2.5 text-xs text-[#6E788C]">
                <Sparkles className="w-3.5 h-3.5 text-[#2DD4BF]/80 shrink-0" />
                <span>Filtering services, classifying tools, &amp; queuing cover artwork...</span>
              </div>
            </div>
          </div>
        )}

        {/* Step 3: Summary & Quick Preferences */}
        {step === "preferences" && (
          <div className="p-6 space-y-5 overflow-y-auto flex-1">
            <div className="p-4 rounded-xl bg-[#2DD4BF]/10 border border-[#2DD4BF]/30 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <CheckCircle2 className="w-6 h-6 text-[#2DD4BF] shrink-0" />
                <div>
                  <div className="text-sm font-semibold text-white">
                    Library Ready — {gameOnlyCount} {gameOnlyCount === 1 ? "Game" : "Games"} Found
                  </div>
                  <div className="text-xs text-emerald-200/80">
                    {softwareCount > 0 &&
                      `${softwareCount} app/tool(s) auto-sorted into Apps & Tools & excluded from tracking · `}
                    {scanReport && scanReport.skippedServices > 0
                      ? `${scanReport.skippedServices} background service(s) ignored · `
                      : ""}
                    Artwork is downloading in the background.
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <QuickToggle
                title="Hide to system tray when launching a game"
                desc="Tucks Kova out of the way automatically whenever you launch a game."
                checked={hideOnLaunch}
                onChange={setHideOnLaunch}
              />
              <QuickToggle
                title="Restore window when game exits"
                desc="Pop Kova back open automatically after your gaming session ends."
                checked={restoreOnExit}
                onChange={setRestoreOnExit}
              />
              <QuickToggle
                title="Start with Windows (minimized to tray)"
                desc="Track playtime automatically even for games launched directly from Steam/Epic."
                checked={startWithWindows}
                onChange={setStartWithWindows}
              />
              <QuickToggle
                title="Enable launch & event sounds"
                desc="Play subtle chimes only when launching games, booting Kova, or completing save backups."
                checked={soundsEnabled}
                onChange={setSoundsEnabled}
              />
            </div>

            <div className="space-y-1.5 pt-2 border-t border-white/[0.07]">
              <div className="flex items-center justify-between text-xs">
                <label className="font-medium text-[#CBD5E1]">
                  Optional: SteamGridDB API Key (better art for non-Steam games)
                </label>
                <button
                  onClick={() =>
                    void openUrl("https://www.steamgriddb.com/profile/preferences/api")
                  }
                  className="inline-flex items-center gap-1 text-[#FF7152] hover:text-[#FF8C70]"
                >
                  Free Key
                  <ExternalLink className="w-3 h-3" />
                </button>
              </div>
              <input
                type="password"
                value={sgdbKey}
                onChange={(e) => setSgdbKey(e.target.value)}
                placeholder="Leave blank to use zero-config Steam CDN artwork"
                className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.1] focus:border-[#FF5A36] text-xs text-white placeholder-[#5A6478] outline-none font-mono"
              />
            </div>

            <div className="flex justify-end pt-1">
              <button
                onClick={() => void handleFinish()}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl btn-ember text-xs"
              >
                Enter Kova
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function QuickToggle({
  title,
  desc,
  checked,
  onChange,
}: {
  title: string;
  desc: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-4 p-3 rounded-xl bg-white/[0.03] border border-white/[0.06] cursor-pointer">
      <div>
        <div className="text-xs font-medium text-white">{title}</div>
        <div className="text-[11px] text-[#7D879A]">{desc}</div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative w-10 h-5.5 rounded-full shrink-0 transition-colors ${
          checked ? "bg-[#FF5A36]" : "bg-white/[0.14]"
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 w-4.5 h-4.5 rounded-full bg-white shadow transition-transform ${
            checked ? "translate-x-[18px]" : "translate-x-0"
          }`}
        />
      </button>
    </label>
  );
}
