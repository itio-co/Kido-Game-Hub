/**
 * Seeded board generator (GDP section 8): fill a valid grid with the seeded RNG, remove clues one by one while the solver
 * still finds exactly one answer, then grade with the logical solver. An attempt that misses the difficulty's clue range or
 * tier is retried with the next attempt seed, so a board seed always gives the same board.
 */
import { type Grid, type Variant } from './engine.ts';
import { grade, type Tier } from './logic.ts';
import { mixSeed, mulberry32, shuffle } from './rng.ts';
import { countSolutions, solveRandom } from './solver.ts';

export type Difficulty = Tier;
export const DIFFICULTIES: readonly Difficulty[] = ['easy', 'normal', 'hard'];
/** GDP proposal for 9x9 (tune after play tests): clue range and the tier the hardest needed technique must have. */
export const TARGETS: Record<Difficulty, { min: number; max: number }> = {
  easy: { min: 40, max: 45 },
  normal: { min: 32, max: 36 },
  hard: { min: 26, max: 30 },
};
export const MAX_ATTEMPTS = 2000;

export type Puzzle = { seed: number; difficulty: Difficulty; variant: string; givens: Grid; solution: Grid; attempts: number };

/** Seed of lab board number n of a difficulty (board 1, 2, 3 ... are fixed boards). */
export function boardSeed(d: Difficulty, n: number): number {
  return mixSeed(DIFFICULTIES.indexOf(d) + 1, n);
}

/** Rank of a grade; null (needs more than the techniques here) ranks above hard. A board is kept only when its grade is exactly the difficulty, so every hint can explain itself. */
const rank = (t: Tier | null): number => (t === null ? 3 : DIFFICULTIES.indexOf(t));

function minimal(v: Variant, rng: () => number, solution: Grid, stopAt = 0): { givens: Grid; clues: number } {
  const givens = solution.slice();
  let clues = givens.length;
  for (const cell of shuffle(rng, [...givens.keys()])) {
    if (clues <= stopAt) break;
    const keep = givens[cell];
    givens[cell] = 0;
    if (countSolutions(v, givens, 2).count !== 1) givens[cell] = keep;
    else clues--;
  }
  return { givens, clues };
}

function attempt(v: Variant, seed: number, d: Difficulty): { givens: Grid; solution: Grid } | null {
  const rng = mulberry32(seed);
  const solution = solveRandom(v, rng);
  if (!solution) return null;
  const { min, max } = TARGETS[d];
  const goal = min + Math.floor(rng() * (max - min + 1));
  const want = rank(d);
  const fits = (t: Tier | null) => t === d;
  if (d === 'easy') {
    // Easy: remove clues down to the goal; boards with this many clues almost always need singles only.
    const { givens, clues } = minimal(v, rng, solution, goal);
    return clues >= min && clues <= max && fits(grade(v, givens)) ? { givens, solution } : null;
  }
  // Normal / hard: start from a minimal board that is at least as hard as wanted, then give clues back (random cells)
  // while it stays at least that hard, until the clue goal. Extra clues never break the one-answer rule.
  const { givens } = minimal(v, rng, solution);
  let clues = givens.filter((x) => x).length;
  if (rank(grade(v, givens)) < want) return null;
  for (const cell of shuffle(rng, givens.map((x, i) => (x ? -1 : i)).filter((i) => i >= 0))) {
    if (clues >= goal) break;
    givens[cell] = solution[cell];
    if (rank(grade(v, givens)) >= want) clues++;
    else givens[cell] = 0;
  }
  return clues >= min && clues <= max && fits(grade(v, givens)) ? { givens, solution } : null;
}

/**
 * The board of a seed. from = first attempt to try: boards.json stores it for the lab boards (found at build time by
 * scripts/sudoku-boards.ts), so a phone builds them in one attempt; any attempt index gives the same board for the same seed.
 */
export function generate(v: Variant, seed: number, d: Difficulty, from = 0, maxAttempts = MAX_ATTEMPTS): Puzzle {
  for (let a = from; a < from + maxAttempts; a++) {
    const got = attempt(v, mixSeed(seed, a), d);
    if (got) return { seed, difficulty: d, variant: v.id, ...got, attempts: a + 1 };
  }
  throw new Error('no ' + d + ' board for seed ' + seed + ' in ' + maxAttempts + ' attempts');
}
