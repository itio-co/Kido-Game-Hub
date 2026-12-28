/**
 * Knot Untangle (GDP-0016 seed_rev 3): pure rules and rope physics, no DOM.
 * Points on the rope are graph nodes; each edge is a rope of fixed length simulated with Verlet particles.
 * A rope only pulls when it is at full length (max-length constraint), so slack rope sags under gravity
 * and never tightens by itself while a point moves (GDP §7).
 */
import { defineMinigame } from '../minigame-core/define.ts';

export const GAME_ID = 'knot-untangle';
defineMinigame({ id: GAME_ID, kind: 'minigame', modes: ['practice', 'story'] });

/** Board size in level units (portrait 5:6). The view scales it with an SVG viewBox. */
export const BOARD = { w: 1000, h: 1200 } as const;
export const NODE_R = 34;
const MIN_GAP = 110;
const EDGE_MARGIN = 60;

export const DIFFICULTIES = ['easy', 'normal', 'hard'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];
export type Pt = [number, number];

export type Level = {
  difficulty: Difficulty;
  /** Solved (planar) layout; the play layout is scrambled from it, so every level can be untangled. */
  nodes: Pt[];
  /** Rope pieces between nodes. Each node has at most 2 ropes (one rope, two ropes or a loop). */
  edges: [number, number][];
  /** Nodes that cannot be dragged (nails); they never move in the scramble either. */
  pins: number[];
  /** Free rope end that hooks onto the target (its solved spot), or null when the ends are already tied. */
  hook: number | null;
  /** Starting crossings (straight-line count) the scramble aims for, inclusive. */
  crossings: [number, number];
  /** Highlight crossing ropes (easy, normal) or only show the counter (hard). */
  highlight: boolean;
  /** Hints per run: -1 unlimited, 0 none (button hidden). */
  hints: number;
  /** Extra rope over the solved distance (0.08 = 8 %), so the solved rope sags a little. */
  slack: number;
  /**
   * 'fold' keeps every rope length (reflect or swing runs of free points), 'shuffle' swaps free points around
   * and lengthens a rope only as much as the start needs. Default 'fold'.
   */
  scramble?: 'fold' | 'shuffle';
};

/** Fixed thing a theme shows on a win. Never derived from the run. */
export type StoryReveal =
  | { kind: 'text'; key: string }
  | { kind: 'number'; value: number }
  | { kind: 'image'; src: string; altKey: string };

export type KnotTheme = {
  /** i18n prefix for theme lines: accept, win, hook, and optional invite1/invite2 (event themes). */
  copy: string;
  /** Level ids in menu order; the first one is the default. */
  levels: string[];
  reveal: StoryReveal | null;
};

export type KnotResult = {
  theme: string;
  level: string;
  difficulty: Difficulty;
  won: boolean;
  points: number;
  startCrossings: number;
  moves: number;
  hints: number;
  /** "Rearrange" presses; never a loss (GDP §5). */
  rearranged: number;
  ms: number;
  reveal: StoryReveal | null;
};

// ---------- geometry ----------
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const orient = (a: Pt, b: Pt, c: Pt) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

/** Proper crossing of segments ab and cd (touching endpoints do not count). */
export function segmentsCross(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const d1 = orient(c, d, a), d2 = orient(c, d, b), d3 = orient(a, b, c), d4 = orient(a, b, d);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}
function crossPoint(a: Pt, b: Pt, c: Pt, d: Pt): Pt {
  const r: Pt = [b[0] - a[0], b[1] - a[1]], s: Pt = [d[0] - c[0], d[1] - c[1]];
  const den = r[0] * s[1] - r[1] * s[0] || 1e-9;
  const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den;
  return [a[0] + t * r[0], a[1] + t * r[1]];
}
const shares = (e: [number, number], f: [number, number]) => e[0] === f[0] || e[0] === f[1] || e[1] === f[0] || e[1] === f[1];

/** Crossing edge pairs with straight ropes (level design and the scramble target). */
export function straightCrossings(pos: Pt[], edges: [number, number][]): number {
  let n = 0;
  for (let i = 0; i < edges.length; i++) for (let j = i + 1; j < edges.length; j++) {
    const e = edges[i], f = edges[j];
    if (!shares(e, f) && segmentsCross(pos[e[0]], pos[e[1]], pos[f[0]], pos[f[1]])) n++;
  }
  return n;
}

