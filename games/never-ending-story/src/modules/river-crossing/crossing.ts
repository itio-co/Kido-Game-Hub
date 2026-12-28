/**
 * River Crossing (GDP-0003 seed_rev 7): theme-agnostic boat logic. No DOM, no event names, no case data.
 * Items start on the near bank; one boat carries up to `capacity` items per trip, and on later levels also up to
 * `weightCap`. Every crossing (there or back) is one trip. Cargo is unloaded on the bank the boat reaches. All items on the far bank = cleared. No fail state:
 * trips decide the stars (GDP-0003 rev 7 table). A level carries `mode: 'boat'`; the bridge stage (GDP §1 backlog, t150u) will be a
 * second mode with its own state, so nothing here assumes the boat is the only way across.
 */

import { defineMinigame } from '../minigame-core/define.ts';
import { effectiveSettings } from '../star-rules/api.ts';
import { RIVER_STAR_DEFAULTS, riverStars } from './ruleSets.ts';

/** Game id for the first-clear rule (minigame-core `recordClear`, gamification `first-clear:river-crossing`). Same as the module id. */
export const GAME_ID = 'river-crossing';
defineMinigame({ id: GAME_ID, kind: 'minigame', modes: ['practice'] });

/** Modes a level can use. Only 'boat' is built; 'bridge' is the later extra stage. */
export const MODES = ['boat'] as const;
export type Mode = (typeof MODES)[number];

export type Level = {
  mode: Mode;
  /** Item ids from the theme's item set, in bank order. */
  items: string[];
  /** Items per trip. Early levels use this cap alone (GDP §4, t155u). */
  capacity: number;
  /** Later levels add a weight cap on top of the item count (GDP-0003 rev 7, t155u). */
  weightCap?: number;
  /** Item id → positive weight. Required on every item when `weightCap` is set. */
  weights?: Record<string, number>;
};

export type Side = 'near' | 'far';
export type State = { near: string[]; far: string[]; boat: string[]; side: Side; trips: number };

/** Fixed thing a theme shows on a win. Never derived from the run. */
export type StoryReveal =
  | { kind: 'text'; key: string }
  | { kind: 'number'; value: number }
  | { kind: 'image'; src: string; altKey: string };

export type RiverTheme = {
  /** i18n prefix for theme lines: accept, near, far, win, and optional invite1/invite2 (event themes). */
  copy: string;
  /** Level ids in play order; the first one is the default. */
  levels: string[];
  /** Item id → icon (a short glyph). Names live in locales under `riverCrossing.item.<id>`. */
  items: Record<string, { icon: string }>;
  /** Show the hint button (GDP §4: a hint on the loading order). Hints are unlimited and do not change the star count. */
  hints: boolean;
  reveal: StoryReveal | null;
};



export type CrossingResult = {
  theme: string;
  level: string;
  won: boolean;
  trips: number;
  /** Fewest trips this level allows. */
  par: number;
  stars: 1 | 2 | 3;
  hints: number;
  ms: number;
  reveal: StoryReveal | null;
};

export function initState(level: Level): State {
  return { near: [...level.items], far: [], boat: [], side: 'near', trips: 0 };
}

const bankOf = (s: State, side: Side) => (side === 'near' ? s.near : s.far);
const withBank = (s: State, side: Side, bank: string[]): State => (side === 'near' ? { ...s, near: bank } : { ...s, far: bank });

/** Put an item from the bank the boat is at into the boat. Overloading is allowed; the boat just will not leave (GDP §2.2). */
export function load(s: State, item: string): State {
  const bank = bankOf(s, s.side);
  if (!bank.includes(item)) return s;
  return { ...withBank(s, s.side, bank.filter((i) => i !== item)), boat: [...s.boat, item] };
}

/** Take an item off the boat onto the bank it is at. */
export function unload(s: State, item: string): State {
  if (!s.boat.includes(item)) return s;
  return { ...withBank(s, s.side, [...bankOf(s, s.side), item]), boat: s.boat.filter((i) => i !== item) };
}

export type Overload = { count: boolean; weight: boolean };
export const itemWeight = (level: Pick<Level, 'weights'>, id: string): number => level.weights?.[id] ?? 0;
export const cargoWeight = (ids: readonly string[], level: Pick<Level, 'weights'>): number => ids.reduce((n, id) => n + itemWeight(level, id), 0);
export function overload(s: Pick<State, 'boat'>, level: Pick<Level, 'capacity' | 'weightCap' | 'weights'>): Overload {
  return { count: s.boat.length > level.capacity, weight: level.weightCap != null && cargoWeight(s.boat, level) > level.weightCap };
}

