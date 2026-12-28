/**
 * Lantern Shadow (GDP-0005): theme-agnostic puzzle logic. No DOM, no event names, no case data.
 * A figure (digit or picture) is a small dot grid. Its dots are split over 2–4 stencil plates that turn around
 * the lantern's axis; each light spot on the wall is a hole of one plate. When every plate sits at 0° the spots
 * form the figure. Wall space is a 1000x1000 square centred on the lantern axis.
 * A theme (themes.json) picks the figures, difficulty rules, copy, lighting and an optional fixed reveal.
 */

import { defineMinigame } from '../minigame-core/define.ts';
import { lanternShadowStars } from './ruleSets.ts';

/** Game id for the first-clear rule (minigame-core `recordClear`, gamification `first-clear:lantern-shadow`). Same as the module id. */
export const GAME_ID = 'lantern-shadow';
defineMinigame({ id: GAME_ID, kind: 'minigame', modes: ['practice', 'story'] });
export const BOARD = 1000;
export const CENTER = BOARD / 2;
/** Distance between neighbouring dots of a figure on the wall. */
export const SPACING = 100;
/** Turn buttons and scrambles use this grid, so the answer (0°) is always reachable by buttons. */
export const STEP_DEG = 15;

export type Difficulty = 'easy' | 'normal' | 'hard';
export const DIFFICULTIES: Difficulty[] = ['easy', 'normal', 'hard'];
export type Point = [number, number];
export type HintKind = 'blink' | 'lock' | 'ghost';

/** Dot grid: '#' is a hole (a light spot), '.' is solid. Up to 7x7. */
export type Figure = { group: 'digit' | 'picture' | 'event'; rows: string[] };

export type DifficultyRule = {
  /** Stencil plates (GDP §6: 2 / 3 / 4). A theme may use 1 for a single inserted disc. */
  plates: number;
  /** A plate released within this many degrees of its answer clicks into place (wide on easy, narrow on hard). */
  snapDeg: number;
  /** Hard: a second click point at 180° that turns the whole figure upside down (6 reads as 9), so it is not the answer. */
  decoy: boolean;
  /** Order the hint steps come in (GDP §8). Easy shows the target shadow first. */
  hints: HintKind[];
};

/** Fixed thing a theme shows on a win (a number, a line, an image). Never derived from the run. */
export type StoryReveal =
  | { kind: 'text'; key: string }
  | { kind: 'number'; value: number }
  | { kind: 'image'; src: string; altKey: string };

export type LanternTheme = {
  /** i18n prefix for theme lines: accept, light, win, cardTitle, and optional invite1/invite2 (event themes). */
  copy: string;
  /** Figure ids in play order; the first one is the default. */
  puzzles: string[];
  rules: Record<Difficulty, DifficultyRule>;
  /** 0..3 hint steps. 0 hides the hint button. */
  maxHints: number;
  /** Seed for splitting dots over plates and for the starting angles, so a theme always deals the same lantern. */
  seed: number;
  /** 'tap': the player taps the wick to light the lantern; 'prelit': an event lit it before the game opened. */
  lit: 'tap' | 'prelit';
  reveal: StoryReveal | null;
};

/** What the stage hands back to whoever opened it (the lab today, an event later). */
export type ShadowResult = {
  theme: string;
  puzzle: string;
  won: boolean;
  difficulty: Difficulty;
  hints: number;
  stars: 1 | 2 | 3;
  ms: number;
  reveal: StoryReveal | null;
};

export type Lantern = {
  puzzle: string;
  /** Dot offsets from the lantern axis, in wall units. */
  dots: Point[];
  /** Plate index for each dot. */
  plateOf: number[];
  plates: number;
  /** Scrambled starting angle of each plate, a multiple of STEP_DEG, never near 0° or 180°. */
  start: number[];
};

/** Small deterministic PRNG (mulberry32). */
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
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Angle in (-180, 180]. */
export function norm(deg: number): number {
  const a = ((deg % 360) + 360) % 360;
  return a > 180 ? a - 360 : a;
}