export type Crossings = { count: number; edges: Set<number>; points: Pt[] };

/** Crossing edge pairs on the simulated (sagging) rope polylines, as the GDP asks (§7). */
export function polylineCrossings(lines: Pt[][], edges: [number, number][]): Crossings {
  const boxes = lines.map((l) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of l) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    return [x0, y0, x1, y1];
  });
  const out: Crossings = { count: 0, edges: new Set(), points: [] };
  for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) {
    if (shares(edges[i], edges[j])) continue;
    const A = boxes[i], B = boxes[j];
    if (A[0] > B[2] || B[0] > A[2] || A[1] > B[3] || B[1] > A[3]) continue;
    const p = lines[i], q = lines[j];
    let hit: Pt | null = null;
    for (let a = 0; a + 1 < p.length && !hit; a++) for (let b = 0; b + 1 < q.length; b++) {
      if (segmentsCross(p[a], p[a + 1], q[b], q[b + 1])) { hit = crossPoint(p[a], p[a + 1], q[b], q[b + 1]); break; }
    }
    if (hit) { out.count++; out.edges.add(i); out.edges.add(j); out.points.push(hit); }
  }
  return out;
}

// ---------- level and scramble ----------
/**
 * Max rope length per edge: the solved distance plus slack, or the start distance when a shuffle spread the points
 * farther (a fold keeps every distance, so the start always fits).
 */
export const ropeLengths = (l: Level, start: Pt[] = l.nodes): number[] =>
  l.edges.map(([a, b]) => Math.max(dist(l.nodes[a], l.nodes[b]) * (1 + l.slack), dist(start[a], start[b]) * 1.01));

export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function neighbours(l: Level): number[][] {
  const nb: number[][] = l.nodes.map(() => []);
  for (const [a, b] of l.edges) { nb[a].push(b); nb[b].push(a); }
  return nb;
}
function inBoard(p: Pt): boolean {
  return p[0] >= EDGE_MARGIN && p[0] <= BOARD.w - EDGE_MARGIN && p[1] >= EDGE_MARGIN && p[1] <= BOARD.h - EDGE_MARGIN;
}
function spaced(pos: Pt[]): boolean {
  for (let i = 0; i < pos.length; i++) for (let j = i + 1; j < pos.length; j++) if (dist(pos[i], pos[j]) < MIN_GAP) return false;
  return true;
}

/** Walk a chain from `start` away from `from` until a pinned node, a branch or the end. */
function chainFrom(start: number, from: number, nb: number[][], pinned: Set<number>, maxLen: number): number[] {
  const out: number[] = [];
  let prev = from, cur = start;
  while (out.length < maxLen && !pinned.has(cur)) {
    out.push(cur);
    const next = nb[cur].find((n) => n !== prev);
    if (next === undefined || next === start) break;
    prev = cur; cur = next;
  }
  return out;
}

/**
 * One length-keeping fold: reflect a run of free nodes across the line through its two outer neighbours,
 * or swing a free tail around its anchor. Isometries keep every rope length, so a fold never needs more rope.
 */
function fold(pos: Pt[], l: Level, nb: number[][], pinned: Set<number>, r: () => number): Pt[] | null {
  const free = l.nodes.map((_, i) => i).filter((i) => !pinned.has(i));
  if (!free.length) return null;
  const start = free[Math.floor(r() * free.length)];
  const back = nb[start][Math.floor(r() * nb[start].length)];
  if (back === undefined) return null;
  const run = chainFrom(start, back, nb, pinned, 1 + Math.floor(r() * 4));
  if (!run.length) return null;
  const last = run[run.length - 1];
  const prevOfLast = run.length > 1 ? run[run.length - 2] : back;
  const outer = nb[last].find((n) => n !== prevOfLast && !run.includes(n));
  const next = pos.slice();
  const A = pos[back];
  if (outer === undefined) {
    // open tail: swing it around `back`
    const ang = (r() * 2 - 1) * Math.PI * 0.9;
    const c = Math.cos(ang), s = Math.sin(ang);
    for (const i of run) { const x = pos[i][0] - A[0], y = pos[i][1] - A[1]; next[i] = [A[0] + x * c - y * s, A[1] + x * s + y * c]; }
  } else {
    const B = pos[outer];
    const dx = B[0] - A[0], dy = B[1] - A[1], len2 = dx * dx + dy * dy;
    if (len2 < 1) return null;
    for (const i of run) {
      const t = ((pos[i][0] - A[0]) * dx + (pos[i][1] - A[1]) * dy) / len2;
      const fx = A[0] + t * dx, fy = A[1] + t * dy;
      next[i] = [2 * fx - pos[i][0], 2 * fy - pos[i][1]];
    }
  }
  return run.every((i) => inBoard(next[i])) && spaced(next) ? next : null;
}

