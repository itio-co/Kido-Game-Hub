import { fetchMyRole } from '../../lib/cloudSync';
import { atLeast, normalizeRole, type Role } from '../../lib/roles';
import { god } from '../god/api';

export type GodAccess = { role: Role; actions: string[] };

/**
 * What this device may do in God mode, asked of the server every time (never remembered from the client):
 * - an accepted God admin session cookie, or a bearer token that can call GET /api/god/me, returns role + actions;
 * - otherwise this player's own role from `GET /api/players/me` (no action list). Auto-show of the bubble stays
 *   with the caller (nes-083-god-sso); this module only reports what the server said.
 */
export async function godAccess(): Promise<GodAccess | null> {
  try {
    const me = await god<{ role?: unknown; actions?: unknown }>('me');
    const role = normalizeRole(me.role ?? 'super_god');
    const actions = Array.isArray(me.actions) ? me.actions.filter((a): a is string => typeof a === 'string') : [];
    return { role, actions };
  } catch {
    const role = await fetchMyRole();
    return role && atLeast(role, 'god') ? { role, actions: [] } : null;
  }
}

/** Role-only wrapper around `godAccess` for existing call sites. */
export async function godAccessRole(): Promise<Role | null> {
  const access = await godAccess();
  return access?.role ?? null;
}
