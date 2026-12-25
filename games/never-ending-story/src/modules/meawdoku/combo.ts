/**
 * Combo + decay time of Meawdoku (kido story nes-meawdoku-combo-decay). Pure state, no UI and no clock of its own:
 * the caller passes `nowMs`. Only a valid cat placement counts. The first valid cat starts Combo x1 (+0); the next
 * valid cat before the decay runs out raises it to x2 (+comboStepPoints), x3 (+2 steps) and so on. The decay running
 * out, or a mistake (a lost mackerel), drops the combo to 0 but keeps the bonus and the best combo of this board.
 * comboDecaySec 0 turns the combo off. The lesson board never counts.
 */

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

export const newCombo = (): ComboState => ({ combo: 0, expiresAtMs: null, pausedLeftMs: null, comboBonusTotal: 0, maxCombo: 0, lastStepBonus: 0 });

export const comboOn = (p: ComboPolicy): boolean => p.comboDecaySec > 0;

/** Bonus of reaching combo xN: x1 = 0, x2 = one step, x3 = two steps, … */
export const comboStepBonus = (combo: number, stepPoints: number): number => (combo >= 2 ? (combo - 1) * Math.max(0, stepPoints) : 0);

const drop = (s: ComboState): ComboState => (s.combo === 0 && s.expiresAtMs === null && s.pausedLeftMs === null && s.lastStepBonus === 0
  ? s
  : { ...s, combo: 0, expiresAtMs: null, pausedLeftMs: null, lastStepBonus: 0 });

/** Decay time left now (0 when there is no combo). */
export function comboLeftMs(s: ComboState, nowMs: number): number {
  if (s.combo <= 0) return 0;
  if (s.pausedLeftMs !== null) return Math.max(0, s.pausedLeftMs);
  if (s.expiresAtMs === null) return 0;
  return Math.max(0, s.expiresAtMs - nowMs);
}

/** A valid cat was placed. `tutorial` boards never count. */
export function comboOnCat(s: ComboState, p: ComboPolicy, nowMs: number, tutorial = false): ComboState {
  if (tutorial || !comboOn(p)) return s;
  const live = expireCombo(s, nowMs);
  const combo = live.combo > 0 && comboLeftMs(live, nowMs) > 0 ? live.combo + 1 : 1;
  const bonus = comboStepBonus(combo, p.comboStepPoints);
  return {
    combo,
    expiresAtMs: nowMs + p.comboDecaySec * 1000,
    pausedLeftMs: null,
    comboBonusTotal: live.comboBonusTotal + bonus,
    maxCombo: Math.max(live.maxCombo, combo),
    lastStepBonus: bonus,
  };
}

/** A wrong cat (a mackerel lost): the combo drops to 0, earned bonus stays. */
export function comboOnMistake(s: ComboState): ComboState {
  return drop(s);
}

/** Call as time passes: when the decay has run out the combo drops to 0. Paused combos never run out. */
export function expireCombo(s: ComboState, nowMs: number): ComboState {
  if (s.combo <= 0 || s.pausedLeftMs !== null || s.expiresAtMs === null) return s;
  return nowMs >= s.expiresAtMs ? drop(s) : s;
}

/** Freeze the decay (rules / info sheet open, tab hidden, rotate overlay, game over). */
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

/** Share of the decay still left, 1 → 0, for the shrinking bar. */
export function comboFraction(s: ComboState, p: ComboPolicy, nowMs: number): number {
  if (!comboOn(p)) return 0;
  return Math.max(0, Math.min(1, comboLeftMs(s, nowMs) / (p.comboDecaySec * 1000)));
}

/**
 * Arcade callout for a combo, the same English word in every locale:
 * x2 Great, x3 Perfect, x4 Excellent, x5 Unbelievable, x6 Unreal, x7 and up Insane. Below x2 there is none.
 */
export function comboLabelFor(combo: number): string | null {
  if (combo < 2) return null;
  if (combo === 2) return 'Great';
  if (combo === 3) return 'Perfect';
  if (combo === 4) return 'Excellent';
  if (combo === 5) return 'Unbelievable';
  if (combo === 6) return 'Unreal';
  return 'Insane';
}
