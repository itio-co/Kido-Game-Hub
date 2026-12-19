/**
 * Rule sets for Quiz Dash (GAME-0012 §10.1) on the common `rules` module (0.1.0).
 * - `quiz-dash:stars`: 0–3 stars based on accuracyPct (finished required for >=1 star)
 * - `quiz-dash:tier`: praise tier based on accuracyPct
 */
import type { Facts, MetricSpec } from '../rules/engine.ts';
import { evaluateRuleSet, registerRuleSet } from '../rules/registry.ts';

const on = (th: string, en: string) => ({ th, en });

export const QUIZ_DASH_METRICS: readonly MetricSpec[] = [
  { id: 'finished', type: 'boolean', label: on('จบชุด', 'Finished') },
  { id: 'correct', better: 'higher', min: 0, max: 500, integer: true, label: on('ตอบถูก', 'Correct') },
  { id: 'total', min: 1, max: 500, integer: true, label: on('จำนวนข้อ', 'Total questions') },
  { id: 'accuracyPct', better: 'higher', min: 0, max: 100, label: on('ความแม่นยำ (%)', 'Accuracy (%)'), unit: on('%', '%') },
  { id: 'score', better: 'higher', min: 0, max: 500000, integer: true, label: on('คะแนนรวม', 'Total score') },
  { id: 'scorePct', better: 'higher', min: 0, max: 100, label: on('คะแนน (%)', 'Score (%)'), unit: on('%', '%') },
  { id: 'bestStreak', better: 'higher', min: 0, max: 500, integer: true, label: on('ถูกติดกันสูงสุด', 'Best streak') },
  { id: 'avgAnswerMs', better: 'lower', min: 0, max: 120000, integer: true, label: on('เวลาตอบเฉลี่ย (ms)', 'Avg answer time (ms)'), unit: on('ms', 'ms') },
  { id: 'rank', better: 'lower', min: 1, max: 100, integer: true, label: on('อันดับ', 'Rank') },
  { id: 'players', min: 1, max: 100, integer: true, label: on('จำนวนผู้เล่น', 'Players') },
];

export const quizDashStars = registerRuleSet({
  id: 'quiz-dash:stars',
  group: 'quiz-dash',
  label: on('ศึกตอบไว: ดาว', 'Quiz Dash: stars'),
  metrics: QUIZ_DASH_METRICS,
  outcomes: [3, 2, 1, 0],
  outcomeLabel: (o, l) => (l === 'th' ? `${o} ดาว` : `${o} stars`),
  defaults: () => ({
    rules: [
      { when: { metric: 'finished', op: '==', value: false }, then: 0 },
      { when: { metric: 'accuracyPct', op: '>=', value: 90 }, then: 3 },
      { when: { metric: 'accuracyPct', op: '>=', value: 70 }, then: 2 },
    ],
    otherwise: 1,
  }),
});

export type QuizDashTier = 'brilliant' | 'great' | 'good' | 'tryAgain';

export const quizDashTier = registerRuleSet({
  id: 'quiz-dash:tier',
  group: 'quiz-dash',
  label: on('ศึกตอบไว: ระดับผล', 'Quiz Dash: result tier'),
  metrics: QUIZ_DASH_METRICS,
  outcomes: ['brilliant', 'great', 'good', 'tryAgain'],
  outcomeLabel: (o, l) => {
    const map: Record<string, { th: string; en: string }> = {
      brilliant: { th: 'เก่งมาก!', en: 'Brilliant!' },
      great: { th: 'ดีมาก!', en: 'Great!' },
      good: { th: 'ใช้ได้เลย', en: 'Good job' },
      tryAgain: { th: 'ลองอีกครั้งนะ', en: 'Try again' },
    };
    return map[String(o)]?.[l] ?? String(o);
  },
  defaults: () => ({
    rules: [
      { when: { metric: 'finished', op: '==', value: false }, then: 'tryAgain' },
      { when: { metric: 'accuracyPct', op: '>=', value: 90 }, then: 'brilliant' },
      { when: { metric: 'accuracyPct', op: '>=', value: 70 }, then: 'great' },
      { when: { metric: 'accuracyPct', op: '>=', value: 40 }, then: 'good' },
    ],
    otherwise: 'tryAgain',
  }),
});

export function starsFor(f: Facts): number {
  return Number(evaluateRuleSet('quiz-dash:stars', f)) || 0;
}

export function tierFor(f: Facts): QuizDashTier {
  const v = String(evaluateRuleSet('quiz-dash:tier', f) ?? 'tryAgain');
  if (v === 'brilliant' || v === 'great' || v === 'good') return v;
  return 'tryAgain';
}
