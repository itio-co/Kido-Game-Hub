/**
 * Rule sets of Sudoku on the generic rules module (GDP section 10.2), per difficulty scope. God tunes them on the Rules page.
 * sudoku:stars gives 0-3 (0 on a loss). sudoku:score gives the base score of the difficulty; the time / mistake / hint
 * deductions are code (rules has no formulas). v1 shows only stars; the score goes with the run_finished event.
 */
import type { Facts, MetricSpec } from '../rules/engine.ts';
import { evaluateRuleSet, registerRuleSet } from '../rules/registry.ts';
import type { Difficulty } from './generator.ts';

const on = (th: string, en: string) => ({ th, en });
export const SUDOKU_METRICS: readonly MetricSpec[] = [
  { id: 'won', type: 'boolean', label: on('ชนะ', 'Won') },
  { id: 'timeSec', better: 'lower', min: 0, integer: true, label: on('เวลา', 'Time'), unit: on('วินาที', 's') },
  { id: 'mistakes', better: 'lower', min: 0, integer: true, label: on('ครั้งที่ผิด', 'Mistakes'), unit: on('ครั้ง', 'mistakes') },
  { id: 'hintsUsed', better: 'lower', min: 0, integer: true, label: on('คำใบ้ที่ใช้', 'Hints used'), unit: on('ครั้ง', 'hints') },
  { id: 'hintsShown', better: 'lower', min: 0, integer: true, label: on('คำใบ้ที่เปิดดู', 'Hints shown'), unit: on('ครั้ง', 'hints') },
];
const SCOPES: readonly Difficulty[] = ['easy', 'normal', 'hard'];
/** Time for 3 stars per difficulty (provisional: the GDP says "within the level's time" without numbers). */
export const STAR_TIME_SEC: Record<Difficulty, number> = { easy: 600, normal: 900, hard: 1500 };
/** Base score per difficulty and the deductions (provisional numbers, hidden in v1). */
export const SCORE_BASE: Record<Difficulty, number> = { easy: 1000, normal: 2000, hard: 3000 };
export const SCORE_COST = { perSec: 1, perMistake: 50, perHint: 100 } as const;

const scopeOf = (s?: string): Difficulty => (SCOPES.includes(s as Difficulty) ? (s as Difficulty) : 'normal');

export const sudokuStars = registerRuleSet({
  id: 'sudoku:stars', group: 'sudoku', label: on('ซูโดกุ: ดาว', 'Sudoku: stars'),
  metrics: SUDOKU_METRICS, outcomes: [3, 2, 1, 0], scopes: SCOPES,
  outcomeLabel: (o, l) => (l === 'th' ? o + ' ดาว' : o + ' stars'),
  defaults: (scope) => ({
    rules: [
      { when: { metric: 'won', op: '==', value: false }, then: 0 },
      { when: { all: [{ metric: 'hintsUsed', op: '<=', value: 0 }, { metric: 'mistakes', op: '<=', value: 0 }, { metric: 'timeSec', op: '<=', value: STAR_TIME_SEC[scopeOf(scope)] }] }, then: 3 },
      { when: { all: [{ metric: 'hintsUsed', op: '<=', value: 1 }, { metric: 'mistakes', op: '<=', value: 2 }] }, then: 2 },
    ],
    otherwise: 1,
  }),
});

export const sudokuScore = registerRuleSet({
  id: 'sudoku:score', group: 'sudoku', label: on('ซูโดกุ: คะแนนตั้งต้น (ยังไม่แสดง)', 'Sudoku: base score (not shown yet)'),
  metrics: SUDOKU_METRICS, outcomes: [0, 500, 1000, 1500, 2000, 2500, 3000, 4000, 5000], scopes: SCOPES,
  defaults: (scope) => ({ rules: [{ when: { metric: 'won', op: '==', value: false }, then: 0 }], otherwise: SCORE_BASE[scopeOf(scope)] }),
});

const factsScope = (f: Facts): Difficulty => scopeOf(typeof f.difficulty === 'string' ? f.difficulty : undefined);

export function starsFor(f: Facts): number {
  return Number(evaluateRuleSet('sudoku:stars', f, factsScope(f))) || 0;
}
export function scoreFor(f: Facts): number {
  const base = Number(evaluateRuleSet('sudoku:score', f, factsScope(f))) || 0;
  if (!base) return 0;
  const n = (k: string) => (typeof f[k] === 'number' ? (f[k] as number) : 0);
  return Math.max(0, Math.round(base - n('timeSec') * SCORE_COST.perSec - n('mistakes') * SCORE_COST.perMistake - n('hintsUsed') * SCORE_COST.perHint));
}
