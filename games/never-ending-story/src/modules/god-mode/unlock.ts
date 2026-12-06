import { asGodAccessRole, type GodAccess } from './accessParse.ts';
import type { Role } from '../../lib/roles';

/** Cookie-only /me result; same shape as GodAccessProbe, kept free of the API client. */
export type CookieProbe =
  | { kind: 'ok'; access: GodAccess }
  | { kind: 'denied'; status: number }
  | { kind: 'error' };

/** What the version-badge 8-tap should do, before any password form is shown. */
export type UnlockPlan =
  | { kind: 'bubble'; access: GodAccess; preferCookie: boolean }
  | { kind: 'offline' }
  | { kind: 'login' };

function hasPet(actions: readonly string[] | null | undefined): boolean {
  return Array.isArray(actions) && actions.includes('god_pet:use');
}

/**
 * Offline: never open the password form. A live admin cookie is checked before
 * the form (cookie-only /me) so a still-valid session can show the bubble.
 * The server remains authoritative; this only chooses which credentials to send.
 */
export async function planVersionUnlock(input: {
  offline: boolean;
  actions: readonly string[];
  role: Role | null;
  probeCookie: () => Promise<CookieProbe>;
}): Promise<UnlockPlan> {
  if (input.offline) return { kind: 'offline' };
  if (hasPet(input.actions)) {
    return { kind: 'bubble', access: { role: asGodAccessRole(input.role ?? 'player'), actions: [...input.actions] }, preferCookie: false };
  }
  const probe = await input.probeCookie();
  if (probe.kind === 'ok' && hasPet(probe.access.actions)) {
    return { kind: 'bubble', access: probe.access, preferCookie: true };
  }
  return { kind: 'login' };
}
