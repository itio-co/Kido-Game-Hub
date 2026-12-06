import { ApiError, god } from '../god/api';
import { isAccessDenied, parseGodAccess, type GodAccess } from './accessParse.ts';
import type { Role } from '../../lib/roles';

export type { GodAccess } from './accessParse.ts';
export { isAccessDenied, parseGodAccess };
export { PROBE_RETRY_MS, probeWithRetry } from './accessRetry';

export type GodAccessProbe =
  | { kind: 'ok'; access: GodAccess }
  | { kind: 'denied'; status: number }
  | { kind: 'error' };

/**
 * What this device may do in God mode, asked of the server every time (never remembered from the client).
 * GET /api/god/me is open to any authenticated principal and returns role + actions (no token fields).
 * The bubble is shown only when actions include `god_pet:use` — never by role name.
 * 401/403 hide the bubble; other errors leave the previous state to the caller.
 */
export async function probeGodAccess(opts?: { cookieOnly?: boolean; bearerOnly?: boolean }): Promise<GodAccessProbe> {
  try {
    const me = await god<{ role?: unknown; actions?: unknown }>('me', opts?.cookieOnly ? { cookieOnly: true } : opts?.bearerOnly ? { bearerOnly: true } : {});
    return { kind: 'ok', access: parseGodAccess(me) };
  } catch (err) {
    if (err instanceof ApiError && isAccessDenied(err.status)) return { kind: 'denied', status: err.status };
    return { kind: 'error' };
  }
}

/** Role + actions from a successful /me, or null when the probe is denied or failed. */
export async function godAccess(): Promise<GodAccess | null> {
  const probe = await probeGodAccess();
  return probe.kind === 'ok' ? probe.access : null;
}

/** Role-only wrapper around `godAccess` for existing call sites. */
export async function godAccessRole(): Promise<Role | null> {
  const access = await godAccess();
  return access?.role ?? null;
}
