/** Competition ranks (1, 2, 2, 4) by score only. Used by the v2 leaderboard. */
export type Ranked<T> = T & { rank: number };

export function rankRows<T extends { score: number; name?: string }>(rows: readonly T[]): Ranked<T>[] {
  const sorted = [...rows].sort((a, b) => b.score - a.score || String(a.name ?? '').localeCompare(String(b.name ?? ''), 'th'));
  let prevScore: number | null = null;
  let prevRank = 0;
  return sorted.map((row, i) => {
    const rank = i > 0 && row.score === prevScore ? prevRank : i + 1;
    prevScore = row.score;
    prevRank = rank;
    return { ...row, rank };
  });
}

export function initialOf(name: string): string {
  const ch = Array.from((name || '?').trim())[0] ?? '?';
  return /[a-z]/i.test(ch) ? ch.toUpperCase() : ch;
}
