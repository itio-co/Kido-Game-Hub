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
