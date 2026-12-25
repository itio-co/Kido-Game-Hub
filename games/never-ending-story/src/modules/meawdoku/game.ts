/**
 * One Meawdoku run as plain data (GAME-0014). Every action returns a new run, so the view, undo and the
 * saved run on the device share one shape. No UI and no i18n.
 */
import { neighbors } from './engine.ts';
import type { Difficulty, Puzzle } from './generator.ts';
import { findHint, type HintStep } from './hintEngine.ts';
import type { MeawdokuSettings } from './profiles.ts';

export type { HintStep, MeawdokuSettings };
/** How long a single tap waits before it becomes an X, so a second tap can place a cat instead. */
export const TAP_MS = 250;

export type RunPuzzle = Puzzle & { board?: number; tutorial?: boolean; lesson?: 'guide' | 'trial' };
type Snap = { marks: number[]; ruled: number[]; selected: number };
export type Run = {
  puzzle: RunPuzzle;
  /** 0 empty, 1 X, 2 cat. */
  marks: number[];
  /** 1 when an accepted hint ruled the cell out. Player X marks are not ruled. */
  ruled: number[];
  selected: number;
  /** modeToggle only. hamdoku ignores it. */
  mode: 'x' | 'cat';
  mistakes: number;
  hintsUsed: number;
  hintsShown: number;
  elapsedMs: number;
  status: 'play' | 'won' | 'lost';
  lostBy: 'lives' | null;
  history: Snap[];
  /**
   * Clean-cushion tracking: regions where an X was ever cleared back to empty (tap off, drag erase, Backspace,
   * clear X, a hint that clears X, or undo). Sticky for the whole run: undo never forgets it.
   * A hamdoku double tap rolls the first tap back before placing the cat, so its passing X is not a clear.
   * Missing on runs saved before this field existed.
   */
  xClearedRegions?: number[];
};

/**
 * Regions that lost an X back to empty between the run's marks and the next marks, merged into the sticky list.
 * An X that becomes a cat (1 -> 2) is not a clear.
 */
function clearedAfter(r: Run, marks: readonly number[]): number[] {
  const out = new Set(r.xClearedRegions ?? []);
  for (let i = 0; i < marks.length; i++) if (r.marks[i] === 1 && marks[i] === 0) out.add(r.puzzle.regions[i]);
  return [...out].sort((a, b) => a - b);
}

/**
 * Clean cushions (clean-cushion bonus): regions with no X on the board now and no X ever cleared back to empty.
 * Counted when the board is won.
 */
export function cleanCushions(r: Run): number {
  const dirty = new Set(r.xClearedRegions ?? []);
  for (let i = 0; i < r.marks.length; i++) if (r.marks[i] === 1) dirty.add(r.puzzle.regions[i]);
  let clean = 0;
  for (let rg = 0; rg < r.puzzle.size; rg++) if (!dirty.has(rg)) clean++;
  return clean;
}

const snap = (r: Run): Snap => ({ marks: r.marks.slice(), ruled: r.ruled.slice(), selected: r.selected });
const limitOf = (s: MeawdokuSettings): number => (s.lives === 'off' ? Infinity : Number(s.lives));

export function newRun(puzzle: RunPuzzle): Run {
  const cells = puzzle.size * puzzle.size;
  return {
    puzzle,
    marks: Array(cells).fill(0),
    ruled: Array(cells).fill(0),
    selected: -1,
    mode: 'x',
    mistakes: 0,
    hintsUsed: 0,
    hintsShown: 0,
    elapsedMs: 0,
    status: 'play',
    lostBy: null,
    history: [],
    xClearedRegions: [],
  };
}

export function select(r: Run, cell: number): Run {
  if (r.status !== 'play' || cell < -1 || cell >= r.marks.length) return r;
  return { ...r, selected: cell };
}

export function setMode(r: Run, mode: 'x' | 'cat'): Run {
  return r.mode === mode ? r : { ...r, mode };
}

function won(r: Run, marks: number[]): boolean {
  const n = r.puzzle.size;
  let k = 0;
  for (let i = 0; i < marks.length; i++) if (marks[i] === 2) {
    k++;
    if (r.puzzle.solution[Math.floor(i / n)] !== i % n) return false;
  }
  return k === n;
}

