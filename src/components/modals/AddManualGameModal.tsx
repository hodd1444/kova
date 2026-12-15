import { useEffect, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { FolderOpen, Gamepad2, X } from "lucide-react";
import { useGameStore } from "@/store/useGameStore";
import type { GameStatus } from "@/types";

function deriveGameTitle(filePath: string): string {
  const stem = filePath.split(/[\\/]/).pop()?.replace(/\.[^.]+$/, "") ?? "";
  return stem.replace(/[_]+/g, " ").trim();
}

export function AddManualGameModal() {
  const {
    addManualModalOpen,
    droppedExePath,
    setAddManualModalOpen,
    setDroppedExePath,
    addManualGame,
    openGameDetail,
  } = useGameStore(
    useShallow((s) => ({
      addManualModalOpen: s.addManualModalOpen,
      droppedExePath: s.droppedExePath,
      setAddManualModalOpen: s.setAddManualModalOpen,
      setDroppedExePath: s.setDroppedExePath,
      addManualGame: s.addManualGame,
      openGameDetail: s.openGameDetail,
    }))
  );
  const [title, setTitle] = useState(() =>
    droppedExePath ? deriveGameTitle(droppedExePath) : ""
  );
  const [exePath, setExePath] = useState(() => droppedExePath ?? "");
  const [rom, setRom] = useState("");
  const [launchArgs, setLaunchArgs] = useState("");
  const [status, setStatus] = useState<GameStatus>("backlog");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (droppedExePath) {
      setExePath(droppedExePath);
      setTitle((prev) => prev.trim() || deriveGameTitle(droppedExePath));
    }
  }, [droppedExePath]);

  const closeModal = () => {
    setDroppedExePath(null);
    setAddManualModalOpen(false);
  };

  if (!addManualModalOpen) return null;

  const browseExe = async () => {
    const picked = await openDialog({
      multiple: false,
      filters: [{ name: "Executables", extensions: ["exe", "bat", "cmd", "lnk"] }],
    });
    if (typeof picked === "string") {
      setExePath(picked);
      if (!title.trim()) {
        setTitle(deriveGameTitle(picked));
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !exePath.trim()) return;
    setSubmitting(true);
    const created = await addManualGame({
      title: title.trim(),
      executablePath: exePath.trim(),
      launchArgs: launchArgs.trim() || null,
      emulated: !!rom && launchArgs.includes(rom),
      status,
    });
    setSubmitting(false);
    if (created) {
      setTitle("");
      setExePath("");
      setLaunchArgs("");
      setDroppedExePath(null);
      setAddManualModalOpen(false);
      openGameDetail(created.id);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 kova-backdrop-enter"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) closeModal();
      }}
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="w-[480px] max-w-[92vw] rounded-2xl glass-modal p-6 space-y-5 kova-modal-enter"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#FF5A36]/14 border border-[#FF5A36]/30 flex items-center justify-center text-[#FF5A36]">
              <Gamepad2 className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">Add Custom Game</h2>
              <p className="text-[11px] text-[#7D879A]">
                Drop any .exe or .lnk onto Kova, or browse a standalone install below
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeModal}
            className="text-[#7D879A] hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3.5 text-xs">
          <div className="space-y-1.5">
            <label className="text-[#CBD5E1] font-medium">Executable Path</label>
            <div className="flex gap-2">
              <input
                required
                value={exePath}
                onChange={(e) => setExePath(e.target.value)}
                placeholder="C:\Games\MyGame\game.exe"
                className="flex-1 px-3 py-2 rounded-xl bg-black/40 border border-white/[0.1] focus:border-[#FF5A36] text-white font-mono outline-none"
              />
              <button
                type="button"
                onClick={() => void browseExe()}
                className="px-3 py-2 rounded-xl bg-white/[0.07] hover:bg-white/[0.13] border border-white/[0.08] text-white inline-flex items-center gap-1.5"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                Browse
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-[#CBD5E1] font-medium">Game Title</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Hollow Knight"
              className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.1] focus:border-[#FF5A36] text-white outline-none"
            />
          </div>

          <button type="button" className="text-xs text-[#ff896f] text-left" onClick={async () => {
            const rom = await openDialog({ multiple:false, title:"Select a game file for this emulator" });
            if (typeof rom === "string") {
              setRom(rom);
              setTitle(deriveGameTitle(rom));
              setLaunchArgs('"' + rom + '"');
            }
          }}>Using an emulator? Pick a ROM as its launch argument</button>
          <div className="space-y-1.5">
            <label className="text-[#CBD5E1] font-medium">Launch Arguments (optional)</label>
            <input
              value={launchArgs}
              onChange={(e) => setLaunchArgs(e.target.value)}
              placeholder="e.g. -dx12 --windowed"
              className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.1] focus:border-[#FF5A36] text-white font-mono outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[#CBD5E1] font-medium">Status</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as GameStatus)}
              className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.1] text-white outline-none"
            >
              <option value="backlog" className="bg-[#131722]">Backlog</option>
              <option value="playing" className="bg-[#131722]">Playing</option>
              <option value="completed" className="bg-[#131722]">Completed</option>
              <option value="endless" className="bg-[#131722]">Endless</option>
            </select>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={closeModal}
            className="px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] text-xs text-[#CBD5E1]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 rounded-xl btn-ember text-xs disabled:opacity-50"
          >
            {submitting ? "Adding..." : "Add to Library"}
          </button>
        </div>
      </form>
    </div>
  );
}
