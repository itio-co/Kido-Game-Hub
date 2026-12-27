/** Unguessable 10-character Crockford Base32 codes, plus short 6-character room codes. No PII. */
export const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const CODE_RE = /^[0-9A-HJKMNP-TV-Z]{10}$/;

/** Public Challenge Room codes: no 0/O/1/I/L (and no U). 30^6 ≈ 729 million. */
export const ROOM_ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
export const ROOM_RE = /^[23456789ABCDEFGHJKMNPQRSTVWXYZ]{6}$/;

export function normalizeShareCode(raw: string): string | null {
  const s = raw.trim().toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1');
  return CODE_RE.test(s) ? s : null;
}

/** 10 chars from 50 bits of CSPRNG (5 bits per char). */
export function newShareCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  let out = '';
  for (const b of bytes) out += CROCKFORD[b & 31];
  return out;
}

export function normalizeRoomCode(raw: string): string | null {
  const s = raw.trim().toUpperCase().replace(/[\s-]/g, '');
  return ROOM_RE.test(s) ? s : null;
}

/** A 6-character room code or a legacy 10-character share code. */
export function normalizeAnyCode(raw: string): string | null {
  return normalizeRoomCode(raw) ?? normalizeShareCode(raw);
}

/** 6 chars, rejection sampling so every symbol is equally likely. */
export function newRoomCode(): string {
  let out = '';
  const buf = crypto.getRandomValues(new Uint8Array(16));
  let i = 0;
  while (out.length < 6) {
    if (i >= buf.length) {
      crypto.getRandomValues(buf);
      i = 0;
    }
    const v = buf[i++]!;
    if (v >= 240) continue;
    out += ROOM_ALPHABET[v % 30];
  }
  return out;
}

// ---------------------------------------------------------------------------
// Challenge Room codes (nes-challenge-room-code-6char): 6-character Crockford Base32,
// case-insensitive. Unlike the legacy share room alphabet these include 0 and 1, so
// typed lookalikes map back: O -> 0, I / L -> 1. Spaces and hyphens are ignored.
// Used by short links /never/c/XXXXXX.
// ---------------------------------------------------------------------------

export const CHALLENGE_ALPHABET = CROCKFORD;
export const CHALLENGE_CODE_RE = /^[0-9A-HJKMNP-TV-Z]{6}$/;

