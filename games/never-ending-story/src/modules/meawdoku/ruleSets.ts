/**
 * Rule sets of Meawdoku on the generic rules module (GAME-0014 section 12.2), per difficulty scope.
 * meawdoku:stars gives 0–3 (0 on a loss) as a 3-condition checklist: clear the board, no mackerel lost,
 * and the difficulty goal (easy: no hints; normal / hard: no hints and within STAR_TIME_SEC). Each met condition is one star.
 * meawdoku:score gives the base score; the time / mistake / hint
 * deductions are code (rules has no formulas). God tunes both on the Rules page.
 * Time: the profile's timeBonus mode rewards a fast finish and time is never deducted.
 * easy defaults to none, normal to speed-tiers, hard to smooth-decay. perSec is kept for callers and is no longer applied.
 */
import type { Cond, Facts, MetricSpec } from '../rules/engine.ts';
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
  defaults: (scope) => {
    const d = scopeOf(scope);
    const won: Cond = { metric: 'won', op: '==', value: true };
    const clean: Cond = { metric: 'mistakes', op: '<=', value: 0 };
    const noHint: Cond = { metric: 'hintsUsed', op: '<=', value: 0 };
    const goal: Cond = d === 'easy' ? noHint : { all: [noHint, { metric: 'timeSec', op: '<=', value: STAR_TIME_SEC[d] }] };
    return {
      rules: [
        { when: { metric: 'won', op: '==', value: false }, then: 0 },
        { when: { all: [won, clean, goal] }, then: 3 },
        { when: { all: [won, clean] }, then: 2 },
        { when: { all: [won, goal] }, then: 2 },
      ],
      otherwise: 1,
    };
  },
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
/**
 * Score the run would get if it ended now as a win (the HUD while playing).
 * The clean-cushion bonus is awarded only when the board is cleared, so a run still in play does not count it.
 */
export function liveScore(f: Facts): number {
  return scoreFor(f.won === true ? { ...f, won: true } : { ...f, won: true, cleanCushions: 0 });
}
const baseOf = (f: Facts): number => Number(evaluateRuleSet('meawdoku:score', f, factsScope(f))) || 0;

export type TimeBonusMode = 'none' | 'speed-tiers' | 'smooth-decay';
export type SpeedTier = 'full' | 'mid' | 'small' | 'zero';
const MODES: readonly TimeBonusMode[] = ['none', 'speed-tiers', 'smooth-decay'];
/** Default mode of each difficulty's profile: easy none, normal speed tiers, hard smooth decay. */
export const TIME_BONUS_DEFAULT: Record<Difficulty, TimeBonusMode> = { easy: 'none', normal: 'speed-tiers', hard: 'smooth-decay' };
/** Speed-tier bonus as a share of the base score. */
export const SPEED_TIER_SHARE = { full: 0.8, mid: 0.48, small: 0.24, zero: 0 } as const;
/** smooth-decay maximum as a share of the base score (at 0 s). Was 0.5 before the clean-cushion rebalance. */
export const SMOOTH_DECAY_MAX_SHARE = 0.8;

/** Mode in force: the argument, else the fact, else the difficulty default. */
export function timeBonusModeOf(f: Facts, mode?: TimeBonusMode): TimeBonusMode {
  if (mode && MODES.includes(mode)) return mode;
  if (typeof f.timeBonus === 'string' && MODES.includes(f.timeBonus as TimeBonusMode)) return f.timeBonus as TimeBonusMode;
  return TIME_BONUS_DEFAULT[factsScope(f)];
}

const timeOf = (f: Facts): number => (typeof f.timeSec === 'number' ? Math.max(0, f.timeSec) : 0);

/**
 * Speed tier of a finish time against the 3-star time: full at or under 50%, mid at or under 100%,
 * small at or under 150%, otherwise zero. null when the mode is not speed tiers.
 */
export function timeBonusTierFor(f: Facts, mode?: TimeBonusMode): SpeedTier | null {
  if (timeBonusModeOf(f, mode) !== 'speed-tiers') return null;
  const star = STAR_TIME_SEC[factsScope(f)];
  const t = timeOf(f);
  if (t <= star * 0.5) return 'full';
  if (t <= star) return 'mid';
  if (t <= star * 1.5) return 'small';
  return 'zero';
}

