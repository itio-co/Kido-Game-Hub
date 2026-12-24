/**
 * Logical solver for Meawdoku (GAME-0014). Techniques run from easy to hard and never guess a cat into place:
 * a cell is removed only when every other reading of the rules contradicts it.
 * The hardest technique a finished board needed is its difficulty, and the same step is the next hint.
 */
import { neighbors, rowOf, colOf } from './engine.ts';

export const TECHNIQUES = ['single', 'regionInLine', 'lineInRegion', 'regionSet', 'lineSet', 'contradiction'] as const;
export type Technique = (typeof TECHNIQUES)[number];
export type Tier = 'easy' | 'normal' | 'hard';

/** Singles (and the neighbour clearing that follows a placed cat) are easy. One region or line locked into the other is normal. Sets of regions or lines, and a one-step contradiction, are hard. */
export const TIER_OF: Record<Technique, Tier> = {
  single: 'easy',
  regionInLine: 'normal',
  lineInRegion: 'normal',
  regionSet: 'hard',
  lineSet: 'hard',
  contradiction: 'hard',
};
const RANK: Record<Tier, number> = { easy: 0, normal: 1, hard: 2 };
export const tierRank = (t: Tier): number => RANK[t];

export type Hint = {
  technique: Technique;
  kind: 'cat' | 'x';
  /** Cat cell, or the first cell of an X hint. */
  cell: number;
  /** Cells to highlight. For an X hint these are the cells to mark. */
  cells: number[];
  unit?: 'row' | 'col' | 'region';
  index?: number;
};

type State = {
  n: number;
  reg: Uint8Array;
  /** 1 when the cell may still hold the cat. */
  on: Uint8Array;
  /** Column of the placed cat in each row, or -1. */
  cat: Int8Array;
};

function clone(s: State): State {
  return { n: s.n, reg: s.reg, on: s.on.slice(), cat: s.cat.slice() };
}

function placedCount(s: State): number {
  let k = 0;
  for (let r = 0; r < s.n; r++) if (s.cat[r] >= 0) k++;
  return k;
}

function regionTaken(s: State, rg: number): boolean {
  for (let r = 0; r < s.n; r++) if (s.cat[r] >= 0 && s.reg[r * s.n + s.cat[r]] === rg) return true;
  return false;
}
function colTaken(s: State, c: number): boolean {
  for (let r = 0; r < s.n; r++) if (s.cat[r] === c) return true;
  return false;
}

function contradict(s: State): boolean {
  const n = s.n;
  for (let r = 0; r < n; r++) {
    if (s.cat[r] >= 0) continue;
    let any = false;
    for (let c = 0; c < n; c++) if (s.on[r * n + c]) { any = true; break; }
    if (!any) return true;
  }
  for (let c = 0; c < n; c++) {
    if (colTaken(s, c)) continue;
    let any = false;
    for (let r = 0; r < n; r++) if (s.on[r * n + c]) { any = true; break; }
    if (!any) return true;
  }
  for (let rg = 0; rg < n; rg++) {
    if (regionTaken(s, rg)) continue;
    let any = false;
    for (let i = 0; i < n * n; i++) if (s.reg[i] === rg && s.on[i]) { any = true; break; }
    if (!any) return true;
  }
  return false;
}

/** Place a cat and clear its row, column, region and 8 neighbours. False when that breaks the rules. */
function place(s: State, cell: number): boolean {
  const n = s.n;
  const r = rowOf(n, cell);
  const c = colOf(n, cell);
  if (s.cat[r] >= 0) return s.cat[r] === c;
  for (let rr = 0; rr < n; rr++) {
    if (s.cat[rr] < 0) continue;
    const dr = Math.abs(rr - r);
    const dc = Math.abs(s.cat[rr] - c);
    if (dr === 0 && dc === 0) continue;
    if (s.cat[rr] === c) return false;
    if (dr <= 1 && dc <= 1) return false;
    if (s.reg[rr * n + s.cat[rr]] === s.reg[cell]) return false;
  }
  s.cat[r] = c;
  s.on[cell] = 0;
  const rg = s.reg[cell];
  for (let i = 0; i < n * n; i++) {
    if (!s.on[i]) continue;
    const rr = rowOf(n, i);
    const cc = colOf(n, i);
    if (rr === r || cc === c || s.reg[i] === rg || (Math.abs(rr - r) <= 1 && Math.abs(cc - c) <= 1)) s.on[i] = 0;
  }
  return !contradict(s);
}

