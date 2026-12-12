/**
 * Level-checking solver for Color Paths (tests and the level generator only; the game's hints use `solve` in paths.ts).
 * Exact game rules: every pair joined by a path through orthogonal neighbours, paths never share a cell, and every cell
 * covered (the 3-star condition on `fill` levels). Counts full-cover solutions up to a limit, so a test can prove a level
 * has a 3-star solution and say whether that solution is unique. Pure, deterministic, no DOM.
 */
export type SolverLevel = { w: number; h: number; pairs: { id: string; a: number; b: number }[] };
export type Count = {
  /** Full-cover solutions found (stops at `limit`). */
  solutions: number;
  /** Search nodes used: the effort metric of the difficulty curve. */
  nodes: number;
  /** True when the budget ran out before the search finished (the count is then a lower bound). */
  exhausted: boolean;
  /** First solution found (colour id → cells from `a` to `b`), or null. */
  first: Record<string, number[]> | null;
};

/**
 * Count full-cover solutions. `fixed` paths (colour id → cells, a joined pair) stay as they are; a fixed path that is not a
 * clean join of its pair, or overlaps another, is ignored.
 */
export function countSolutions(level: SolverLevel, opts: { limit?: number; budget?: number; fixed?: Record<string, number[]> } = {}): Count {
  const limit = opts.limit ?? 2, budget = opts.budget ?? 2_000_000;
  const { w, h } = level, n = w * h, k = level.pairs.length;
  const nbrs: number[][] = [];
  for (let c = 0; c < n; c++) {
    const r = Math.floor(c / w), col = c % w, out: number[] = [];
    if (r > 0) out.push(c - w);
    if (col > 0) out.push(c - 1);
    if (col < w - 1) out.push(c + 1);
    if (r < h - 1) out.push(c + w);
    nbrs.push(out);
  }
  const owner = new Int8Array(n).fill(-1);
  const head: number[] = [], goal: number[] = [], done: boolean[] = [], paths: number[][] = [];
  level.pairs.forEach((p, i) => { owner[p.a] = i; owner[p.b] = i; head.push(p.a); goal.push(p.b); done.push(false); paths.push([p.a]); });
  let free = n - 2 * k;
  for (const [id, cells] of Object.entries(opts.fixed ?? {})) {
    const i = level.pairs.findIndex((p) => p.id === id);
    if (i < 0 || cells.length < 2) continue;
    const p = level.pairs[i], route = cells[0] === p.a ? cells : [...cells].reverse();
    if (route[0] !== p.a || route[route.length - 1] !== p.b) continue;
    const mid = route.slice(1, -1);
    if (route.some((c, j) => j > 0 && !nbrs[route[j - 1]]?.includes(c)) || mid.some((c) => owner[c] !== -1) || new Set(mid).size !== mid.length) continue;
    for (const c of mid) owner[c] = i;
    free -= mid.length;
    paths[i] = [...route]; head[i] = p.b; done[i] = true;
  }
  let nodes = 0, solutions = 0, exhausted = false;
  let first: Record<string, number[]> | null = null;
  const comp = new Int32Array(n);
  const stack = new Int32Array(n);

  /** Prune: every free region must be fillable by some open colour, every open colour must still reach its goal, no dead-end cell. */
  const viable = (): boolean => {
    comp.fill(-1);
    let nc = 0;
    for (let s = 0; s < n; s++) {
      if (owner[s] !== -1 || comp[s] !== -1) continue;
      let sp = 0; stack[sp++] = s; comp[s] = nc;
      while (sp) { const c = stack[--sp]; for (const m of nbrs[c]) if (owner[m] === -1 && comp[m] === -1) { comp[m] = nc; stack[sp++] = m; } }
      nc++;
    }
    const served = new Uint8Array(nc);
    const mark = new Int32Array(nc).fill(-1);
    for (let i = 0; i < k; i++) {
      if (done[i]) continue;
      for (const m of nbrs[head[i]]) if (owner[m] === -1) mark[comp[m]] = i;
      let reach = nbrs[head[i]].includes(goal[i]);
      for (const m of nbrs[goal[i]]) if (owner[m] === -1 && mark[comp[m]] === i) { served[comp[m]] = 1; reach = true; }
      if (!reach) return false;
    }
    for (let c = 0; c < nc; c++) if (!served[c]) return false;
    // dead ends: a free cell needs two neighbours that a path can use (free, or an open colour's head or goal)
    for (let c = 0; c < n; c++) {
      if (owner[c] !== -1) continue;
      let deg = 0;
      for (const m of nbrs[c]) {
        if (owner[m] === -1) deg++;
        else { const i = owner[m]; if (!done[i] && (m === head[i] || m === goal[i])) deg++; }
      }
      if (deg < 2) return false;
    }
    return true;
  };

  const search = (): boolean => { // returns true to stop
    if (++nodes > budget) { exhausted = true; return true; }
    let best = -1, bestMoves: number[] = [];
    for (let i = 0; i < k; i++) {
      if (done[i]) continue;
      const mv = nbrs[head[i]].filter((c) => owner[c] === -1 || c === goal[i]);
      if (!mv.length) return false;
      if (best < 0 || mv.length < bestMoves.length) { best = i; bestMoves = mv; }
    }
    if (best < 0) {
      if (free !== 0) return false;
      solutions++;
      if (!first) { first = {}; level.pairs.forEach((p, i) => { first![p.id] = [...paths[i]]; }); }
      return solutions >= limit;
    }
    const i = best, prev = head[i];
    for (const c of bestMoves) {
      const atGoal = c === goal[i];
      if (atGoal) done[i] = true; else { owner[c] = i; free--; }
      paths[i].push(c); head[i] = c;
      const stop = viable() && search();
      paths[i].pop(); head[i] = prev;
      if (atGoal) done[i] = false; else { owner[c] = -1; free++; }
      if (stop) return true;
    }
    return false;
  };
  if (viable()) search();
  return { solutions, nodes, exhausted, first };
}
