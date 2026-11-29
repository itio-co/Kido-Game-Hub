/**
 * The one path from a win's "play again" to the next round, shared by every minigame (via WinResultDialog):
 *   win → score summary → play again → [streak-complete screen, if this win counted today] → splash/loading → new round.
 * The new round's start() runs only after the splash closes; the splash waits for a minimum time and the ready signal.
 */
export const SPLASH_MIN_MS = 700;
/** How long "play again" waits for the win's streak reply before moving on without it. */
export const STREAK_SETTLE_MS = 2500;

export type RoundStep = 'settling' | 'streak' | 'splash' | 'start' | 'cancelled';

export type NextRoundDeps = {
  /** Resolves when the win's streak report has answered (or timed out). */
  settle: () => Promise<void>;
  /** Shows the held streak screen, resolving when it is dismissed. */
  celebrate: () => Promise<boolean>;
  beginGate: () => void;
  endGate: () => void;
  wait: (ms: number) => Promise<void>;
};

export type NextRoundOptions = {
  /** Reset and start the new round (timer, input, round state). Called exactly once, last. */
  start: () => void;
  /** Ready signal: next round's data/assets loaded. Errors do not block the round. */
  ready?: () => unknown;
  onStep?: (step: RoundStep) => void;
  /** False once the dialog was closed some other way (back, exit): the round is not started. */
  alive?: () => boolean;
  minSplashMs?: number;
};

export async function runNextRound(opts: NextRoundOptions, deps: NextRoundDeps): Promise<RoundStep> {
  const alive = opts.alive ?? (() => true);
  const step = (s: RoundStep) => opts.onStep?.(s);
  deps.beginGate();
  try {
    step('settling');
    await deps.settle();
    if (!alive()) return cancel();
    step('streak');
    await deps.celebrate();
    if (!alive()) return cancel();
    step('splash');
    await Promise.all([
      deps.wait(opts.minSplashMs ?? SPLASH_MIN_MS),
      Promise.resolve()
        .then(() => opts.ready?.())
        .catch(() => undefined),
    ]);
    if (!alive()) return cancel();
  } finally {
    deps.endGate();
  }
  step('start');
  opts.start();
  return 'start';

  function cancel(): RoundStep {
    step('cancelled');
    return 'cancelled';
  }
}

/** Default ready signal: fonts loaded and two frames painted, so the first frame of the new round is not blank. */
export async function defaultReady(): Promise<void> {
  try {
    await (document as Document & { fonts?: { ready: Promise<unknown> } }).fonts?.ready;
  } catch {
    /* ignore */
  }
  await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
}