function findSingle(s: State): Hint | null {
  const n = s.n;
  for (let r = 0; r < n; r++) {
    if (s.cat[r] >= 0) continue;
    let cell = -1;
    let k = 0;
    for (let c = 0; c < n; c++) if (s.on[r * n + c]) { cell = r * n + c; k++; }
    if (k === 1) return { technique: 'single', kind: 'cat', cell, cells: [...Array(n).keys()].map((c) => r * n + c), unit: 'row', index: r };
  }
  for (let c = 0; c < n; c++) {
    if (colTaken(s, c)) continue;
    let cell = -1;
    let k = 0;
    for (let r = 0; r < n; r++) if (s.on[r * n + c]) { cell = r * n + c; k++; }
    if (k === 1) return { technique: 'single', kind: 'cat', cell, cells: [...Array(n).keys()].map((r) => r * n + c), unit: 'col', index: c };
  }
  for (let rg = 0; rg < n; rg++) {
    if (regionTaken(s, rg)) continue;
    let cell = -1;
    let k = 0;
    const members: number[] = [];
    for (let i = 0; i < n * n; i++) if (s.reg[i] === rg) {
      members.push(i);
      if (s.on[i]) { cell = i; k++; }
    }
    if (k === 1) return { technique: 'single', kind: 'cat', cell, cells: members, unit: 'region', index: rg };
  }
  return null;
}

function regionInLine(s: State): Hint | null {
  const n = s.n;
  for (let rg = 0; rg < n; rg++) {
    if (regionTaken(s, rg)) continue;
    const rows = new Set<number>();
    const cols = new Set<number>();
    for (let i = 0; i < n * n; i++) if (s.reg[i] === rg && s.on[i]) {
      rows.add(rowOf(n, i));
      cols.add(colOf(n, i));
    }
    if (rows.size === 1) {
      const row = [...rows][0];
      const elim: number[] = [];
      for (let c = 0; c < n; c++) {
        const i = row * n + c;
        if (s.on[i] && s.reg[i] !== rg) elim.push(i);
      }
      if (elim.length) return { technique: 'regionInLine', kind: 'x', cell: elim[0], cells: elim, unit: 'row', index: row };
    }
    if (cols.size === 1) {
      const col = [...cols][0];
      const elim: number[] = [];
      for (let r = 0; r < n; r++) {
        const i = r * n + col;
        if (s.on[i] && s.reg[i] !== rg) elim.push(i);
      }
      if (elim.length) return { technique: 'regionInLine', kind: 'x', cell: elim[0], cells: elim, unit: 'col', index: col };
    }
  }
  return null;
}

function lineInRegion(s: State): Hint | null {
  const n = s.n;
  for (let r = 0; r < n; r++) {
    if (s.cat[r] >= 0) continue;
    const regs = new Set<number>();
    for (let c = 0; c < n; c++) if (s.on[r * n + c]) regs.add(s.reg[r * n + c]);
    if (regs.size !== 1) continue;
    const rg = [...regs][0];
    const elim: number[] = [];
    for (let i = 0; i < n * n; i++) if (s.on[i] && s.reg[i] === rg && rowOf(n, i) !== r) elim.push(i);
    if (elim.length) return { technique: 'lineInRegion', kind: 'x', cell: elim[0], cells: elim, unit: 'region', index: rg };
  }
  for (let c = 0; c < n; c++) {
    if (colTaken(s, c)) continue;
    const regs = new Set<number>();
    for (let r = 0; r < n; r++) if (s.on[r * n + c]) regs.add(s.reg[r * n + c]);
    if (regs.size !== 1) continue;
    const rg = [...regs][0];
    const elim: number[] = [];
    for (let i = 0; i < n * n; i++) if (s.on[i] && s.reg[i] === rg && colOf(n, i) !== c) elim.push(i);
    if (elim.length) return { technique: 'lineInRegion', kind: 'x', cell: elim[0], cells: elim, unit: 'region', index: rg };
  }
  return null;
}

