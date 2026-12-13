/**
 * Sequential levels for Squirrel Go Nuts (story nes-squirrel-sequential-levels), the same rules as Color Paths
 * (story nes-color-paths-sequential-levels, PR #129). Kept module-local so this change does not depend on that PR.
 * Best stars per level live in the shared local best store (minigame-core `nesg.minigame-best.v1`, LINE-merged and
 * cloud-synced) under `squirrel-go-nuts:practice:<n>`, the practice-level key shape that store already accepts.
 * A level counts as cleared when it has 1–3 stars.
 * Open = level 1, any cleared level (replayable for more stars), or the level right after a cleared one.
 * Players who skipped ahead earlier keep every level they cleared open, and the first gap opens.
 */
import { readBests, recordBest, type BestStore } from '../minigame-core/result.ts';

export const levelBestKey = (n: number) => `squirrel-go-nuts:practice:${n}`;

/** Best stars (0 = not cleared) for levels 1..count. */
export function levelStars(count: number, bests: BestStore = readBests()): number[] {
  return Array.from({ length: count }, (_, i) => Math.max(0, Math.min(3, Math.round(bests[levelBestKey(i + 1)]?.stars ?? 0))));
}

/** index is 0-based. */
export function isLevelOpen(stars: readonly number[], index: number): boolean {
  if (index <= 0) return true;
  return (stars[index] ?? 0) > 0 || (stars[index - 1] ?? 0) > 0;
}

/** The first open level not cleared yet, or the last level when every level is cleared. */
export function nextLevelIndex(stars: readonly number[]): number {
  for (let i = 0; i < stars.length; i++) if (isLevelOpen(stars, i) && (stars[i] ?? 0) === 0) return i;
  return Math.max(0, stars.length - 1);
}

/** Remember a clear (any star count). Keeps the best stars. Never throws. */
export function recordLevelClear(n: number, stars: number, timeMs: number): void {
  try { recordBest(levelBestKey(n), timeMs, Math.max(1, stars)); } catch { /* storage blocked: the level still counts for this session */ }
}
