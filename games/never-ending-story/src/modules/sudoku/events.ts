/**
 * End of a Sudoku run (GDP section 10.3): stars and score from the rule sets, the sudoku.run_finished / sudoku.first_clear
 * events, publishResult({ game: 'sudoku', won }) through minigame-core (first-clear achievement first-clear:sudoku), and the shared
 * minigame result bus.
 */
import { defineMinigame } from '../minigame-core/define.ts';
import { publishResult } from '../minigame-core/resultEvent.ts';
import { scoreFor, starsFor } from './ruleSets.ts';

export const GAME_ID = 'sudoku';
defineMinigame({ id: GAME_ID, kind: 'minigame', modes: ['practice'] });

export type RunFacts = { won: boolean; timeSec: number; mistakes: number; hintsUsed: number; hintsShown: number; difficulty: string; profile: string; variant: string };
export type SudokuEvent =
  | { type: 'sudoku.run_finished'; won: boolean; difficulty: string; profile: string; timeSec: number; mistakes: number; hintsUsed: number; stars: number; score: number }
  | { type: 'sudoku.first_clear'; difficulty: string; profile: string };

const handlers = new Set<(e: SudokuEvent) => void>();
export function onSudokuEvent(h: (e: SudokuEvent) => void): () => void {
  handlers.add(h);
  return () => { handlers.delete(h); };
}
function emit(e: SudokuEvent): void {
  for (const h of handlers) { try { h(e); } catch { /* a listener must not break the game */ } }
}

export function finishRun(f: RunFacts, puzzle?: string): { stars: number; score: number; firstClear: boolean } {
  const stars = f.won ? starsFor(f) : 0;
  const score = scoreFor(f);
  emit({ type: 'sudoku.run_finished', won: f.won, difficulty: f.difficulty, profile: f.profile, timeSec: f.timeSec, mistakes: f.mistakes, hintsUsed: f.hintsUsed, stars, score });
  const grant = publishResult({ game: GAME_ID, won: f.won, stars, hints: f.hintsUsed, ms: f.timeSec * 1000, ...(puzzle ? { puzzle } : {}) });
  if (grant) {
    emit({ type: 'sudoku.first_clear', difficulty: f.difficulty, profile: f.profile });
    // TODO(sudoku-first-clear sticker): the GDP gives sticker sudoku-first-clear through achievement first-clear:sudoku once
    // gamification has item-type rewards (separate FEATURE GDP). Sudoku does not hand out the sticker itself.
  }
  return { stars, score, firstClear: !!grant };
}
