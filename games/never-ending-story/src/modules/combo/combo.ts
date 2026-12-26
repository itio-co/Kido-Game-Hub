/**
 * combo: central, theme-agnostic combo engine for every minigame (kido story nes-combo-module).
 * Pure state: no UI, no i18n, no clock of its own. The caller passes `nowMs` (e.g. performance.now()).
 *
 * Rules (same as Meawdoku's combo, which this module was extracted from):
 * - The first counted hit starts combo x1 (+0). The next counted hit before the decay runs out raises it to
 *   x2, x3, ... A hit after the decay ran out starts again at x1.
 * - The decay running out, or a break (a mistake), drops the combo to 0 but keeps the bonus earned and the
 *   best combo of this run.
 * - Bonuses are positive only: a negative step or tier bonus counts as 0, so a broken combo never costs points.
 * - decaySec 0 turns the combo off.
 *
 * Configurable per game: decay window (fixed, or per combo via `decaySecFor`), bonus curve (`step` or
 * `tiers`), optional combo cap, and praise tiers.
 */

export type ComboTier = {
  /** Lowest combo that reaches this tier. */
  min: number;
  /** Praise word shown for this tier (e.g. "Great"). Same word in every locale unless the game maps it. */
  label: string;
  /** Optional positive bonus for a hit that lands on this combo or higher (tiers mode). */
  bonus?: number;
};

export type ComboBonus =
  /** x1 = 0, x2 = one step, x3 = two steps, ... i.e. (combo - 1) * stepPoints. Meawdoku's rule. */
  | { mode: 'step'; stepPoints: number }
  /** Bonus of the highest tier whose `min` <= combo (0 below the first tier). */
  | { mode: 'tiers'; tiers: readonly ComboTier[] };

export type ComboConfig = {
  /** Decay window in seconds. 0 turns the combo off. Ignored for the window length when `decaySecFor` is set. */
  decaySec: number;
  /** Optional decay window per combo, so later combos can be shorter or longer. Falls back to `decaySec` when it returns <= 0. */
  decaySecFor?: (combo: number) => number;
  /** Bonus curve. Default: step of 0 (count combos, award nothing). */
  bonus?: ComboBonus;
  /** Highest combo counted (further hits stay at the cap and earn the cap's bonus). No cap when unset or < 1. */
  cap?: number;
  /** Praise tiers. Default: the arcade tiers (x2 Great ... x7+ Insane). */
  tiers?: readonly ComboTier[];
};

export type ComboState = {
  /** Current combo (0 = none). */
  combo: number;
  /** When the current combo runs out, on the caller's clock. null when there is no combo or while paused. */
  expiresAtMs: number | null;
  /** Decay time left while paused. null while running. */
  pausedLeftMs: number | null;
  /** Combo bonus earned in this run so far. Never goes down during the run. */
  bonusTotal: number;
  /** Best combo reached in this run. */
  maxCombo: number;
  /** Bonus of the latest hit, for a short "+50" pop. 0 when the latest hit gave nothing. */
  lastBonus: number;
};

/** Arcade praise tiers: x2 Great, x3 Perfect, x4 Excellent, x5 Unbelievable, x6 Unreal, x7 and up Insane. */
export const ARCADE_TIERS: readonly ComboTier[] = [
  { min: 2, label: 'Great' },
  { min: 3, label: 'Perfect' },
  { min: 4, label: 'Excellent' },
  { min: 5, label: 'Unbelievable' },
  { min: 6, label: 'Unreal' },
  { min: 7, label: 'Insane' },
];

const nonNeg = (n: unknown): number => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : 0);

export const newCombo = (): ComboState => ({ combo: 0, expiresAtMs: null, pausedLeftMs: null, bonusTotal: 0, maxCombo: 0, lastBonus: 0 });

export const comboEnabled = (c: ComboConfig): boolean => nonNeg(c.decaySec) > 0;

/** Decay window in ms for a combo (0 when the combo is off). */
export function comboWindowMs(c: ComboConfig, combo: number): number {
  if (!comboEnabled(c)) return 0;
  const per = c.decaySecFor ? nonNeg(c.decaySecFor(combo)) : 0;
  return (per > 0 ? per : nonNeg(c.decaySec)) * 1000;
}

/** Positive bonus for a hit that reaches `combo`. x1 and below give 0. */
export function comboBonusFor(combo: number, c: ComboConfig): number {
  if (combo < 2 || !c.bonus) return 0;
  if (c.bonus.mode === 'step') return (combo - 1) * nonNeg(c.bonus.stepPoints);
  let best: ComboTier | null = null;
  for (const t of c.bonus.tiers) if (t.min <= combo && (!best || t.min > best.min)) best = t;
  return best ? nonNeg(best.bonus) : 0;
}