export function figureDots(fig: Figure): Point[] {
  const h = fig.rows.length;
  const w = Math.max(...fig.rows.map((r) => r.length));
  const out: Point[] = [];
  fig.rows.forEach((row, y) => [...row].forEach((c, x) => { if (c === '#') out.push([(x - (w - 1) / 2) * SPACING, (y - (h - 1) / 2) * SPACING]); }));
  return out;
}

/** The figure turned upside down (what every plate at 180° shows). */
export function turned(fig: Figure): string[] {
  return [...fig.rows].reverse().map((r) => [...r].reverse().join(''));
}
/** True when the figure reads the same upside down (0, 8): then a 180° decoy would look right, so it is skipped. */
export const symmetric = (fig: Figure): boolean => turned(fig).join('/') === fig.rows.join('/');

/** Plate dots must swing visibly when turned: each plate keeps at least one dot this far from the axis. */
const FAR = 150;
const radius = ([x, y]: Point) => Math.hypot(x, y);

/**
 * True when some plate's holes look the same at another STEP_DEG turn (e.g. two dots mirrored across the axis
 * look right at 180°). Such a deal would show the right figure while the check still says no, so it is redealt.
 */
export function ambiguous(l: Pick<Lantern, 'dots' | 'plateOf' | 'plates'>): boolean {
  for (let p = 0; p < l.plates; p++) {
    const mine = l.dots.filter((_, i) => l.plateOf[i] === p);
    for (let a = STEP_DEG; a < 360; a += STEP_DEG) {
      const t = (a * Math.PI) / 180;
      const moved = mine.map(([x, y]): Point => [x * Math.cos(t) - y * Math.sin(t), x * Math.sin(t) + y * Math.cos(t)]);
      if (moved.every(([x, y]) => mine.some(([u, v]) => Math.hypot(x - u, y - v) < 20))) return true;
    }
  }
  return false;
}

export function buildLantern(id: string, fig: Figure, plates: number, seed: number): Lantern {
  for (let tryNo = 0; tryNo < 64; tryNo++) {
    const l = deal(id, fig, plates, (seed + tryNo * 7919) >>> 0);
    if (!ambiguous(l)) return l;
  }
  throw new Error(`lantern-shadow: no clear deal for ${id} with ${plates} plates`);
}

function deal(id: string, fig: Figure, plates: number, seed: number): Lantern {
  const dots = figureDots(fig);
  const r = rng((seed ^ hash(id) ^ (plates * 0x9e3779b1)) >>> 0);
  const order = dots.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  const plateOf = new Array<number>(dots.length);
  order.forEach((d, k) => { plateOf[d] = k % plates; });
  // every plate needs a far dot, or turning it would barely move anything
  for (let p = 0; p < plates; p++) {
    const mine = (q: number) => dots.map((_, i) => i).filter((i) => plateOf[i] === q);
    if (mine(p).some((i) => radius(dots[i]) >= FAR)) continue;
    for (let q = 0; q < plates; q++) {
      const far = mine(q).filter((i) => radius(dots[i]) >= FAR);
      if (q === p || far.length < 2) continue;
      const give = far[0];
      const take = mine(p)[0];
      plateOf[give] = p;
      if (take !== undefined) plateOf[take] = q;
      break;
    }
  }
  const choices: number[] = [];
  for (let a = 45; a <= 315; a += STEP_DEG) if (Math.abs(a - 180) > 30) choices.push(a);
  const start = Array.from({ length: plates }, () => choices[Math.floor(r() * choices.length)]);
  return { puzzle: id, dots, plateOf, plates, start };
}

/** Wall position of dot i when its plate sits at `angle` degrees (clockwise on screen). */
export function spot(l: Lantern, i: number, angle: number): Point {
  const a = (angle * Math.PI) / 180;
  const [x, y] = l.dots[i];
  return [CENTER + x * Math.cos(a) - y * Math.sin(a), CENTER + x * Math.sin(a) + y * Math.cos(a)];
}

