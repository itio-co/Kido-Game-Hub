/**
 * "Act as another role": a client-side, view-only preview for GOD. The tiers are the ones NES already has
 * (lib/roles.ts: player < god < super_god); nothing here adds a tier. The choice only changes what THIS page shows
 * (practice list, LAB cards, lab routes). It is never sent to a server and never raises anything: the Worker reads
 * the real identity from the bearer token / admin cookie every time. Kept in sessionStorage, so a closed tab drops it.
 */
import { ROLES, atLeast, isRole, type Role } from '../../lib/roles.ts';
import { GOD_GDP_SEED_ACTIONS, GOD_INVITES_SEED_ACTIONS, GOD_SEED_ACTIONS } from '../../lib/policies.ts';

export const ACT_AS_KEY = 'nesg.god.actAs.v1';

/** Roles strictly below `real`, lowest first. An unknown or lowest role has none, so nothing can be escalated. */
export function actAsOptions(real: string | null | undefined): Role[] {
  if (!real || !isRole(real)) return [];
  return ROLES.filter((role) => role !== real && atLeast(real, role));
}

/** A stored or requested acting role counts only while it is still below the real role; anything else is no acting. */
export function validActAs(value: unknown, real: string | null | undefined): Role | null {
  return isRole(value) && actAsOptions(real).includes(value) ? value : null;
}

/**
 * The role and actions this page should act on. A player has none of the GOD actions. A god, seen from a super god,
 * has the actions a seeded god has (GOD_SEED_ACTIONS + the GDP seed) that the real session also holds, so the preview
 * can never show more than the real session may do.
 */
export function effectiveAccess(
  real: { role: Role | null; actions: readonly string[] },
  acting: Role | null,
): { role: Role | null; actions: string[] } {
  const role = validActAs(acting, real.role);
  if (!role) return { role: real.role, actions: [...real.actions] };
  if (role === 'player') return { role, actions: [] };
  const seeded = new Set<string>([...GOD_SEED_ACTIONS, ...GOD_GDP_SEED_ACTIONS, ...GOD_INVITES_SEED_ACTIONS]);
  return { role, actions: real.actions.filter((action) => seeded.has(action)) };
}

export type ActAsStore = { getItem(key: string): string | null; setItem(key: string, value: string): void; removeItem(key: string): void };

export function readActAs(store: ActAsStore, real: string | null | undefined): Role | null {
  try { return validActAs(store.getItem(ACT_AS_KEY), real); } catch { return null; }
}

export function writeActAs(store: ActAsStore, role: Role | null): void {
  try {
    if (role) store.setItem(ACT_AS_KEY, role);
    else store.removeItem(ACT_AS_KEY);
  } catch { /* private mode */ }
}
