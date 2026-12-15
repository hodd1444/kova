import { expect, test } from "bun:test";
import { applyRule } from "../src/lib/collections";
const sample = [
  { title: "Sol (Epic)", status: "playing", hltbMainHours: 8, totalSeconds: 21600 },
  { title: "Sol", status: "completed", hltbMainHours: 5 },
  { title: "Sol II", isInstalled: true, createdAt: 0, installSizeBytes: 81e9 }
];
for (const [rule, expected] of Object.entries({
  duplicates: [0,1], weekend: [0], forgotten: [2], almost: [0], large: [2]
})) test(rule, () => expect(applyRule(sample, rule, 100 * 86400)).toEqual(expected.map(i => sample[i])));
