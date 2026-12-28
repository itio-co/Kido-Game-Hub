/**
 * Color Paths (GDP-0011): theme-agnostic path-drawing logic. No DOM, no event names, no case data.
 * A level is a w×h grid and 1–6 colour pairs. The player drags a path from one end of a pair to the other through
 * neighbouring cells. Paths never cross or overlap: pushing into another path cuts that path back (so the board is
 * always valid). Every pair joined = cleared. No fail, no timer. Stars come from hints (shared minigame rule) and,
 * on levels with `fill`, covering every cell is the bonus for the 3rd star (GDP §3 step 5, open question 2 default).
 */
import { defineMinigame } from '../minigame-core/define.ts';
import { colorPathsStars } from './ruleSets.ts';
import { countSolutions } from './solver.ts';

/** Game id for the first-clear rule (minigame-core `recordClear`, gamification `first-clear:color-paths`). Same as the module id. */
export const GAME_ID = 'color-paths';
defineMinigame({ id: GAME_ID, kind: 'minigame', modes: ['practice'] });

/** Fixed colour slots; the theme maps each to a token and a shape so colour is never the only cue. */
export const COLOR_IDS = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6'] as const;
export const SHAPES = ['circle', 'square', 'triangle', 'diamond', 'star', 'cross'] as const;
export type Shape = (typeof SHAPES)[number];

export type Pair = { id: string; a: number; b: number };
export type Level = {
  w: number;
  h: number;
  /** Cell index = row * w + col. */
  pairs: Pair[];
  /** Covering every cell is the bonus for the 3rd star. Every level has a full-cover solution either way. */
  fill: boolean;
  /** A stored full solution (colour id → cells from `a` to `b`). Used for hints and checked by the tests. */
  solution: Record<string, number[]>;
};

/** Colour id → its cells in drag order, starting at one end of its pair. */
export type Paths = Record<string, number[]>;

/** Fixed thing a theme shows on a win. Never derived from the run. */
export type StoryReveal =
  | { kind: 'text'; key: string }
  | { kind: 'number'; value: number }
  | { kind: 'image'; src: string; altKey: string };

export type PathsTheme = {
  /** i18n prefix for theme lines: accept, win, and optional invite1/invite2 (event themes). */
  copy: string;
  /** Level ids in play order; the first one is the default. */
  levels: string[];
  /** Colour id → shape (names live in locales under `colorPaths.shape.<shape>`). */
  colors: Record<string, { shape: Shape }>;
  /** Show the hint button (GDP §4: hints and stars follow the shared minigame spec). */
  hints: boolean;
  reveal: StoryReveal | null;
};

export type PathsResult = {
  theme: string;
  level: string;
  won: boolean;
  stars: 1 | 2 | 3;
  hints: number;
  /** Every cell covered by a path (the bonus). */
  filled: boolean;
  /** Pairs joined / total. */
  joined: number;
  total: number;
  moves: number;
  ms: number;
  reveal: StoryReveal | null;
};

export const emptyPaths = (): Paths => ({});
export const rowOf = (level: Pick<Level, 'w'>, cell: number): number => Math.floor(cell / level.w);
export const colOf = (level: Pick<Level, 'w'>, cell: number): number => cell % level.w;
export const cellCount = (level: Pick<Level, 'w' | 'h'>): number => level.w * level.h;

/** Orthogonal neighbours inside the grid. */
export function neighbours(level: Pick<Level, 'w' | 'h'>, cell: number): number[] {
  const r = Math.floor(cell / level.w), c = cell % level.w, out: number[] = [];
  if (r > 0) out.push(cell - level.w);
  if (c > 0) out.push(cell - 1);
  if (c < level.w - 1) out.push(cell + 1);
  if (r < level.h - 1) out.push(cell + level.w);
  return out;
}
export const adjacent = (level: Pick<Level, 'w' | 'h'>, a: number, b: number): boolean => neighbours(level, a).includes(b);

