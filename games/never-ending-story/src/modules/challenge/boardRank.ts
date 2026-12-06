/** Competition ranks (1, 1, 3) for a scoreboard already or not yet sorted by score desc, time asc. */
export type Ranked<T> = T & { rank: number };

function timeMsOf(row: { time?: number; timeMs?: number }): number {
  if (typeof row.timeMs === 'number') return row.timeMs;
  return (row.time ?? 0) * 1000;
}

export function rankRows<T extends { score: number; time?: number; timeMs?: number }>(rows: readonly T[]): Ranked<T>[] {
  const sorted = [...rows].sort((a, b) => b.score - a.score || timeMsOf(a) - timeMsOf(b));
  let prevScore: number | null = null;
  let prevTime: number | null = null;
  let prevRank = 0;
  return sorted.map((row, i) => {
    const ms = timeMsOf(row);
    const rank = i > 0 && row.score === prevScore && ms === prevTime ? prevRank : i + 1;
    prevScore = row.score;
    prevTime = ms;
    prevRank = rank;
    return { ...row, rank };
  });
}

export function initialOf(name: string): string {
  const ch = Array.from((name || '?').trim())[0] ?? '?';
  return /[a-z]/i.test(ch) ? ch.toUpperCase() : ch;
}
