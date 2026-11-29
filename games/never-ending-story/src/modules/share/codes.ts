/** Unguessable 10-character Crockford Base32 codes. No PII. */
export const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const CODE_RE = /^[0-9A-HJKMNP-TV-Z]{10}$/;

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