/** Pair whose end is this cell, and which end. */
export function endAt(level: Pick<Level, 'pairs'>, cell: number): { id: string; end: 'a' | 'b' } | null {
  for (const p of level.pairs) {
    if (p.a === cell) return { id: p.id, end: 'a' };
    if (p.b === cell) return { id: p.id, end: 'b' };
  }
  return null;
}
const pairOf = (level: Pick<Level, 'pairs'>, id: string): Pair => {
  const p = level.pairs.find((x) => x.id === id);
  if (!p) throw new Error(`unknown colour ${id}`);
  return p;
};

/** Colour whose path covers this cell (ends included once drawn), or null. */
export function ownerOf(paths: Paths, cell: number): string | null {
  for (const id of Object.keys(paths)) if (paths[id].includes(cell)) return id;
  return null;
}

/** A path is joined when it runs from one end of its pair to the other. */
export function joinedColor(level: Pick<Level, 'pairs'>, paths: Paths, id: string): boolean {
  const p = pairOf(level, id), path = paths[id];
  if (!path || path.length < 2) return false;
  const first = path[0], last = path[path.length - 1];
  return (first === p.a && last === p.b) || (first === p.b && last === p.a);
}
export const joinedCount = (level: Pick<Level, 'pairs'>, paths: Paths): number => level.pairs.filter((p) => joinedColor(level, paths, p.id)).length;
export const solved = (level: Pick<Level, 'pairs'>, paths: Paths): boolean => level.pairs.every((p) => joinedColor(level, paths, p.id));
export const coveredCells = (paths: Paths): number => Object.values(paths).reduce((n, p) => n + p.length, 0);
/** Every cell is under some path. Paths never overlap, so this is a count. */
export const filled = (level: Pick<Level, 'w' | 'h'>, paths: Paths): boolean => coveredCells(paths) === cellCount(level);

export type Touch = { paths: Paths; active: string | null };

/**
 * Finger down on a cell. On a pair end it starts that colour afresh (an old path of the colour is cleared: a tap on an end
 * is the per-colour clear). On a cell of a drawn path it picks the path up there: the path is cut back to that cell and the
 * drag goes on from it. Elsewhere nothing happens.
 */
export function press(level: Level, paths: Paths, cell: number): Touch {
  const e = endAt(level, cell);
  if (e) return { paths: { ...paths, [e.id]: [cell] }, active: e.id };
  const id = ownerOf(paths, cell);
  if (id) {
    const path = paths[id];
    return { paths: { ...paths, [id]: path.slice(0, path.indexOf(cell) + 1) }, active: id };
  }
  return { paths, active: null };
}

export type StepKind = 'extend' | 'back' | 'cut' | 'join' | 'blocked' | 'none';
export type Step = { paths: Paths; kind: StepKind; /** Colour whose path was cut back. */ cut?: string };

/** The active colour's path is complete: it reached the other end of its pair. */
const reachedEnd = (level: Level, path: number[]): boolean => {
  const p = path.length ? endAt(level, path[0]) : null;
  if (!p || path.length < 2) return false;
  const last = path[path.length - 1], q = pairOf(level, p.id);
  return last === (path[0] === q.a ? q.b : q.a);
};

/** One step of the drag into a neighbouring cell. */
export function stepInto(level: Level, paths: Paths, active: string, cell: number): Step {
  const path = paths[active] ?? [];
  const tip = path[path.length - 1];
  if (tip === undefined || cell === tip || !adjacent(level, tip, cell)) return { paths, kind: 'none' };
  if (path.length >= 2 && path[path.length - 2] === cell) return { paths: { ...paths, [active]: path.slice(0, -1) }, kind: 'back' };
  if (reachedEnd(level, path)) return { paths, kind: 'blocked' };
  const own = path.indexOf(cell);
  if (own >= 0) return { paths: { ...paths, [active]: path.slice(0, own + 1) }, kind: 'back' };
  const e = endAt(level, cell);
  if (e && e.id !== active) return { paths, kind: 'blocked' };
  let next = paths;
  let cut: string | undefined;
  const other = ownerOf(paths, cell);
  if (other && other !== active) {
    // pushing into another path cuts it back to the cell before; a joined path loses its join
    const o = paths[other];
    next = { ...paths, [other]: o.slice(0, o.indexOf(cell)) };
    cut = other;
  }
  const grown = [...path, cell];
  const out = { ...next, [active]: grown };
  return { paths: out, kind: e ? 'join' : cut ? 'cut' : 'extend', cut };
}

