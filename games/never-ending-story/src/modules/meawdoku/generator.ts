/**
 * Seeded Meawdoku generator (GAME-0014 section 8). Place cats, grow one region out from each cat,
 * reshape the borders until the counter finds one solution, then keep the board only when the logical
 * solver finishes it and the hardest technique is exactly this difficulty.
 */
import { ORTH, placementErrors, regionConnected, regionErrors, type Cats } from './engine.ts';
import { TIER_OF, solveLogically, type Tier } from './logic.ts';
import { mixSeed, mulberry32, shuffle, type Rng } from './rng.ts';
import { countSolutions } from './solver.ts';

export type Difficulty = Tier;
export const DIFFICULTIES: readonly Difficulty[] = ['easy', 'normal', 'hard'];
/** Board size is part of the difficulty, not a profile field. */
export const SIZE: Record<Difficulty, number> = { easy: 6, normal: 8, hard: 10 };
/** How far past the smallest region a growth step may reach. 0 keeps regions even; larger lets them snake. */
const SLACK: Record<Difficulty, number> = { easy: 0, normal: 1, hard: 4 };
/**
 * Board policy `minRegionSize`: the fewest cushions a colour region may have, per difficulty (easy 1, normal 2, hard 3).
 * A one-cushion region is a free cat, so the floor rises with the difficulty. The profile of a difficulty can override it.
 */
export const MIN_REGION_SIZE: Record<Difficulty, number> = { easy: 1, normal: 2, hard: 3 };
/** Board-generation policy. Every field is optional; missing fields use the difficulty default. */
export type BoardPolicy = { minRegionSize?: number };

/** The policy in force: a whole number from 1 to the board size, else the difficulty default. */
export function minRegionSizeOf(d: Difficulty, policy: BoardPolicy = {}): number {
  const v = policy.minRegionSize;
  return typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= SIZE[d] ? v : MIN_REGION_SIZE[d];
}

function smallestRegion(n: number, reg: ArrayLike<number>): number {
  const size = new Uint16Array(n);
  for (let i = 0; i < reg.length; i++) size[reg[i]]++;
  let min = n * n;
  for (let rg = 0; rg < n; rg++) if (size[rg] < min) min = size[rg];
  return min;
}

export const MAX_ATTEMPTS = 4000;

export type Puzzle = {
  seed: number;
  difficulty: Difficulty;
  size: number;
  regions: number[];
  /** Column of the cat in each row. */
  solution: number[];
  attempts: number;
};

export function boardSeed(d: Difficulty, n: number): number {
  return mixSeed(DIFFICULTIES.indexOf(d) + 1, n);
}

function placeCats(rng: Rng, n: number): Int8Array | null {
  const cols = new Int8Array(n).fill(-1);
  const used = new Uint8Array(n);
  const bt = (row: number): boolean => {
    if (row === n) return true;
    const order = shuffle(rng, [...Array(n).keys()]);
    for (const c of order) {
      if (used[c]) continue;
      if (row > 0 && Math.abs(c - cols[row - 1]) < 2) continue;
      used[c] = 1;
      cols[row] = c;
      if (bt(row + 1)) return true;
      used[c] = 0;
      cols[row] = -1;
    }
    return false;
  };
  return bt(0) ? cols : null;
}

function grow(rng: Rng, n: number, cats: Int8Array, slack: number): Int16Array | null {
  const reg = new Int16Array(n * n).fill(-1);
  const size = new Uint16Array(n);
  for (let r = 0; r < n; r++) {
    reg[r * n + cats[r]] = r;
    size[r] = 1;
  }
  let left = n * n - n;
  while (left > 0) {
    let min = 1_000_000;
    const claims: { cell: number; region: number; size: number }[] = [];
    for (let i = 0; i < n * n; i++) {
      if (reg[i] >= 0) continue;
      const r = Math.floor(i / n);
      const c = i % n;
      for (const [dr, dc] of ORTH) {
        const rr = r + dr;
        const cc = c + dc;
        if (rr < 0 || cc < 0 || rr >= n || cc >= n) continue;
        const rg = reg[rr * n + cc];
        if (rg < 0) continue;
        const sz = size[rg];
        if (sz < min) min = sz;
        claims.push({ cell: i, region: rg, size: sz });
      }
    }
    const pool = claims.filter((x) => x.size <= min + slack);
    if (!pool.length) return null;
    const pick = pool[Math.floor(rng() * pool.length)];
    reg[pick.cell] = pick.region;
    size[pick.region]++;
    left--;
  }
  return reg;
}

