/**
 * The 100-level difficulty ladder of Color Paths (data for scripts/color-paths-levels.ts and the level tests).
 * Blocks grow the grid (4×4 → 9×9, portrait-friendly w ≤ h), cut colours within a size (fewer colours = longer paths),
 * turn on the cover-every-cell 3rd star from level 9, and require a unique full-cover solution on 6×6, 6×7 and
 * the 7×7 six-colour levels. Blocks of one grid size are merged and sorted by difficulty (the 7×7 levels 37–46 mix 5 and
 * 6 colours). Larger
 * boards with at most 6 colours (GDP §4) always have many full-cover answers, so there the ladder keeps the tighter ones.
 */
import type { Count, SolverLevel } from './solver.ts';

export type Block = { w: number; h: number; pairs: number; fill: boolean; unique: boolean; count: number };

export const LADDER: Block[] = [
  { w: 4, h: 4, pairs: 3, fill: false, unique: false, count: 4 }, // 1–4: learn to drag
  { w: 4, h: 5, pairs: 3, fill: false, unique: false, count: 4 }, // 5–8
  { w: 5, h: 5, pairs: 4, fill: true, unique: false, count: 6 }, // 9–14: cover every cell for the 3rd star
  { w: 5, h: 6, pairs: 4, fill: true, unique: false, count: 6 }, // 15–20
  { w: 6, h: 6, pairs: 5, fill: true, unique: true, count: 8 }, // 21–28: one exact answer (21–36, 42–46)
  { w: 6, h: 7, pairs: 5, fill: true, unique: true, count: 8 }, // 29–36
  { w: 7, h: 7, pairs: 5, fill: true, unique: false, count: 5 }, // 37–46 (7×7, merged with the next block, sorted by difficulty)
  { w: 7, h: 7, pairs: 6, fill: true, unique: true, count: 5 }, // one exact answer
  { w: 7, h: 8, pairs: 6, fill: true, unique: false, count: 5 }, // 47–51
  { w: 7, h: 8, pairs: 5, fill: true, unique: false, count: 5 }, // 52–56
  { w: 8, h: 8, pairs: 6, fill: true, unique: false, count: 6 }, // 57–62
  { w: 8, h: 8, pairs: 5, fill: true, unique: false, count: 6 }, // 63–68
  { w: 8, h: 9, pairs: 6, fill: true, unique: false, count: 6 }, // 69–74
  { w: 8, h: 9, pairs: 5, fill: true, unique: false, count: 6 }, // 75–80
  { w: 9, h: 9, pairs: 6, fill: true, unique: false, count: 10 }, // 81–90
  { w: 9, h: 9, pairs: 5, fill: true, unique: false, count: 10 }, // 91–100
];

/** Solver settings used for the ladder (generator and tests must agree so the difficulty numbers match). */
export const COUNT_LIMIT = (unique: boolean) => (unique ? 2 : 2000);
export const COUNT_BUDGET = 400_000;

/**
 * Difficulty score: board size (cells^0.8), path length (cells per colour)^0.5, ×0.6 when covering every cell is not
 * required, search effort (1 + 0.1·log2(1 + solver nodes)), and ambiguity (1 + 0.6 / log2(1 + full-cover solutions),
 * counted up to 2000: more answers = more forgiving).
 */
export function difficultyOf(level: SolverLevel & { fill: boolean }, r: Pick<Count, 'nodes' | 'solutions'>): number {
  const cells = level.w * level.h;
  const d = cells ** 0.8 * (cells / level.pairs.length) ** 0.5 * (level.fill ? 1 : 0.6) * (1 + 0.1 * Math.log2(1 + r.nodes)) * (1 + 0.6 / Math.log2(1 + Math.max(1, r.solutions)));
  return Math.round(d * 10) / 10;
}

/** The ladder block a level belongs to (by grid and colour count), or undefined. */
export const blockOf = (level: SolverLevel): Block | undefined =>
  LADDER.find((b) => b.w === level.w && b.h === level.h && b.pairs === level.pairs.length);