/** Cells on the way from `from` to `to` (excluding `from`): along the longer axis first, so a fast finger does not skip cells. */
export function lineCells(level: Pick<Level, 'w'>, from: number, to: number): number[] {
  let r = Math.floor(from / level.w), c = from % level.w;
  const tr = Math.floor(to / level.w), tc = to % level.w, out: number[] = [];
  while (r !== tr || c !== tc) {
    if (Math.abs(tr - r) >= Math.abs(tc - c) && r !== tr) r += Math.sign(tr - r);
    else c += Math.sign(tc - c);
    out.push(r * level.w + c);
  }
  return out;
}

/** Drag the active colour to a cell, one neighbouring step at a time. Stops at the first blocked step. */
export function dragTo(level: Level, paths: Paths, active: string, cell: number): { paths: Paths; steps: StepKind[]; cut: string[] } {
  const tip = paths[active]?.[paths[active].length - 1];
  const steps: StepKind[] = [], cut: string[] = [];
  if (tip === undefined) return { paths, steps, cut };
  let cur = paths;
  for (const c of lineCells(level, tip, cell)) {
    const s = stepInto(level, cur, active, c);
    steps.push(s.kind);
    if (s.kind === 'blocked' || s.kind === 'none') break;
    if (s.cut) cut.push(s.cut);
    cur = s.paths;
  }
  return { paths: cur, steps, cut };
}

export type Hint = { color: string; cells: number[]; /** Colours whose current path sits on the hinted route (clear them first). */ clear: string[] } | null;