/** Where a plate rests after the finger lets go: clicks to 0° (or 180° on a decoy rule) inside the snap, else stays. */
export function settle(angle: number, rule: Pick<DifficultyRule, 'snapDeg' | 'decoy'>): number {
  const a = norm(angle);
  if (Math.abs(a) <= rule.snapDeg) return 0;
  if (rule.decoy && Math.abs(norm(a - 180)) <= rule.snapDeg) return 180;
  return a;
}

/** One turn-button press: onto the STEP_DEG grid, one step over, then settle. */
export function stepTurn(angle: number, dir: 1 | -1, rule: Pick<DifficultyRule, 'snapDeg' | 'decoy'>): number {
  return settle(Math.round(norm(angle) / STEP_DEG) * STEP_DEG + dir * STEP_DEG, rule);
}

export type Check = { status: 'solved' } | { status: 'decoy' } | { status: 'open'; aligned: number };

const spotKey = ([x, y]: Point) => `${Math.round(x / 10)},${Math.round(y / 10)}`;
/** Light spots on the wall for these plate angles, as a set of rounded keys. */
export function wallKeys(l: Lantern, angles: readonly number[]): Set<string> {
  return new Set(l.dots.map((_, i) => spotKey(spot(l, i, angles[l.plateOf[i]] ?? 0))));
}
function rowsKeys(rows: string[]): Set<string> {
  return new Set(figureDots({ group: 'event', rows }).map(([x, y]) => spotKey([CENTER + x, CENTER + y])));
}
const sameSet = (a: Set<string>, b: Set<string>) => a.size === b.size && [...a].every((k) => b.has(k));

/**
 * The wall decides: solved when the spots draw the figure (a figure that reads the same upside down, 0 or 8,
 * is also solved with every plate at 180°). Decoy when the decoy rule is on and the spots draw it upside down.
 */
export function checkPlates(l: Lantern, fig: Figure, angles: readonly number[], rule: Pick<DifficultyRule, 'decoy'>): Check {
  const seen = wallKeys(l, angles);
  if (sameSet(seen, rowsKeys(fig.rows))) return { status: 'solved' };
  if (rule.decoy && sameSet(seen, rowsKeys(turned(fig)))) return { status: 'decoy' };
  return { status: 'open', aligned: angles.filter((a) => norm(a) === 0).length };
}

/** Snap rule for one figure: the 180° click is on for a decoy rule, and for a figure that reads the same upside down. */
export function snapRule(rule: Pick<DifficultyRule, 'snapDeg' | 'decoy'>, fig: Figure): Pick<DifficultyRule, 'snapDeg' | 'decoy'> {
  return { snapDeg: rule.snapDeg, decoy: rule.decoy || symmetric(fig) };
}

/** The plate furthest from its answer that is not locked (the one to move next), or null when all sit right. */
export function nextPlate(angles: readonly number[], locked: readonly boolean[]): number | null {
  let best: number | null = null;
  angles.forEach((a, i) => {
    if (locked[i] || norm(a) === 0) return;
    if (best === null || Math.abs(norm(a)) > Math.abs(norm(angles[best]))) best = i;
  });
  return best;
}

export type Hint = { kind: 'blink' | 'lock'; plate: number } | { kind: 'ghost' } | null;
/** Hint `step` (1-based) of the rule's order. Null when nothing is left to hint (no hint is spent). */
export function hintFor(rule: Pick<DifficultyRule, 'hints'>, angles: readonly number[], locked: readonly boolean[], step: number, ghost: boolean): Hint {
  const kind = rule.hints[step - 1];
  if (!kind) return null;
  const plate = nextPlate(angles, locked);
  if (plate === null) return null;
  if (kind === 'ghost') return ghost ? null : { kind };
  return { kind, plate };
}

/** Stars from hints through the star rule `lantern-shadow` (code default = the shared hint rule: 0 → 3, 1 → 2, 2+ → 1; God can change it, per difficulty too). */
export const starsForHints = (hints: number, difficulty?: Difficulty): 1 | 2 | 3 => lanternShadowStars.compute({ hints: Math.max(0, hints) }, { difficulty });