function combos(list: number[], k: number): number[][] {
  const out: number[][] = [];
  const acc: number[] = [];
  const rec = (start: number): void => {
    if (acc.length === k) { out.push(acc.slice()); return; }
    for (let i = start; i <= list.length - (k - acc.length); i++) {
      acc.push(list[i]);
      rec(i + 1);
      acc.pop();
    }
  };
  if (k > 0 && k <= list.length) rec(0);
  return out;
}

function regionSet(s: State): Hint | null {
  const n = s.n;
  const open: number[] = [];
  const rowsOf: number[][] = [];
  const colsOf: number[][] = [];
  for (let rg = 0; rg < n; rg++) {
    if (regionTaken(s, rg)) continue;
    const rows: number[] = [];
    const cols: number[] = [];
    const seenR = new Uint8Array(n);
    const seenC = new Uint8Array(n);
    for (let i = 0; i < n * n; i++) if (s.reg[i] === rg && s.on[i]) {
      const r = rowOf(n, i);
      const c = colOf(n, i);
      if (!seenR[r]) { seenR[r] = 1; rows.push(r); }
      if (!seenC[c]) { seenC[c] = 1; cols.push(c); }
    }
    if (!rows.length) continue;
    open.push(rg);
    rowsOf[rg] = rows;
    colsOf[rg] = cols;
  }
  const limit = Math.min(4, open.length);
  for (let k = 2; k <= limit; k++) {
    for (const group of combos(open, k)) {
      const rows = new Set<number>();
      const cols = new Set<number>();
      for (const rg of group) {
        for (const r of rowsOf[rg]) rows.add(r);
        for (const c of colsOf[rg]) cols.add(c);
      }
      if (rows.size > k && cols.size > k) continue;
      if (rows.size === k) {
        const inGroup = new Set(group);
        const elim: number[] = [];
        for (const r of rows) for (let c = 0; c < n; c++) {
          const i = r * n + c;
          if (s.on[i] && !inGroup.has(s.reg[i])) elim.push(i);
        }
        if (elim.length) return { technique: 'regionSet', kind: 'x', cell: elim[0], cells: elim, unit: 'row', index: [...rows][0] };
      }
      if (cols.size === k) {
        const inGroup = new Set(group);
        const elim: number[] = [];
        for (const c of cols) for (let r = 0; r < n; r++) {
          const i = r * n + c;
          if (s.on[i] && !inGroup.has(s.reg[i])) elim.push(i);
        }
        if (elim.length) return { technique: 'regionSet', kind: 'x', cell: elim[0], cells: elim, unit: 'col', index: [...cols][0] };
      }
    }
  }
  return null;
}

function lineSet(s: State): Hint | null {
  const n = s.n;
  const rows: number[] = [];
  for (let r = 0; r < n; r++) if (s.cat[r] < 0) rows.push(r);
  const limit = Math.min(3, rows.length);
  for (let k = 2; k <= limit; k++) {
    for (const group of combos(rows, k)) {
      const cols = new Set<number>();
      for (const r of group) for (let c = 0; c < n; c++) if (s.on[r * n + c]) cols.add(c);
      if (cols.size !== k) continue;
      const inGroup = new Set(group);
      const elim: number[] = [];
      for (let r = 0; r < n; r++) if (!inGroup.has(r)) for (const c of cols) {
        const i = r * n + c;
        if (s.on[i]) elim.push(i);
      }
      if (elim.length) return { technique: 'lineSet', kind: 'x', cell: elim[0], cells: elim, unit: 'col', index: [...cols][0] };
    }
  }
  return null;
}

/** One-step contradiction: a candidate that cannot be a cat because settling the easier techniques dies. */
function contradiction(s: State): Hint | null {
  const n = s.n;
  let best: number[] = [];
  let bestN = 99;
  let bestRow = -1;
  for (let r = 0; r < n; r++) {
    if (s.cat[r] >= 0) continue;
    const cells: number[] = [];
    for (let c = 0; c < n; c++) if (s.on[r * n + c]) cells.push(r * n + c);
    if (cells.length >= 2 && cells.length < bestN) { best = cells; bestN = cells.length; bestRow = r; }
  }
  if (bestN > 3 || bestRow < 0) return null;
  const bad: number[] = [];
  for (const cell of best) {
    const t = clone(s);
    if (!place(t, cell) || settle(t) === 'bad') bad.push(cell);
  }
  if (!bad.length) return null;
  return { technique: 'contradiction', kind: 'x', cell: bad[0], cells: bad, unit: 'row', index: bestRow };
}

