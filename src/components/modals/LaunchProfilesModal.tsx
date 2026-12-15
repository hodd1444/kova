import { useEffect, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { FolderOpen, Layers, Plus, Trash2, X, Zap } from "lucide-react";
import { api } from "@/lib/api";
import { useGameStore } from "@/store/useGameStore";
import type { LaunchProfile } from "@/types";

export function LaunchProfilesModal() {
  const { games, profilesModalGameId, setProfilesModalGameId, showToast } = useGameStore(
    useShallow((s) => ({
      games: s.games,
      profilesModalGameId: s.profilesModalGameId,
      setProfilesModalGameId: s.setProfilesModalGameId,
      showToast: s.showToast,
    }))
  );
  const [profiles, setProfiles] = useState<LaunchProfile[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [exeOverride, setExeOverride] = useState("");
  const [launchArgs, setLaunchArgs] = useState("");
  const [delay, setDelay] = useState(0);
  const [workingDir, setWorkingDir] = useState("");
  const [highPerf, setHighPerf] = useState(false);
  const [preApps, setPreApps] = useState<string[]>([]);
  const [closeCompanions, setCloseCompanions] = useState(false);
  const [isDefault, setIsDefault] = useState(false);

  const game = games.find((g) => g.id === profilesModalGameId);

  const loadProfiles = async (gid: string) => {
    const list = await api.listLaunchProfiles(gid);
    setProfiles(list);
  };

  useEffect(() => {
    if (!profilesModalGameId) return;
    resetForm();
    void loadProfiles(profilesModalGameId);
  }, [profilesModalGameId]);

  const resetForm = () => {
    setEditingId(null);
    setName("");
    setExeOverride("");
    setLaunchArgs("");
    setDelay(0);
    setWorkingDir("");
    setHighPerf(false);
    setPreApps([]);
    setCloseCompanions(false);
    setIsDefault(false);
  };

  const selectForEdit = (p: LaunchProfile) => {
    setEditingId(p.id);
    setName(p.name);
    setExeOverride(p.executableOverride ?? "");
    setLaunchArgs(p.launchArgs ?? "");
    setDelay(p.delaySeconds);
    setWorkingDir(p.workingDir ?? "");
    setHighPerf(p.highPerformancePower);
    setPreApps(p.preLaunchApps);
    setCloseCompanions(p.closeCompanionOnExit);
    setIsDefault(p.isDefault);
  };

  if (!profilesModalGameId || !game) return null;

  const browseExe = async (onPick: (path: string) => void) => {
    const picked = await openDialog({
      multiple: false,
      filters: [{ name: "Executables", extensions: ["exe", "bat", "cmd", "lnk"] }],
    });
    if (typeof picked === "string") onPick(picked);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      await api.upsertLaunchProfile({
        id: editingId,
        gameId: game.id,
        name: name.trim(),
        isDefault,
        sourceId: null,
        executableOverride: exeOverride.trim() || null,
        launchArgs: launchArgs.trim() || null,
        workingDir: workingDir.trim() || null,
        delaySeconds: delay,
        highPerformancePower: highPerf,
        preLaunchApps: preApps,
        closeCompanionOnExit: closeCompanions,
      });
      await loadProfiles(game.id);
      resetForm();
      window.dispatchEvent(new CustomEvent("kova:profiles-updated", { detail: game.id }));
      showToast("Launch profile saved", "success");
    } catch (err) {
      showToast(`Failed to save profile: ${String(err)}`, "error");
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.deleteLaunchProfile(id);
      await loadProfiles(game.id);
      if (editingId === id) resetForm();
      window.dispatchEvent(new CustomEvent("kova:profiles-updated", { detail: game.id }));
      showToast("Profile deleted", "info");
    } catch (err) {
      showToast(`Failed to delete profile: ${String(err)}`, "error");
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 kova-backdrop-enter"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setProfilesModalGameId(null);
      }}
    >
      <div className="w-[620px] max-w-[95vw] max-h-[88vh] rounded-2xl glass-modal flex flex-col overflow-hidden kova-modal-enter">
        <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Layers className="w-4.5 h-4.5 text-[#FF5A36] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-white truncate">
                Launch Profiles &amp; Automation — {game.title}
              </h2>
              <p className="text-[11px] text-[#7D879A]">
                Create presets (Vanilla, Modded SKSE, High Perf) with power-plan &amp; companion-app hooks
              </p>
            </div>
          </div>
          <button
            onClick={() => setProfilesModalGameId(null)}
            className="text-[#7D879A] hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Existing Profiles */}
          {profiles.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6E788C]">
                Saved Profiles
              </div>
              {profiles.map((p) => (
                <div
                  key={p.id}
                  onClick={() => selectForEdit(p)}
                  className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl border cursor-pointer text-xs transition-colors ${
                    editingId === p.id
                      ? "bg-[#FF5A36]/14 border-[#FF5A36]/40"
                      : "bg-white/[0.03] border-white/[0.07] hover:bg-white/[0.06]"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-white">{p.name}</span>
                      {p.isDefault && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#FF5A36]/18 text-[#FF8566]">
                          Default
                        </span>
                      )}
                      {p.highPerformancePower && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300">
                          <Zap className="w-2.5 h-2.5" />
                          High Perf
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#7D879A] font-mono truncate mt-0.5">
                      {p.executableOverride ?? "Default launcher source"}
                      {p.launchArgs ? ` ${p.launchArgs}` : ""}
                    </div>
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleDelete(p.id);
                    }}
                    className="p-1.5 text-[#6E788C] hover:text-rose-400"
                    title="Delete profile"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Create / Edit Form */}
          <form onSubmit={(e) => void handleSave(e)} className="space-y-3.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6E788C]">
                {editingId ? "Edit Profile" : "New Launch Profile"}
              </span>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-[#FF7152] hover:text-[#FF8C70]"
                >
                  + Create New Instead
                </button>
              )}
            </div>

            <div className="space-y-1">
              <label className="text-[#CBD5E1] font-medium">Profile Name</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Modded (SKSE), Competitive High-Perf, DX11..."
                className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.1] focus:border-[#FF5A36] text-white outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[#CBD5E1] font-medium">
                Executable Override (optional — leave blank to use launcher)
              </label>
              <div className="flex gap-2">
                <input
                  value={exeOverride}
                  onChange={(e) => setExeOverride(e.target.value)}
                  placeholder="C:\Games\Skyrim\skse64_loader.exe"
                  className="flex-1 px-3 py-2 rounded-xl bg-black/40 border border-white/[0.1] focus:border-[#FF5A36] text-white font-mono outline-none"
                />
                <button
                  type="button"
                  onClick={() => void browseExe(setExeOverride)}
                  className="px-3 py-2 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] text-white inline-flex items-center gap-1.5"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  Browse
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[#CBD5E1] font-medium">Launch Arguments (optional)</label>
              <input
                value={launchArgs}
                onChange={(e) => setLaunchArgs(e.target.value)}
                placeholder="e.g. -dx12 -novid"
                className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.1] focus:border-[#FF5A36] text-white font-mono outline-none"
              />
            </div>

            <input value={workingDir} onChange={e => setWorkingDir(e.target.value)}
              placeholder="Working directory (optional)" className="w-full px-3 py-2 rounded-xl bg-black/40 text-white"/>
            <label className="flex items-center justify-between text-[#CBD5E1]">
              Wait after starting companions (seconds)
              <input type="number" min={0} max={60} value={delay} className="bg-black/40 p-2 rounded-lg"
                onChange={e => setDelay(Math.min(60, Math.max(0, Math.floor(Number(e.target.value)))))} />
            </label>
            {/* Pre-Launch Automation */}
            <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.07] space-y-3">
              <div className="font-medium text-white flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-amber-400" />
                Pre / Post-Launch Automation
              </div>

              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <span className="text-[#CBD5E1]">
                  Switch Windows to High Performance power plan (auto-restores on exit)
                </span>
                <input
                  type="checkbox"
                  checked={highPerf}
                  onChange={(e) => setHighPerf(e.target.checked)}
                  className="accent-[#FF5A36]"
                />
              </label>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[#94A3B8]">Companion Apps to Launch (OBS, Discord, RTSS...)</span>
                  <button
                    type="button"
                    onClick={() =>
                      void browseExe((p) => setPreApps((prev) => (prev.includes(p) ? prev : [...prev, p])))
                    }
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white/[0.06] hover:bg-white/[0.12] text-[#E2E8F0]"
                  >
                    <Plus className="w-3 h-3" />
                    Add App
                  </button>
                </div>
                {preApps.map((appPath, index) => (
                  <div
                    key={appPath}
                    className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-black/35 font-mono text-[11px] text-[#CBD5E1]"
                  >
                    <span className="truncate flex-1">{appPath}</span>
                    {index > 0 && <button type="button" title="Move up" onClick={() => {
                      const next = [...preApps];
                      [next[index-1],next[index]] = [next[index],next[index-1]];
                      setPreApps(next);
                    }}>↑</button>}
                    <button
                      type="button"
                      onClick={() => setPreApps((prev) => prev.filter((x) => x !== appPath))}
                      className="text-[#6E788C] hover:text-rose-400 ml-2"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>

              {preApps.length > 0 && (
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span className="text-[#CBD5E1]">Close spawned companion apps when game exits</span>
                  <input
                    type="checkbox"
                    checked={closeCompanions}
                    onChange={(e) => setCloseCompanions(e.target.checked)}
                    className="accent-[#FF5A36]"
                  />
                </label>
              )}
            </div>

            <label className="flex items-center gap-2 cursor-pointer text-[#CBD5E1]">
              <input
                type="checkbox"
                checked={isDefault}
                onChange={(e) => setIsDefault(e.target.checked)}
                className="accent-[#FF5A36]"
              />
              Set as default profile when pressing Play / Enter
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setProfilesModalGameId(null)}
                className="px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-[#CBD5E1]"
              >
                Close
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl btn-ember"
              >
                {editingId ? "Update Profile" : "Save Profile"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