/**
 * Scrambled start for a level: deterministic per seed, inside the crossing range both as straight lines and as
 * settled (sagging) rope, so the counter the player first sees is in range too.
 */
export function scramble(l: Level, seed: number): Pt[] {
  return l.scramble === 'shuffle' ? shuffle(l, seed) : foldScramble(l, seed);
}

/** Free points trade places (a seeded shuffle), kept only when the solved layout still hangs without crossings. */
function shuffle(l: Level, seed: number): Pt[] {
  const pinned = new Set(l.pins);
  const free = l.nodes.map((_, i) => i).filter((i) => !pinned.has(i));
  const [lo, hi] = l.crossings;
  let best: Pt[] = l.nodes.map((p) => [p[0], p[1]] as Pt), bestGap = Infinity;
  for (let attempt = 0; attempt < 400; attempt++) {
    const r = rng(seed * 7919 + attempt * 104729 + 7);
    const spots = free.map((i) => l.nodes[i]);
    for (let i = spots.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [spots[i], spots[j]] = [spots[j], spots[i]]; }
    const pos: Pt[] = l.nodes.map((p) => [p[0], p[1]] as Pt);
    free.forEach((n, k) => { pos[n] = [spots[k][0], spots[k][1]]; });
    // a rope may not need more than 2.8x its solved length, so the solved layout does not hang in big loops
    const stretch = Math.max(...l.edges.map(([a, b]) => dist(pos[a], pos[b]) / dist(l.nodes[a], l.nodes[b])));
    if (stretch > 2.8) continue;
    const c = straightCrossings(pos, l.edges);
    const gap = c < lo ? lo - c : c > hi ? c - hi : 0;
    if (gap === 0 && inRange(hangingCrossings(l, pos), l.crossings) && solvedHangsClear(l, pos)) return pos;
    if (gap < bestGap && solvedHangsClear(l, pos)) { bestGap = gap; best = pos; }
  }
  return best;
}

/**
 * With the rope lengths this start needs, does the solved layout settle with no crossing, and with room to spare
 * (ropes that do not share a point stay CLEARANCE apart), so a slightly different swing cannot cross either?
 */
export const CLEARANCE = 24;
export function solvedHangsClear(l: Level, start: Pt[]): boolean {
  const sim = new RopeSim(l, l.nodes, ropeLengths(l, start));
  for (let i = 0; i < SETTLE_STEPS; i++) sim.step();
  if (sim.crossings().count) return false;
  const lines = sim.lines();
  for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) {
    if (shares(l.edges[i], l.edges[j])) continue;
    if (polylineGap(lines[i], lines[j]) < CLEARANCE) return false;
  }
  return true;
}
function pointSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0], dy = b[1] - a[1], len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
function polylineGap(p: Pt[], q: Pt[]): number {
  let m = Infinity;
  for (const x of p) for (let k = 0; k + 1 < q.length; k++) m = Math.min(m, pointSegment(x, q[k], q[k + 1]));
  for (const x of q) for (let k = 0; k + 1 < p.length; k++) m = Math.min(m, pointSegment(x, p[k], p[k + 1]));
  return m;
}
/** Steps to let ropes settle (2 s of simulated time). */
export const SETTLE_STEPS = 120;

/** Crossings once the ropes have settled at `at`, with the lengths `start` needs (what the player sees). */
export function hangingCrossings(l: Level, at: Pt[], start: Pt[] = at): number {
  const sim = new RopeSim(l, at, ropeLengths(l, start));
  for (let i = 0; i < SETTLE_STEPS; i++) sim.step();
  return sim.crossings().count;
}
const inRange = (c: number, [lo, hi]: [number, number]) => c >= lo && c <= hi;

