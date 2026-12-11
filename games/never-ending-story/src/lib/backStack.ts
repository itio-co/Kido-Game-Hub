/**
 * Back stack (feature:back-stack, story nes-back-navigation-stack).
 *
 * The app already keeps a stack of what the player opened (the event screens in `session.history`, the room
 * overlays, the bag detail), but the browser / Android back gesture knew nothing about it: with no history entry
 * of its own it left the page, or an event jumped out to the event list. This keeps ONE sentinel history entry
 * while the app has something to step back to. The device back pops that entry, and the app steps back one level
 * (the same one step as its Back button), then re-arms if there is still more to step back to.
 *
 * Pure of the DOM: it takes a window-like object so a unit test can drive a fake history.
 */
export const BACK_MARK = 'nesBackStack';

export type BackWindow = {
  history: { state: unknown; pushState(state: unknown, title: string, url?: string | null): void; back(): void };
  location: { href: string };
};

export function isBackSentinel(state: unknown): boolean {
  return !!state && typeof state === 'object' && (state as Record<string, unknown>)[BACK_MARK] === true;
}

export type BackSentinel = {
  /** Arm or drop the sentinel to match whether there is something to step back to. */
  sync(canStep: boolean): void;
  /** Feed every popstate. True when it left the sentinel (the app should now step back one level). */
  popped(): boolean;
  /** True while the current history entry is the sentinel (the in-app Back can use history.back()). */
  onSentinel(): boolean;
};

export function createBackSentinel(win: BackWindow): BackSentinel {
  let was = isBackSentinel(win.history.state);
  /** URL of the sentinel entry. A popstate from a hash change (forward) also leaves the sentinel's state but changes the URL. */
  let href = win.location.href;
  /** history.back() calls of our own (dropping the sentinel) whose popstate must not step back. */
  let silent = 0;
  return {
    onSentinel: () => isBackSentinel(win.history.state),
    sync(canStep) {
      const on = isBackSentinel(win.history.state);
      if (canStep && !on) {
        href = win.location.href;
        win.history.pushState({ [BACK_MARK]: true }, '', href);
        was = true;
      } else if (!canStep && on) {
        silent += 1;
        win.history.back();
      }
    },
    popped() {
      const now = isBackSentinel(win.history.state);
      const left = was && !now && win.location.href === href;
      was = now;
      if (silent > 0) {
        silent -= 1;
        return false;
      }
      return left;
    },
  };
}