export type Cross = { ok: true; state: State } | { ok: false; reason: 'count' | 'weight' | 'both'; state: State };
/** One trip. An empty boat may cross (to go back for more). Cargo lands on the bank it reaches. Either cap blocks the trip. */
export function cross(s: State, level: Pick<Level, 'capacity' | 'weightCap' | 'weights'>): Cross {
  const o = overload(s, level);
  if (o.count || o.weight) return { ok: false, reason: o.count && o.weight ? 'both' : o.weight ? 'weight' : 'count', state: s };
  const side: Side = s.side === 'near' ? 'far' : 'near';
  const moved = { ...s, side, trips: s.trips + 1, boat: [] };
  return { ok: true, state: withBank(moved, side, [...bankOf(s, side), ...s.boat]) };
}

export const solved = (s: State, level: Pick<Level, 'items'>): boolean => s.boat.length === 0 && s.near.length === 0 && s.far.length === level.items.length;

const bits = (m: number): number => { let n = 0; for (; m; m &= m - 1) n++; return n; };
const fromMask = (m: number, ids: readonly string[]): string[] => ids.filter((_, i) => (m & (1 << i)) !== 0);
const maskOf = (want: readonly string[], ids: readonly string[]): number => {
  let m = 0;
  for (const id of want) { const i = ids.indexOf(id); if (i >= 0) m |= 1 << i; }
  return m;
};

type Pack = { ok: Uint8Array; dp: Int16Array };
/** Min cargo trips (bins) and which subsets fit, for a set of remaining items. */
function packTable(level: Pick<Level, 'capacity' | 'weightCap' | 'weights'>, ids: readonly string[]): Pack {
  const n = ids.length, N = 1 << n, cap = level.capacity, wcap = level.weightCap ?? Infinity;
  const w = ids.map((id) => itemWeight(level, id));
  const ok = new Uint8Array(N);
  for (let m = 1; m < N; m++) {
    let c = 0, wt = 0;
    for (let i = 0; i < n; i++) if (m & (1 << i)) { c++; wt += w[i]; }
    if (c <= cap && wt <= wcap) ok[m] = 1;
  }
  const dp = new Int16Array(N); dp.fill(100); dp[0] = 0;
  for (let m = 1; m < N; m++) {
    let best = 100;
    for (let sub = m; sub; sub = (sub - 1) & m) if (ok[sub] && dp[m ^ sub] + 1 < best) best = dp[m ^ sub] + 1;
    dp[m] = best;
  }
  return { ok, dp };
}

/** Fewest cargo loads needed to carry `ids` (default: the whole level). */
export function minLoads(level: Pick<Level, 'items' | 'capacity' | 'weightCap' | 'weights'>, ids: readonly string[] = level.items): number {
  if (!ids.length) return 0;
  return packTable(level, ids).dp[(1 << ids.length) - 1];
}

/** Fewest trips: each cargo load over, and an empty boat back between them. Uses both caps when a weight cap is set. */
export function minTrips(level: Pick<Level, 'items' | 'capacity' | 'weightCap' | 'weights'>): number {
  const loads = minLoads(level);
  return loads <= 0 ? 0 : 2 * loads - 1;
}
/** Count-only formula, for early levels and the GDD table: `2 × ceil(items / capacity) − 1`. */
export function countTrips(items: number, capacity: number): number {
  return items <= 0 ? 0 : 2 * Math.ceil(items / capacity) - 1;
}
/** GDP-0003 rev 7 code default (3 stars at ≤3 rounds, 2 at 4, 1 from 5). God can change it through the star rule `river-crossing` (ruleSets.ts). */
export const STAR_ROUNDS = RIVER_STAR_DEFAULTS;
/** The limits in force for a level (God's stored rule, else the default). A missing limit is `Infinity`. */
export function thresholds(_level?: Level, levelId?: string | null): { three: number; two: number } {
  const t = effectiveSettings('river-crossing', levelId).settings?.metrics.trips ?? RIVER_STAR_DEFAULTS;
  return { three: t.three ?? Infinity, two: t.two ?? Infinity };
}
/** Stars from trip count only, through the star rule. `hints` is kept on the signature so callers can still pass it; it does not cap stars. Never 0, never a fail. */
export function starsFor(trips: number, _level?: Level, _hints = 0, levelId?: string | null): 1 | 2 | 3 {
  return riverStars.compute({ trips }, { level: levelId });
}

/** Items to take off (last in first) until the boat is under both caps. */
export function unloadToFit(boat: readonly string[], level: Pick<Level, 'capacity' | 'weightCap' | 'weights'>): string[] {
  const keep = [...boat], extra: string[] = [];
  const over = () => keep.length > level.capacity || (level.weightCap != null && cargoWeight(keep, level) > level.weightCap);
  while (keep.length && over()) extra.unshift(keep.pop()!);
  return extra;
}

