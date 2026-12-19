/**
 * Brute-force solver over a variant's units (bitmask candidates, fewest-candidates-first), with a node budget like the
 * color-paths solver. countSolutions proves a board has exactly one answer; solveRandom fills an empty grid for the generator.
 */
import { peersOf, type Grid, type Variant } from './engine.ts';
import { shuffle, type Rng } from './rng.ts';

export const COUNT_BUDGET = 200_000;

/** Bitmask of values (bit v = value v) still possible in a cell. */
export function candidateMask(v: Variant, g: readonly number[], cell: number): number {
  let used = 0;
  for (const p of peersOf(v)[cell]) if (g[p]) used |= 1 << g[p];
  return fullMask(v) & ~used;
}
export const fullMask = (v: Variant): number => ((1 << (v.size + 1)) - 1) & ~1;
export function bitsOf(mask: number): number[] {
  const out: number[] = [];
  for (let d = 1; mask >> d; d++) if (mask & (1 << d)) out.push(d);
  return out;
}
export function popcount(m: number): number { let n = 0; while (m) { m &= m - 1; n++; } return n; }

type Search = { nodes: number; budget: number; count: number; limit: number; first: Grid | null };

function pick(v: Variant, g: Grid): { cell: number; mask: number } | null | false {
  let best = -1, bestMask = 0, bestN = 99;
  for (let c = 0; c < g.length; c++) {
    if (g[c]) continue;
    const m = candidateMask(v, g, c);
    const n = popcount(m);
    if (n === 0) return false;
    if (n < bestN) { best = c; bestMask = m; bestN = n; if (n === 1) break; }
  }
  return best < 0 ? null : { cell: best, mask: bestMask };
}

function search(v: Variant, g: Grid, s: Search, rng?: Rng): void {
  if (s.count >= s.limit || s.nodes >= s.budget) return;
  s.nodes++;
  const p = pick(v, g);
  if (p === false) return;
  if (p === null) { s.count++; if (!s.first) s.first = g.slice(); return; }
  const values = bitsOf(p.mask);
  if (rng) shuffle(rng, values);
  for (const d of values) {
    g[p.cell] = d;
    search(v, g, s, rng);
    if (s.count >= s.limit || s.nodes >= s.budget) break;
  }
  g[p.cell] = 0;
}

/** Number of answers, stopped at limit. complete=false when the budget ran out first (then count is a lower bound). */
export function countSolutions(v: Variant, g: readonly number[], limit = 2, budget = COUNT_BUDGET): { count: number; complete: boolean; nodes: number; solution: Grid | null } {
  const s: Search = { nodes: 0, budget, count: 0, limit, first: null };
  search(v, g.slice(), s);
  return { count: s.count, complete: s.nodes < budget || s.count >= limit, nodes: s.nodes, solution: s.first };
}

/** A full valid grid (random order from the seeded rng), or null if none was found inside the budget. */
export function solveRandom(v: Variant, rng: Rng, start?: readonly number[]): Grid | null {
  const s: Search = { nodes: 0, budget: COUNT_BUDGET, count: 0, limit: 1, first: null };
  search(v, start ? start.slice() : new Array(v.size * v.size).fill(0), s, rng);
  return s.first;
}