/** Tap: empty becomes X, X becomes empty. A cat is left as it is. An X is never a mistake. */
export function toggleX(r: Run): Run {
  const cell = r.selected;
  if (r.status !== 'play' || cell < 0 || r.marks[cell] === 2) return r;
  const marks = r.marks.slice();
  const ruled = r.ruled.slice();
  if (marks[cell] === 1) { marks[cell] = 0; ruled[cell] = 0; }
  else marks[cell] = 1;
  return { ...r, marks, ruled, history: [...r.history, snap(r)], xClearedRegions: clearedAfter(r, marks) };
}

/**
 * Drag across cells. When `erase` is set (the first cell already had an X) X marks are cleared.
 * Otherwise empty cells gain an X. A drag never places a cat and never changes a cat.
 */
export function dragX(r: Run, cells: readonly number[], erase: boolean): Run {
  if (r.status !== 'play' || !cells.length) return r;
  const marks = r.marks.slice();
  const ruled = r.ruled.slice();
  let changed = false;
  for (const cell of cells) {
    if (cell < 0 || cell >= marks.length || marks[cell] === 2) continue;
    if (erase) {
      if (marks[cell] === 1) { marks[cell] = 0; ruled[cell] = 0; changed = true; }
    } else if (marks[cell] === 0) { marks[cell] = 1; changed = true; }
  }
  if (!changed) return r;
  return { ...r, marks, ruled, selected: cells[cells.length - 1], history: [...r.history, snap(r)], xClearedRegions: clearedAfter(r, marks) };
}

/** Place a cat. The right cell keeps it. The wrong cell becomes an X, costs a life, and may end the round. */
export function placeCat(r: Run, s: MeawdokuSettings, cell = r.selected): Run {
  if (r.status !== 'play' || cell < 0 || cell >= r.marks.length || r.marks[cell] === 2) return r;
  const n = r.puzzle.size;
  const right = r.puzzle.solution[Math.floor(cell / n)] === cell % n;
  const marks = r.marks.slice();
  const ruled = r.ruled.slice();
  ruled[cell] = 0;
  if (right) {
    marks[cell] = 2;
    const status = won(r, marks) ? 'won' : r.status;
    return { ...r, marks, ruled, selected: cell, history: [...r.history, snap(r)], status };
  }
  marks[cell] = 1;
  const mistakes = r.mistakes + 1;
  const lost = mistakes >= limitOf(s);
  return {
    ...r, marks, ruled, selected: cell, mistakes, history: [...r.history, snap(r)],
    status: lost ? 'lost' : r.status, lostBy: lost ? 'lives' : null,
  };
}

/** Backspace: clear the X or the cat in the selected cell. Removing a cat is not a refunded mistake. */
export function erase(r: Run): Run {
  const cell = r.selected;
  if (r.status !== 'play' || cell < 0 || (r.marks[cell] === 0 && !r.ruled[cell])) return r;
  const marks = r.marks.slice();
  const ruled = r.ruled.slice();
  marks[cell] = 0;
  ruled[cell] = 0;
  return { ...r, marks, ruled, history: [...r.history, snap(r)], xClearedRegions: clearedAfter(r, marks) };
}

/** Remove every X. Cats stay. Ruled-out cells from accepted hints are cleared too, and the step is undoable. */
export function clearX(r: Run): Run {
  if (r.status !== 'play') return r;
  if (!r.marks.some((m) => m === 1) && !r.ruled.some((x) => x)) return r;
  const marks = r.marks.map((m) => (m === 1 ? 0 : m));
  const ruled = r.ruled.map(() => 0);
  return { ...r, marks, ruled, history: [...r.history, snap(r)], xClearedRegions: clearedAfter(r, marks) };
}

/** Mark every cell a placed cat rules out. Does nothing until the player presses the button. */
export function autoX(r: Run): Run {
  if (r.status !== 'play') return r;
  const n = r.puzzle.size;
  const marks = r.marks.slice();
  let changed = false;
  for (let i = 0; i < marks.length; i++) if (marks[i] === 2) {
    const row = Math.floor(i / n);
    const col = i % n;
    const rg = r.puzzle.regions[i];
    for (let j = 0; j < marks.length; j++) {
      if (j === i || marks[j] !== 0) continue;
      const rr = Math.floor(j / n);
      const cc = j % n;
      const near = Math.abs(rr - row) <= 1 && Math.abs(cc - col) <= 1;
      if (rr === row || cc === col || r.puzzle.regions[j] === rg || near) { marks[j] = 1; changed = true; }
    }
  }
  if (!changed) return r;
  return { ...r, marks, history: [...r.history, snap(r)] };
}

