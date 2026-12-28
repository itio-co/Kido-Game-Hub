/**
 * End-of-run events & first-clear recording for Quiz Dash (GAME-0012 §10.2).
 */
import { defineMinigame } from '../minigame-core/define.ts';
import { publishResult } from '../minigame-core/resultEvent.ts';
import { maxPossibleScore, type QuizRunFacts } from './engine.ts';
import type { RoomSnapshot } from '../rooms/protocol.ts';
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

/**
 * Live room: feed every snapshot. When the room reaches the podium, this client reports its own run once.
 * A host who does not play, and a client that first saw the room already on the podium, report nothing.
 * A restarted room reports its next round again.
 */
export function createLiveReporter(): (snap: RoomSnapshot) => boolean {
  let playing: string | null = null;
  return (snap) => {
    if (snap.phase === 'lobby' || snap.phase === 'question' || snap.phase === 'reveal' || snap.phase === 'board') {
      playing = snap.code;
      return false;
    }
    if (snap.phase !== 'podium' || playing !== snap.code) return false;
    playing = null;
    const me = snap.participants.find((p) => p.id === snap.selfId);
    if (!me || ((me.isHost || snap.selfIsHost) && !snap.config.hostPlays)) return false;
    const total = Math.max(1, snap.totalQuestions);
    const accuracyPct = Math.round((me.correctCount / total) * 100);
    const maxScore = maxPossibleScore(snap.config, snap.totalQuestions);
    finishRun({
      finished: true,
      mode: 'live',
      correct: me.correctCount,
      total: snap.totalQuestions,
      accuracyPct,
      score: me.score,
      scorePct: maxScore > 0 ? Math.min(100, Math.round((me.score / maxScore) * 100)) : accuracyPct,
      bestStreak: me.bestStreak,
      avgAnswerMs: Math.round(me.totalAnswerMs / total),
      profile: snap.config.profileId,
      deck: snap.config.deckId,
      rank: me.rank,
      players: snap.participants.length,
    }, snap.config.deckId);
    return true;
  };
}
