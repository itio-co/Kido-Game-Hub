/**
 * Pure start-countdown clock: 3, 2, 1, then a "go" step, about one second each.
 * Callers pass dt=0 (or skip the tick) while paused (hidden tab, compatibility overlay).
 * A game timer must not advance until `done` is true.
 */
export const START_COUNTDOWN_STEPS = [3, 2, 1, 'go'] as const;
export type StartCountdownStep = (typeof START_COUNTDOWN_STEPS)[number];
export const START_COUNTDOWN_STEP_MS = 1000;

export type StartCountdownState = {
  index: number;
  remainingMs: number;
  done: boolean;
};

export function startCountdown(stepMs = START_COUNTDOWN_STEP_MS): StartCountdownState {
  const ms = stepMs > 0 ? stepMs : START_COUNTDOWN_STEP_MS;
  return { index: 0, remainingMs: ms, done: false };
}

export function countdownStep(state: StartCountdownState): StartCountdownStep | null {
  if (state.done) return null;
  return START_COUNTDOWN_STEPS[state.index] ?? null;
}

/** Advance the countdown by `dtMs`. When paused, pass 0 so the clock holds. */
export function tickCountdown(
  state: StartCountdownState,
  dtMs: number,
  stepMs = START_COUNTDOWN_STEP_MS,
): StartCountdownState {
  if (state.done || !(dtMs > 0)) return state;
  const ms = stepMs > 0 ? stepMs : START_COUNTDOWN_STEP_MS;
  let remaining = state.remainingMs - dtMs;
  let index = state.index;
  while (remaining <= 0) {
    index += 1;
    if (index >= START_COUNTDOWN_STEPS.length) return { index, remainingMs: 0, done: true };
    remaining += ms;
  }
  return { index, remainingMs: remaining, done: false };
}

/** Game clocks (timers, spawns) only move after the countdown has finished. */
export function tickGameClock(gameMs: number, countdown: StartCountdownState, dtMs: number): number {
  return countdown.done && dtMs > 0 ? gameMs + dtMs : gameMs;
}
