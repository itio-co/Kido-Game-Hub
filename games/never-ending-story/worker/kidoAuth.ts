import { pictureFromClaims } from '../src/lib/linePicture';

/**
 * kido-auth client for LINE login (NEG-40). The Worker trades the LINE code through kido-auth, verifies the
 * kido access token offline (ES256 against the public JWKS) and reads the LINE subject over GraphQL.
 * No LINE channel secret lives here: kido-auth holds it. Tokens are never logged or returned in errors.
 */

export interface AuthEnv {
  NES_AUTH_PUBLIC_URL?: string;
  NES_AUTH_ISSUER?: string;
  NES_AUTH_CLIENT_ID?: string;
  NES_LINE_LOGIN_CHANNEL_ID?: string;
}

export type AuthConfig = { publicUrl: string; issuer: string; clientId: string; channelId: string };

/** Public, non-secret defaults (the advertised issuer differs from the public URL on purpose). */
export const AUTH_DEFAULTS: AuthConfig = {
  publicUrl: 'https://kookkoog-wsl-1.itio.space/kido/api/auth',
  issuer: 'http://localhost/kido/api/auth',
  clientId: 'nes',
  channelId: '2012855099',
};

export function authConfig(env: AuthEnv): AuthConfig {
  return {
    publicUrl: (env.NES_AUTH_PUBLIC_URL || AUTH_DEFAULTS.publicUrl).replace(/\/+$/, ''),
    issuer: env.NES_AUTH_ISSUER || AUTH_DEFAULTS.issuer,
    clientId: env.NES_AUTH_CLIENT_ID || AUTH_DEFAULTS.clientId,
    channelId: env.NES_LINE_LOGIN_CHANNEL_ID || AUTH_DEFAULTS.channelId,
  };
}

/** Cloudflare in front of kido-auth rejects some default user agents. */
export const AUTH_UA = 'nes-game-worker/1.0 (+https://games.itio.space/never/)';

type Fetch = typeof fetch;
type Jwk = JsonWebKey & { kid?: string; use?: string; alg?: string };


export class AuthError extends Error {
  constructor(public code: string, public status = 401) { super(code); }
}

function b64urlBytes(s: string): Uint8Array {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}
const b64urlJson = (s: string): Record<string, unknown> => JSON.parse(new TextDecoder().decode(b64urlBytes(s)));

const JWKS_TTL_MS = 10 * 60 * 1000;
let jwksCache: { url: string; at: number; keys: Jwk[] } | null = null;
/** Tests reset the in-memory JWKS cache between cases. */
export function resetJwksCache(): void { jwksCache = null; }

async function jwks(cfg: AuthConfig, f: Fetch, now: number, force: boolean): Promise<Jwk[]> {
  const url = `${cfg.publicUrl}/.well-known/jwks.json`;
  if (!force && jwksCache && jwksCache.url === url && now - jwksCache.at < JWKS_TTL_MS) return jwksCache.keys;
  const res = await f(url, { headers: { 'user-agent': AUTH_UA, accept: 'application/json' } });
  if (!res.ok) throw new AuthError('jwks-unavailable', 503);
  const keys = ((await res.json()) as { keys?: Jwk[] }).keys ?? [];
  jwksCache = { url, at: now, keys };
  return keys;
}

export type KidoClaims = { sub: string; iss: string; aud: string | string[]; exp: number; [k: string]: unknown };

/** Verify a kido-auth access token: ES256 signature from JWKS, issuer, audience, expiry. Throws AuthError. */
export async function verifyKidoToken(token: string, cfg: AuthConfig, f: Fetch = fetch, now = Date.now()): Promise<KidoClaims> {
  const parts = String(token || '').split('.');
  if (parts.length !== 3 || token.length > 8192) throw new AuthError('malformed');
  let header: Record<string, unknown>, claims: Record<string, unknown>;
  try { header = b64urlJson(parts[0]); claims = b64urlJson(parts[1]); } catch { throw new AuthError('malformed'); }
  if (header.alg !== 'ES256') throw new AuthError('bad-alg');
  const kid = typeof header.kid === 'string' ? header.kid : null;
  const pick = (keys: Jwk[]) => keys.find((k) => k.kty === 'EC' && k.crv === 'P-256' && (k.use ?? 'sig') === 'sig' && (!kid || k.kid === kid));
  let jwk = pick(await jwks(cfg, f, now, false));
  if (!jwk) jwk = pick(await jwks(cfg, f, now, true)); // key rotation
  if (!jwk) throw new AuthError('unknown-key');
  const key = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y, ext: true }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, b64urlBytes(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
  if (!ok) throw new AuthError('bad-signature');
  const sec = Math.floor(now / 1000);
  if (claims.iss !== cfg.issuer) throw new AuthError('bad-issuer');
  const aud = claims.aud;
  if (!(aud === cfg.clientId || (Array.isArray(aud) && aud.includes(cfg.clientId)))) throw new AuthError('bad-audience');
  if (typeof claims.exp !== 'number' || claims.exp + 30 < sec) throw new AuthError('expired');
  if (typeof claims.nbf === 'number' && claims.nbf - 30 > sec) throw new AuthError('not-yet-valid');
  if (typeof claims.sub !== 'string' || !claims.sub) throw new AuthError('no-subject');
  return claims as KidoClaims;
}

