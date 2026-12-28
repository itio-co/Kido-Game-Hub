/**
 * Connecting Star (GDP-0002): theme-agnostic puzzle logic. No DOM, no event names, no case data.
 * One-stroke rule (0.2.0): the player draws the whole figure as one continuous path, every line once.
 * A stroke is the list of star indices visited in order; the lines are the pairs of neighbours.
 * Board space is a 1000x1000 square; the view scales it to whatever box it gets.
 * A theme (themes.json) picks the puzzles, difficulty rules, copy and an optional fixed reveal.
 */

import { defineMinigame } from '../minigame-core/define.ts';
import { connectingStarStars } from './ruleSets.ts';

/** Game id for the first-clear rule (minigame-core `recordClear`, gamification `first-clear:connecting-star`). Same as the module id. */
export const GAME_ID = 'connecting-star';
defineMinigame({ id: GAME_ID, kind: 'minigame', modes: ['practice', 'story'] });
export const BOARD = 1000;

export type Difficulty = 'easy' | 'normal' | 'hard';
export const DIFFICULTIES: Difficulty[] = ['easy', 'normal', 'hard'];
export type Point = [number, number];
/** Star index pair, order-free. */
export type Edge = [number, number];

export type Puzzle = { group: 'object' | 'zodiac' | 'event'; stars: Point[]; edges: Edge[] };
/** What the player sees before solving: a faint outline + name, the name only, or nothing. */
export type Guide = 'outline' | 'name' | 'none';

export type DifficultyRule = {
  /** Finger snap radius in CSS px (GDP §6: about 24 / 16 / 12). */
  snapPx: number;
  /** Extra background stars that are not part of the figure. */
  decoys: number;
  /** true: lines that are not in the answer must be undone before the check passes. */
  blockExtra: boolean;
  guide: Guide;
};

/** Fixed thing a theme shows on a win (an event's star, a number, a line). Never derived from the run. */
export type StoryReveal =
  | { kind: 'text'; key: string }
  | { kind: 'number'; value: number }
  | { kind: 'image'; src: string; altKey: string };

export type StarTheme = {
  /** i18n prefix for theme lines: accept, win, cardTitle, and optional invite1/invite2 (event themes). */
  copy: string;
  /** Puzzle ids in play order; the first one is the default. */
  puzzles: string[];
  rules: Record<Difficulty, DifficultyRule>;
  /** 0..3 hint steps (GDP §7). 0 hides the hint button. */
  maxHints: number;
  /** Seed for decoy star placement, so a theme always shows the same sky. */
  seed: number;
  reveal: StoryReveal | null;
};

/** What the stage hands back to whoever opened it (the lab today, an event later). */
export type StarResult = {
  theme: string;
  puzzle: string;
  won: boolean;
  difficulty: Difficulty;
  hints: number;
  stars: 1 | 2 | 3;
  ms: number;
  /** Extra lines left on the sky when it passed (easy only). */
  extraLines: number;
  reveal: StoryReveal | null;
};

export type BoardStar = { x: number; y: number; figure: boolean };
export type Board = { puzzle: string; stars: BoardStar[]; edges: Edge[] };

export const edgeKey = (a: number, b: number): string => (a < b ? `${a}-${b}` : `${b}-${a}`);
const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by);

/** Distance from point p to segment a-b. */
export function segmentDistance(p: Point, a: Point, b: Point): number {
  const [px, py] = p; const [ax, ay] = a; const [bx, by] = b;
  const dx = bx - ax; const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
  return dist(px, py, ax + t * dx, ay + t * dy);
}

