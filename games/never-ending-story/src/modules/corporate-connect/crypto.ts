/**
 * Crypto-agile, PQC-ready symmetric WebCrypto implementation (FEATURE-0005 §8, §10).
 * - 256-bit keys only (AES-256-GCM + HMAC-SHA-256) for >=128-bit post-quantum security margin.
 * - Fresh 96-bit random IV per encryption; AAD = tenantId:recordId:field prevents cross-row/tenant swap.
 * - Separate per-tenant blind-index key (never reuses DEK for HMAC).
 */
import type { CryptoAdapter, CryptoEnvelope } from './adapters.ts';

const te = new TextEncoder();
const td = new TextDecoder();

export function toB64Url(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]!);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromB64Url(s: string): Uint8Array {
  const pad = s.length % 4 === 0 ? '' : '='.repeat(4 - (s.length % 4));
  const raw = atob(s.replace(/-/g, '+').replace(/_/g, '/') + pad);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export function toHex(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += bytes[i]!.toString(16).padStart(2, '0');
  return s;
}

export function randomBytes(len: number): Uint8Array {
  const b = new Uint8Array(len);
  crypto.getRandomValues(b);
  return b;
}

/** Constant-time string comparison for hashes / OTP checks. */
export function timingSafeEqualStr(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Derive a 256-bit KEK byte array from a Worker secret string (base64url/hex/passphrase). */
export async function deriveKekBytes(secret: string): Promise<Uint8Array> {
  const trimmed = secret.trim();
  if (!trimmed) throw new Error('empty_kek');
  // Hash with SHA-256 so any high-entropy secret string yields an exact 256-bit AES key.
  const digest = await crypto.subtle.digest('SHA-256', te.encode(trimmed));
  return new Uint8Array(digest);
}

/**
 * Normalize corporate email (trim, lowercase domain, basic validation).
 * Returns { email, local, domain } or null if invalid.
 */
export function normalizeEmail(raw: string): { email: string; local: string; domain: string } | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 254) return null;
  const at = trimmed.lastIndexOf('@');
  if (at <= 0 || at === trimmed.length - 1) return null;
  const local = trimmed.slice(0, at);
  const rawDomain = trimmed.slice(at + 1).toLowerCase().replace(/\.$/, '');
  if (!local || local.length > 64 || /\s/.test(local)) return null;
  // Convert Unicode domain labels via URL API (IDNA / Punycode) when available.
  let domain = rawDomain;
  try {
    domain = new URL(`https://${rawDomain}`).hostname.toLowerCase();
  } catch {
    return null;
  }
  if (!domain || domain.length > 253 || !domain.includes('.') || !/^[a-z0-9.-]+$/.test(domain)) return null;
  if (domain.startsWith('.') || domain.endsWith('.') || domain.includes('..')) return null;
  const normalizedLocal = local.toLowerCase();
  return { email: `${normalizedLocal}@${domain}`, local: normalizedLocal, domain };
}

/** Mask email for admin/UI views: e.g. s***@company.co.th (never exposes full local part). */
export function maskEmail(normalizedEmail: string): string {
  const at = normalizedEmail.lastIndexOf('@');
  if (at <= 0) return '***';
  const local = normalizedEmail.slice(0, at);
  const domain = normalizedEmail.slice(at + 1);
  const first = local[0] ?? '*';
  return `${first}***@${domain}`;
}

/** Generate a cryptographically random 6-digit OTP string (000000-999999). */
export function generateOtp6(): string {
  // Rejection sampling over uint32 for uniform distribution across 1,000,000 values.
  const limit = 4_294_000_000; // 4294 * 1_000_000
  const buf = new Uint32Array(1);
  while (true) {
    crypto.getRandomValues(buf);
    if (buf[0]! < limit) return String(buf[0]! % 1_000_000).padStart(6, '0');
  }
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', te.encode(value));
  return toHex(new Uint8Array(digest));
}

export function fieldAad(tenantId: string, recordId: string, field: string): string {
  return `${tenantId}:${recordId}:${field}`;
}

export class WebCryptoAdapter implements CryptoAdapter {
  readonly alg = 'A256GCM' as const;
  readonly blindIndexAlg = 'HMAC-SHA-256' as const;

  generateSymmetricKeyBytes(): Uint8Array {
    return randomBytes(32); // 256-bit
  }

  private async importAesKey(raw: Uint8Array, usages: KeyUsage[]): Promise<CryptoKey> {
    if (raw.byteLength !== 32) throw new Error('expected_256_bit_key');
    return crypto.subtle.importKey('raw', raw as unknown as BufferSource, { name: 'AES-GCM', length: 256 }, false, usages);
  }

  private async importHmacKey(raw: Uint8Array): Promise<CryptoKey> {
    if (raw.byteLength !== 32) throw new Error('expected_256_bit_key');
    return crypto.subtle.importKey('raw', raw as unknown as BufferSource, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  }

  async wrapKey(kekBytes: Uint8Array, rawKey: Uint8Array, keyVersion: number, aad: string): Promise<CryptoEnvelope> {
    const key = await this.importAesKey(kekBytes, ['encrypt']);
    const iv = randomBytes(12); // 96-bit IV
    const ct = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: iv as unknown as BufferSource, additionalData: te.encode(aad) },
      key,
      rawKey as unknown as BufferSource,
    );
    return { v: 1, alg: 'A256GCM', kv: keyVersion, iv: toB64Url(iv), ct: toB64Url(new Uint8Array(ct)) };
  }

  async unwrapKey(kekBytes: Uint8Array, envelope: CryptoEnvelope, aad: string): Promise<Uint8Array> {
    if (envelope.v !== 1 || envelope.alg !== 'A256GCM') throw new Error('unsupported_envelope');
    const key = await this.importAesKey(kekBytes, ['decrypt']);
    const iv = fromB64Url(envelope.iv);
    const ct = fromB64Url(envelope.ct);
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as unknown as BufferSource, additionalData: te.encode(aad) },
      key,
      ct as unknown as BufferSource,
    );
    return new Uint8Array(plain);
  }

  async encryptField(dekBytes: Uint8Array, plaintext: string, keyVersion: number, aad: string): Promise<CryptoEnvelope> {
    const key = await this.importAesKey(dekBytes, ['encrypt']);
    const iv = randomBytes(12);
    const ct = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: iv as unknown as BufferSource, additionalData: te.encode(aad) },
      key,
      te.encode(plaintext),
    );
    return { v: 1, alg: 'A256GCM', kv: keyVersion, iv: toB64Url(iv), ct: toB64Url(new Uint8Array(ct)) };
  }

  async decryptField(dekBytes: Uint8Array, envelope: CryptoEnvelope, aad: string): Promise<string> {
    if (envelope.v !== 1 || envelope.alg !== 'A256GCM') throw new Error('unsupported_envelope');
    const key = await this.importAesKey(dekBytes, ['decrypt']);
    const iv = fromB64Url(envelope.iv);
    const ct = fromB64Url(envelope.ct);
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as unknown as BufferSource, additionalData: te.encode(aad) },
      key,
      ct as unknown as BufferSource,
    );
    return td.decode(plain);
  }

  async blindIndex(indexKeyBytes: Uint8Array, normalizedValue: string): Promise<string> {
    return this.hmacHex(indexKeyBytes, normalizedValue);
  }

  async hmacHex(secretBytes: Uint8Array, value: string): Promise<string> {
    const key = await this.importHmacKey(secretBytes);
    const sig = await crypto.subtle.sign('HMAC', key, te.encode(value));
    return toHex(new Uint8Array(sig));
  }
}

export const webCryptoAdapter = new WebCryptoAdapter();
