/**
 * End of a Meawdoku run (GAME-0014 section 12.3): stars and score from the rule sets, meawdoku.run_finished /
 * meawdoku.first_clear, publishResult({ game: 'meawdoku', won }) through minigame-core (first-clear:meawdoku), and the shared result bus.
 * A lesson board does not call this.
 */
import { defineMinigame } from '../minigame-core/define.ts';
import { publishResult } from '../minigame-core/resultEvent.ts';
import { scoreFor, starsFor, timeBonusFor, timeBonusModeOf, timeBonusTierFor, type SpeedTier, type TimeBonusMode } from './ruleSets.ts';

export const GAME_ID = 'meawdoku';
defineMinigame({ id: GAME_ID, kind: 'minigame', modes: ['practice', 'challenge'] });

export type RunFacts = {
  won: boolean; timeSec: number; mistakes: number; livesLeft: number | null; hintsUsed: number; hintsShown: number;
  difficulty: string; size: number; profile: string;
  /** Profile time-bonus mode. Missing = the difficulty default (easy none, normal speed tiers, hard smooth decay). */
  timeBonus?: 'none' | 'speed-tiers' | 'smooth-decay';
  /** Hint quota. null = unlimited. Missing = the difficulty default (easy 5, normal 3, hard 2). */
  maxHints?: number | null;
  comboBonus?: number; maxCombo?: number;
  /** Clean cushions on a win: regions never marked X and never cleared of an X. Missing = 0. */
  cleanCushions?: number;
};
export type MeawdokuEvent =
  | { type: 'meawdoku.run_finished'; won: boolean; difficulty: string; size: number; profile: string; timeSec: number; mistakes: number; livesLeft: number | null; hintsUsed: number; stars: number; score: number }
  | { type: 'meawdoku.first_clear'; difficulty: string; profile: string };

const handlers = new Set<(e: MeawdokuEvent) => void>();
export function onMeawdokuEvent(h: (e: MeawdokuEvent) => void): () => void {
  handlers.add(h);
  return () => { handlers.delete(h); };
}
function emit(e: MeawdokuEvent): void {
  for (const h of handlers) { try { h(e); } catch { /* a listener must not break the game */ } }
}

export function finishRun(f: RunFacts, puzzle?: string): { stars: number; score: number; timeBonus: number; timeBonusMode: TimeBonusMode; timeBonusTier: SpeedTier | null; firstClear: boolean } {
  const stars = f.won ? starsFor(f) : 0;
  const score = scoreFor(f);
  const timeBonus = timeBonusFor(f);
  const timeBonusMode = timeBonusModeOf(f);
  const timeBonusTier = timeBonusTierFor(f);
  emit({
    type: 'meawdoku.run_finished', won: f.won, difficulty: f.difficulty, size: f.size, profile: f.profile,
    timeSec: f.timeSec, mistakes: f.mistakes, livesLeft: f.livesLeft, hintsUsed: f.hintsUsed, stars, score,
  });
  const grant = publishResult({ game: GAME_ID, won: f.won, stars, hints: f.hintsUsed, ms: f.timeSec * 1000, ...(puzzle ? { puzzle } : {}) });
  if (grant) {
    emit({ type: 'meawdoku.first_clear', difficulty: f.difficulty, profile: f.profile });
    // The first-clear sticker waits until gamification can grant an item reward. Meawdoku does not hand out a sticker.
  }
  return { stars, score, timeBonus, timeBonusMode, timeBonusTier, firstClear: !!grant };
}
