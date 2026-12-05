/**
 * Connecting Star (GDP-0002): theme-agnostic puzzle logic. No DOM, no event names, no case data.
 * Board space is a 1000x1000 square; the view scales it to whatever box it gets.
 * A theme (themes.json) picks the puzzles, difficulty rules, copy and an optional fixed reveal.
 */

/** Game id for the first-clear rule (minigame-core `recordClear`, gamification `first-clear:connecting-star`). Same as the module id. */
export const GAME_ID = 'connecting-star';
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
  /** true: lines that are not in the answer must be removed before the check passes. */
  blockExtra: boolean;
  guide: Guide;
};

/** Fixed thing a theme shows on a win (an event's star, a number, a line). Never derived from the run. */
export type StoryReveal =
  | { kind: 'text'; key: string }
  | { kind: 'number'; value: number }
  | { kind: 'image'; src: string; altKey: string };

export type StarTheme = {
  /** i18n prefix for theme lines: invite1, invite2, accept, win, cardTitle. */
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

/** Add a line a-b. Same star, an unknown star or a line that is already there changes nothing. */
export function addLine(lines: readonly string[], a: number, b: number, starCount: number): string[] {
  if (a === b || a < 0 || b < 0 || a >= starCount || b >= starCount) return [...lines];
  const k = edgeKey(a, b);
  return lines.includes(k) ? [...lines] : [...lines, k];
}
export const removeLine = (lines: readonly string[], key: string): string[] => lines.filter((k) => k !== key);
export const undoLine = (lines: readonly string[]): string[] => lines.slice(0, -1);

export type Check =
  | { status: 'solved'; extra: number }
  | { status: 'missing'; missing: number; extra: number }
  | { status: 'extra'; extra: number };

/** Order-free check (GDP §6): every answer edge present; extra lines block only when the rule says so. */
export function checkLines(board: Board, lines: readonly string[], rule: Pick<DifficultyRule, 'blockExtra'>): Check {
  const answer = new Set(board.edges.map(([a, b]) => edgeKey(a, b)));
  const have = new Set(lines);
  const missing = [...answer].filter((k) => !have.has(k)).length;
  const extra = [...have].filter((k) => !answer.has(k)).length;
  if (missing > 0) return { status: 'missing', missing, extra };
  if (extra > 0 && rule.blockExtra) return { status: 'extra', extra };
  return { status: 'solved', extra };
}

export type Hint =
  | { step: 1; star: number }
  | { step: 2; edge: string }
  | { step: 3; outline: true }
  | null;

/**
 * Hint step n (1-based, GDP §7): 1 blinks the start star of a missing line, 2 draws one correct line,
 * 3 shows the whole figure faintly. null when nothing is missing (steps 1-2) or n is out of range.
 */
export function hintFor(board: Board, lines: readonly string[], step: number): Hint {
  const missing = board.edges.map(([a, b]) => ({ a, b, k: edgeKey(a, b) })).filter((e) => !lines.includes(e.k));
  if (step === 3) return { step: 3, outline: true };
  if (!missing.length) return null;
  if (step === 1) return { step: 1, star: missing[0].a };
  if (step === 2) return { step: 2, edge: missing[0].k };
  return null;
}

/** Stars from hints, as in the other minigames (minigame-core starsFromHints): 0 → 3, 1 → 2, 2+ → 1. */
export const starsForHints = (hints: number): 1 | 2 | 3 => (hints <= 0 ? 3 : hints === 1 ? 2 : 1);

export function starResult(themeId: string, theme: StarTheme, run: { puzzle: string; difficulty: Difficulty; hints: number; ms: number; check: Check }): StarResult {
  const won = run.check.status === 'solved';
  return {
    theme: themeId,
    puzzle: run.puzzle,
    won,
    difficulty: run.difficulty,
    hints: run.hints,
    stars: starsForHints(run.hints),
    ms: Math.max(0, Math.round(run.ms)),
    extraLines: run.check.extra,
    reveal: won ? theme.reveal : null,
  };
}

const MIN_STAR_GAP = 110;
const MIN_STAR_FROM_LINE = 60;
/** Problems with a puzzle (empty = valid): bounds, star spacing, edge refs, stars lying on other lines, connected figure. */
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
  // every star belongs to at least one line (a figure may be two pieces, e.g. boat hull + sail)
  const used = new Set(p.edges.flat());
  p.stars.forEach((_, i) => { if (!used.has(i)) e.push(`${id}: star ${i} has no line`); });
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