function foldScramble(l: Level, seed: number): Pt[] {
  const nb = neighbours(l);
  const pinned = new Set(l.pins);
  const [lo, hi] = l.crossings;
  let best: Pt[] = l.nodes.map((p) => [p[0], p[1]] as Pt), bestGap = Infinity;
  for (let attempt = 0; attempt < 40; attempt++) {
    const r = rng(seed * 7919 + attempt * 104729 + 1);
    let pos: Pt[] = l.nodes.map((p) => [p[0], p[1]] as Pt);
    let c = 0;
    for (let step = 0; step < 30; step++) {
      // a few candidate folds per step; take the one that heads for the range (random among equals)
      let pick: Pt[] | null = null, pickC = 0, pickGap = Infinity;
      for (let k = 0; k < 6; k++) {
        const n = fold(pos, l, nb, pinned, r);
        if (!n) continue;
        const nc = straightCrossings(n, l.edges);
        const g = nc < lo ? lo - nc : nc > hi ? nc - hi : 0;
        if (g < pickGap || (g === pickGap && r() < 0.5)) { pick = n; pickC = nc; pickGap = g; }
      }
      if (!pick) continue;
      pos = pick; c = pickC;
      if (c >= lo && c <= hi && step >= 2 && inRange(hangingCrossings(l, pos), l.crossings)) return pos;
      if (pickGap < bestGap) { bestGap = pickGap; best = pos; }
    }
  }
  return best;
}

// ---------- rope physics ----------
export const PHYS = { gravity: 2600, damping: 0.985, iterations: 20, dt: 1 / 60, segLen: 42 } as const;

type Rope = { a: number; b: number; len: number; seg: number; xs: Float32Array; ys: Float32Array; px: Float32Array; py: Float32Array };

export class RopeSim {
  readonly level: Level;
  readonly lengths: number[];
  pos: Pt[];
  ropes: Rope[];
  pinned: Set<number>;
  dragged = -1;
  private nb: number[][];

  constructor(level: Level, start: Pt[], lengths = ropeLengths(level, start)) {
    this.level = level;
    this.lengths = lengths;
    this.pos = start.map((p) => [p[0], p[1]] as Pt);
    this.pinned = new Set(level.pins);
    this.nb = neighbours(level);
    this.ropes = level.edges.map(([a, b], i) => {
      const len = this.lengths[i];
      const n = Math.max(6, Math.min(16, Math.round(len / PHYS.segLen)));
      const xs = new Float32Array(n + 1), ys = new Float32Array(n + 1);
      for (let k = 0; k <= n; k++) {
        const t = k / n;
        xs[k] = this.pos[a][0] + (this.pos[b][0] - this.pos[a][0]) * t;
        ys[k] = this.pos[a][1] + (this.pos[b][1] - this.pos[a][1]) * t;
      }
      return { a, b, len, seg: len / n, xs, ys, px: xs.slice(), py: ys.slice() };
    });
  }

  /** Is node i draggable? */
  free(i: number): boolean { return !this.pinned.has(i); }

  /** Node layer: pull free nodes along taut ropes. Returns the worst overstretch left. */
  private solveNodes(pos: Pt[], fixed: number): number {
    let worst = 0;
    for (let it = 0; it < 40; it++) {
      worst = 0;
      this.level.edges.forEach(([a, b], i) => {
        const d = dist(pos[a], pos[b]), L = this.lengths[i];
        if (d <= L) return;
        worst = Math.max(worst, d - L);
        const wa = a === fixed || this.pinned.has(a) ? 0 : 1, wb = b === fixed || this.pinned.has(b) ? 0 : 1;
        if (!wa && !wb) return;
        const k = (d - L) / d / (wa + wb);
        const dx = pos[b][0] - pos[a][0], dy = pos[b][1] - pos[a][1];
        if (wa) pos[a] = [pos[a][0] + dx * k * wa, pos[a][1] + dy * k * wa];
        if (wb) pos[b] = [pos[b][0] - dx * k * wb, pos[b][1] - dy * k * wb];
      });
      if (worst < 0.25) break;
    }
    return worst;
  }

