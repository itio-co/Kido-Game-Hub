/**
 * Client side of the role policy. There is ONE permission vocabulary: the policy actions of lib/policies.ts
 * (`admin:access`, `inspect:use`, `wishes:create`, `lab:view`, `feature:<name>` ...). The Worker resolves them from D1 policies
 * plus the built-in grants (BUILTIN_ACTIONS) and returns the list in GET /api/god/me; this file only asks "is it in the list".
 * `can()` decides what the page shows. The Worker still authorises every request itself.
 */
import { defaultActionsFor, type PolicyAction } from '../../lib/policies.ts';

export type Permission = PolicyAction;

/**
 * Whether the role the page ACTS AS may do `action`.
 * Pass its resolved `actions` (effectiveAccess().actions: the server list, narrowed for view-as, plus the public grants):
 * the answer is whether `action` is in it, so a server-side deny narrows what the page shows and never widens it.
 * Without `actions`, the role's default grants are used (seeded policies + built-ins), for code that has no server list.
 * A missing, unknown or custom role is a player.
 */
export function can(role: string | null | undefined, action: Permission, actions?: readonly string[] | null): boolean {
  if (actions !== undefined) return !!actions?.includes(action);
  return defaultActionsFor(role).includes(action);
}
