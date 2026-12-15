import type { Game } from "@/types";

export const collections = {
  weekend: "Weekend games · under 10h",
  forgotten: "Installed · untouched for 90 days",
  almost: "Playing · 75% of estimate reached",
  large: "Over 80 GB",
  duplicates: "Possible duplicates",
};
export type Rule = keyof typeof collections;
export const titleKey = (title: string) =>
  title.normalize("NFKC").toLowerCase().replace(/\s*\((steam|epic|gog|xbox)\)$/i, "").replace(/[^\p{L}\p{N}]+/gu, "");

export function applyRule(games: Game[], rule: Rule | "", now = Date.now() / 1000) {
  if (!rule) return games;
  if (rule === "duplicates") {
    const counts = new Map<string, number>();
    for (const g of games) {
      const key = titleKey(g.title);
      if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return games.filter(g => (counts.get(titleKey(g.title)) ?? 0) > 1);
  }
  return games.filter(g => {
    switch (rule) {
      case "weekend": return g.status !== "completed" && !!g.hltbMainHours && g.hltbMainHours < 10;
      case "forgotten": return g.isInstalled && (g.lastPlayedAt ?? g.createdAt) <= now - 90 * 86400;
      case "almost": return g.status === "playing" && !!g.hltbMainHours && g.totalSeconds >= g.hltbMainHours * 2700;
      case "large": return (g.installSizeBytes ?? 0) > 80e9;
    }
  });
}
