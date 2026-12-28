/**
 * End-of-run events & first-clear recording for Quiz Dash (GAME-0012 §10.2).
 */
import { defineMinigame } from '../minigame-core/define.ts';
import { publishResult } from '../minigame-core/resultEvent.ts';
import type { QuizRunFacts } from './engine.ts';
import { starsFor, tierFor, type QuizDashTier } from './ruleSets.ts';

export const GAME_ID = 'quiz-dash';
defineMinigame({ id: GAME_ID, kind: 'minigame', modes: ['practice'] });

export type QuizDashEvent =
  | {
      type: 'quiz-dash.run_finished';
      mode: 'solo' | 'live' | 'pass';
      deck: string;
      profile: string;
      correct: number;
      total: number;
      score: number;
      bestStreak: number;
      stars: number;
      tier: QuizDashTier;
      rank: number;
      players: number;
    }
  | {
      type: 'quiz-dash.first_clear';
      mode: 'solo' | 'live' | 'pass';
      deck: string;
    };

const handlers = new Set<(e: QuizDashEvent) => void>();

export function onQuizDashEvent(h: (e: QuizDashEvent) => void): () => void {
  handlers.add(h);
  return () => {
    handlers.delete(h);
  };
}

function emit(e: QuizDashEvent): void {
  for (const h of handlers) {
    try {
      h(e);
    } catch {
      /* listener error must not break game */
    }
  }
}

export function finishRun(
  facts: QuizRunFacts,
  puzzle?: string,
): { stars: number; tier: QuizDashTier; firstClear: boolean } {
  const f = facts as unknown as Record<string, string | number | boolean>;
  const stars = facts.finished ? starsFor(f) : 0;
  const tier = tierFor(f);
  emit({
    type: 'quiz-dash.run_finished',
    mode: facts.mode,
    deck: facts.deck,
    profile: facts.profile,
    correct: facts.correct,
    total: facts.total,
    score: facts.score,
    bestStreak: facts.bestStreak,
    stars,
    tier,
    rank: facts.rank,
    players: facts.players,
  });
  const grant = publishResult({
    game: GAME_ID,
    won: facts.finished,
    stars,
    hints: 0,
    ms: facts.avgAnswerMs * facts.total,
    ...(puzzle ? { puzzle } : {}),
  });
  if (grant) {
    emit({ type: 'quiz-dash.first_clear', mode: facts.mode, deck: facts.deck });
  }
  return { stars, tier, firstClear: !!grant };
}
