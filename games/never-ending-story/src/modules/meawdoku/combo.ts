/**
 * Combo + decay time of Meawdoku (kido story nes-meawdoku-combo-decay). Since meawdoku 0.1.6 the engine lives in the
 * central `combo` module (kido story nes-combo-module); this file only maps Meawdoku's profile policy
 * (`comboDecaySec`, `comboStepPoints`) onto it and keeps Meawdoku's field names, so gameplay is unchanged.
 */

import {
  comboBreak as centralBreak, comboEnabled, comboFraction as centralFraction, comboHit as centralHit,
  comboLabelFor as centralLabelFor, comboLeftMs as centralLeftMs, expireCombo as centralExpire,
  newCombo as centralNew, pauseCombo as centralPause, resumeCombo as centralResume,
  type ComboConfig, type ComboState as CentralState,
} from '../combo/combo.ts';

export type ComboPolicy = { comboDecaySec: number; comboStepPoints: number };

export type ComboState = {
  /** Current combo (0 = none). */
  combo: number;
  /** When the current combo runs out, on the caller's clock. null when there is no combo or while paused. */
  expiresAtMs: number | null;
  /** Decay time left while paused (rules sheet, hidden tab, rotate overlay). null while running. */
  pausedLeftMs: number | null;
  /** Combo bonus earned on this board so far. Never goes down on this board. */
  comboBonusTotal: number;
  /** Best combo reached on this board. */
  maxCombo: number;
  /** Bonus of the latest step, for the short "+50" pop. 0 when the latest step gave nothing. */
  lastStepBonus: number;
};

const configOf = (p: ComboPolicy): ComboConfig => ({
  decaySec: p.comboDecaySec,
  bonus: { mode: 'step', stepPoints: p.comboStepPoints },
});

const toMeawdoku = (s: CentralState): ComboState => ({
  combo: s.combo, expiresAtMs: s.expiresAtMs, pausedLeftMs: s.pausedLeftMs,
  comboBonusTotal: s.bonusTotal, maxCombo: s.maxCombo, lastStepBonus: s.lastBonus,
});

const toCentral = (s: ComboState): CentralState => ({
  combo: s.combo, expiresAtMs: s.expiresAtMs, pausedLeftMs: s.pausedLeftMs,
  bonusTotal: s.comboBonusTotal, maxCombo: s.maxCombo, lastBonus: s.lastStepBonus,
});

/**
 * Map a central result back. The central engine returns its input object when nothing changed; keep the caller's
 * object then, because MeawdokuStage detects changes by identity (`next !== combo`).
 */
const back = (before: ComboState, input: CentralState, out: CentralState): ComboState => (out === input ? before : toMeawdoku(out));

export const newCombo = (): ComboState => toMeawdoku(centralNew());

export const comboOn = (p: ComboPolicy): boolean => comboEnabled(configOf(p));

/** Bonus of reaching combo xN: x1 = 0, x2 = one step, x3 = two steps, … */
export const comboStepBonus = (combo: number, stepPoints: number): number =>
  combo >= 2 ? (combo - 1) * Math.max(0, stepPoints) : 0;

/** Decay time left now (0 when there is no combo). */
export function comboLeftMs(s: ComboState, nowMs: number): number {
  return centralLeftMs(toCentral(s), nowMs);
}

/** A valid cat was placed. `tutorial` boards never count. */
export function comboOnCat(s: ComboState, p: ComboPolicy, nowMs: number, tutorial = false): ComboState {
  const input = toCentral(s);
  return back(s, input, centralHit(input, configOf(p), nowMs, tutorial));
}

/** A wrong cat (a mackerel lost): the combo drops to 0, earned bonus stays. */
export function comboOnMistake(s: ComboState): ComboState {
  const input = toCentral(s);
  return back(s, input, centralBreak(input));
}

/** Call as time passes: when the decay has run out the combo drops to 0. Paused combos never run out. */
export function expireCombo(s: ComboState, nowMs: number): ComboState {
  const input = toCentral(s);
  return back(s, input, centralExpire(input, nowMs));
}

/** Freeze the decay (rules / info sheet open, tab hidden, rotate overlay, game over). */
export function pauseCombo(s: ComboState, nowMs: number): ComboState {
  const input = toCentral(s);
  return back(s, input, centralPause(input, nowMs));
}

/** Continue a frozen decay from where it stopped. */
export function resumeCombo(s: ComboState, nowMs: number): ComboState {
  const input = toCentral(s);
  return back(s, input, centralResume(input, nowMs));
}

/** Share of the decay still left, 1 → 0, for the shrinking bar. */
export function comboFraction(s: ComboState, p: ComboPolicy, nowMs: number): number {
  return centralFraction(toCentral(s), configOf(p), nowMs);
}

/**
 * Arcade callout for a combo, the same English word in every locale:
 * x2 Great, x3 Perfect, x4 Excellent, x5 Unbelievable, x6 Unreal, x7 and up Insane. Below x2 there is none.
 */
export function comboLabelFor(combo: number): string | null {
  return centralLabelFor(combo);
}
