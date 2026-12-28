/**
 * Squirrel Go Nuts (GDP-0004): theme-agnostic route-planning logic. No DOM, no event names, no case data.
 * A level is a small grid (`rows`: `.` floor, `#` tree, `S` the nest where the squirrel starts, `n` nut, `b` bonus nut),
 * a step budget and `home` (the squirrel must be back at the nest at the end). The player plans a route cell by cell
 * (four directions, one cell = one step, at most `steps` steps), then presses Run: the squirrel walks the plan.
 * A nut is collected when the squirrel steps on it. The level is cleared when every `n` was collected (and, on a `home`
 * level, the plan ends at the nest). Bonus nuts never matter for clearing, they only cost steps. No fail, no timer:
 * a run that falls short just puts the squirrel back in the nest with the plan kept for editing (GDP §2 step 6).
 * Stars follow the shared minigame rule (hints only).
 */
import { defineMinigame } from '../minigame-core/define.ts';
import { nutsStars } from './ruleSets.ts';

/** Game id for the first-clear rule (minigame-core `recordClear`, gamification `first-clear:squirrel-go-nuts`). Same as the module id. */
export const GAME_ID = 'squirrel-go-nuts';
defineMinigame({ id: GAME_ID, kind: 'minigame', modes: ['practice'] });

export type Level = {
  /** Grid rows, all the same width: `.` floor · `#` tree · `S` nest (exactly one) · `n` nut · `b` bonus nut. */
  rows: string[];
  /** Step budget: the plan may never be longer. */
  steps: number;
  /** The squirrel must end the plan in the nest (GDP §5 hard levels). */
  home: boolean;
  /** A stored perfect route (cells after the nest): clears the level, takes every bonus nut and fits the budget. */
  solution: number[];
};

/** Cells the squirrel walks to, in order, not counting the nest it starts in. */
export type Plan = number[];

export type Parsed = { w: number; h: number; start: number; trees: Set<number>; nuts: number[]; bonus: number[] };

const cache = new WeakMap<Level, Parsed>();
export function parse(level: Level): Parsed {
  const hit = cache.get(level);
  if (hit) return hit;
  const h = level.rows.length, w = level.rows[0]?.length ?? 0;
  const p: Parsed = { w, h, start: -1, trees: new Set(), nuts: [], bonus: [] };
  level.rows.forEach((row, r) => [...row].forEach((ch, c) => {
    const i = r * w + c;
    if (ch === '#') p.trees.add(i);
    else if (ch === 'S') p.start = i;
    else if (ch === 'n') p.nuts.push(i);
    else if (ch === 'b') p.bonus.push(i);
  }));
  cache.set(level, p);
  return p;
}

export const cellCount = (level: Level): number => parse(level).w * parse(level).h;
export const colOf = (level: Level, cell: number): number => cell % parse(level).w;
export const rowOf = (level: Level, cell: number): number => Math.floor(cell / parse(level).w);
export type Kind = 'floor' | 'tree' | 'nest' | 'nut' | 'bonus';
export function kindOf(level: Level, cell: number): Kind {
  const p = parse(level);
  if (p.trees.has(cell)) return 'tree';
  if (cell === p.start) return 'nest';
  if (p.nuts.includes(cell)) return 'nut';
  if (p.bonus.includes(cell)) return 'bonus';
  return 'floor';
}

/** The four neighbours of a cell that are on the grid and not a tree. */
export function neighbours(level: Level, cell: number): number[] {
  const { w, h, trees } = parse(level);
  const r = Math.floor(cell / w), c = cell % w, out: number[] = [];
  if (r > 0) out.push(cell - w);
  if (c > 0) out.push(cell - 1);
  if (c < w - 1) out.push(cell + 1);
  if (r < h - 1) out.push(cell + w);
  return out.filter((n) => !trees.has(n));
}
export const adjacent = (level: Level, a: number, b: number): boolean => neighbours(level, a).includes(b);

/** Where the squirrel stands after the plan (the nest for an empty plan). */
export const tipOf = (level: Level, plan: Plan): number => (plan.length ? plan[plan.length - 1] : parse(level).start);

