/**
 * Generates src/modules/color-paths/levels.json: the 100-level ladder of ทางใครทางมัน (Color Paths).
 * Deterministic (seeded): `node --experimental-strip-types scripts/color-paths-levels.ts` writes the same file every run.
 * The output is committed; the game never generates levels at play time.
 *
 * How a level is made: a random Hamiltonian path over the grid (backbite moves from a snake) is cut into `pairs` pieces of
 * 3+ cells whose two ends are not neighbours. The pieces are a full-cover solution, so every level is solvable and its
 * 3-star condition (join every pair, cover every cell on `fill` levels, no hint) is reachable by construction. The solver
 * (src/modules/color-paths/solver.ts) then counts full-cover solutions and measures search effort; a block may require a
 * unique solution. Candidates of a block are sorted by difficulty and picked at evenly spaced ranks, so the curve climbs.
 */
import { writeFileSync } from 'node:fs';
import { countSolutions } from '../src/modules/color-paths/solver.ts';
import { COUNT_BUDGET, COUNT_LIMIT, LADDER, difficultyOf, type Block } from '../src/modules/color-paths/ladder.ts';

const OUT = new URL('../src/modules/color-paths/levels.json', import.meta.url);
const COLORS = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6'];

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function neighbours(w: number, h: number, c: number): number[] {
  const r = Math.floor(c / w), col = c % w, out: number[] = [];
  if (r > 0) out.push(c - w);
  if (col > 0) out.push(c - 1);
  if (col < w - 1) out.push(c + 1);
  if (r < h - 1) out.push(c + w);
  return out;
}

/** Random Hamiltonian path: start from a row snake, then many backbite moves. */
function hamiltonian(w: number, h: number, rand: () => number): number[] {
  let path: number[] = [];
  for (let r = 0; r < h; r++) for (let i = 0; i < w; i++) path.push(r * w + (r % 2 ? w - 1 - i : i));
  const n = w * h;
  for (let s = 0; s < n * 60; s++) {
    if (rand() < 0.5) path.reverse();
    const end = path[0];
    const opts = neighbours(w, h, end).filter((v) => v !== path[1]);
    if (!opts.length) continue;
    const v = opts[Math.floor(rand() * opts.length)];
    const j = path.indexOf(v);
    // edge end–v: reverse the prefix before v so its last cell becomes the new end
    path = [...path.slice(0, j).reverse(), ...path.slice(j)];
  }
  return path;
}

const far = (w: number, a: number, b: number) => Math.abs(Math.floor(a / w) - Math.floor(b / w)) + Math.abs((a % w) - (b % w)) > 1;

/** Cut a Hamiltonian path into `k` pieces of 3+ cells with non-neighbouring ends. */
function cut(w: number, path: number[], k: number, rand: () => number): number[][] | null {
  const n = path.length;
  for (let t = 0; t < 200; t++) {
    const cuts = new Set<number>();
    while (cuts.size < k - 1) cuts.add(3 + Math.floor(rand() * (n - 5)));
    const at = [0, ...[...cuts].sort((x, y) => x - y), n];
    const pieces: number[][] = [];
    let ok = true;
    for (let i = 0; i < k && ok; i++) {
      const p = path.slice(at[i], at[i + 1]);
      if (p.length < 3 || !far(w, p[0], p[p.length - 1])) ok = false;
      pieces.push(p);
    }
    if (ok) return pieces;
  }
  return null;
}

type Cand = { level: { w: number; h: number; fill: boolean; pairs: { id: string; a: number; b: number }[]; solution: Record<string, number[]> }; d: number };

function candidates(b: Block, want: number, seed: number): Cand[] {
  const rand = rng(seed);
  const out: Cand[] = [];
  const seen = new Set<string>();
  for (let tries = 0; out.length < want && tries < want * 400; tries++) {
    const pieces = cut(b.w, hamiltonian(b.w, b.h, rand), b.pairs, rand);
    if (!pieces) continue;
    const ids = [...COLORS.slice(0, b.pairs)].sort(() => rand() - 0.5);
    const order = pieces.map((p, i) => ({ id: ids[i], p: rand() < 0.5 ? [...p].reverse() : p })).sort((x, y) => x.id.localeCompare(y.id));
    const pairs = order.map(({ id, p }) => ({ id, a: p[0], b: p[p.length - 1] }));
    const key = pairs.map((p) => `${Math.min(p.a, p.b)}-${Math.max(p.a, p.b)}`).sort().join();
    if (seen.has(key)) continue;
    seen.add(key);
    const r = countSolutions({ w: b.w, h: b.h, pairs }, { limit: COUNT_LIMIT(b.unique), budget: COUNT_BUDGET });
    if (r.exhausted || r.solutions < 1) continue;
    if (b.unique && r.solutions !== 1) continue;
    const solution: Record<string, number[]> = {};
    for (const { id, p } of order) solution[id] = p;
    const level = { w: b.w, h: b.h, fill: b.fill, pairs, solution };
    out.push({ level, d: difficultyOf(level, r) });
  }
  return out;
}

const picked: Cand[] = [];
let last = 0;
LADDER.forEach((b, bi) => {
  const all = candidates(b, b.count * 5, 1000 + bi * 7919).sort((x, y) => x.d - y.d);
  // keep the climb: skip candidates easier than the previous level (small dips allowed when the block has no harder ones)
  let pool = all.filter((c) => c.d >= last * 0.98);
  if (pool.length < b.count) pool = all.slice(-b.count);
  if (pool.length < b.count) throw new Error(`block ${bi} (${b.w}x${b.h}/${b.pairs}): only ${pool.length} candidates`);
  // evenly spaced ranks from the 15th to the 85th percentile: no outliers, steady climb inside the block
  let prev = -1;
  for (let i = 0; i < b.count; i++) {
    const q = b.count === 1 ? 0.5 : 0.15 + (0.7 * i) / (b.count - 1);
    // distinct picks: never reuse a rank, and leave enough ranks for the rest of the block
    const idx = Math.min(Math.max(Math.round(q * (pool.length - 1)), prev + 1), pool.length - (b.count - i));
    prev = idx;
    const c = pool[idx];
    picked.push(c);
    last = c.d;
  }
  console.log(`block ${bi}: ${b.w}x${b.h} ${b.pairs} colours fill=${b.fill} unique=${b.unique} -> ${b.count} levels from ${pool.length}/${all.length} candidates, d ${all[0].d.toFixed(1)}..${all[all.length - 1].d.toFixed(1)}`);
});
// blocks of one grid size (e.g. 7×7 with 5 and with 6 colours) are merged and sorted by difficulty
const sizeOf = (c: Cand) => c.level.w * 10 + c.level.h;
picked.sort((x, y) => sizeOf(x) - sizeOf(y) || x.d - y.d);
const levels: Record<string, Cand['level']> = {};
picked.forEach((c, i) => { levels[`l${i + 1}`] = c.level; });
const no = picked.length;
console.log('curve', picked.map((c) => c.d).join(' '));

const json = '{\n' + Object.entries(levels).map(([id, l]) =>
  `  ${JSON.stringify(id)}: {"w": ${l.w}, "h": ${l.h}, "fill": ${l.fill}, "pairs": ${JSON.stringify(l.pairs)}, "solution": ${JSON.stringify(l.solution)}}`).join(',\n') + '\n}\n';
writeFileSync(OUT, json);
console.log(`wrote ${no} levels`);
