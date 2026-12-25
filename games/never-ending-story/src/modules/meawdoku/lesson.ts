/**
 * Guided lesson and trial board for the fixed 4x4 Meawdoku board (nes-meawdoku-guided-tutorial).
 * The guided lesson walks the hint engine step by step: each step names the target cells and the player
 * makes the move. The trial board only suggests, in words, where to look. No UI here.
 */
import { colOf, rowOf } from './engine.ts';
import { findHint, type HintStep, type RuleId } from './hintEngine.ts';

export type LessonKind = 'guide' | 'trial';
type Board = { size: number; regions: ArrayLike<number>; solution: ArrayLike<number> };

export const lessonHint = (p: Board, marks: ArrayLike<number>): HintStep | null =>
  findHint({ n: p.size, regions: p.regions, marks, solution: p.solution });

/** Targets of this step the player has not done yet. */
export function pendingTargets(hint: HintStep, marks: ArrayLike<number>): number[] {
  if (hint.action === 'place_cat') return hint.targetCells.filter((c) => marks[c] !== 2);
  if (hint.action === 'clear_x') return hint.targetCells.filter((c) => marks[c] === 1);
  return hint.targetCells.filter((c) => marks[c] === 0);
}

/** Marks after the whole step is done (skip, or the reference for "back"). */
export function applyStep(marks: readonly number[], hint: HintStep): number[] {
  const next = marks.slice();
  for (const c of hint.targetCells) {
    if (hint.action === 'place_cat') next[c] = 2;
    else if (hint.action === 'clear_x') { if (next[c] === 1) next[c] = 0; }
    else if (next[c] !== 2) next[c] = 1;
  }
  return next;
}

/** Board states at the start of each guided step, from the empty board until it is solved. */
export function guidePath(p: Board): number[][] {
  const path: number[][] = [];
  let marks = new Array<number>(p.size * p.size).fill(0);
  for (let guard = 0; guard < p.size * p.size * 4; guard++) {
    const hint = lessonHint(p, marks);
    if (!hint) break;
    path.push(marks);
    marks = applyStep(marks, hint);
  }
  return path;
}

/** 1-based step number for the current marks: the latest path state contained in them. */
export function guideStepNumber(path: readonly number[][], marks: ArrayLike<number>): number {
  let best = 0;
  for (let k = 0; k < path.length; k++) {
    const s = path[k];
    let within = true;
    for (let i = 0; i < s.length; i++) if (s[i] !== 0 && marks[i] !== s[i]) { within = false; break; }
    if (within) best = k;
  }
  return best + 1;
}

export type LessonText = { key: string; params: Record<string, string | number> };

/** Locale key suffix for the "where / how to tap" line of a guided step. */
export function guideWhere(hint: HintStep, controls: 'hamdoku' | 'modeToggle', pending: number): string {
  if (hint.action === 'place_cat') return controls === 'modeToggle' ? 'guide.where.catMode' : 'guide.where.cat';
  if (hint.action === 'clear_x') return pending > 1 ? 'guide.where.clearMany' : 'guide.where.clear';
  return pending > 1 ? 'guide.where.xMany' : 'guide.where.x';
}

/** Text-only trial suggestion: where to look, never which cell to tap. */
export function trialText(hint: HintStep, p: Board): LessonText {
  const n = p.size;
  const cell = hint.targetCells[0] ?? hint.cell;
  const color = hint.highlightRegions[0];
  const row = hint.highlightRows[0] ?? rowOf(n, cell) + 1;
  const col = hint.highlightCols[0] ?? colOf(n, cell) + 1;
  const params: Record<string, string | number> = {
    row, col,
    colorTh: color?.colorNameTh ?? '', colorEn: color?.colorNameEn ?? '',
    rows: hint.highlightRows.join(', '), cols: hint.highlightCols.join(', '),
  };
  const byRule: Partial<Record<RuleId, string>> = {
    mistake_recovery: 'trial.mistake',
    eliminate_around_cat: 'trial.around',
    naked_single_region: 'trial.region',
    naked_single_row: 'trial.row',
    naked_single_col: 'trial.col',
    region_locked_row: 'trial.regionLine',
    region_locked_col: 'trial.regionLine',
    row_locked_region: 'trial.row',
    col_locked_region: 'trial.col',
    adjacency_blocks_unit: 'trial.blocking',
    adjacent_pair_domination: 'trial.blocking',
    one_step_contradiction: 'trial.blocking',
    k_regions_fill_k_rows: 'trial.group',
    k_regions_fill_k_cols: 'trial.group',
    k_rows_fill_k_regions: 'trial.group',
    k_cols_fill_k_regions: 'trial.group',
    k_rows_fill_k_cols: 'trial.group',
    k_cols_fill_k_rows: 'trial.group',
  };
  return { key: 'meawdoku.' + (byRule[hint.ruleId] ?? 'trial.group'), params };
}