  /**
   * Move a free node toward (x, y). Taut ropes drag free neighbours along; a rope that is already at full length
   * between pinned points stops the node instead of stretching (the node goes as far as the rope allows).
   */
  moveNode(i: number, x: number, y: number): void {
    if (!this.free(i)) return;
    const clampPt = (p: Pt): Pt => [Math.max(NODE_R, Math.min(BOARD.w - NODE_R, p[0])), Math.max(NODE_R, Math.min(BOARD.h - NODE_R, p[1]))];
    const from = this.pos[i];
    const target = clampPt([x, y]);
    const tryAt = (t: number): Pt[] | null => {
      const p = this.pos.map((q) => [q[0], q[1]] as Pt);
      p[i] = [from[0] + (target[0] - from[0]) * t, from[1] + (target[1] - from[1]) * t];
      const w = this.solveNodes(p, i);
      return w < 1 ? p.map(clampPt) : null;
    };
    let ok = tryAt(1);
    if (!ok) {
      let lo = 0, hi = 1;
      ok = this.pos.map((q) => [q[0], q[1]] as Pt);
      for (let k = 0; k < 10; k++) {
        const mid = (lo + hi) / 2;
        const p = tryAt(mid);
        if (p) { lo = mid; ok = p; } else hi = mid;
      }
    }
    this.pos = ok;
  }

  /** One fixed step: gravity on rope particles, then max-length constraints. Nodes are the rope ends. */
  step(dt = PHYS.dt): void {
    const g = PHYS.gravity * dt * dt;
    for (const r of this.ropes) {
      const n = r.xs.length - 1;
      for (let k = 1; k < n; k++) {
        const vx = (r.xs[k] - r.px[k]) * PHYS.damping, vy = (r.ys[k] - r.py[k]) * PHYS.damping;
        r.px[k] = r.xs[k]; r.py[k] = r.ys[k];
        r.xs[k] += vx; r.ys[k] += vy + g;
      }
      r.xs[0] = r.px[0] = this.pos[r.a][0]; r.ys[0] = r.py[0] = this.pos[r.a][1];
      r.xs[n] = r.px[n] = this.pos[r.b][0]; r.ys[n] = r.py[n] = this.pos[r.b][1];
      for (let it = 0; it < PHYS.iterations; it++) {
        // alternate sweep direction so a taut rope converges from both ends
        const fwd = (it & 1) === 0;
        for (let j = 0; j < n; j++) {
          const k = fwd ? j : n - 1 - j;
          const dx = r.xs[k + 1] - r.xs[k], dy = r.ys[k + 1] - r.ys[k];
          const d = Math.hypot(dx, dy);
          if (d <= r.seg || d === 0) continue; // slack: no push, the rope just hangs
          const wa = k === 0 ? 0 : 1, wb = k + 1 === n ? 0 : 1;
          if (!wa && !wb) continue;
          const f = (d - r.seg) / d / (wa + wb);
          if (wa) { r.xs[k] += dx * f; r.ys[k] += dy * f; }
          if (wb) { r.xs[k + 1] -= dx * f; r.ys[k + 1] -= dy * f; }
        }
        // the floor of the board holds the rope
        for (let k = 1; k < n; k++) if (r.ys[k] > BOARD.h - 8) r.ys[k] = BOARD.h - 8;
      }
      // At full length a real rope is a straight line; a few relaxation passes leave it a little stretchy,
      // so ease it onto the chord over the last 0.5 % of length (only ever at full length, never earlier).
      const cx = r.xs[n] - r.xs[0], cy = r.ys[n] - r.ys[0];
      const w = Math.min(1, Math.max(0, (Math.hypot(cx, cy) / r.len - 0.995) / 0.005));
      if (w > 0) for (let k = 1; k < n; k++) {
        r.xs[k] += (r.xs[0] + (cx * k) / n - r.xs[k]) * w;
        r.ys[k] += (r.ys[0] + (cy * k) / n - r.ys[k]) * w;
      }
    }
  }

  lines(): Pt[][] {
    return this.ropes.map((r) => Array.from(r.xs, (x, k) => [x, r.ys[k]] as Pt));
  }
  crossings(): Crossings { return polylineCrossings(this.lines(), this.level.edges); }
  /** How far each rope is from full length (1 = taut). */
  tension(i: number): number { const [a, b] = this.level.edges[i]; return dist(this.pos[a], this.pos[b]) / this.lengths[i]; }
  hookReached(): boolean {
    const h = this.level.hook;
    return h === null || dist(this.pos[h], this.level.nodes[h]) < 6;
  }
  hookNear(radius = 200): boolean {
    const h = this.level.hook;
    return h === null || dist(this.pos[h], this.level.nodes[h]) < radius;
  }
  neighbours(i: number): number[] { return this.nb[i]; }
}

// ---------- hints ----------
/**
 * Hint: the free node whose ropes cross the most (ties: the one farthest from its solved spot),
 * shown with its solved spot. Null when nothing is left to fix.
 */