/**
 * A feasible boat-load that is a superset of `have` and is one bin in some optimal packing of `all`.
 * Null when `have` itself cannot sit in any optimal packing (caller should unload).
 */
export function nextPack(level: Pick<Level, 'capacity' | 'weightCap' | 'weights'>, all: readonly string[], have: readonly string[]): string[] | null {
  if (!all.length) return [];
  const { ok, dp } = packTable(level, all);
  const full = (1 << all.length) - 1, haveM = maskOf(have, all), target = dp[full];
  if (have.length && !ok[haveM]) return null;
  let best = 0, bestC = -1;
  const consider = (pack: number) => {
    if (pack === 0 || !ok[pack] || 1 + dp[full ^ pack] !== target) return;
    const c = bits(pack);
    if (c > bestC) { bestC = c; best = pack; }
  };
  consider(haveM);
  for (let rest = full ^ haveM, sub = rest; sub; sub = (sub - 1) & rest) consider(haveM | sub);
  return bestC < 0 ? null : fromMask(best, all);
}

export type Hint = { kind: 'load'; items: string[] } | { kind: 'unload'; items: string[] } | { kind: 'cross'; toward: Side } | null;
/** The next best move (GDP §4 loading-order hint). Respects both caps and reaches `minTrips`. Null when the level is cleared. */
export function hintFor(s: State, level: Level): Hint {
  if (solved(s, level)) return null;
  const o = overload(s, level);
  if (o.count || o.weight) return { kind: 'unload', items: unloadToFit(s.boat, level) };
  if (s.side === 'far') {
    if (s.boat.length) return { kind: 'unload', items: [...s.boat] };
    return { kind: 'cross', toward: 'near' };
  }
  const pack = nextPack(level, [...s.near, ...s.boat], s.boat);
  if (!pack) return s.boat.length ? { kind: 'unload', items: [s.boat[s.boat.length - 1]] } : null;
  const missing = pack.filter((id) => !s.boat.includes(id));
  if (missing.length) return { kind: 'load', items: missing };
  return { kind: 'cross', toward: 'far' };
}

export function crossingResult(themeId: string, theme: RiverTheme, run: { level: string; def: Level; state: State; hints: number; ms: number }): CrossingResult {
  const won = solved(run.state, run.def);
  return {
    theme: themeId,
    level: run.level,
    won,
    trips: run.state.trips,
    par: minTrips(run.def),
    stars: starsFor(run.state.trips, run.def, run.hints, run.level),
    hints: run.hints,
    ms: Math.max(0, Math.round(run.ms)),
    reveal: won ? theme.reveal : null,
  };
}

/** Problems with a level against a theme's items (empty = valid). */
export function levelErrors(id: string, l: Level, items: Record<string, unknown>): string[] {
  const e: string[] = [];
  if (!(MODES as readonly string[]).includes(l.mode)) e.push(`${id}: mode ${l.mode} not built`);
  if (!(Number.isInteger(l.capacity) && l.capacity >= 1 && l.capacity <= 4)) e.push(`${id}: capacity 1..4`);
  if (!Array.isArray(l.items) || l.items.length < 2 || l.items.length > 8) e.push(`${id}: 2..8 items`);
  else {
    if (new Set(l.items).size !== l.items.length) e.push(`${id}: duplicate items`);
    for (const i of l.items) if (!items[i]) e.push(`${id}: unknown item ${i}`);
    if (l.capacity >= l.items.length) e.push(`${id}: one trip would carry everything`);
  }
  if (l.weightCap != null) {
    if (!(Number.isInteger(l.weightCap) && l.weightCap >= 1)) e.push(`${id}: weightCap >= 1`);
    if (!l.weights) e.push(`${id}: weights required when weightCap is set`);
    else {
      for (const i of l.items ?? []) {
        const w = l.weights[i];
        if (!(Number.isInteger(w) && w >= 1)) e.push(`${id}: weight for ${i}`);
        else if (w > l.weightCap) e.push(`${id}: ${i} is heavier than the boat`);
      }
      const total = cargoWeight(l.items ?? [], l);
      if (total <= l.weightCap) e.push(`${id}: weight cap never binds`);
    }
  }
  return e;
}

export function themeErrors(id: string, theme: RiverTheme, levels: Record<string, Level>): string[] {
  const e: string[] = [];
  if (!theme.copy) e.push(`${id}.copy missing`);
  if (!Array.isArray(theme.levels) || !theme.levels.length) e.push(`${id}.levels empty`);
  for (const l of theme.levels ?? []) {
    if (!levels[l]) e.push(`${id}.levels: unknown ${l}`);
    else e.push(...levelErrors(`${id}.${l}`, levels[l], theme.items ?? {}));
  }
  for (const [k, v] of Object.entries(theme.items ?? {})) if (!v?.icon) e.push(`${id}.items.${k}.icon`);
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
