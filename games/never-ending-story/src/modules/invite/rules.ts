/**
 * Pure rules for invite codes and the waiting list. No I/O: the Worker (server.ts) and the client share them.
 * Code format: 8 characters from an alphabet with no look-alikes (no 0/O, 1/I/L), shown as XXXX-XXXX, case-insensitive.
 */
export const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const CODE_LENGTH = 8;
const CODE_RE = new RegExp(`^[${CODE_ALPHABET}]{${CODE_LENGTH}}$`);

/** @deprecated 0.10.0 `god_meta.invite_mode` / INVITE_MODE values. `beta` = waiting list on, `public` = off. */
export type InviteMode = 'beta' | 'public';
export type RequestStatus = 'pending' | 'approved' | 'rejected';
export type CodeKind = 'player' | 'special';
export type CodeProblem = 'invalid-code' | 'code-revoked' | 'code-expired' | 'code-exhausted';

export const WAITING_LIST_FLAG = 'feature:referral-waiting-list';

export const REQUEST_STATUSES: readonly RequestStatus[] = ['pending', 'approved', 'rejected'];
export const isRequestStatus = (v: unknown): v is RequestStatus => typeof v === 'string' && (REQUEST_STATUSES as readonly string[]).includes(v);

export function parseMode(v: unknown): InviteMode | null {
  return v === 'beta' || v === 'public' ? v : null;
}

/** true/false for the waiting-list flag; also accepts legacy `beta`/`public` and on/off/1/0. */
export function parseWaitingList(v: unknown): boolean | null {
  if (v === true || v === 'on' || v === 'true' || v === '1' || v === 'beta') return true;
  if (v === false || v === 'off' || v === 'false' || v === '0' || v === 'public') return false;
  return null;
}

/** Upper-case, drop spaces and dashes. Returns null unless the result is a well-formed code. */
export function normalizeCode(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length > 40) return null;
  const c = raw.toUpperCase().replace(/[\s-]+/g, '');
  return CODE_RE.test(c) ? c : null;
}

export const formatCode = (code: string): string => `${code.slice(0, 4)}-${code.slice(4)}`;

/** Random code from crypto bytes (rejection sampling keeps every letter equally likely). */
export function newInviteCode(random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  const limit = 256 - (256 % CODE_ALPHABET.length);
  let out = '';
  while (out.length < CODE_LENGTH) {
    for (const b of random(16)) {
      if (b < limit && out.length < CODE_LENGTH) out += CODE_ALPHABET[b % CODE_ALPHABET.length];
    }
  }
  return out;
}

export type CodeRow = { revoked_at: number | null; expires_at: number | null; max_uses: number | null; uses: number };

/** Why a code cannot be used right now, or null when it can. */
export function codeProblem(row: CodeRow | null | undefined, now: number): CodeProblem | null {
  if (!row) return 'invalid-code';
  if (row.revoked_at != null) return 'code-revoked';
  if (row.expires_at != null && row.expires_at <= now) return 'code-expired';
  if (row.max_uses != null && row.uses >= row.max_uses) return 'code-exhausted';
  return null;
}

/** Invite link a player shares. The query param is read once by the app, stored, and removed from the address bar. */
export function inviteUrl(origin: string, base: string, code: string): string {
  const b = base.replace(/\/+$/, '');
  return `${origin}${b}/?invite=${code}`;
}

/** Code from a page URL (`?invite=`), or null. */
export function codeFromSearch(search: string): string | null {
  try { return normalizeCode(new URLSearchParams(search).get('invite')); } catch { return null; }
}

export const THROTTLE = {
  windowMs: 10 * 60_000,
  joinFails: 8,       // wrong or unusable codes per hashed IP per window
  joinPerHour: 30,    // join calls per hashed IP per hour (successful ones too)
  statusPerWindow: 60,
} as const;