export type StepKind = 'extend' | 'full' | 'blocked' | 'none';
export type Step = { plan: Plan; kind: StepKind };

/** One step of the plan onto a neighbouring cell. Walking back over the route is allowed (it costs a step). */
export function stepInto(level: Level, plan: Plan, cell: number): Step {
  const tip = tipOf(level, plan);
  if (cell === tip) return { plan, kind: 'none' };
  if (parse(level).trees.has(cell)) return { plan, kind: adjacentRaw(level, tip, cell) ? 'blocked' : 'none' };
  if (!adjacent(level, tip, cell)) return { plan, kind: 'none' };
  if (plan.length >= level.steps) return { plan, kind: 'full' };
  return { plan: [...plan, cell], kind: 'extend' };
}
function adjacentRaw(level: Level, a: number, b: number): boolean {
  const { w } = parse(level);
  return Math.abs(Math.floor(a / w) - Math.floor(b / w)) + Math.abs((a % w) - (b % w)) === 1;
}

/** Cells on the way from `from` to `to` (excluding `from`): along the longer axis first, so a fast finger does not skip cells. */
export function lineCells(level: Level, from: number, to: number): number[] {
  const { w } = parse(level);
  let r = Math.floor(from / w), c = from % w;
  const tr = Math.floor(to / w), tc = to % w, out: number[] = [];
  while (r !== tr || c !== tc) {
    if (Math.abs(tr - r) >= Math.abs(tc - c) && r !== tr) r += Math.sign(tr - r);
    else c += Math.sign(tc - c);
    out.push(r * w + c);
  }
  return out;
}

/** Drag the plan's tip to a cell, one neighbouring step at a time. Stops at the first step that is not possible. */
export function dragTo(level: Level, plan: Plan, cell: number): { plan: Plan; steps: StepKind[] } {
  const steps: StepKind[] = [];
  let cur = plan;
  for (const c of lineCells(level, tipOf(level, plan), cell)) {
    const s = stepInto(level, cur, c);
    steps.push(s.kind);
    if (s.kind !== 'extend') break;
    cur = s.plan;
  }
  return { plan: cur, steps };
}

/** Remove the last step (the Undo button, and a tap on the tip). */
export const undo = (plan: Plan): Plan => (plan.length ? plan.slice(0, -1) : plan);

export type Tally = { nuts: number; bonus: number; atNest: boolean; steps: number };
/** What the squirrel has collected after the first `upTo` steps of the plan (all of it by default). */
export function tally(level: Level, plan: Plan, upTo: number = plan.length): Tally {
  const p = parse(level);
  const n = Math.max(0, Math.min(upTo, plan.length));
  const seen = new Set(plan.slice(0, n));
  return {
    nuts: p.nuts.filter((c) => seen.has(c)).length,
    bonus: p.bonus.filter((c) => seen.has(c)).length,
    atNest: (n ? plan[n - 1] : p.start) === p.start,
    steps: n,
  };
}

/** The plan clears the level: every nut collected, and back in the nest on a `home` level. */
export function cleared(level: Level, plan: Plan): boolean {
  const t = tally(level, plan);
  return t.nuts === parse(level).nuts.length && (!level.home || t.atNest);
}

export type Shortfall = 'steps' | 'home' | 'nuts';
/** Why a run fell short (the message under the board): out of steps, nuts all in but not home, or nuts still out there. */
export function shortfall(level: Level, plan: Plan): Shortfall | null {
  if (cleared(level, plan)) return null;
  const t = tally(level, plan);
  if (t.nuts === parse(level).nuts.length) return 'home';
  return plan.length >= level.steps ? 'steps' : 'nuts';
}

/**
 * Shortest route (BFS over cell × nuts-taken) from `from` after taking the nuts in `taken`; the goal is every nut (and bonus
 * nuts too with `bonus`), and the nest on a `home` level. Returns the cells after `from`, or null when it cannot be done.
 */
