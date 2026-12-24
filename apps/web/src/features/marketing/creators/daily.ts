import type { rankCreators } from "./campaign";

type Profile = ReturnType<typeof rankCreators>[number];

// Use the operator's calendar date, independent of UTC offset and daylight-saving changes.
export function localDay(now: Date) {
  return Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86_400_000);
}

export function dailyPicks(ranked: Profile[], day: number, prior: Record<string, number> = {}, preferred: string[] = []) {
  const score = (c: Profile) => c.score + (prior[c.id] ?? 0);
  const picked = new Set<string>();

  // Retain the strongest matches and rotate the remaining slots through nearby candidates.
  // In a very small budget, display the remaining profiles for comparison but never enable them.
  function take(value: (row: Profile) => number, fixed: number, poolSize: number, pinned: string[] = []) {
    const available = ranked.filter(row => !picked.has(row.id)).sort((a, b) =>
      Number(pinned.includes(b.id)) - Number(pinned.includes(a.id)) || value(b) - value(a));
    const tier: Profile[] = [];
    for (const affordable of [true, false]) {
      const pool = available.filter(row => row.affordable === affordable);
      tier.push(...pool.splice(0, Math.max(0, fixed - tier.length)));
      const count = Math.min(pool.length, poolSize);
      const needed = Math.min(5 - tier.length, count);
      for (let i = 0; i < needed; i++) tier.push(pool[(day + i) % count]);
      if (tier.length === 5) break;
    }
    tier.forEach(row => picked.add(row.id));
    return tier;
  }

  return [
    // Keep coverage of all three concepts even if two creators score highly for the same pair.
    take(score, 3, 4, preferred),
    take(row => score(row) / row.fee, 3, 4),
    take(score, 0, 10),
  ];
}