function fatten(n: number, reg: Int16Array, cats: Int8Array, min: number): void {
  const catAt = new Uint8Array(n * n);
  for (let r = 0; r < n; r++) catAt[r * n + cats[r]] = 1;
  for (let guard = 0; guard < n * n; guard++) {
    const size = new Uint16Array(n);
    for (let i = 0; i < reg.length; i++) size[reg[i]]++;
    let small = -1;
    for (let rg = 0; rg < n; rg++) if (size[rg] < min) { small = rg; break; }
    if (small < 0) return;
    let moved = false;
    for (let i = 0; i < reg.length && !moved; i++) {
      if (reg[i] === small || catAt[i]) continue;
      const donor = reg[i];
      if (size[donor] <= min) continue;
      const r = Math.floor(i / n);
      const c = i % n;
      let touch = false;
      for (const [dr, dc] of ORTH) {
        const rr = r + dr;
        const cc = c + dc;
        if (rr < 0 || cc < 0 || rr >= n || cc >= n) continue;
        if (reg[rr * n + cc] === small) touch = true;
      }
      if (!touch) continue;
      reg[i] = small;
      if (!regionConnected(n, reg, donor)) reg[i] = donor;
      else moved = true;
    }
    if (!moved) return;
  }
}

function sameCats(a: ArrayLike<number>, b: ArrayLike<number>): boolean {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** Move one cell of a second solution into another region so that solution stops working. */
function block(n: number, reg: Int16Array, intended: ArrayLike<number>, other: number[], rng: Rng, min: number): boolean {
  const diffs: number[] = [];
  for (let r = 0; r < n; r++) if (other[r] !== intended[r]) diffs.push(r * n + other[r]);
  shuffle(rng, diffs);
  const size = new Uint16Array(n);
  for (let i = 0; i < reg.length; i++) size[reg[i]]++;
  for (const cell of diffs) {
    const cur = reg[cell];
    // Never take a cell from a region that is already at the minimum.
    if (size[cur] <= min) continue;
    const r = Math.floor(cell / n);
    const c = cell % n;
    const options: number[] = [];
    for (const [dr, dc] of ORTH) {
      const rr = r + dr;
      const cc = c + dc;
      if (rr < 0 || cc < 0 || rr >= n || cc >= n) continue;
      const rg = reg[rr * n + cc];
      if (rg !== cur && rg >= 0 && !options.includes(rg)) options.push(rg);
    }
    shuffle(rng, options);
    for (const rg of options) {
      reg[cell] = rg;
      if (regionConnected(n, reg, cur)) return true;
      reg[cell] = cur;
    }
  }
  return false;
}

function makeUnique(n: number, reg: Int16Array, cats: Int8Array, rng: Rng, min: number): boolean {
  for (let i = 0; i < 48; i++) {
    const found = countSolutions(n, reg, 2, 40_000);
    if (!found.complete) return false;
    if (found.count === 1) return sameCats(found.solution ?? [], cats);
    if (found.count === 0) return false;
    const other = found.alternate && !sameCats(found.alternate, cats) ? found.alternate
      : found.solution && !sameCats(found.solution, cats) ? found.solution
        : null;
    if (!other || !block(n, reg, cats, other, rng, min)) return false;
  }
  const found = countSolutions(n, reg, 2, 40_000);
  return found.complete && found.count === 1 && sameCats(found.solution ?? [], cats);
}

function attempt(seed: number, d: Difficulty, min: number): { regions: number[]; solution: number[] } | null {
  const rng = mulberry32(seed);
  const n = SIZE[d];
  const cats = placeCats(rng, n);
  if (!cats) return null;
  const reg = grow(rng, n, cats, SLACK[d]);
  if (!reg) return null;
  fatten(n, reg, cats, min);
  if (!makeUnique(n, reg, cats, rng, min)) return null;
  if (smallestRegion(n, reg) < min) return null;
  const regions = Array.from(reg);
  const solution = Array.from(cats);
  if (regionErrors(n, regions).length || placementErrors(n, regions, solution).length) return null;
  const solved = solveLogically(n, regions);
  if (!solved.solved || !solved.hardest || !solved.cats || !sameCats(solved.cats, solution)) return null;
  if (TIER_OF[solved.hardest] !== d) return null;
  return { regions, solution };
}

/**
 * The board of a seed. `from` is the first attempt to try: the lab pack stores it so a phone builds
 * boards 1–100 in one attempt. The same seed and attempt always return the same board.
 */
export function generate(seed: number, d: Difficulty, from = 0, maxAttempts = MAX_ATTEMPTS, policy: BoardPolicy = {}): Puzzle {
  const min = minRegionSizeOf(d, policy);
  for (let a = from; a < from + maxAttempts; a++) {
    const got = attempt(mixSeed(seed, a), d, min);
    if (got) return { seed, difficulty: d, size: SIZE[d], ...got, attempts: a + 1 };
  }
  throw new Error('no ' + d + ' meawdoku board for seed ' + seed + ' in ' + maxAttempts + ' attempts');
}

/** Fixed 4×4 lesson. It is not scored and is not part of the lab pack. */
export function tutorialPuzzle(): Puzzle {
  return {
    seed: 0,
    difficulty: 'easy',
    size: 4,
    regions: [1, 0, 1, 1, 1, 1, 1, 1, 2, 2, 3, 3, 2, 2, 3, 3],
    solution: [1, 3, 0, 2],
    attempts: 1,
  };
}

export type { Cats };
