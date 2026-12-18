/**
 * One Sudoku run as plain data (module sudoku): every action returns a new run, so the view, undo and the saved run on the
 * device share one shape. Rules from GDP sections 5, 7, 9, 10.1. No UI, no i18n.
 */
import { conflicts, peersOf, unitsOfCell, type Grid } from './engine.ts';
import type { Difficulty } from './generator.ts';
import { nextHint, type Hint } from './logic.ts';
import type { SudokuSettings } from './profiles.ts';
import { variantById } from './variants.ts';

export type { SudokuSettings };
export type RunPuzzle = { seed: number; difficulty: Difficulty; variant: string; givens: Grid; solution: Grid; board?: number };
type Snap = { values: Grid; notes: number[]; selected: number };
export type Run = {
  puzzle: RunPuzzle;
  values: Grid;
  /** Pencil notes per cell, bit v = value v. */
  notes: number[];
  selected: number;
  pencil: boolean;
  mistakes: number;
  hintsUsed: number;
  hintsShown: number;
  elapsedMs: number;
  status: 'play' | 'won' | 'lost';
  lostBy: 'mistakes' | 'time' | null;
  history: Snap[];
};

export function newRun(puzzle: RunPuzzle, _settings?: SudokuSettings): Run {
  return {
    puzzle, values: puzzle.givens.slice(), notes: puzzle.givens.map(() => 0), selected: -1, pencil: false,
    mistakes: 0, hintsUsed: 0, hintsShown: 0, elapsedMs: 0, status: 'play', lostBy: null, history: [],
  };
}

const snap = (r: Run): Snap => ({ values: r.values.slice(), notes: r.notes.slice(), selected: r.selected });
const isGiven = (r: Run, cell: number) => r.puzzle.givens[cell] !== 0;
const limitOf = (s: SudokuSettings) => (s.mistakesAllowed === 'off' ? Infinity : Number(s.mistakesAllowed));

export function select(r: Run, cell: number): Run {
  if (cell < -1 || cell >= r.values.length) return r;
  return { ...r, selected: cell };
}

export function togglePencil(r: Run, s: SudokuSettings): Run {
  return { ...r, pencil: s.pencil ? !r.pencil : false };
}

/** Put a value in a cell (shared by typing and an accepted hint). */
function put(r: Run, s: SudokuSettings, cell: number, d: number): Run {
  const v = variantById(r.puzzle.variant);
  const values = r.values.slice();
  const notes = r.notes.slice();
  values[cell] = d; notes[cell] = 0;
  if (s.autoEraseNotes) for (const p of peersOf(v)[cell]) notes[p] &= ~(1 << d);
  const won = values.every((x, i) => x === r.puzzle.solution[i]);
  return { ...r, values, notes, history: [...r.history, snap(r)], status: won ? 'won' : r.status };
}

/** Tap on the keypad: a note in pencil mode, else the value (a mistake is counted by the profile's rule). */
export function input(r: Run, s: SudokuSettings, d: number): Run {
  const cell = r.selected;
  if (r.status !== 'play' || cell < 0 || isGiven(r, cell)) return r;
  if (r.pencil && s.pencil) {
    if (r.values[cell]) return r;
    const notes = r.notes.slice();
    notes[cell] ^= 1 << d;
    return { ...r, notes, history: [...r.history, snap(r)] };
  }
  if (r.values[cell] === d) return r;
  const v = variantById(r.puzzle.variant);
  const wrong = s.countMistake === 'conflict'
    ? peersOf(v)[cell].some((p) => r.values[p] === d)
    : d !== r.puzzle.solution[cell];
  const next = put(r, s, cell, d);
  if (!wrong) return next;
  const mistakes = r.mistakes + 1;
  const lost = mistakes >= limitOf(s);
  return { ...next, mistakes, status: lost ? 'lost' : next.status, lostBy: lost ? 'mistakes' : null };
}

