/**
 * Logical solver (module sudoku): tries human techniques from easy to hard over the variant's units, never guesses.
 * The hardest technique a board needs is its difficulty (GDP section 8), and the same steps explain a hint (section 9).
 * Works on any variant: rows/columns/boxes are only units here; X-wing needs units of kind row and col.
 */
import { peersOf, unitsOfCell, type Grid, type Variant } from './engine.ts';
import { bitsOf, candidateMask, popcount } from './solver.ts';

export const TECHNIQUES = ['nakedSingle', 'hiddenSingle', 'lockedCandidates', 'nakedPair', 'hiddenPair', 'nakedTriple', 'hiddenTriple', 'xWing', 'swordfish', 'xyWing'] as const;
export type Technique = (typeof TECHNIQUES)[number];
export type Tier = 'easy' | 'normal' | 'hard';
/** GDP table: singles = easy, pointing / pairs = normal, triples / X-wing = hard; owner answer 5 (2026-12-17): hard may also need Swordfish / XY-wing. */
export const TIER_OF: Record<Technique, Tier> = {
  nakedSingle: 'easy', hiddenSingle: 'easy',
  lockedCandidates: 'normal', nakedPair: 'normal', hiddenPair: 'normal',
  nakedTriple: 'hard', hiddenTriple: 'hard', xWing: 'hard', swordfish: 'hard', xyWing: 'hard',
};
const TIER_RANK: Record<Tier, number> = { easy: 0, normal: 1, hard: 2 };

export type Step = {
  technique: Technique;
  place?: { cell: number; value: number };
  eliminate: { cell: number; value: number }[];
  /** Unit the step reasons about (index into variant.units), when it has one. */
  unit?: number;
  /** Cells to highlight: the unit or the pattern. */
  cells: number[];
  values: number[];
};

type State = { g: Grid; c: number[] };

function init(v: Variant, g: readonly number[]): State {
  const grid = g.slice();
  return { g: grid, c: grid.map((x, i) => (x ? 0 : candidateMask(v, grid, i))) };
}
function place(v: Variant, s: State, cell: number, d: number): void {
  s.g[cell] = d; s.c[cell] = 0;
  for (const p of peersOf(v)[cell]) s.c[p] &= ~(1 << d);
}
function apply(v: Variant, s: State, st: Step): void {
  if (st.place) place(v, s, st.place.cell, st.place.value);
  for (const e of st.eliminate) s.c[e.cell] &= ~(1 << e.value);
}

function combos<T>(list: readonly T[], k: number, start = 0, acc: T[] = [], out: T[][] = []): T[][] {
  if (acc.length === k) { out.push(acc.slice()); return out; }
  for (let i = start; i < list.length; i++) { acc.push(list[i]); combos(list, k, i + 1, acc, out); acc.pop(); }
  return out;
}

const pairCache = new WeakMap<Variant, { a: number; b: number; both: number[]; onlyB: number[] }[]>();
/** Ordered unit pairs that share 2+ cells (box/row, row/box, ...): the base of locked candidates. */
function lockedPairs(v: Variant) {
  let out = pairCache.get(v);
  if (!out) {
    out = [];
    v.units.forEach((ua, a) => v.units.forEach((ub, b) => {
      if (a === b) return;
      const inA = new Set(ua.cells);
      const both = ub.cells.filter((c) => inA.has(c));
      if (both.length >= 2 && both.length < ua.cells.length) out!.push({ a, b, both, onlyB: ub.cells.filter((c) => !inA.has(c)) });
    }));
    pairCache.set(v, out);
  }
  return out;
}

