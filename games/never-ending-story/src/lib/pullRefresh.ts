/**
 * Pull down to refresh outside gameplay (0.7.0).
 * - Android Chrome in a normal tab: the browser's own pull-to-refresh, allowed by CSS everywhere except
 *   while a game is mounted (`html:has([data-gameplay])` sets overscroll-behavior none).
 * - Everywhere else (installed PWA, iOS, desktop touch): a small built-in pull gesture. Drag down from the
 *   top by PULL_TRIGGER_PX or more and release: check for a new service worker, then reload.
 * It never starts while a game, a dialog, or a text field has the touch, or when the touched list is
 * scrolled away from its top.
 */
export const PULL_TRIGGER_PX = 72;
export const GAMEPLAY_SELECTOR = '[data-gameplay]';
const MODAL_SELECTOR = '.scrim, .win-scrim, [data-testid="streak-celebrate-dialog"], [data-testid="minigame-splash"], dialog[open]';

export type PullEnv = { userAgent: string; standalone: boolean };

/** The browser shows its own pull-to-refresh: Android Chrome in a normal tab, not an installed app. */
export function hasNativePull(env: PullEnv): boolean {
  return /Android/i.test(env.userAgent) && /Chrome\//.test(env.userAgent) && !env.standalone && !/; wv\)/.test(env.userAgent);
}

export function currentEnv(): PullEnv {
  const nav = navigator as Navigator & { standalone?: boolean };
  const standalone = nav.standalone === true || window.matchMedia?.('(display-mode: standalone)').matches || window.matchMedia?.('(display-mode: fullscreen)').matches;
  return { userAgent: navigator.userAgent, standalone: !!standalone };
}

/** True when a pull may start from this element: no game, no dialog, no text field, every scroller at its top. */
export function canStartPull(target: Element | null, doc: Document = document): boolean {
  if (doc.querySelector(GAMEPLAY_SELECTOR) || doc.querySelector(MODAL_SELECTOR)) return false;
  if ((doc.scrollingElement?.scrollTop ?? 0) > 0) return false;
  for (let el: Element | null = target; el && el !== doc.documentElement; el = el.parentElement) {
    if (el.matches('input, textarea, select, [contenteditable=""], [contenteditable="true"], [data-no-pull]')) return false;
    if (el.scrollTop > 0) return false;
  }
  return true;
}

/** Ask for a new service worker (bounded), then reload the page. */
export async function refreshApp(): Promise<void> {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) await Promise.race([reg.update(), new Promise((r) => setTimeout(r, 1500))]);
  } catch {
    // A failed update check must not block the reload.
  }
  window.location.reload();
}