/** Singles plus the normal locks. Used inside a contradiction trial so trials do not nest. */
function settle(s: State): 'ok' | 'bad' | 'stuck' {
  const guardMax = s.n * s.n * 4;
  for (let g = 0; g < guardMax; g++) {
    if (contradict(s)) return 'bad';
    if (placedCount(s) === s.n) return 'ok';
    const single = findSingle(s);
    if (single) {
      if (!place(s, single.cell)) return 'bad';
      continue;
    }
    const elim = regionInLine(s) ?? lineInRegion(s);
    if (!elim) return contradict(s) ? 'bad' : 'stuck';
    for (const i of elim.cells) s.on[i] = 0;
  }
  return contradict(s) ? 'bad' : 'stuck';
}

function nextStep(s: State, deep: boolean): Hint | null {
  return findSingle(s) ?? regionInLine(s) ?? lineInRegion(s) ?? (deep ? regionSet(s) ?? lineSet(s) ?? contradiction(s) : null);
}

function apply(s: State, h: Hint): boolean {
  if (h.kind === 'cat') return place(s, h.cell);
  for (const i of h.cells) s.on[i] = 0;
  return !contradict(s);
}

export type LogicResult = {
  solved: boolean;
  hardest: Technique | null;
  cats: number[] | null;
  steps: Hint[];
};

function fresh(n: number, regions: ArrayLike<number>, cats: ArrayLike<number> | null, ruled: ArrayLike<number> | null): State {
  const s: State = {
    n,
    reg: Uint8Array.from(regions),
    on: new Uint8Array(n * n).fill(1),
    cat: new Int8Array(n).fill(-1),
  };
  if (ruled) for (let i = 0; i < ruled.length; i++) if (ruled[i]) s.on[i] = 0;
  if (cats) for (let r = 0; r < n; r++) if (cats[r] >= 0) {
    s.on[r * n + cats[r]] = 1;
    place(s, r * n + cats[r]);
  }
  return s;
}

/** Solve from optional already-placed cats (column per row, -1 if empty) and cells ruled out by an accepted hint. */
export function solveLogically(n: number, regions: ArrayLike<number>, cats: ArrayLike<number> | null = null, ruled: ArrayLike<number> | null = null, deep = true): LogicResult {
  const s = fresh(n, regions, cats, ruled);
  const steps: Hint[] = [];
  let hardest: Technique | null = null;
  const guardMax = n * n * 6;
  for (let g = 0; g < guardMax && placedCount(s) < n; g++) {
    if (contradict(s)) return { solved: false, hardest, cats: null, steps };
    const step = nextStep(s, deep);
    if (!step) return { solved: false, hardest, cats: null, steps };
    steps.push(step);
    if (!hardest || RANK[TIER_OF[step.technique]] > RANK[TIER_OF[hardest]]) hardest = step.technique;
    if (!apply(s, step)) return { solved: false, hardest, cats: null, steps };
  }
  if (placedCount(s) !== n || contradict(s)) return { solved: false, hardest, cats: null, steps };
  return { solved: true, hardest, cats: Array.from(s.cat), steps };
}

/** Difficulty of a board the logical solver can finish, or null when it cannot. */
export function grade(n: number, regions: ArrayLike<number>): Tier | null {
  const r = solveLogically(n, regions);
  if (!r.solved || !r.hardest) return r.solved ? 'easy' : null;
  return TIER_OF[r.hardest];
}

/** The next hint from cats the player got right. Player X marks are ignored; `ruled` is only what an accepted hint removed. */
export function nextHint(n: number, regions: ArrayLike<number>, cats: ArrayLike<number>, ruled?: ArrayLike<number>): Hint | null {
  const s = fresh(n, regions, cats, ruled ?? null);
  if (placedCount(s) === n || contradict(s)) return null;
  const step = nextStep(s, true);
  if (!step) return null;
  if (step.kind === 'cat') {
    const around = neighbors(n, step.cell);
    const cells = step.cells.slice();
    for (const i of around) if (!cells.includes(i)) cells.push(i);
    return { ...step, cells };
  }
  return step;
}