/** The LINE user id linked to this kido account (GraphQL myAuthAccount). The JWT `sub` is the kido id, not LINE's. */
export async function lineSubject(token: string, cfg: AuthConfig, f: Fetch = fetch): Promise<string> {
  const res = await f(`${cfg.publicUrl}/graphql`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}`, 'user-agent': AUTH_UA },
    body: JSON.stringify({ query: '{ myAuthAccount { linkedProviders { provider subject } } }' }),
  });
  if (!res.ok) throw new AuthError('graphql-unavailable', 503);
  const data = (await res.json()) as { data?: { myAuthAccount?: { linkedProviders?: { provider?: string; subject?: string }[] } } };
  const line = data.data?.myAuthAccount?.linkedProviders?.find((p) => String(p.provider).toLowerCase() === 'line' && p.subject);
  if (!line?.subject) throw new AuthError('no-line-link');
  return String(line.subject);
}

/** Trade a LINE authorization code for a kido access token (kido-auth POST /auth/line). */
export async function exchangeLineCode(code: string, redirectUri: string, cfg: AuthConfig, f: Fetch = fetch): Promise<string> {
  const res = await f(`${cfg.publicUrl}/auth/line`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'user-agent': AUTH_UA },
    body: JSON.stringify({ client_id: cfg.clientId, code, redirect_uri: redirectUri }),
  });
  let data: Record<string, unknown> = {};
  try { data = (await res.json()) as Record<string, unknown>; } catch { /* not JSON */ }
  if (!res.ok) throw new AuthError(typeof data.error === 'string' ? `exchange-${data.error}` : 'exchange-failed', res.status >= 500 ? 503 : 401);
  const tokens = (data.tokens && typeof data.tokens === 'object' ? data.tokens : data) as Record<string, unknown>;
  const access = tokens.access_token ?? tokens.accessToken;
  if (typeof access !== 'string' || !access) throw new AuthError('exchange-no-token', 502);
  return access;
}

/** One call: code -> verified kido claims + LINE subject. */
export function displayNameFromClaims(claims: Record<string, unknown>): string {
  for (const key of ['name', 'nickname', 'preferred_username', 'displayName', 'display_name']) {
    const v = claims[key];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return '';
}

export async function lineIdentity(code: string, redirectUri: string, cfg: AuthConfig, f: Fetch = fetch): Promise<{ subject: string; kidoSub: string; displayName: string; picture: string | null }> {
  const access = await exchangeLineCode(code, redirectUri, cfg, f);
  const claims = await verifyKidoToken(access, cfg, f);
  const subject = await lineSubject(access, cfg, f);
  return { subject, kidoSub: claims.sub, displayName: displayNameFromClaims(claims), picture: pictureFromClaims(claims) };
}


let channelCache: { at: number; id: string } | null = null;
/** LINE Login channel id from kido-auth (the registered client), with the env value as fallback. */
export async function lineChannel(cfg: AuthConfig, f: Fetch = fetch, now = Date.now()): Promise<string> {
  if (channelCache && now - channelCache.at < JWKS_TTL_MS) return channelCache.id;
  try {
    const res = await f(`${cfg.publicUrl}/clients/${encodeURIComponent(cfg.clientId)}/line-channel`, { headers: { 'user-agent': AUTH_UA } });
    const id = res.ok ? String(((await res.json()) as { channel_id?: unknown }).channel_id ?? '') : '';
    if (/^\d{6,20}$/.test(id)) { channelCache = { at: now, id }; return id; }
  } catch { /* fall back */ }
  return cfg.channelId;
}