export function solve(level: Level, opts: { from?: number; taken?: Iterable<number>; bonus?: boolean } = {}): number[] | null {
  const p = parse(level);
  const goalNuts = opts.bonus ? [...p.nuts, ...p.bonus] : p.nuts;
  const bit = new Map<number, number>(goalNuts.map((c, i) => [c, 1 << i]));
  const full = (1 << goalNuts.length) - 1;
  let mask0 = 0;
  for (const c of opts.taken ?? []) mask0 |= bit.get(c) ?? 0;
  const from = opts.from ?? p.start;
  const key = (c: number, m: number) => m * p.w * p.h + c;
  const done = (c: number, m: number) => m === full && (!level.home || c === p.start);
  const prev = new Map<number, number>([[key(from, mask0), -1]]);
  const queue: [number, number][] = [[from, mask0]];
  for (let head = 0; head < queue.length; head++) {
    const [c, m] = queue[head];
    if (done(c, m)) {
      const out: number[] = [];
      for (let k = key(c, m); prev.get(k) !== -1; k = prev.get(k)!) out.unshift(k % (p.w * p.h));
      return out;
    }
    for (const n of neighbours(level, c)) {
      const m2 = m | (bit.get(n) ?? 0), k2 = key(n, m2);
      if (!prev.has(k2)) { prev.set(k2, key(c, m)); queue.push([n, m2]); }
    }
  }
  return null;
}

/** Steps of a hint: short on purpose (GDP §5 easy levels: "a short route hint"). */
export const HINT_STEPS = 4;
export type Hint = { cells: number[]; /** The route so far cannot finish within the budget: clear it and start from the nest. */ restart: boolean } | null;

/** The next few steps of a shortest finish from where the plan stands; from the nest when the plan can no longer fit the budget. */
export function hintFor(level: Level, plan: Plan): Hint {
  if (cleared(level, plan)) return null;
  const p = parse(level);
  const tip = tipOf(level, plan);
  const rest = solve(level, { from: tip, taken: plan });
  if (rest && plan.length + rest.length <= level.steps) return { cells: [tip, ...rest.slice(0, HINT_STEPS)], restart: false };
  const fresh = solve(level);
  return fresh ? { cells: [p.start, ...fresh.slice(0, HINT_STEPS)], restart: true } : null;
}

/** 3 stars with no hint, 2 with one, 1 with more (shared minigame rule). Nothing else changes the stars (GDP §5: no timer). */
export const starsFor = (hints: number): 1 | 2 | 3 => nutsStars.compute({ hints });

export type StoryReveal = { kind: 'text'; key: string } | { kind: 'number'; value: number } | { kind: 'image'; src: string; altKey: string };
export type NutsTheme = {
  /** Locale prefix for the theme's own lines: `accept`, `win`, optional `invite1` `invite2`. */
  copy: string;
  levels: string[];
  /** What each thing looks like: an emoji, or text the theme swaps for its own art later. */
  art: Record<'squirrel' | 'nut' | 'bonus' | 'tree' | 'nest', string>;
  hints: boolean;
  reveal: StoryReveal | null;
};

/** The result a stage hands to `onResult` (the lab only logs it; an event would consume it). */
export type NutsResult = {
  theme: string;
  level: string;
  won: boolean;
  stars: 1 | 2 | 3;
  hints: number;
  nuts: number;
  nutsTotal: number;
  bonus: number;
  bonusTotal: number;
  steps: number;
  stepsMax: number;
  home: boolean;
  /** Runs the player pressed Run for on this level (a run that fell short counts too). */
  runs: number;
  ms: number;
  reveal: StoryReveal | null;
};

export function nutsResult(themeId: string, theme: NutsTheme, run: { level: string; def: Level; plan: Plan; hints: number; runs: number; ms: number }): NutsResult {
  const p = parse(run.def), t = tally(run.def, run.plan);
  const won = cleared(run.def, run.plan);
  return {
    theme: themeId,
    level: run.level,
    won,
    stars: starsFor(run.hints),
    hints: run.hints,
    nuts: t.nuts,
    nutsTotal: p.nuts.length,
    bonus: t.bonus,
    bonusTotal: p.bonus.length,
    steps: run.plan.length,
    stepsMax: run.def.steps,
    home: run.def.home,
    runs: run.runs,
    ms: Math.max(0, Math.round(run.ms)),
    reveal: won ? theme.reveal : null,
  };
}