/** Small deterministic PRNG (mulberry32) so a seed always gives the same decoys. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MARGIN = 60;
const DECOY_FROM_STAR = 120;
const DECOY_FROM_LINE = 70;

/** Figure stars first (index = puzzle star index), then decoys placed away from stars and lines. */
export function buildBoard(id: string, puzzle: Puzzle, decoys: number, seed: number): Board {
  const stars: BoardStar[] = puzzle.stars.map(([x, y]) => ({ x, y, figure: true }));
  const next = rng(seed ^ hash(id) ^ (decoys * 7919));
  let tries = 0;
  while (stars.length < puzzle.stars.length + decoys && tries++ < 4000) {
    const p: Point = [Math.round(MARGIN + next() * (BOARD - 2 * MARGIN)), Math.round(MARGIN + next() * (BOARD - 2 * MARGIN))];
    if (stars.some((s) => dist(s.x, s.y, p[0], p[1]) < DECOY_FROM_STAR)) continue;
    if (puzzle.edges.some(([a, b]) => segmentDistance(p, puzzle.stars[a], puzzle.stars[b]) < DECOY_FROM_LINE)) continue;
    stars.push({ x: p[0], y: p[1], figure: false });
  }
  return { puzzle: id, stars, edges: puzzle.edges.map(([a, b]) => [a, b] as Edge) };
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Nearest star within `radius` board units of p, or null. */
export function nearestStar(board: Board, p: Point, radius: number): number | null {
  let best: number | null = null;
  let bestD = radius;
  board.stars.forEach((s, i) => {
    const d = dist(s.x, s.y, p[0], p[1]);
    if (d <= bestD) { best = i; bestD = d; }
  });
  return best;
}

/** CSS px snap radius to board units for a board drawn `boardPx` wide. A finger never gets less than a 10px reach. */
export const snapUnits = (snapPx: number, boardPx: number): number => (Math.max(10, snapPx) * BOARD) / Math.max(1, boardPx);

/** What the player has drawn so far: star indices in drawing order. [] = nothing yet, [a] = started at a, no line yet. */
export type Stroke = readonly number[];
/** The lines of a stroke, in drawing order, as order-free edge keys. */
export const strokeLines = (stroke: Stroke): string[] => stroke.slice(1).map((s, i) => edgeKey(stroke[i], s));

export type StrokeMove =
  | { ok: true; stroke: number[] }
  | { ok: false; reason: 'same' | 'unknown' | 'reuse' | 'notEnd' };

/**
 * Draw one line from `from` to `to` (one-stroke rule). An empty stroke may start at any star; after that `from`
 * must be the end star (`notEnd`), the line must not already be drawn (`reuse`), and it needs two different known stars.
 */
export function drawLine(stroke: Stroke, from: number, to: number, starCount: number): StrokeMove {
  const known = (n: number) => Number.isInteger(n) && n >= 0 && n < starCount;
  if (!known(from) || !known(to)) return { ok: false, reason: 'unknown' };
  if (from === to) return { ok: false, reason: 'same' };
  if (stroke.length && stroke[stroke.length - 1] !== from) return { ok: false, reason: 'notEnd' };
  if (stroke.length && strokeLines(stroke).includes(edgeKey(from, to))) return { ok: false, reason: 'reuse' };
  return { ok: true, stroke: stroke.length ? [...stroke, to] : [from, to] };
}
/** Begin a stroke at `star` (any star). Does nothing once a stroke exists or for an unknown star. */
export const startStroke = (stroke: Stroke, star: number, starCount: number): number[] =>
  stroke.length || !Number.isInteger(star) || star < 0 || star >= starCount ? [...stroke] : [star];
/** Undo: drop the last star, so the end moves back one line (a lone start star is dropped too). */
export const undoStroke = (stroke: Stroke): number[] => stroke.slice(0, -1);

/** Stars with an odd number of lines. A figure can be drawn in one stroke only with 0 or 2 of them (and connected). */
export function oddVertices(edges: readonly Edge[]): number[] {
  const deg = new Map<number, number>();
  for (const [a, b] of edges) { deg.set(a, (deg.get(a) ?? 0) + 1); deg.set(b, (deg.get(b) ?? 0) + 1); }
  return [...deg].filter(([, n]) => n % 2 === 1).map(([v]) => v).sort((a, b) => a - b);
}
/** All lines in one piece. */
export function isConnected(edges: readonly Edge[]): boolean {
  if (!edges.length) return true;
  const seen = new Set<number>([edges[0][0]]);
  for (let grew = true; grew;) {
    grew = false;
    for (const [a, b] of edges) if (seen.has(a) !== seen.has(b)) { seen.add(a); seen.add(b); grew = true; }
  }
  return edges.every(([a, b]) => seen.has(a) && seen.has(b));
}
/** Euler path rule: one piece, 0 or 2 odd stars. */
export const hasEulerPath = (edges: readonly Edge[]): boolean => isConnected(edges) && oddVertices(edges).length <= 2;

/**
 * A path through every edge not in `used`, each once, starting at `start` (null = any valid start, odd stars first).
 * Returns the stars in order (first = start), or null. Figures are tiny, so a plain search is enough.
 */
export function eulerTrail(edges: readonly Edge[], start: number | null, used: readonly string[] = []): number[] | null {
  const left = edges.map(([a, b]) => ({ a, b, k: edgeKey(a, b) })).filter((e) => !used.includes(e.k));
  const search = (at: number, pool: typeof left): number[] | null => {
    if (!pool.length) return [at];
    for (let i = 0; i < pool.length; i++) {
      const e = pool[i];
      if (e.a !== at && e.b !== at) continue;
      const rest = search(e.a === at ? e.b : e.a, pool.filter((_, j) => j !== i));
      if (rest) return [at, ...rest];
    }
    return null;
  };
  if (!left.length) return start === null ? null : [start];
  if (start !== null) return search(start, left);
  const odd = oddVertices(left.map((e) => [e.a, e.b] as Edge));
  const verts = [...new Set(left.flatMap((e) => [e.a, e.b]))].sort((a, b) => a - b);
  for (const v of [...odd, ...verts.filter((x) => !odd.includes(x))]) {
    const trail = search(v, left);
    if (trail) return trail;
  }
  return null;
}

export type Check =
  | { status: 'solved'; extra: number }
  | { status: 'missing'; missing: number; extra: number }
  | { status: 'extra'; extra: number };

/** Check (GDP §6): every answer edge drawn; extra lines block only when the rule says so. One stroke already means each line once. */
export function checkLines(board: Board, lines: readonly string[], rule: Pick<DifficultyRule, 'blockExtra'>): Check {
  const answer = new Set(board.edges.map(([a, b]) => edgeKey(a, b)));
  const have = new Set(lines);
  const missing = [...answer].filter((k) => !have.has(k)).length;
  const extra = [...have].filter((k) => !answer.has(k)).length;
  if (missing > 0) return { status: 'missing', missing, extra };
  if (extra > 0 && rule.blockExtra) return { status: 'extra', extra };
  return { status: 'solved', extra };
}

/** Player-drawn line keys that are not in the answer. Used after «ตรวจ» to mark wrong strokes without revealing the outline. */
export function wrongLines(board: Board, lines: readonly string[]): string[] {
  const answer = new Set(board.edges.map(([a, b]) => edgeKey(a, b)));
  return lines.filter((k) => !answer.has(k));
}

export type Hint =
  /** Blink `star`: where to start, or the end star to go on from. `undo`: the stroke so far cannot be finished, go back to `star`. */
  | { step: 1; star: number; undo: boolean }
  /** Show the next correct line `from`→`to` (`edge` key). `undo` as above: `from` is where the stroke is still right. */
  | { step: 2; from: number; to: number; edge: string; undo: boolean }
  | { step: 3; outline: true }
  | null;

/** Length (in stars) of the longest part of the stroke that is still right: only answer lines, and the rest can still be drawn in one path. */
export function onTrackLength(board: Board, stroke: Stroke): number {
  const answer = new Set(board.edges.map(([a, b]) => edgeKey(a, b)));
  for (let k = stroke.length; k > 0; k--) {
    const part = stroke.slice(0, k);
    const lines = strokeLines(part);
    if (lines.every((l) => answer.has(l)) && eulerTrail(board.edges, part[k - 1], lines)) return k;
  }
  return 0;
}

/**
 * Hint step n (1-based, GDP §7, one-stroke): 1 blinks a valid start star (an odd star when there is one) or the end star to go on from,
 * 2 shows the next correct line from there, 3 shows the whole figure faintly. null when the figure is already complete (steps 1-2) or n is out of range.
 */
export function hintFor(board: Board, stroke: Stroke, step: number): Hint {
  if (step === 3) return { step: 3, outline: true };
  if (step !== 1 && step !== 2) return null;
  const keep = onTrackLength(board, stroke);
  const part = stroke.slice(0, keep);
  const trail = eulerTrail(board.edges, keep ? part[keep - 1] : null, strokeLines(part));
  if (!trail || trail.length < 2) return null;
  const undo = keep < stroke.length;
  if (step === 1) return { step: 1, star: trail[0], undo };
  return { step: 2, from: trail[0], to: trail[1], edge: edgeKey(trail[0], trail[1]), undo };
}

/** Stars from hints through the star rule `connecting-star` (code default = the shared hint rule: 0 → 3, 1 → 2, 2+ → 1; God can change it, per difficulty too). */
export const starsForHints = (hints: number, difficulty?: Difficulty): 1 | 2 | 3 => connectingStarStars.compute({ hints: Math.max(0, hints) }, { difficulty });

export function starResult(themeId: string, theme: StarTheme, run: { puzzle: string; difficulty: Difficulty; hints: number; ms: number; check: Check }): StarResult {
  const won = run.check.status === 'solved';
  return {
    theme: themeId,
    puzzle: run.puzzle,
    won,
    difficulty: run.difficulty,
    hints: run.hints,
    stars: starsForHints(run.hints, run.difficulty),
    ms: Math.max(0, Math.round(run.ms)),
    extraLines: run.check.extra,
    reveal: won ? theme.reveal : null,
  };
}

const MIN_STAR_GAP = 110;
const MIN_STAR_FROM_LINE = 60;
/** Problems with a puzzle (empty = valid): bounds, star spacing, edge refs, stars lying on other lines, every star used, one-stroke (Euler path) rule. */
export function puzzleErrors(id: string, p: Puzzle): string[] {
  const e: string[] = [];
  if (!Array.isArray(p.stars) || p.stars.length < 3) return [`${id}: needs 3+ stars`];
  p.stars.forEach(([x, y], i) => {
    if (!(x >= MARGIN && x <= BOARD - MARGIN && y >= MARGIN && y <= BOARD - MARGIN)) e.push(`${id}: star ${i} outside the board`);
    p.stars.forEach(([x2, y2], j) => { if (j > i && dist(x, y, x2, y2) < MIN_STAR_GAP) e.push(`${id}: stars ${i} and ${j} too close`); });
  });
  const keys = new Set<string>();
  for (const [a, b] of p.edges) {
    if (a === b || !p.stars[a] || !p.stars[b]) { e.push(`${id}: bad edge ${a}-${b}`); continue; }
    const k = edgeKey(a, b);
    if (keys.has(k)) e.push(`${id}: duplicate edge ${k}`);
    keys.add(k);
    p.stars.forEach((s, i) => { if (i !== a && i !== b && segmentDistance(s, p.stars[a], p.stars[b]) < MIN_STAR_FROM_LINE) e.push(`${id}: star ${i} sits on line ${k}`); });
  }
  // every star belongs to at least one line
  const used = new Set(p.edges.flat());
  p.stars.forEach((_, i) => { if (!used.has(i)) e.push(`${id}: star ${i} has no line`); });
  // one-stroke rule: the whole figure must be drawable as one path with every line once (one piece, 0 or 2 odd stars)
  if (!isConnected(p.edges)) e.push(`${id}: figure is in more than one piece (no one-stroke path)`);
  const odd = oddVertices(p.edges);
  if (odd.length > 2) e.push(`${id}: ${odd.length} stars with an odd number of lines (needs 0 or 2 for a one-stroke path)`);
  return e;
}

export function themeErrors(id: string, theme: StarTheme, puzzles: Record<string, Puzzle>): string[] {
  const e: string[] = [];
  if (!theme.copy) e.push(`${id}.copy missing`);
  if (!Array.isArray(theme.puzzles) || !theme.puzzles.length) e.push(`${id}.puzzles empty`);
  for (const p of theme.puzzles ?? []) if (!puzzles[p]) e.push(`${id}.puzzles: unknown ${p}`);
  for (const d of DIFFICULTIES) {
    const r = theme.rules?.[d];
    if (!r) { e.push(`${id}.rules.${d} missing`); continue; }
    if (!(r.snapPx >= 8 && r.snapPx <= 48)) e.push(`${id}.rules.${d}.snapPx 8..48`);
    if (!(Number.isInteger(r.decoys) && r.decoys >= 0 && r.decoys <= 16)) e.push(`${id}.rules.${d}.decoys 0..16`);
    if (!['outline', 'name', 'none'].includes(r.guide)) e.push(`${id}.rules.${d}.guide`);
  }
  if (!(Number.isInteger(theme.maxHints) && theme.maxHints >= 0 && theme.maxHints <= 3)) e.push(`${id}.maxHints 0..3`);
  if (!(Number.isInteger(theme.seed) && theme.seed > 0)) e.push(`${id}.seed`);
  const r = theme.reveal;
  if (r !== null) {
    if (!r || !['text', 'number', 'image'].includes(r.kind)) e.push(`${id}.reveal.kind`);
    else if (r.kind === 'text' && !r.key) e.push(`${id}.reveal.key`);
    else if (r.kind === 'number' && !Number.isInteger(r.value)) e.push(`${id}.reveal.value`);
    else if (r.kind === 'image' && (!r.src || !r.altKey)) e.push(`${id}.reveal.src/altKey`);
  }
  return e;
}
