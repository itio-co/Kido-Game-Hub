/**
 * "Act as another role": a client-side, view-only preview for GOD. The tiers are the ones NES already has
 * (lib/roles.ts: player < god < super_god < a_god); nothing here adds a tier. The choice only changes what THIS page shows
 * (practice list, LAB cards, lab routes). It is never sent to a server and never raises anything: the Worker reads
 * the real identity from the bearer token / admin cookie every time. Kept in sessionStorage, so a closed tab drops it.
 */
import { ROLES, atLeast, isRole, type Role } from '../../lib/roles.ts';
import { BUILTIN_ACTIONS, defaultActionsFor } from '../../lib/policies.ts';

export const ACT_AS_KEY = 'nesg.god.actAs.v1';

/** Roles strictly below `real`, lowest first. An unknown or lowest role has none, so nothing can be escalated. */
export function actAsOptions(real: string | null | undefined): Role[] {
  if (!real || !isRole(real)) return [];
  return ROLES.filter((role) => role !== 'beta_player' && role !== real && atLeast(real, role));
}

/** A stored or requested acting role counts only while it is still below the real role; anything else is no acting. */
export function validActAs(value: unknown, real: string | null | undefined): Role | null {
  return isRole(value) && actAsOptions(real).includes(value) ? value : null;
}

/**
 * The role and actions this page should act on. Everyone has the public built-in grants (BUILTIN_ACTIONS.player), signed in or not.
 * A player acting has only those. A god, seen from a super god, has the actions a default god has (seeded policies + built-ins)
 * that the real session also holds, so the preview can never show more than the real session may do.
 */
export function effectiveAccess(
  real: { role: Role | null; actions: readonly string[] },
  acting: Role | null,
): { role: Role | null; actions: string[] } {
  const role = validActAs(acting, real.role);
  const open = BUILTIN_ACTIONS.player as readonly string[];
  const union = (actions: readonly string[]) => [...new Set([...actions, ...open])];
  if (!role) return { role: real.role, actions: union(real.actions) };
  if (role === 'player') return { role, actions: [...open] };
  // An a_god acting as super_god keeps the super_god catalog (everything the real session holds).
  if (role === 'super_god') return { role, actions: union(real.actions.filter((action) => defaultActionsFor('super_god').includes(action as never))) };
  const defaults = new Set<string>(defaultActionsFor('god'));
  return { role, actions: union(real.actions.filter((action) => defaults.has(action))) };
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
