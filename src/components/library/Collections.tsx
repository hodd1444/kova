import { useState } from "react";
import { ChevronDown } from "lucide-react";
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
  return <div className="flex items-center flex-wrap gap-2 text-[12.5px] text-[#9AA4B6]">
    <div className="relative inline-flex items-center">
      <select aria-label="Smart collection" className="appearance-none h-8 rounded-lg bg-[#12151C] pl-3 pr-8 border border-white/[0.09] text-[#CBD5E1] leading-none outline-none hover:border-white/[0.2] transition-colors cursor-pointer"
        value={rule} onChange={e => useGameStore.setState({ rule: e.target.value as Rule | "", focusedIndex: 0 })}>
        <option value="">All collections</option>
        {Object.entries(collections).map(([id,label]) => <option key={id} value={id}>{label}</option>)}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2.5 w-3.5 h-3.5 text-[#8E96A4]" />
    </div>
    {saved.map(item => <span key={item.name} className="inline-flex items-center h-8 rounded-lg bg-[#12151C] border border-white/[0.09] px-2.5 text-[#CBD5E1] leading-none">
      {item.artwork && <img className="inline-block w-4 h-4 rounded-full mr-1.5" alt="" src={item.artwork}/>}
      <button className="hover:text-white leading-none" onClick={() => useGameStore.setState({ ...item.filters, focusedIndex: 0 })}>{item.name}</button>
      {editing && <button className="ml-2 text-[#FF7152] leading-none" aria-label={`Remove ${item.name}`} onClick={() => persist(saved.filter(s => s !== item))}>×</button>}
    </span>)}
    <button className="inline-flex items-center h-8 px-1.5 text-[#9AA4B6] hover:text-white transition-colors leading-none" onClick={() => setEditing(!editing)}>{editing ? "Cancel" : "+ Save filters"}</button>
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
