/**
 * Neighbour-aware cushion colours for Meawdoku.
 *
 * Region ids stay exactly as the generator made them (saved games and seeds are untouched);
 * this only decides which palette slot each region is painted with, so that regions sharing a
 * border get colours that look clearly different. Pure and deterministic.
 */

/**
 * Pairwise perceptual distance (0..100 %) between the 10 cushion palette slots
 * (--mwd-c0..c9 in the theme module): CIELAB ΔE76 divided by the largest pair (c2/c8) × 100.
 * Slot order: pink, caramel latte, butter, leaf, sky, orchid, terracotta, deep sea teal, indigo, warm stone grey.
 * No colour values live here; the palette itself is only in the theme module.
 */
export const CUSHION_DISTANCE: readonly (readonly number[])[] = [
  [0, 37.9, 68.3, 71.4, 42.7, 23.7, 35, 63.4, 41.8, 31.8],
  [37.9, 0, 34.1, 44, 54.3, 58.3, 27.4, 51.7, 69.2, 23.9],
  [68.3, 34.1, 0, 43.5, 78.2, 89.6, 52.6, 65.1, 100, 49.4],
  [71.4, 44, 43.5, 0, 56.8, 83.9, 71.2, 28.4, 84.4, 40],
  [42.7, 54.3, 78.2, 56.8, 0, 38.7, 69.6, 34.1, 32.4, 30.8],
  [23.7, 58.3, 89.6, 83.9, 38.7, 0, 56.5, 68, 21.6, 45.2],
  [35, 27.4, 52.6, 71.2, 69.6, 56.5, 0, 76, 73, 44.1],
  [63.4, 51.7, 65.1, 28.4, 34.1, 68, 76, 0, 62.7, 34.4],
  [41.8, 69.2, 100, 84.4, 32.4, 21.6, 73, 62.7, 0, 51.2],
  [31.8, 23.9, 49.4, 40, 30.8, 45.2, 44.1, 34.4, 51.2, 0],
];

export const PALETTE_SLOTS = CUSHION_DISTANCE.length;

type Edge = { a: number; b: number; w: number };
type Score = { min: number; avg: number; exposure: number };

/** Shared 4-connected borders between distinct regions, weighted by the number of shared cell edges. Region ids in the result. */
export function regionBorders(regions: ArrayLike<number>, size: number): Edge[] {
  const w = new Map<number, number>();
  const bump = (x: number, y: number) => {
    if (x === y) return;
    const k = Math.min(x, y) * 64 + Math.max(x, y);
    w.set(k, (w.get(k) ?? 0) + 1);
  };
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const i = r * size + c;
      if (c + 1 < size) bump(regions[i], regions[i + 1]);
      if (r + 1 < size) bump(regions[i], regions[i + size]);
    }
  }
  return [...w.entries()].sort((p, q) => p[0] - q[0]).map(([k, n]) => ({ a: Math.floor(k / 64), b: k % 64, w: n }));
}

function scoreOf(col: ArrayLike<number>, edges: Edge[]): Score {
  if (!edges.length) return { min: 100, avg: 100, exposure: 0 };
  let min = Infinity;
  let sum = 0;
  let total = 0;
  for (const e of edges) {
    const d = CUSHION_DISTANCE[col[e.a]][col[e.b]];
    if (d < min) min = d;
    sum += d * e.w;
    total += e.w;
  }
  let exposure = 0;
  for (const e of edges) if (CUSHION_DISTANCE[col[e.a]][col[e.b]] <= min + 1e-9) exposure += e.w;
  return { min, avg: sum / total, exposure };
}

/** > 0 when x beats y: larger minimum, then larger weighted average, then less border on the closest pairs. */
function cmp(x: Score, y: Score): number {
  if (Math.abs(x.min - y.min) > 1e-9) return x.min - y.min;
  if (Math.abs(x.avg - y.avg) > 1e-9) return x.avg - y.avg;
  return y.exposure - x.exposure;
}

const cache = new Map<string, number[]>();

/**
 * Palette slot for every region id: `map[regionId]`.
 * Uses slots 0..k-1 with k = max(board size, highest region id + 1, region count), capped at 10,
 * each slot at most once. Exact branch-and-bound search picks the assignment that maximises the
 * smallest colour distance (%) between touching regions; ties go to the larger border-weighted
 * average distance, then to the least shared border sitting on the closest pairs.
 * A crowded board that cannot keep every neighbour far apart still gets the best achievable assignment.
 */
export function assignRegionColors(regions: ArrayLike<number>, size: number): number[] {
  const key = size + ':' + Array.from(regions).join(',');
  const hit = cache.get(key);
  if (hit) return hit.slice();
  const map = compute(regions, size);
  if (cache.size > 200) cache.clear();
  cache.set(key, map);
  return map.slice();
}

function compute(regions: ArrayLike<number>, size: number): number[] {
  const ids = [...new Set(Array.from(regions))].sort((a, b) => a - b);
  const m = ids.length;
  const span = Math.max(size, m, ...ids.map((id) => id + 1));
  const k = Math.min(PALETTE_SLOTS, span);
  const identity = Array.from({ length: Math.max(span, PALETTE_SLOTS) }, (_, i) => i % PALETTE_SLOTS);
  if (m === 0 || m > k || ids.some((id) => id >= 64)) return identity;
  const index = new Map(ids.map((id, i) => [id, i]));
  const edges: Edge[] = regionBorders(regions, size).map((e) => ({ a: index.get(e.a)!, b: index.get(e.b)!, w: e.w }));
  const adj: [number, number][][] = Array.from({ length: m }, () => []);
  for (const e of edges) { adj[e.a].push([e.b, e.w]); adj[e.b].push([e.a, e.w]); }
  const degree = (i: number) => adj[i].reduce((s, x) => s + x[1], 0);
  const order = [...Array(m).keys()].sort((p, q) => degree(q) - degree(p) || p - q);
  const col = new Array<number>(m).fill(-1);
  const used = new Array<boolean>(k).fill(false);
  let best: number[] | null = null;
  let bestScore: Score | null = null;

  const D = CUSHION_DISTANCE;
  const search = (p: number): void => {
    if (p === m) {
      const s = scoreOf(col, edges);
      if (!bestScore || cmp(s, bestScore) > 1e-9) { bestScore = s; best = col.slice(); }
      return;
    }
    const v = order[p];
    for (let c = 0; c < k; c++) {
      if (used[c]) continue;
      let ok = true;
      if (bestScore) {
        for (const [u] of adj[v]) if (col[u] >= 0 && D[c][col[u]] < bestScore.min - 1e-9) { ok = false; break; }
      }
      if (!ok) continue;
      used[c] = true;
      col[v] = c;
      search(p + 1);
      col[v] = -1;
      used[c] = false;
    }
  };

  // Seed the incumbent with the current (identity) colouring when it is a valid bijection, then search.
  const ident = ids.map((id) => identity[id]);
  if (new Set(ident).size === m && ident.every((s) => s < k)) { best = ident; bestScore = scoreOf(ident, edges); }
  search(0);

  const chosen: number[] = best ?? ident;
  const map = identity.slice();
  ids.forEach((id, i) => { map[id] = chosen[i]; });
  return map;
}

/** Smallest colour distance (%) between any two regions that share a border, under `map` (map[regionId] = slot). */
export function minNeighborDistance(regions: ArrayLike<number>, size: number, map: ArrayLike<number>): number {
  return scoreOf(map, regionBorders(regions, size)).min;
}