export function shadowResult(themeId: string, theme: LanternTheme, run: { puzzle: string; difficulty: Difficulty; hints: number; ms: number; check: Check }): ShadowResult {
  const won = run.check.status === 'solved';
  return {
    theme: themeId,
    puzzle: run.puzzle,
    won,
    difficulty: run.difficulty,
    hints: run.hints,
    stars: starsForHints(run.hints, run.difficulty),
    ms: Math.max(0, Math.round(run.ms)),
    reveal: won ? theme.reveal : null,
  };
}

/** Problems with a figure (empty = valid). */
export function figureErrors(id: string, f: Figure): string[] {
  const e: string[] = [];
  if (!['digit', 'picture', 'event'].includes(f.group)) e.push(`${id}: group`);
  if (!Array.isArray(f.rows) || f.rows.length < 3 || f.rows.length > 7) return [...e, `${id}: 3..7 rows`];
  const w = f.rows[0].length;
  if (w < 3 || w > 7) e.push(`${id}: 3..7 columns`);
  f.rows.forEach((r, i) => { if (r.length !== w || /[^#.]/.test(r)) e.push(`${id}: row ${i}`); });
  const dots = figureDots(f);
  if (dots.length < 8) e.push(`${id}: needs 8+ dots`);
  if (!dots.some((d) => radius(d) >= FAR * 2)) e.push(`${id}: too small to read`);
  return e;
}

export function themeErrors(id: string, theme: LanternTheme, figures: Record<string, Figure>): string[] {
  const e: string[] = [];
  if (!theme.copy) e.push(`${id}.copy missing`);
  if (!Array.isArray(theme.puzzles) || !theme.puzzles.length) e.push(`${id}.puzzles empty`);
  for (const p of theme.puzzles ?? []) if (!figures[p]) e.push(`${id}.puzzles: unknown ${p}`);
  for (const d of DIFFICULTIES) {
    const r = theme.rules?.[d];
    if (!r) { e.push(`${id}.rules.${d} missing`); continue; }
    if (!(Number.isInteger(r.plates) && r.plates >= 1 && r.plates <= 4)) e.push(`${id}.rules.${d}.plates 1..4`);
    if (!(r.snapDeg >= 3 && r.snapDeg < STEP_DEG * 2)) e.push(`${id}.rules.${d}.snapDeg 3..29`);
    if (!Array.isArray(r.hints) || r.hints.some((h) => !['blink', 'lock', 'ghost'].includes(h)) || new Set(r.hints).size !== r.hints.length) e.push(`${id}.rules.${d}.hints`);
    else if (r.hints.length < theme.maxHints) e.push(`${id}.rules.${d}.hints shorter than maxHints`);
    for (const p of theme.puzzles ?? []) {
      if (!figures[p] || !(r.plates >= 1)) continue;
      try { buildLantern(p, figures[p], r.plates, theme.seed); } catch { e.push(`${id}.rules.${d}: ${p} cannot be dealt on ${r.plates} plate(s)`); }
    }
  }
  if (!(Number.isInteger(theme.maxHints) && theme.maxHints >= 0 && theme.maxHints <= 3)) e.push(`${id}.maxHints 0..3`);
  if (!(Number.isInteger(theme.seed) && theme.seed > 0)) e.push(`${id}.seed`);
  if (!['tap', 'prelit'].includes(theme.lit)) e.push(`${id}.lit`);
  const r = theme.reveal;
  if (r !== null) {
    if (!r || !['text', 'number', 'image'].includes(r.kind)) e.push(`${id}.reveal.kind`);
    else if (r.kind === 'text' && !r.key) e.push(`${id}.reveal.key`);
    else if (r.kind === 'number' && !Number.isInteger(r.value)) e.push(`${id}.reveal.value`);
    else if (r.kind === 'image' && (!r.src || !r.altKey)) e.push(`${id}.reveal.src/altKey`);
  }
  return e;
}