/** Solver for the tests, the hints and level checks. Joins every pair; `fill` also covers every cell. */
export function solve(level: Level, opts: { fill?: boolean; fixed?: Paths; budget?: number } = {}): Paths | null {
  const { w, h } = level, n = w * h;
  const owner = new Int8Array(n).fill(-1); // colour index owning the cell, -1 free
  const ids = level.pairs.map((p) => p.id);
  const head: number[] = [], goal: number[] = [], paths: number[][] = [];
  const done: boolean[] = [];
  level.pairs.forEach((p, i) => { owner[p.a] = i; owner[p.b] = i; head.push(p.a); goal.push(p.b); paths.push([p.a]); done.push(false); });
  for (const [id, cells] of Object.entries(opts.fixed ?? {})) {
    const i = ids.indexOf(id);
    if (i < 0 || !joinedColor(level, { [id]: cells }, id)) continue;
    for (const c of cells) owner[c] = i;
    paths[i] = cells[0] === level.pairs[i].a ? [...cells] : [...cells].reverse();
    head[i] = level.pairs[i].b; done[i] = true;
  }
  const nbrs: number[][] = Array.from({ length: n }, (_, c) => neighbours(level, c));
  const fillAll = opts.fill === true;
  // a cell colour i can still step on: free, or its own goal
  const open = (c: number, i: number): boolean => owner[c] === -1 || (c === goal[i] && !done[i]);
  const reach = (i: number): boolean => {
    // can head[i] still reach goal[i] through free cells
    const seen = new Uint8Array(n), stack = [head[i]];
    seen[head[i]] = 1;
    while (stack.length) {
      const c = stack.pop()!;
      for (const m of nbrs[c]) {
        if (m === goal[i]) return true;
        if (!seen[m] && owner[m] === -1) { seen[m] = 1; stack.push(m); }
      }
    }
    return false;
  };
  let budget = opts.budget ?? 4_000_000;
  const step = (): boolean => {
    if (budget-- <= 0) return false;
    // pick the unfinished colour with the fewest moves; fail fast on a stuck one
    let best = -1, moves: number[] = [];
    for (let i = 0; i < ids.length; i++) {
      if (done[i]) continue;
      const m = nbrs[head[i]].filter((c) => open(c, i));
      if (!m.length) return false;
      if (best < 0 || m.length < moves.length) { best = i; moves = m; }
    }
    if (best < 0) return !fillAll || paths.reduce((a, p) => a + p.length, 0) === n;
    if (fillAll) {
      // every free cell needs two usable neighbours (free, or a head/goal that could take it)
      for (let c = 0; c < n; c++) {
        if (owner[c] !== -1) continue;
        let k = 0;
        for (const m of nbrs[c]) if (owner[m] === -1) k++; else for (let i = 0; i < ids.length; i++) if (!done[i] && (m === head[i] || m === goal[i])) { k++; break; }
        if (k < 2) return false;
      }
    }
    const i = best;
    moves.sort((a, b) => dist(a, goal[i]) - dist(b, goal[i]));
    for (const c of moves) {
      const prev = head[i];
      const atGoal = c === goal[i];
      if (!atGoal) owner[c] = i;
      paths[i].push(c); head[i] = c;
      if (atGoal) done[i] = true;
      let ok = true;
      for (let j = 0; j < ids.length && ok; j++) if (!done[j] && !reach(j)) ok = false;
      if (ok && step()) return true;
      if (atGoal) done[i] = false; else owner[c] = -1;
      paths[i].pop(); head[i] = prev;
    }
    return false;
  };
  const dist = (a: number, b: number): number => Math.abs(Math.floor(a / w) - Math.floor(b / w)) + Math.abs((a % w) - (b % w));
  if (!step()) return null;
  const out: Paths = {};
  ids.forEach((id, i) => { out[id] = paths[i]; });
  return out;
}

/** Search budget of one hint (keeps the tap instant on the biggest boards; past it the stored solution is used). */
const HINT_BUDGET = 200_000;

/**
 * A hint ghosts the route of one colour that is not joined yet. It re-solves around the colours the player already joined,
 * so the route fits what is on the board; when no such solution exists it falls back to the level's stored solution and
 * reports which colours' paths are in the way.
 */
export function hintFor(level: Level, paths: Paths): Hint {
  const open = level.pairs.filter((p) => !joinedColor(level, paths, p.id));
  if (!open.length) return null;
  const fixed: Paths = {};
  for (const p of level.pairs) if (joinedColor(level, paths, p.id)) fixed[p.id] = paths[p.id];
  // a full-cover route first (the fast level solver, so the 9×9 levels answer at once), then any route, both on a budget
  const found = countSolutions(level, { limit: 1, budget: HINT_BUDGET, fixed }).first ?? solve(level, { fixed, budget: HINT_BUDGET });
  const source = found ?? level.solution;
  // fewest joined-in-the-way first: prefer a colour whose route is clear of every other drawn path
  let pick: Hint = null;
  for (const p of open) {
    const cells = source[p.id];
    const clear = Object.keys(paths).filter((id) => id !== p.id && paths[id].some((c) => cells.includes(c)));
    if (!pick || clear.length < pick.clear.length) pick = { color: p.id, cells, clear };
    if (!clear.length) break;
  }
  return pick;
}

/** Star rule `color-paths` (ruleSets.ts, God-tunable): default 3 stars with no hint, 2 with one, 1 with more; a `fill` level also needs every cell covered for the 3rd star. */
export function starsFor(level: Pick<Level, 'fill' | 'w' | 'h'>, paths: Paths, hints: number): 1 | 2 | 3 {
  return colorPathsStars.compute({ hints, fullCover: !level.fill || filled(level, paths) });
}

