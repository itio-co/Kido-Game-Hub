/** The one-time ticket a LINE login leaves in the browser while the player confirms a display name. Pure helpers. */

/** The Worker keeps a signup ticket for 10 minutes (SIGNUP_MS in lineLink.ts). */
export const SIGNUP_TTL_MS = 10 * 60 * 1000;

/** Is a remembered ticket still worth showing the name screen for? A missing timestamp means unknown age: drop it. */
export function signupFresh(at: number | undefined, now = Date.now()): boolean {
  return typeof at === 'number' && now - at < SIGNUP_TTL_MS;
}

export type NameFailure = 'offline' | 'expired' | 'chars' | 'other';

/**
 * What a failed `auth/line/session` ticket call means for the player. Only a real name-rule failure is a "chars" error;
 * a used (404 unknown), expired (410) or raced (409) ticket must be dropped and LINE login started again.
 */
export function lineNameFailure(error: string): NameFailure {
  if (error === 'offline') return 'offline';
  if (error === 'bad nickname') return 'chars';
  if (error === 'unknown' || error === 'ticket-expired' || error === 'already-linked') return 'expired';
  return 'other';
}