/** One step back, any number of times. A life already lost stays lost. */
export function undo(r: Run, s: MeawdokuSettings): Run {
  if (!s.undo || r.status !== 'play' || !r.history.length) return r;
  const last = r.history[r.history.length - 1];
  return { ...r, marks: last.marks.slice(), ruled: last.ruled.slice(), selected: last.selected, history: r.history.slice(0, -1), xClearedRegions: clearedAfter(r, last.marks) };
}

export function tick(r: Run, dtMs: number): Run {
  if (r.status !== 'play') return r;
  return { ...r, elapsedMs: r.elapsedMs + Math.max(0, dtMs) };
}

export const hintsLeft = (r: Run, s: MeawdokuSettings): number => (s.maxHints === null ? Infinity : Math.max(0, s.maxHints - r.hintsUsed));

export function showHint(r: Run, s: MeawdokuSettings): { run: Run; hint: HintStep } | null {
  if (r.status !== 'play' || hintsLeft(r, s) <= 0) return null;
  const hint = findHint({ n: r.puzzle.size, regions: r.puzzle.regions, marks: r.marks, solution: r.puzzle.solution });
  if (!hint) return null;
  return { run: { ...r, hintsShown: r.hintsShown + 1, selected: hint.cell }, hint };
}

/** Accept applies the hint and counts one use. Cancel is not calling this. */
export function acceptHint(r: Run, s: MeawdokuSettings, hint: HintStep): Run {
  if (r.status !== 'play' || hintsLeft(r, s) <= 0) return r;
  let next = r;
  if (hint.action === 'clear_x') {
    const marks = r.marks.slice();
    let changed = false;
    for (const cell of hint.targetCells) if (marks[cell] === 1) { marks[cell] = 0; changed = true; }
    if (changed) next = { ...r, marks, selected: hint.cell, history: [...r.history, snap(r)], xClearedRegions: clearedAfter(r, marks) };
  } else if (hint.kind === 'cat') next = placeCat(r, s, hint.cell);
  else {
    const marks = r.marks.slice();
    const ruled = r.ruled.slice();
    let changed = false;
    for (const cell of hint.cells) {
      if (marks[cell] === 2) continue;
      if (marks[cell] !== 1) { marks[cell] = 1; changed = true; }
      if (!ruled[cell]) { ruled[cell] = 1; changed = true; }
    }
    if (changed) next = { ...r, marks, ruled, selected: hint.cell, history: [...r.history, snap(r)] };
  }
  if (next === r) return r;
  return { ...next, hintsUsed: r.hintsUsed + 1 };
}

export type Highlights = { area: Set<number>; around: Set<number> };

/** Row, column, region and the 8 neighbours of the selected cat, when the profile asks for it. */
export function highlights(r: Run, s: MeawdokuSettings): Highlights {
  const area = new Set<number>();
  const around = new Set<number>();
  const cell = r.selected;
  if (!s.regionHighlight || cell < 0 || r.marks[cell] !== 2) return { area, around };
  const n = r.puzzle.size;
  const row = Math.floor(cell / n);
  const col = cell % n;
  const rg = r.puzzle.regions[cell];
  for (let i = 0; i < r.marks.length; i++) {
    if (Math.floor(i / n) === row || i % n === col || r.puzzle.regions[i] === rg) area.add(i);
  }
  for (const j of neighbors(n, cell)) around.add(j);
  return { area, around };
}

export function livesLeft(r: Run, s: MeawdokuSettings): number | null {
  if (s.lives === 'off') return null;
  return Math.max(0, Number(s.lives) - r.mistakes);
}

/** Facts for the rule sets. `livesLeft` is null when the profile does not use lives. */
export function runFacts(r: Run, profile: string, s: MeawdokuSettings, combo?: { comboBonusTotal: number; maxCombo: number }) {
  return {
    won: r.status === 'won',
    timeSec: Math.round(r.elapsedMs / 1000),
    mistakes: r.mistakes,
    livesLeft: livesLeft(r, s),
    hintsUsed: r.hintsUsed,
    hintsShown: r.hintsShown,
    /** Hint quota of the profile. null = unlimited. */
    maxHints: s.maxHints,
    difficulty: r.puzzle.difficulty as Difficulty,
    size: r.puzzle.size,
    profile,
    timeBonus: s.timeBonus,
    comboBonus: combo?.comboBonusTotal ?? 0,
    maxCombo: combo?.maxCombo ?? 0,
    /** Clean cushions, counted only on a win (the bonus is awarded when the board is cleared). */
    cleanCushions: r.status === 'won' ? cleanCushions(r) : 0,
  };
}
