/**
 * Browser wiring for the server circuit breaker: GET api/health probe, online/offline hints,
 * a `nes-connectivity` window event, and a fast-fail flag for API calls while offline.
 * Only the health probe (and the browser `offline` event) decides online/offline; other API
 * statuses, including 401 from /api/god/me, must not.
 */
import { appBase } from './deployment';
import { Breaker, BREAKER, type ConnState } from './breaker';

export const CONNECTIVITY_EVENT = 'nes-connectivity';

const healthUrl = (): string => new URL('api/health', `${location.origin}${appBase()}/`).href;

async function probe(): Promise<boolean> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), BREAKER.probeTimeoutMs);
  try {
    const res = await fetch(healthUrl(), { cache: 'no-store', credentials: 'omit', signal: ctl.signal });
    // A static host (preview) answers 200 HTML or 404: that is not our server.
    if (!res.ok || !(res.headers.get('content-type') ?? '').includes('application/json')) return false;
    return ((await res.json()) as { ok?: unknown }).ok === true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

let breaker: Breaker | null = null;
let listeners: Array<(s: ConnState) => void> = [];

function notify(state: ConnState): void {
  for (const fn of listeners) fn(state);
  try { window.dispatchEvent(new CustomEvent(CONNECTIVITY_EVENT, { detail: { state } })); } catch { /* no window */ }
}

function ensure(): Breaker {
  breaker ??= new Breaker({ probe, onChange: notify, visible: () => typeof document === 'undefined' || document.visibilityState === 'visible' });
  return breaker;
}

export function isOffline(): boolean {
  return breaker?.current === 'offline';
}

/** Subscribe to state changes; returns the unsubscribe function. */
export function onConnectivity(fn: (s: ConnState) => void): () => void {
  listeners.push(fn);
  return () => { listeners = listeners.filter((x) => x !== fn); };
}

/** Feed the outcome of a real API call into the breaker. Kept for tests; the game client no longer uses it. */
export function reportCall(ok: boolean): void {
  breaker?.report(ok);
}

/** Ask the health probe to run now. Does not itself mark the connection online or offline. */
export function requestHealthProbe(): void {
  breaker?.hintOnline();
}

export function startConnectivity(): void {
  if (typeof window === 'undefined' || breaker) return;
  const b = ensure();
  window.addEventListener('offline', () => b.hintOffline());
  window.addEventListener('online', () => b.hintOnline());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && b.current === 'offline') b.hintOnline(); });
  b.start();
  if (navigator.onLine === false) b.hintOffline();
}