export function hintFor(level: Level, pos: Pt[], crossEdges: Set<number>): { node: number; to: Pt } | null {
  const pinned = new Set(level.pins);
  let best = -1, score = -1;
  level.nodes.forEach((home, i) => {
    if (pinned.has(i)) return;
    const off = dist(pos[i], home);
    if (off < 12) return;
    const hits = level.edges.reduce((n, e, k) => n + ((e[0] === i || e[1] === i) && crossEdges.has(k) ? 1 : 0), 0);
    const sc = hits * 10000 + off;
    if (sc > score) { score = sc; best = i; }
  });
  return best < 0 ? null : { node: best, to: level.nodes[best] };
}

export const hintsLeft = (level: Level, used: number): number => (level.hints < 0 ? Infinity : Math.max(0, level.hints - used));

export function knotResult(themeId: string, theme: KnotTheme, run: { level: string; def: Level; won: boolean; startCrossings: number; moves: number; hints: number; rearranged: number; ms: number }): KnotResult {
  return {
    theme: themeId,
    level: run.level,
    difficulty: run.def.difficulty,
    won: run.won,
    points: run.def.nodes.length,
    startCrossings: run.startCrossings,
    moves: run.moves,
    hints: run.hints,
    rearranged: run.rearranged,
    ms: Math.max(0, Math.round(run.ms)),
    reveal: run.won ? theme.reveal : null,
  };
}

// ---------- validation ----------
export function levelErrors(id: string, l: Level): string[] {
  const e: string[] = [];
  if (!DIFFICULTIES.includes(l.difficulty)) e.push(`${id}: difficulty`);
  const n = l.nodes?.length ?? 0;
  if (n < 4 || n > 16) e.push(`${id}: 4..16 points`);
  for (const p of l.nodes ?? []) if (!inBoard(p)) e.push(`${id}: point ${p} off the board`);
  if (!spaced(l.nodes ?? [])) e.push(`${id}: points closer than ${MIN_GAP}`);
  const deg = new Array(n).fill(0);
  for (const [a, b] of l.edges ?? []) {
    if (!(a >= 0 && a < n && b >= 0 && b < n && a !== b)) e.push(`${id}: bad edge ${a}-${b}`);
    else { deg[a]++; deg[b]++; }
  }
  if (deg.some((d) => d === 0 || d > 2)) e.push(`${id}: every point sits on a rope, at most 2 ropes per point`);
  if (straightCrossings(l.nodes ?? [], l.edges ?? []) !== 0) e.push(`${id}: solved layout must have no crossings`);
  for (const p of l.pins ?? []) if (!(p >= 0 && p < n)) e.push(`${id}: bad pin ${p}`);
  if (l.hook !== null && !(l.hook >= 0 && l.hook < n)) e.push(`${id}: bad hook`);
  if (l.hook !== null && deg[l.hook] !== 1) e.push(`${id}: hook must be a rope end`);
  if (!(l.crossings?.[0] >= 1 && l.crossings[1] >= l.crossings[0])) e.push(`${id}: crossings range`);
  if (typeof l.highlight !== 'boolean') e.push(`${id}: highlight`);
  if (!Number.isInteger(l.hints) || l.hints < -1) e.push(`${id}: hints -1..n`);
  if (!(l.slack >= 0 && l.slack <= 0.3)) e.push(`${id}: slack 0..0.3`);
  return e;
}

export function themeErrors(id: string, theme: KnotTheme, levels: Record<string, Level>): string[] {
  const e: string[] = [];
  if (!theme.copy) e.push(`${id}.copy missing`);
  if (!Array.isArray(theme.levels) || !theme.levels.length) e.push(`${id}.levels empty`);
  for (const l of theme.levels ?? []) {
    if (!levels[l]) e.push(`${id}.levels: unknown ${l}`);
    else e.push(...levelErrors(`${id}.${l}`, levels[l]));
  }
  const r = theme.reveal;
  if (r !== null) {
    if (!r || !['text', 'number', 'image'].includes(r.kind)) e.push(`${id}.reveal.kind`);
    else if (r.kind === 'text' && !r.key) e.push(`${id}.reveal.key`);
    else if (r.kind === 'number' && !Number.isInteger(r.value)) e.push(`${id}.reveal.value`);
    else if (r.kind === 'image' && (!r.src || !r.altKey)) e.push(`${id}.reveal.src/altKey`);
  }
  return e;
}