/**
 * Time bonus points. smooth-decay: round(maxBonus / (1 + time / halfLife)), maxBonus = 80% of the base,
 * halfLife = half the 3-star time (easy 90 s, normal 180 s, hard 300 s).
 * speed-tiers: 80% / 48% / 24% / 0% of the base. none, or a base of 0 (a loss): 0.
 */
export function timeBonusFor(f: Facts, mode?: TimeBonusMode): number {
  const m = timeBonusModeOf(f, mode);
  const base = baseOf(f);
  if (m === 'none' || !base) return 0;
  if (m === 'speed-tiers') {
    const tier = timeBonusTierFor(f, m) ?? 'zero';
    return Math.round(base * SPEED_TIER_SHARE[tier]);
  }
  const maxBonus = Math.round(base * SMOOTH_DECAY_MAX_SHARE);
  const halfLife = STAR_TIME_SEC[factsScope(f)] / 2;
  return Math.round(maxBonus / (1 + timeOf(f) / halfLife));
}
export type ScoreLineKind = 'base' | 'timeBonus' | 'lives' | 'hints' | 'combo' | 'cleanCushions';
/** One row of the win-dialog score breakdown. `label` is a locale key; `detail` is a speed-tier id; `timeSec` is the clear time shown in the time row. */
export type ScoreLine = { kind: ScoreLineKind; label: string; detail?: SpeedTier; delta: number; count?: number; timeSec?: number };
export type ScoreBreakdown = { lines: ScoreLine[]; total: number; mode: TimeBonusMode };
/** Clean-cushion bonus per clean region (cushion colour) on a win: easy +80, normal +120, hard +150. */
export const CLEAN_CUSHION_BONUS: Record<Difficulty, number> = { easy: 80, normal: 120, hard: 150 };
/** Points for each mackerel still left when the board is cleared. Replaces the old −100 per mistake. */
export const LIFE_BONUS = 100;
/** Points for each hint still left in the board's hint quota. Hints are never deducted. */
export const HINT_BONUS = 100;
/** Default hint quota per difficulty, used when facts do not carry maxHints. */
export const HINT_QUOTA_DEFAULT: Record<Difficulty, number> = { easy: 5, normal: 3, hard: 2 };

/**
 * Itemized score of a win: base, time (the clear time is on this row, even when the mode is none),
 * remaining mackerel (+100 each, omitted when the profile has lives off), hints left (+100 each, or +0 when hints are unlimited), then the total.
 * Nothing is deducted.
 * Rows are data, so a later bonus is one more line. A loss has no rows and total 0.
 * The total is the same number scoreFor returns, including the floor at 0.
 */