/** Praise tier reached by a combo, or null below the first tier. */
export function comboTierFor(combo: number, tiers: readonly ComboTier[] = ARCADE_TIERS): ComboTier | null {
  let best: ComboTier | null = null;
  for (const t of tiers) if (t.min <= combo && (!best || t.min > best.min)) best = t;
  return best;
}

/** Praise word for a combo, or null below the first tier. */
export function comboLabelFor(combo: number, tiers: readonly ComboTier[] = ARCADE_TIERS): string | null {
  return comboTierFor(combo, tiers)?.label ?? null;
}

const drop = (s: ComboState): ComboState => (s.combo === 0 && s.expiresAtMs === null && s.pausedLeftMs === null && s.lastBonus === 0
  ? s
  : { ...s, combo: 0, expiresAtMs: null, pausedLeftMs: null, lastBonus: 0 });

/** Decay time left now (0 when there is no combo). */
export function comboLeftMs(s: ComboState, nowMs: number): number {
  if (s.combo <= 0) return 0;
  if (s.pausedLeftMs !== null) return Math.max(0, s.pausedLeftMs);
  if (s.expiresAtMs === null) return 0;
  return Math.max(0, s.expiresAtMs - nowMs);
}

/** Call as time passes: when the decay has run out the combo drops to 0. Paused combos never run out. */
export function expireCombo(s: ComboState, nowMs: number): ComboState {
  if (s.combo <= 0 || s.pausedLeftMs !== null || s.expiresAtMs === null) return s;
  return nowMs >= s.expiresAtMs ? drop(s) : s;
}

/**
 * A counted hit (e.g. a right placement). `skip` boards (a lesson / tutorial) never count.
 * Returns the same object when nothing counts, so callers can detect a change by identity.
 */
export function comboHit(s: ComboState, c: ComboConfig, nowMs: number, skip = false): ComboState {
  if (skip || !comboEnabled(c)) return s;
  const live = expireCombo(s, nowMs);
  let combo = live.combo > 0 && comboLeftMs(live, nowMs) > 0 ? live.combo + 1 : 1;
  if (c.cap !== undefined && c.cap >= 1) combo = Math.min(combo, Math.floor(c.cap));
  const bonus = comboBonusFor(combo, c);
  return {
    combo,
    expiresAtMs: nowMs + comboWindowMs(c, combo),
    pausedLeftMs: null,
    bonusTotal: live.bonusTotal + bonus,
    maxCombo: Math.max(live.maxCombo, combo),
    lastBonus: bonus,
  };
}

/** A break (a mistake): the combo drops to 0, earned bonus and best combo stay. */
export function comboBreak(s: ComboState): ComboState {
  return drop(s);
}

/** Freeze the decay (sheet open, tab hidden, rotate overlay, game over). */
export function pauseCombo(s: ComboState, nowMs: number): ComboState {
  if (s.combo <= 0 || s.pausedLeftMs !== null || s.expiresAtMs === null) return s;
  const left = s.expiresAtMs - nowMs;
  if (left <= 0) return drop(s);
  return { ...s, expiresAtMs: null, pausedLeftMs: left };
}

/** Continue a frozen decay from where it stopped. */
export function resumeCombo(s: ComboState, nowMs: number): ComboState {
  if (s.pausedLeftMs === null) return s;
  if (s.combo <= 0 || s.pausedLeftMs <= 0) return drop(s);
  return { ...s, expiresAtMs: nowMs + s.pausedLeftMs, pausedLeftMs: null };
}

/** Share of the decay still left, 1 -> 0, for a shrinking bar or ring. */
export function comboFraction(s: ComboState, c: ComboConfig, nowMs: number): number {
  if (!comboEnabled(c) || s.combo <= 0) return 0;
  const window = comboWindowMs(c, s.combo);
  if (window <= 0) return 0;
  return Math.max(0, Math.min(1, comboLeftMs(s, nowMs) / window));
}

/**
 * Score multiplier a game may apply while a combo is live: 1 with no combo, otherwise 1 + (combo - 1) * perStep,
 * never above `max` when given. Always >= 1, so a combo only ever raises a score.
 */
export function comboMultiplier(combo: number, perStep = 0.5, max?: number): number {
  if (combo < 1) return 1;
  const m = 1 + (combo - 1) * nonNeg(perStep);
  return max !== undefined && max >= 1 ? Math.min(m, max) : m;
}

/** Restore a saved run's earned bonus and best combo with no live combo (after a reload the decay is gone). */
export function restoreCombo(saved: { bonusTotal?: number; maxCombo?: number }): ComboState {
  return { ...newCombo(), bonusTotal: nonNeg(saved.bonusTotal), maxCombo: Math.floor(nonNeg(saved.maxCombo)) };
}
