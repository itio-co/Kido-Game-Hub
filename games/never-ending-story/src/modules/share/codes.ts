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