export function erase(r: Run): Run {
  const cell = r.selected;
  if (r.status !== 'play' || cell < 0 || isGiven(r, cell) || (!r.values[cell] && !r.notes[cell])) return r;
  const values = r.values.slice(); const notes = r.notes.slice();
  values[cell] = 0; notes[cell] = 0;
  return { ...r, values, notes, history: [...r.history, snap(r)] };
}

/** One step back, any number of times. Mistakes already counted stay counted (GDP section 7). */
export function undo(r: Run, s: SudokuSettings): Run {
  if (!s.undo || r.status !== 'play' || !r.history.length) return r;
  const last = r.history[r.history.length - 1];
  return { ...r, values: last.values.slice(), notes: last.notes.slice(), selected: last.selected, history: r.history.slice(0, -1) };
}

export function tick(r: Run, s: SudokuSettings, dtMs: number): Run {
  if (r.status !== 'play') return r;
  const elapsedMs = r.elapsedMs + Math.max(0, dtMs);
  if (s.timer === 'countDown' && elapsedMs >= s.timeLimitSec * 1000) return { ...r, elapsedMs: s.timeLimitSec * 1000, status: 'lost', lostBy: 'time' };
  return { ...r, elapsedMs };
}

export const hintsLeft = (r: Run, s: SudokuSettings): number => (s.maxHints === null ? Infinity : Math.max(0, s.maxHints - r.hintsUsed));

/** Open a hint (counted as shown, not used). Null when none are left or the board is done. */
export function showHint(r: Run, s: SudokuSettings): { run: Run; hint: Hint } | null {
  if (r.status !== 'play' || hintsLeft(r, s) <= 0) return null;
  const hint = nextHint(variantById(r.puzzle.variant), r.values, r.puzzle.solution);
  if (!hint) return null;
  return { run: { ...r, hintsShown: r.hintsShown + 1, selected: hint.cell }, hint };
}

/** "Accept": fill the hinted cell with its answer and count one hint. "Cancel" is simply not calling this. */
export function acceptHint(r: Run, s: SudokuSettings, hint: Hint): Run {
  if (r.status !== 'play' || hintsLeft(r, s) <= 0) return r;
  const next = put(r, s, hint.cell, r.puzzle.solution[hint.cell]);
  return { ...next, hintsUsed: r.hintsUsed + 1, selected: hint.cell };
}

export type Highlights = { unit: Set<number>; same: Set<number>; conflict: Set<number>; wrong: Set<number> };

/** What the board marks, by the profile switches. Wrong numbers are marked under wrongNumber (they were counted already). */
export function highlights(r: Run, s: SudokuSettings): Highlights {
  const v = variantById(r.puzzle.variant);
  const unit = new Set<number>();
  const same = new Set<number>();
  const c = r.selected;
  if (c >= 0 && s.unitHighlight) for (const u of unitsOfCell(v)[c]) for (const x of v.units[u].cells) unit.add(x);
  if (c >= 0 && s.sameNumberHighlight && r.values[c]) r.values.forEach((x, i) => { if (x === r.values[c]) same.add(i); });
  const conflict = s.conflictHighlight ? conflicts(v, r.values) : new Set<number>();
  const wrong = new Set<number>();
  if (s.countMistake === 'wrongNumber') r.values.forEach((x, i) => { if (x && !isGiven(r, i) && x !== r.puzzle.solution[i]) wrong.add(i); });
  return { unit, same, conflict, wrong };
}

/** How many of each value are on the board (keypad counters; a value placed size times fades). */
export function valueCounts(r: Run): number[] {
  const n = variantById(r.puzzle.variant).size;
  const out = new Array(n + 1).fill(0);
  r.values.forEach((x, i) => { if (x && x === r.puzzle.solution[i]) out[x]++; });
  return out;
}

/** Facts for the rule sets (GDP section 10.2). */
export function runFacts(r: Run, profile: string) {
  return {
    won: r.status === 'won', timeSec: Math.round(r.elapsedMs / 1000), mistakes: r.mistakes, hintsUsed: r.hintsUsed, hintsShown: r.hintsShown,
    difficulty: r.puzzle.difficulty, profile, variant: r.puzzle.variant,
  };
}
