/**
 * River Crossing (GDP-0003 seed_rev 6): theme-agnostic boat logic. No DOM, no event names, no case data.
 * Items start on the near bank; one boat carries up to `capacity` items per trip; every crossing (there or back)
 * is one trip. Cargo is unloaded on the bank the boat reaches. All items on the far bank = cleared. No fail state:
 * trips only decide the stars. A level carries `mode: 'boat'`; the bridge stage (GDP §1 backlog, t150u) will be a
 * second mode with its own state, so nothing here assumes the boat is the only way across.
 */

/** Game id for the first-clear rule (minigame-core `recordClear`, gamification `first-clear:river-crossing`). Same as the module id. */
export const GAME_ID = 'river-crossing';

/** Modes a level can use. Only 'boat' is built; 'bridge' is the later extra stage. */
export const MODES = ['boat'] as const;
export type Mode = (typeof MODES)[number];

export type Level = {
  mode: Mode;
  /** Item ids from the theme's item set, in bank order. */
  items: string[];
  /** Items per trip. Capacity counts items, not weight (GDP §6.6 default). */
  capacity: number;
  /** Optional star thresholds in trips; default: 3 stars at the fewest trips, 2 stars up to one wasted round trip more. */
  stars?: { three: number; two: number };
};

export type Side = 'near' | 'far';
export type State = { near: string[]; far: string[]; boat: string[]; side: Side; trips: number };

/** Fixed thing a theme shows on a win. Never derived from the run. */
export type StoryReveal =
  | { kind: 'text'; key: string }
  | { kind: 'number'; value: number }
  | { kind: 'image'; src: string; altKey: string };

export type RiverTheme = {
  /** i18n prefix for theme lines: invite1, invite2, accept, near, far, win. */
  copy: string;
  /** Level ids in play order; the first one is the default. */
  levels: string[];
  /** Item id → icon (a short glyph). Names live in locales under `riverCrossing.item.<id>`. */
  items: Record<string, { icon: string }>;
  /** Show the hint button (GDP §4: a hint on the loading order). Hints never cost stars. */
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

export type Cross = { ok: true; state: State } | { ok: false; reason: 'overload'; state: State };
/** One trip. An empty boat may cross (to go back for more). Cargo lands on the bank it reaches. */
export function cross(s: State, level: Pick<Level, 'capacity'>): Cross {
  if (s.boat.length > level.capacity) return { ok: false, reason: 'overload', state: s };
  const side: Side = s.side === 'near' ? 'far' : 'near';
  const moved = { ...s, side, trips: s.trips + 1, boat: [] };
  return { ok: true, state: withBank(moved, side, [...bankOf(s, side), ...s.boat]) };
}

export const solved = (s: State, level: Pick<Level, 'items'>): boolean => s.boat.length === 0 && s.near.length === 0 && s.far.length === level.items.length;

/** Fewest trips: full loads over, empty boat back between them. */
export function minTrips(items: number, capacity: number): number {
  return items <= 0 ? 0 : 2 * Math.ceil(items / capacity) - 1;
}
export function thresholds(level: Level): { three: number; two: number } {
  const par = minTrips(level.items.length, level.capacity);
  return level.stars ?? { three: par, two: par + 2 };
}
/** GDP §3: rounds give stars, never a fail; at least 1 star once everything is across. */
export function starsFor(trips: number, level: Level): 1 | 2 | 3 {
  const t = thresholds(level);
  return trips <= t.three ? 3 : trips <= t.two ? 2 : 1;
}

export type Hint = { kind: 'load'; items: string[] } | { kind: 'unload'; items: string[] } | { kind: 'cross'; toward: Side } | null;
/** The next best move (GDP §4 loading-order hint). Null when the level is cleared. */
export function hintFor(s: State, level: Level): Hint {
  if (solved(s, level)) return null;
  if (s.boat.length > level.capacity) return { kind: 'unload', items: s.boat.slice(level.capacity) };
  if (s.side === 'far') {
    if (s.boat.length) return { kind: 'unload', items: [...s.boat] };
    return { kind: 'cross', toward: 'near' };
  }
  const want = Math.min(level.capacity, s.near.length + s.boat.length);
  if (s.boat.length < want) return { kind: 'load', items: s.near.slice(0, want - s.boat.length) };
  return { kind: 'cross', toward: 'far' };
}

export function crossingResult(themeId: string, theme: RiverTheme, run: { level: string; def: Level; state: State; hints: number; ms: number }): CrossingResult {
  const won = solved(run.state, run.def);
  return {
    theme: themeId,
    level: run.level,
    won,
    trips: run.state.trips,
    par: minTrips(run.def.items.length, run.def.capacity),
    stars: starsFor(run.state.trips, run.def),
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
  if (l.stars) {
    const par = minTrips(l.items?.length ?? 0, l.capacity);
    if (!(l.stars.three >= par && l.stars.two >= l.stars.three)) e.push(`${id}: stars must be par <= three <= two`);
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