export function scoreBreakdownFor(f: Facts): ScoreBreakdown {
  const mode = timeBonusModeOf(f);
  const base = baseOf(f);
  if (!base) return { lines: [], total: 0, mode };
  const n = (k: string) => (typeof f[k] === 'number' ? (f[k] as number) : 0);
  const lines: ScoreLine[] = [{ kind: 'base', label: 'meawdoku.scoreBase', delta: Math.round(base) }];
  const tier = timeBonusTierFor(f, mode);
  const timeLabel = mode === 'none' ? 'meawdoku.scoreTimeOnly' : tier ? 'meawdoku.scoreTimeTier' : 'meawdoku.scoreTimeClock';
  lines.push({
    kind: 'timeBonus', label: timeLabel, ...(tier ? { detail: tier } : {}),
    delta: timeBonusFor(f, mode), timeSec: timeOf(f),
  });
  if (typeof f.livesLeft === 'number') {
    const left = Math.max(0, f.livesLeft);
    lines.push({ kind: 'lives', label: 'meawdoku.scoreLives', delta: left * LIFE_BONUS, count: left });
  }
  const quota = f.maxHints === null ? null : typeof f.maxHints === 'number' ? f.maxHints : HINT_QUOTA_DEFAULT[factsScope(f)];
  if (quota === null) {
    lines.push({ kind: 'hints', label: 'meawdoku.scoreHints', delta: 0, count: n('hintsUsed') });
  } else {
    const left = Math.max(0, quota - n('hintsUsed'));
    lines.push({ kind: 'hints', label: 'meawdoku.scoreHintsLeft', delta: left * HINT_BONUS, count: left });
  }
  // Combo bonus (nes-meawdoku-combo-decay): positive only, a negative value is ignored and never subtracted.
  const combo = Math.max(0, n('comboBonus'));
  const maxCombo = n('maxCombo');
  lines.push({ kind: 'combo', label: maxCombo >= 2 ? 'meawdoku.comboBonusMax' : 'meawdoku.comboBonus', delta: Math.round(combo), count: maxCombo });
  // Clean-cushion bonus (nes-meawdoku-clean-cushion-bonus): positive only, awarded on a win for each region
  // the player never marked X (and never cleared an X from). Missing facts count 0.
  const clean = Math.max(0, Math.floor(n('cleanCushions')));
  lines.push({ kind: 'cleanCushions', label: 'meawdoku.scoreCleanCushions', delta: clean * CLEAN_CUSHION_BONUS[factsScope(f)], count: clean });
  const raw = lines.reduce((sum, line) => sum + line.delta, 0);
  return { lines, total: Math.max(0, Math.round(raw)), mode };
}
export function scoreFor(f: Facts): number {
  return scoreBreakdownFor(f).total;
}

/** Score text with thousands separators: 3600 -> "3,600". */
export function formatScore(n: number): string {
  return Math.round(n).toLocaleString('en-US');
}

/** Target time as short text: whole minutes as minutes, otherwise seconds. */
export function starTimeText(d: Difficulty): { th: string; en: string } {
  const sec = STAR_TIME_SEC[d];
  if (sec % 60 === 0) { const m = sec / 60; return { th: m + ' นาที', en: m + ' min' }; }
  return { th: sec + ' วินาที', en: sec + ' s' };
}

/** Star 3 label: easy asks for no hints; normal / hard also name the target time (e.g. ไม่ใช้คำใบ้และทัน 6 นาที). */
export function goalLabel(d: Difficulty): { th: string; en: string } {
  if (d === 'easy') return on('ไม่ใช้คำใบ้', 'No hints used');
  const t = starTimeText(d);
  return on('ไม่ใช้คำใบ้และทัน ' + t.th, 'No hints & within ' + t.en);
}

/** The three star conditions of a difficulty, for the rules sheet (no run needed). */
export function starConditionsFor(d: Difficulty): { id: StarCheckId; label: { th: string; en: string } }[] {
  return [
    { id: 'clear', label: on('ผ่านกระดาน', 'Board cleared') },
    { id: 'clean', label: on('ไม่เสียปลาทู', 'No mackerel lost') },
    { id: 'goal', label: goalLabel(d) },
  ];
}

export type StarCheckId = 'clear' | 'clean' | 'goal';
export type StarCheck = { id: StarCheckId; label: { th: string; en: string }; earned: boolean };

/**
 * The 3-condition star checklist of one run. Each met condition is one star, so `stars` is 0–3 (0 on a loss).
 * Star 3 is the difficulty goal: easy asks for no hints only (easy is close to a trainer), normal / hard also ask for the target time.
 */
export function starChecklistFor(f: Facts): { items: StarCheck[]; stars: number } {
  const d = factsScope(f);
  const won = f.won === true;
  const noHints = (typeof f.hintsUsed === 'number' ? f.hintsUsed : 0) === 0;
  const inTime = (typeof f.timeSec === 'number' ? f.timeSec : 0) <= STAR_TIME_SEC[d];
  const items: StarCheck[] = [
    { id: 'clear', label: on('ผ่านกระดาน', 'Board cleared'), earned: won },
    { id: 'clean', label: on('ไม่เสียปลาทู', 'No mackerel lost'), earned: won && (typeof f.mistakes === 'number' ? f.mistakes : 0) === 0 },
    {
      id: 'goal',
      label: goalLabel(d),
      earned: won && noHints && (d === 'easy' || inTime),
    },
  ];
  return { items, stars: items.filter((i) => i.earned).length };
}
