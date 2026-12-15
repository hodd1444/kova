import { useState } from "react";
import { collections, type Rule } from "@/lib/collections";
import { useGameStore } from "@/store/useGameStore";

const storage = "kova.collections.v1";
function currentFilters() {
  const { rule, sourceFilter, statusFilter, tagFilter, searchQuery, onlyFavorites,
    onlyInstalled, onlyNeverPlayed, onlyRecentlyAdded, sortBy, viewMode, gridDensity } = useGameStore.getState();
  return { rule, sourceFilter, statusFilter, tagFilter, searchQuery, onlyFavorites,
    onlyInstalled, onlyNeverPlayed, onlyRecentlyAdded, sortBy, viewMode, gridDensity };
}
type Saved = { name: string; artwork?: string; filters: ReturnType<typeof currentFilters> };
function load(): Saved[] {
  try {
    const data = JSON.parse(localStorage.getItem(storage) ?? "[]");
    return Array.isArray(data) ? data.filter(v => v?.name && v.filters) : [];
  } catch { return []; }
}

export function Collections() {
  const rule = useGameStore(s => s.rule);
  const [saved, setSaved] = useState(load);
  const [name, setName] = useState("");
  const [artwork, setArtwork] = useState("");
  const [editing, setEditing] = useState(false);
  const persist = (next: Saved[]) => {
    try {
      localStorage.setItem(storage, JSON.stringify(next));
      setSaved(next);
      setName("");
      setArtwork("");
      setEditing(false);
    } catch { useGameStore.getState().showToast("Could not save this collection", "error"); }
  };
  const chooseArt = async (file?: File) => {
    if (!file) return;
    try {
      const bitmap = await createImageBitmap(file);
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 80;
      const side = Math.min(bitmap.width, bitmap.height);
      canvas.getContext("2d")?.drawImage(bitmap, (bitmap.width-side)/2, (bitmap.height-side)/2, side, side, 0,0,80,80);
      bitmap.close();
      setArtwork(canvas.toDataURL("image/jpeg", .85));
    } catch { useGameStore.getState().showToast("Could not read this image", "error"); }
  };
  return <div className="flex items-center flex-wrap gap-2 text-xs text-[#b8c2d4]">
    <select aria-label="Smart collection" className="rounded-lg bg-[#151922] px-3 py-1.5 border border-white/10"
      value={rule} onChange={e => useGameStore.setState({ rule: e.target.value as Rule | "", focusedIndex: 0 })}>
      <option value="">All collections</option>
      {Object.entries(collections).map(([id,label]) => <option key={id} value={id}>{label}</option>)}
    </select>
    {saved.map(item => <span key={item.name} className="rounded-full bg-white/5 px-3 py-1">
      {item.artwork && <img className="inline-block w-5 h-5 rounded-full mr-2" alt="" src={item.artwork}/>}
      <button className="hover:text-white" onClick={() => useGameStore.setState({ ...item.filters, focusedIndex: 0 })}>{item.name}</button>
      {editing && <button className="ml-2 text-orange-300" aria-label={`Remove ${item.name}`} onClick={() => persist(saved.filter(s => s !== item))}>×</button>}
    </span>)}
    <button className="text-[#ff896f]" onClick={() => setEditing(!editing)}>{editing ? "Cancel" : "+ Save filters"}</button>
    {editing && <form onSubmit={e => {
      e.preventDefault();
      if (name.trim()) persist([...saved.filter(s => s.name !== name.trim()), { name: name.trim(), artwork: artwork || saved.find(s => s.name === name.trim())?.artwork, filters: currentFilters() }]);
    }}>
      <input autoFocus className="rounded-md bg-white/5 px-2 py-1.5 mr-2" placeholder="Collection name" maxLength={36} value={name} onChange={e => setName(e.target.value)} />
      <label className="cursor-pointer mr-3 text-[#2dd4bf]">{artwork ? "Image selected" : "Choose image"}
        <input type="file" className="hidden" accept="image/jpeg,image/png,image/webp" onChange={e => void chooseArt(e.target.files?.[0])}/>
      </label>
      <button disabled={!name.trim()}>{saved.some(s => s.name === name.trim()) ? "Replace" : "Save"}</button>
    </form>}
  </div>;
}