/** Problems with a level (empty = valid): grid, one nest, reachable nuts, a budget that fits, and a stored perfect route. */
export function levelErrors(id: string, l: Level): string[] {
  const e: string[] = [];
  if (!Array.isArray(l.rows) || l.rows.length < 4 || l.rows.length > 9) return [`${id}: 4..9 rows`];
  const w = l.rows[0].length;
  if (w < 4 || w > 9 || l.rows.some((r) => typeof r !== 'string' || r.length !== w)) return [`${id}: rows must be one width, 4..9`];
  if (l.rows.some((r) => /[^.#Snb]/.test(r))) return [`${id}: only . # S n b in rows`];
  const flat = l.rows.join('');
  if ((flat.match(/S/g) ?? []).length !== 1) e.push(`${id}: exactly one nest S`);
  if (!/n/.test(flat)) e.push(`${id}: needs a nut`);
  if (typeof l.home !== 'boolean') e.push(`${id}: home`);
  if (!Number.isInteger(l.steps) || l.steps < 1) e.push(`${id}: steps`);
  if (e.length) return e;
  const p = parse(l);
  const best = solve(l);
  if (!best) e.push(`${id}: not solvable`);
  else if (best.length > l.steps) e.push(`${id}: needs ${best.length} steps, budget ${l.steps}`);
  const all = solve(l, { bonus: true });
  if (!all) e.push(`${id}: bonus nuts unreachable`);
  else if (all.length > l.steps) e.push(`${id}: every bonus nut needs ${all.length} steps, budget ${l.steps}`);
  const sol = l.solution;
  if (!Array.isArray(sol) || !sol.length) e.push(`${id}: solution missing`);
  else {
    let cur = p.start;
    for (const c of sol) {
      if (!adjacent(l, cur, c)) { e.push(`${id}: solution jumps or hits a tree at ${c}`); break; }
      cur = c;
    }
    if (sol.length > l.steps) e.push(`${id}: solution longer than the budget`);
    if (!e.some((m) => m.includes('solution jumps'))) {
      if (!cleared(l, sol)) e.push(`${id}: solution does not clear the level`);
      if (tally(l, sol).bonus !== p.bonus.length) e.push(`${id}: solution misses a bonus nut`);
    }
  }
  return e;
}

export function themeErrors(id: string, theme: NutsTheme, levels: Record<string, Level>): string[] {
  const e: string[] = [];
  if (!theme.copy) e.push(`${id}.copy missing`);
  if (!Array.isArray(theme.levels) || !theme.levels.length) e.push(`${id}.levels empty`);
  for (const l of theme.levels ?? []) {
    if (!levels[l]) e.push(`${id}.levels: unknown ${l}`);
    else e.push(...levelErrors(`${id}.${l}`, levels[l]));
  }
  for (const k of ['squirrel', 'nut', 'bonus', 'tree', 'nest'] as const) if (!theme.art?.[k]) e.push(`${id}.art.${k} missing`);
  if (theme.art && theme.art.nut === theme.art.bonus) e.push(`${id}.art: nut and bonus nut must look different (colour is never the only cue)`);
  if (typeof theme.hints !== 'boolean') e.push(`${id}.hints`);
  const r = theme.reveal;
  if (r !== null) {
    if (!r || !['text', 'number', 'image'].includes(r.kind)) e.push(`${id}.reveal.kind`);
    else if (r.kind === 'text' && !r.key) e.push(`${id}.reveal.key`);
    else if (r.kind === 'number' && !Number.isInteger(r.value)) e.push(`${id}.reveal.value`);
    else if (r.kind === 'image' && (!r.src || !r.altKey)) e.push(`${id}.reveal.src/altKey`);
  }
  return e;
}
