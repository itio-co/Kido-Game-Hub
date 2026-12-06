/**
 * Last server-confirmed God access on this device (role + actions only).
 * Never stores tokens, cookies, or secrets. Used to paint the float and
 * settings toggle immediately; GET /me still decides what the player may do.
 */
import { appStorage } from '../../lib/deployment.ts';
import { isRole } from '../../lib/roles.ts';
import { asGodAccessRole, type GodAccess } from './accessParse.ts';

export const GOD_ACCESS_CACHE_KEY = 'nesg.godAccess.v1';

export type AccessStore = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

export function parseCachedGodAccess(raw: string | null): GodAccess | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as { role?: unknown; actions?: unknown };
    if (!isRole(data.role) || !Array.isArray(data.actions)) return null;
    const actions = data.actions.filter((item): item is string => typeof item === 'string' && item.length > 0 && item.length < 64);
    return { role: asGodAccessRole(data.role), actions };
  } catch {
    return null;
  }
}

export function readCachedGodAccess(storage: AccessStore = appStorage): GodAccess | null {
  try {
    return parseCachedGodAccess(storage.getItem(GOD_ACCESS_CACHE_KEY));
  } catch {
    return null;
  }
}

export function writeCachedGodAccess(access: GodAccess | null, storage: AccessStore = appStorage): void {
  try {
    if (!access) {
      storage.removeItem(GOD_ACCESS_CACHE_KEY);
      return;
    }
    storage.setItem(GOD_ACCESS_CACHE_KEY, JSON.stringify({ role: access.role, actions: access.actions }));
  } catch {
    /* private mode */
  }
}
