/**
 * Rule sets of Meawdoku on the generic rules module (GAME-0014 section 12.2), per difficulty scope.
 * meawdoku:stars gives 0–3 (0 on a loss). meawdoku:score gives the base score; the time / mistake / hint
 * deductions are code (rules has no formulas). God tunes both on the Rules page.
 */
import type { Facts, MetricSpec } from '../rules/engine.ts';
import { evaluateRuleSet, registerRuleSet } from '../rules/registry.ts';
import type { Difficulty } from './generator.ts';

const on = (th: string, en: string) => ({ th, en });
export const MEAWDOKU_METRICS: readonly MetricSpec[] = [
  { id: 'won', type: 'boolean', label: on('ชนะ', 'Won') },
  { id: 'timeSec', better: 'lower', min: 0, integer: true, label: on('เวลา', 'Time'), unit: on('วินาที', 's') },
  { id: 'mistakes', better: 'lower', min: 0, integer: true, label: on('ครั้งที่ผิด', 'Mistakes'), unit: on('ครั้ง', 'mistakes') },
  { id: 'livesLeft', better: 'higher', min: 0, integer: true, label: on('ชีวิตที่เหลือ', 'Lives left'), unit: on('ตัว', 'lives') },
  { id: 'hintsUsed', better: 'lower', min: 0, integer: true, label: on('คำใบ้ที่ใช้', 'Hints used'), unit: on('ครั้ง', 'hints') },
  { id: 'hintsShown', better: 'lower', min: 0, integer: true, label: on('คำใบ้ที่เปิดดู', 'Hints shown'), unit: on('ครั้ง', 'hints') },
  { id: 'size', better: 'higher', min: 4, max: 10, integer: true, label: on('ขนาดกระดาน', 'Board size') },
];
const SCOPES: readonly Difficulty[] = ['easy', 'normal', 'hard'];
/** Provisional 3-star times (easy 3 min, normal 6 min, hard 10 min). God can change them. */
export const STAR_TIME_SEC: Record<Difficulty, number> = { easy: 180, normal: 360, hard: 600 };
export const SCORE_BASE: Record<Difficulty, number> = { easy: 1000, normal: 2000, hard: 3000 };
export const SCORE_COST = { perSec: 1, perMistake: 100, perHint: 100 } as const;

const scopeOf = (s?: string): Difficulty => (SCOPES.includes(s as Difficulty) ? (s as Difficulty) : 'normal');

export const meawdokuStars = registerRuleSet({
  id: 'meawdoku:stars', group: 'meawdoku', label: on('เหมียวดูกุ: ดาว', 'Meawdoku: stars'),
  metrics: MEAWDOKU_METRICS, outcomes: [3, 2, 1, 0], scopes: SCOPES,
  outcomeLabel: (o, l) => (l === 'th' ? o + ' ดาว' : o + ' stars'),
  defaults: (scope) => ({
    rules: [
      { when: { metric: 'won', op: '==', value: false }, then: 0 },
      { when: { all: [{ metric: 'hintsUsed', op: '<=', value: 0 }, { metric: 'mistakes', op: '<=', value: 0 }, { metric: 'timeSec', op: '<=', value: STAR_TIME_SEC[scopeOf(scope)] }] }, then: 3 },
      { when: { all: [{ metric: 'hintsUsed', op: '<=', value: 1 }, { metric: 'mistakes', op: '<=', value: 1 }] }, then: 2 },
    ],
    otherwise: 1,
  }),
});

export const meawdokuScore = registerRuleSet({
  id: 'meawdoku:score', group: 'meawdoku', label: on('เหมียวดูกุ: คะแนนตั้งต้น', 'Meawdoku: base score'),
  metrics: MEAWDOKU_METRICS, outcomes: [0, 500, 1000, 1500, 2000, 2500, 3000, 4000, 5000], scopes: SCOPES,
  defaults: (scope) => ({ rules: [{ when: { metric: 'won', op: '==', value: false }, then: 0 }], otherwise: SCORE_BASE[scopeOf(scope)] }),
});

const factsScope = (f: Facts): Difficulty => scopeOf(typeof f.difficulty === 'string' ? f.difficulty : undefined);

export function starsFor(f: Facts): number {
  return Number(evaluateRuleSet('meawdoku:stars', f, factsScope(f))) || 0;
}
/** Score the run would get if it ended now as a win (the HUD while playing). */
export function liveScore(f: Facts): number {
  return scoreFor({ ...f, won: true });
}
export function scoreFor(f: Facts): number {
  const base = Number(evaluateRuleSet('meawdoku:score', f, factsScope(f))) || 0;
  if (!base) return 0;
  const n = (k: string) => (typeof f[k] === 'number' ? (f[k] as number) : 0);
  const combo = Math.max(0, n('comboBonus'))
  return Math.max(0, Math.round(base - n('timeSec') * SCORE_COST.perSec - n('mistakes') * SCORE_COST.perMistake - n('hintsUsed') * SCORE_COST.perHint + combo));
}