function nakedSingle(v: Variant, s: State): Step | null {
  for (let i = 0; i < s.g.length; i++) {
    if (!s.g[i] && popcount(s.c[i]) === 1) {
      const d = bitsOf(s.c[i])[0];
      return { technique: 'nakedSingle', place: { cell: i, value: d }, eliminate: [], cells: [i, ...peersOf(v)[i]], values: [d] };
    }
  }
  return null;
}
function hiddenSingle(v: Variant, s: State): Step | null {
  for (let u = 0; u < v.units.length; u++) {
    const cells = v.units[u].cells;
    for (let d = 1; d <= v.size; d++) {
      if (cells.some((c) => s.g[c] === d)) continue;
      const at = cells.filter((c) => s.c[c] & (1 << d));
      if (at.length === 1) return { technique: 'hiddenSingle', place: { cell: at[0], value: d }, eliminate: [], unit: u, cells: [...cells], values: [d] };
    }
  }
  return null;
}
function lockedCandidates(v: Variant, s: State): Step | null {
  for (const p of lockedPairs(v)) {
    const ua = v.units[p.a].cells;
    for (let d = 1; d <= v.size; d++) {
      const bit = 1 << d;
      const at = ua.filter((c) => s.c[c] & bit);
      if (at.length < 2) continue;
      if (!at.every((c) => p.both.includes(c))) continue;
      const elim = p.onlyB.filter((c) => s.c[c] & bit).map((cell) => ({ cell, value: d }));
      if (elim.length) return { technique: 'lockedCandidates', eliminate: elim, unit: p.a, cells: at, values: [d] };
    }
  }
  return null;
}
function nakedSubset(v: Variant, s: State, k: number, technique: Technique): Step | null {
  for (let u = 0; u < v.units.length; u++) {
    const cells = v.units[u].cells;
    const open = cells.filter((c) => !s.g[c] && popcount(s.c[c]) >= 2 && popcount(s.c[c]) <= k);
    for (const set of combos(open, k)) {
      const mask = set.reduce((m, c) => m | s.c[c], 0);
      if (popcount(mask) !== k) continue;
      const elim: Step['eliminate'] = [];
      for (const c of cells) if (!s.g[c] && !set.includes(c)) for (const d of bitsOf(s.c[c] & mask)) elim.push({ cell: c, value: d });
      if (elim.length) return { technique, eliminate: elim, unit: u, cells: set, values: bitsOf(mask) };
    }
  }
  return null;
}
function hiddenSubset(v: Variant, s: State, k: number, technique: Technique): Step | null {
  for (let u = 0; u < v.units.length; u++) {
    const cells = v.units[u].cells;
    const digits: number[] = [];
    for (let d = 1; d <= v.size; d++) if (!cells.some((c) => s.g[c] === d)) digits.push(d);
    for (const set of combos(digits, k)) {
      const mask = set.reduce((m, d) => m | (1 << d), 0);
      const at = cells.filter((c) => s.c[c] & mask);
      if (at.length !== k) continue;
      if (!set.every((d) => at.some((c) => s.c[c] & (1 << d)))) continue;
      const elim: Step['eliminate'] = [];
      for (const c of at) for (const d of bitsOf(s.c[c] & ~mask)) elim.push({ cell: c, value: d });
      if (elim.length) return { technique, eliminate: elim, unit: u, cells: at, values: set };
    }
  }
  return null;
}
function xWing(v: Variant, s: State): Step | null {
  const byCell = unitsOfCell(v);
  for (const [base, cover] of [['row', 'col'], ['col', 'row']] as const) {
    const baseUnits = v.units.map((u, i) => ({ u, i })).filter((x) => x.u.kind === base);
    const coverOf = (c: number) => byCell[c].find((i) => v.units[i].kind === cover)!;
    for (let d = 1; d <= v.size; d++) {
      const bit = 1 << d;
      const twos = baseUnits.map((x) => ({ i: x.i, at: x.u.cells.filter((c) => s.c[c] & bit) })).filter((x) => x.at.length === 2);
      for (const [a, b] of combos(twos, 2)) {
        const ca = a.at.map(coverOf), cb = b.at.map(coverOf);
        if (ca[0] !== cb[0] || ca[1] !== cb[1]) continue;
        const corners = [...a.at, ...b.at];
        const elim: Step['eliminate'] = [];
        for (const ci of ca) for (const c of v.units[ci].cells) if (!corners.includes(c) && s.c[c] & bit) elim.push({ cell: c, value: d });
        if (elim.length) return { technique: 'xWing', eliminate: elim, cells: corners, values: [d] };
      }
    }
  }
  return null;
}

/** Swordfish: a digit in 2-3 cells of each of 3 base lines, all inside the same 3 cover lines; it leaves the cover lines elsewhere. */
function swordfish(v: Variant, s: State): Step | null {
  const byCell = unitsOfCell(v);
  for (const [base, cover] of [['row', 'col'], ['col', 'row']] as const) {
    const baseUnits = v.units.map((u, i) => ({ u, i })).filter((x) => x.u.kind === base);
    const coverOf = (c: number) => byCell[c].find((i) => v.units[i].kind === cover)!;
    const baseOf = (c: number) => byCell[c].find((i) => v.units[i].kind === base)!;
    for (let d = 1; d <= v.size; d++) {
      const bit = 1 << d;
      const lines = baseUnits.map((x) => ({ i: x.i, at: x.u.cells.filter((c) => s.c[c] & bit), covers: [] as number[] }))
        .map((x) => ({ ...x, covers: x.at.map(coverOf) }))
        .filter((x) => x.at.length >= 2 && x.at.length <= 3);
      for (const trio of combos(lines, 3)) {
        const covers = new Set(trio.flatMap((l) => l.covers));
        if (covers.size !== 3) continue;
        const bases = new Set(trio.map((l) => l.i));
        const elim: Step['eliminate'] = [];
        for (const ci of covers) for (const c of v.units[ci].cells) if (!bases.has(baseOf(c)) && s.c[c] & bit) elim.push({ cell: c, value: d });
        if (elim.length) return { technique: 'swordfish', eliminate: elim, cells: trio.flatMap((l) => l.at), values: [d] };
      }
    }
  }
  return null;
}