export function pathsResult(themeId: string, theme: PathsTheme, run: { level: string; def: Level; paths: Paths; hints: number; moves: number; ms: number }): PathsResult {
  const won = solved(run.def, run.paths);
  return {
    theme: themeId,
    level: run.level,
    won,
    stars: starsFor(run.def, run.paths, run.hints),
    hints: run.hints,
    filled: filled(run.def, run.paths),
    joined: joinedCount(run.def, run.paths),
    total: run.def.pairs.length,
    moves: run.moves,
    ms: Math.max(0, Math.round(run.ms)),
    reveal: won ? theme.reveal : null,
  };
}

/** Problems with a level (empty = valid): shape, endpoints, and that the stored solution is a real full solution. */
export function levelErrors(id: string, l: Level): string[] {
  const e: string[] = [];
  if (!(Number.isInteger(l.w) && Number.isInteger(l.h) && l.w >= 4 && l.h >= 4 && l.w <= 9 && l.h <= 9)) { e.push(`${id}: grid 4..9`); return e; }
  const n = l.w * l.h;
  if (!Array.isArray(l.pairs) || l.pairs.length < 2 || l.pairs.length > COLOR_IDS.length) { e.push(`${id}: 2..6 pairs`); return e; }
  const seen = new Set<number>();
  for (const p of l.pairs) {
    if (!(COLOR_IDS as readonly string[]).includes(p.id)) e.push(`${id}: colour ${p.id}`);
    for (const c of [p.a, p.b]) {
      if (!(Number.isInteger(c) && c >= 0 && c < n)) e.push(`${id}.${p.id}: cell ${c} off the grid`);
      else if (seen.has(c)) e.push(`${id}.${p.id}: cell ${c} used twice`);
      seen.add(c);
    }
    if (p.a === p.b) e.push(`${id}.${p.id}: ends are one cell`);
  }
  if (new Set(l.pairs.map((p) => p.id)).size !== l.pairs.length) e.push(`${id}: duplicate colour`);
  if (typeof l.fill !== 'boolean') e.push(`${id}: fill`);
  const sol = l.solution ?? {};
  const used = new Set<number>();
  for (const p of l.pairs) {
    const cells = sol[p.id];
    if (!Array.isArray(cells) || !joinedColor(l, { [p.id]: cells }, p.id)) { e.push(`${id}.${p.id}: solution does not join the pair`); continue; }
    for (let k = 0; k < cells.length; k++) {
      if (k > 0 && !adjacent(l, cells[k - 1], cells[k])) e.push(`${id}.${p.id}: solution jumps`);
      if (used.has(cells[k])) e.push(`${id}.${p.id}: solution overlaps`);
      used.add(cells[k]);
    }
  }
  if (!e.length && used.size !== n) e.push(`${id}: stored solution covers ${used.size}/${n}`);
  return e;
}

export function themeErrors(id: string, theme: PathsTheme, levels: Record<string, Level>): string[] {
  const e: string[] = [];
  if (!theme.copy) e.push(`${id}.copy missing`);
  if (!Array.isArray(theme.levels) || !theme.levels.length) e.push(`${id}.levels empty`);
  let most = 0;
  for (const l of theme.levels ?? []) {
    if (!levels[l]) e.push(`${id}.levels: unknown ${l}`);
    else { e.push(...levelErrors(`${id}.${l}`, levels[l])); most = Math.max(most, levels[l].pairs.length); }
  }
  for (const l of theme.levels ?? []) for (const p of levels[l]?.pairs ?? []) if (!theme.colors?.[p.id]) e.push(`${id}.colors.${p.id} missing`);
  const shapes = Object.values(theme.colors ?? {}).map((c) => c.shape);
  for (const s of shapes) if (!(SHAPES as readonly string[]).includes(s)) e.push(`${id}.colors: shape ${s}`);
  if (new Set(shapes).size !== shapes.length) e.push(`${id}.colors: shapes must differ (colour is never the only cue)`);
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
