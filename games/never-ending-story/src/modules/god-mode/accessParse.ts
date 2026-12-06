/** Pure /me parsing, kept free of API imports so unit tests can load this file directly. */

export type GodAccessRole = 'player' | 'god' | 'super_god' | 'a_god';
export type GodAccess = { role: GodAccessRole; actions: string[] };

/** 401 or 403 means this device must hide the GOD bubble and Settings control. */
export function isAccessDenied(status: number): boolean {
  return status === 401 || status === 403;
}

/** Map a stored or resolved role onto God-access roles. `beta_player` is a play role, same as `player`. */
export function asGodAccessRole(value: unknown): GodAccessRole {
  return value === 'god' || value === 'super_god' || value === 'a_god' ? value : 'player';
}

/** Parse a GET /me body. Never reads or returns a token. Unknown roles are `player`. */
export function parseGodAccess(me: { role?: unknown; actions?: unknown }): GodAccess {
  const actions = Array.isArray(me.actions) ? me.actions.filter((a): a is string => typeof a === 'string') : [];
  return { role: asGodAccessRole(me.role), actions };
}