/** Uppercase, drop spaces / hyphens, map lookalikes (O->0, I/L->1). Null when not a 6-char Crockford code. */
export function normalizeChallengeCode(raw: string): string | null {
  if (typeof raw !== 'string') return null;
  let s = raw;
  try { s = decodeURIComponent(s); } catch { /* keep raw */ }
  s = s.trim().toUpperCase().replace(/[\s-]+/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  return CHALLENGE_CODE_RE.test(s) ? s : null;
}

/** 6 chars, rejection sampling (256 is a multiple of 32, so every symbol is equally likely). */
export function newChallengeCode(): string {
  const buf = crypto.getRandomValues(new Uint8Array(6));
  let out = '';
  for (const b of buf) out += CHALLENGE_ALPHABET[b & 31];
  return out;
}

/** The challenge room code in a path like `/never/c/k7m3p9` (any app base), normalized; null otherwise. */
export function challengeCodeFromPath(pathname: string): string | null {
  const m = /\/c\/([^/]+)\/?$/.exec(pathname ?? '');
  return m ? normalizeChallengeCode(m[1] ?? '') : null;
}

/** Short room URL: `<origin><base>/c/XXXXXX`. */
export function challengeRoomUrl(origin: string, base: string, code: string): string {
  const b = (base || '/never').replace(/\/+$/, '');
  return `${origin}${b}/c/${code}`;
}

const roomInt = (v: unknown, max: number): number | null => {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n <= max ? Math.round(n) : null;
};

/** Legacy Meawdoku challenge hash for a room record, or null when the record is not a Meawdoku stage. */
export function meawdokuHashForRoom(room: { targetType?: string; gameId: string; payload?: Record<string, unknown> | null }): string | null {
  if (room.gameId !== 'meawdoku') return null;
  const p = room.payload ?? {};
  const difficulty = typeof p.difficulty === 'string' ? p.difficulty : '';
  const board = Number(p.board);
  if (!['easy', 'normal', 'hard'].includes(difficulty)) return null;
  if (!Number.isInteger(board) || board < 1 || board > 100000) return null;
  const q = new URLSearchParams();
  const score = roomInt(p.score, 1e8);
  const time = roomInt(p.time, 1e7);
  const stars = roomInt(p.stars, 3);
  if (score != null) q.set('score', String(score));
  if (time != null) q.set('time', String(time));
  if (stars != null) q.set('stars', String(stars));
  const qs = q.toString();
  return `#/challenge/meawdoku/${difficulty}/${board}${qs ? `?${qs}` : ''}`;
}

// ---------------------------------------------------------------------------
// Challenge Room links for every game (nes-challenge-room-all-games).
// A room for a non-Meawdoku target stores the legacy in-app link it stands for:
// `hash` (an in-app hash route) and/or `shareCode` (a /r/ or /s/ share room).
// Both are validated strictly, on create (server) and on open (client), so a stored
// room can only ever send the recipient to a known in-app route.
// ---------------------------------------------------------------------------

// Characters encodeURIComponent leaves as-is (unreserved + ! ' ( ) *), plus the ruleset separators @ and +.
const SAFE_SEGMENT = /^[A-Za-z0-9._~%!'()@*+-]+$/;
const SAFE_QUERY = /^[A-Za-z0-9._~%!'()@*+=&,:-]*$/;
const HASH_PREFIXES = ['play', 'challenge', 'practice'];
const MAX_SEGMENT = 240; // a 24-char Thai nickname is 216 chars once percent-encoded
const MAX_HASH = 800;

/** Decode repeatedly (at most 3 times) so double-encoded tricks such as %252e%252e are seen. Null on bad encoding. */
function decodeFully(s: string): string | null {
  let cur = s;
  for (let i = 0; i < 3; i++) {
    let next: string;
    try { next = decodeURIComponent(cur); } catch { return null; }
    if (next === cur) return cur;
    cur = next;
  }
  return cur;
}

/** A decoded path segment must stay inside the app: no `..`, scheme (`:`), `//`, backslash, whitespace or controls. */
function safeDecodedSegment(raw: string): boolean {
  const d = decodeFully(raw);
  if (d === null || d.length === 0) return false;
  if (d.includes('..') || d.includes(':') || d.includes('//') || d.includes('\\') || d.startsWith('/') || d.endsWith('/')) return false;
  // eslint-disable-next-line no-control-regex
  return !/[\s\\\u0000-\u001f\u007f]/.test(d);
}

/**
 * True for an in-app hash route a Challenge Room may open:
 * `#/`, `#/leaderboard`, or `#/(play|challenge|practice)/<segments>` with an optional `?<query>`.
 * Segments accept what encodeURIComponent produces (percent-encoded Thai nicknames in `/vs/<nick>`,
 * and the characters it leaves: ! ' ( ) *), up to 240 chars each and 800 for the whole hash.
 * Decoded segments may not contain `..`, `:`, `//`, a leading or trailing `/`, `\\` or whitespace
 * (an inner `/` is fine: practice slugs such as `flow/practice/cross-0` are stored percent-encoded), so outside URLs, `javascript:`
 * and traversal are refused. Admin routes (#/editor, #/assets, #/showcase) are refused.
 */
export function isSafeChallengeHash(hash: unknown): hash is string {
  if (typeof hash !== 'string' || hash.length === 0 || hash.length > MAX_HASH) return false;
  if (hash === '#/' || hash === '#/leaderboard') return true;
  const m = /^#\/([a-z]+)((?:\/[^?#]*)?)(?:\?([^#]*))?$/.exec(hash);
  if (!m || !HASH_PREFIXES.includes(m[1]!)) return false;
  const segs = (m[2] ?? '').split('/').slice(1);
  if (segs.length === 0 || segs.length > 8) return false;
  if (!segs.every((s) => s.length <= MAX_SEGMENT && SAFE_SEGMENT.test(s) && safeDecodedSegment(s))) return false;
  if (m[3] === undefined) return true;
  if (!SAFE_QUERY.test(m[3])) return false;
  const q = decodeFully(m[3].replace(/\+/g, ' '));
  if (q === null || /javascript:/i.test(q) || q.includes('://') || q.includes('..')) return false;
  // eslint-disable-next-line no-control-regex
  return !/[\\\u0000-\u001f\u007f]/.test(q);
}

/** Star-spin party share code inside `#/play/star-spin?share=CODE`, or null. */
export function starSpinShareCodeFromHash(hash: string): string | null {
  if (!/^#\/play\/star-spin(?:[/?]|$)/.test(hash)) return null;
  const code = new URLSearchParams(hash.split('?')[1] ?? '').get('share');
  return code && /^[A-Za-z0-9-]{1,32}$/.test(code) ? code : null;
}

/** Where a resolved Challenge Room sends the recipient. */
export type ChallengeRoomTarget =
  | { kind: 'hash'; hash: string }
  | { kind: 'share'; shareCode: string }
  | null;

/**
 * Target of a room record. Meawdoku stage rooms keep their existing legacy challenge hash.
 * Other rooms open their stored share room (/r/<code>) or stored hash, each validated strictly.
 */
export function challengeRoomTarget(room: { targetType?: string; gameId: string; payload?: Record<string, unknown> | null }): ChallengeRoomTarget {
  const meawdoku = meawdokuHashForRoom(room);
  if (meawdoku) return { kind: 'hash', hash: meawdoku };
  if (room.gameId === 'meawdoku') return null;
  const p = room.payload ?? {};
  if (typeof p.shareCode === 'string') {
    const sc = normalizeAnyCode(p.shareCode);
    return sc ? { kind: 'share', shareCode: sc } : null;
  }
  if (isSafeChallengeHash(p.hash)) return { kind: 'hash', hash: p.hash };
  return null;
}

