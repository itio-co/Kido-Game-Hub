/**
 * Player logout (nes-logout): revoke this device's session, clear local identity, return to first-run login.
 * LINE-linked progress stays on the server and comes back when the player signs in with LINE again.
 * Tokens are never logged or printed.
 */
import { appStorage } from './deployment';
/** Device-only prefs and codes that are not a player identity. Everything else under `nesg.` is cleared. */
export const LOGOUT_KEEP_KEYS = new Set([
  'nesg.invite.code',
  'nesg.share.from',
  'nesg.god.passwordSession.v1',
  'nesg.god.stayOut.v1',
  'nesg.god.locale',
  'nesg.god.float.v1',
  'nesg.rules.v1',
]);

/** Set after logout so the next load opens the first-run LINE login, not the opening comics. Owned by freshLogin (one key). */
import { RESUME_LOGIN_KEY } from './freshLogin';
export { RESUME_LOGIN_KEY };

export function consumeResumeLogin(): boolean {
  try {
    const hit = appStorage.getItem(RESUME_LOGIN_KEY) === '1';
    if (hit) appStorage.removeItem(RESUME_LOGIN_KEY);
    return hit;
  } catch {
    return false;
  }
}

export type LineLinkFlag = { linked: boolean } | null | undefined;

/**
 * Show Log out only when this device has a recoverable account (LINE-linked).
 * A plain anonymous guest would lose progress, so the action is hidden.
 * While status is still loading, a cached "linked" flag may show it to avoid a flash off.
 */
export function isLogoutEligible(status: LineLinkFlag, cachedLinked = false, hasToken = true): boolean {
  if (!hasToken) return false;
  if (status?.linked) return true;
  if (status === undefined && cachedLinked) return true;
  return false;
}

/** Logical `nesg.*` key, even when storage is partitioned (`nes-space:…:nesg.*`). */
export function nesgLogicalKey(raw: string): string | null {
  const i = raw.indexOf('nesg.');
  return i >= 0 ? raw.slice(i) : null;
}

/** Remove player identity and cached progress from a Storage. Does not touch keep-list keys. */
export function clearPlayerStorage(storage: Storage): string[] {
  const doomed: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const raw = storage.key(i);
    if (!raw) continue;
    const logical = nesgLogicalKey(raw);
    if (logical && !LOGOUT_KEEP_KEYS.has(logical)) doomed.push(raw);
  }
  for (const key of doomed) storage.removeItem(key);
  return doomed;
}

/** Drop cached API responses that might hold a player identity. Static asset caches stay. */
export async function clearIdentityCaches(cacheStorage: CacheStorage | undefined = globalThis.caches): Promise<number> {
  if (!cacheStorage?.keys) return 0;
  let removed = 0;
  try {
    for (const name of await cacheStorage.keys()) {
      const cache = await cacheStorage.open(name);
      for (const req of await cache.keys()) {
        const url = req.url;
        if (url.includes('/api/') || url.includes('/players/me') || /playerToken|playerId/i.test(url)) {
          if (await cache.delete(req)) removed += 1;
        }
      }
    }
  } catch { /* private mode / no Cache API */ }
  return removed;
}

/** Clear local identity, progress, the stats ledger, and identity-bearing caches. */
export async function clearLocalPlayerSession(): Promise<void> {
  if (typeof localStorage !== 'undefined') clearPlayerStorage(localStorage);
  if (typeof sessionStorage !== 'undefined') clearPlayerStorage(sessionStorage);
  try {
    const { clearLocalStats } = await import('./offlineStats');
    await clearLocalStats();
  } catch { /* node tests / no IndexedDB */ }
  await clearIdentityCaches();
}

export type LogoutCall = (path: string, init: RequestInit) => Promise<Response | null>;

/**
 * Revoke the caller's session (best-effort), then clear local state and return to the first-run screen.
 * A 401 is treated as already signed out. Other HTTP errors leave local state in place.
 * When the API is unreachable, local state is still cleared so this device is signed out.
 */
export async function logoutSession(opts?: { call?: LogoutCall; reload?: () => void }): Promise<'ok' | 'error'> {
  const call = opts?.call ?? (async (path, init) => {
    const { apiCall } = await import('./cloudSync');
    return apiCall(path, init);
  });
  const res = await call('players/me/logout', { method: 'POST' });
  if (res && !res.ok && res.status !== 401) return 'error';
  await clearLocalPlayerSession();
  try { appStorage.setItem(RESUME_LOGIN_KEY, '1'); } catch { /* private mode */ }
  const reload = opts?.reload ?? (() => { location.reload(); });
  reload();
  return 'ok';
}