/** XY-wing: a pivot {x,y} sees pincers {x,z} and {y,z}; z leaves every cell that sees both pincers. */
function xyWing(v: Variant, s: State): Step | null {
  const peers = peersOf(v);
  const two: number[] = [];
  for (let i = 0; i < s.g.length; i++) if (!s.g[i] && popcount(s.c[i]) === 2) two.push(i);
  const isTwo = new Set(two);
  for (const pivot of two) {
    const [x, y] = bitsOf(s.c[pivot]);
    const wings = peers[pivot].filter((c) => isTwo.has(c));
    const zOf = (c: number, a: number, b: number): number => {
      const m = s.c[c];
      if (!(m & (1 << a)) || m & (1 << b)) return 0;
      return bitsOf(m & ~(1 << a))[0];
    };
    for (const [p, q] of combos(wings, 2)) {
      for (const [a, b] of [[x, y], [y, x]] as const) {
        const z = zOf(p, a, b);
        if (!z || z === a || z === b || zOf(q, b, a) !== z) continue;
        const both = peers[p].filter((c) => c !== q && c !== pivot && !s.g[c] && peers[q].includes(c) && s.c[c] & (1 << z));
        if (both.length) return { technique: 'xyWing', eliminate: both.map((cell) => ({ cell, value: z })), cells: [pivot, p, q], values: [a, b, z] };
      }
    }
  }
  return null;
}

/** Next logical step (easiest technique first), or null when stuck or the board is broken. */
export function findStep(v: Variant, s: State): Step | null {
  if (s.g.some((x, i) => !x && !s.c[i])) return null;
  return nakedSingle(v, s) ?? hiddenSingle(v, s) ?? lockedCandidates(v, s)
    ?? nakedSubset(v, s, 2, 'nakedPair') ?? hiddenSubset(v, s, 2, 'hiddenPair')
    ?? nakedSubset(v, s, 3, 'nakedTriple') ?? hiddenSubset(v, s, 3, 'hiddenTriple') ?? xWing(v, s)
    ?? swordfish(v, s) ?? xyWing(v, s);
}

export function solveLogically(v: Variant, g: readonly number[]): { solved: boolean; grid: Grid; steps: Step[]; hardest: Technique | null } {
  const s = init(v, g);
  const steps: Step[] = [];
  let hardest: Technique | null = null;
  while (s.g.some((x) => !x)) {
    const st = findStep(v, s);
    if (!st) break;
    apply(v, s, st);
    steps.push(st);
    if (!hardest || TECHNIQUES.indexOf(st.technique) > TECHNIQUES.indexOf(hardest)) hardest = st.technique;
  }
  return { solved: s.g.every((x) => x), grid: s.g, steps, hardest };
}

/** Tier of the hardest technique the board needs, or null when these techniques cannot finish it. */
export function grade(v: Variant, g: readonly number[]): Tier | null {
  const r = solveLogically(v, g);
  if (!r.solved) return null;
  let tier: Tier = 'easy';
  for (const st of r.steps) if (TIER_RANK[TIER_OF[st.technique]] > TIER_RANK[tier]) tier = TIER_OF[st.technique];
  return tier;
}

export type Hint = {
  cell: number;
  value: number;
  /** How the cell is found; 'answer' when the techniques here cannot reach it (then the hint only shows the answer). */
  technique: Technique | 'answer';
  /** Kind of the unit the reason is about (row / col / box ...), when it has one. */
  unitKind?: string;
  /** Cells to highlight with the target. */
  cells: number[];
  /** Techniques that first removed candidates so the placement shows up, easiest first, no repeats. */
  via: Technique[];
};

/**
 * Next cell to fill and why, from the givens plus the player's correct entries (wrong entries are ignored).
 * Never changes the board: the caller fills it only when the player accepts.
 */
export function nextHint(v: Variant, grid: readonly number[], solution: readonly number[]): Hint | null {
  const clean = grid.map((x, i) => (x && x === solution[i] ? x : 0));
  if (clean.every((x) => x)) return null;
  const s = init(v, clean);
  const via: Technique[] = [];
  const pattern = new Set<number>();
  for (let guard = 0; guard < 200; guard++) {
    const st = findStep(v, s);
    if (!st) break;
    if (st.place) {
      const unitKind = st.unit === undefined ? undefined : v.units[st.unit].kind;
      const order = (t: Technique) => TECHNIQUES.indexOf(t);
      return { cell: st.place.cell, value: st.place.value, technique: st.technique, unitKind, cells: [...new Set([...st.cells, ...pattern])].filter((c) => c !== st.place!.cell), via: [...new Set(via)].sort((a, b) => order(a) - order(b)) };
    }
    apply(v, s, st);
    via.push(st.technique);
    st.cells.forEach((c) => pattern.add(c));
  }
  const cell = clean.findIndex((x) => !x);
  return { cell, value: solution[cell], technique: 'answer', cells: [], via: [] };
}
