/**
 * Allow only https LINE CDN profile-picture URLs. Used when storing a claim and when
 * serving or rendering an avatar (never trust a raw DB value or a client-supplied URL).
 */
const HOSTS = new Set([
  'profile.line-scdn.net',
  'sprofile.line-scdn.net',
  'profile.line-cdn.net',
  'scdn.line-apps.com',
  'vos.line-scdn.net',
  'obs.line-scdn.net',
]);
const MAX_LEN = 512;

/** Return the URL if it is a safe LINE profile picture, otherwise null. */
export function allowedLinePictureUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!s || s.length > MAX_LEN) return null;
  let u: URL;
  try { u = new URL(s); } catch { return null; }
  if (u.protocol !== 'https:') return null;
  if (u.username || u.password) return null;
  const host = u.hostname.toLowerCase();
  if (!HOSTS.has(host)) return null;
  if (u.hash) u.hash = '';
  return u.href;
}

/** OIDC `picture` (and a few aliases) from a verified kido-auth JWT. */
export function pictureFromClaims(claims: Record<string, unknown> | null | undefined): string | null {
  if (!claims) return null;
  return allowedLinePictureUrl(claims.picture ?? claims.picture_url ?? claims.pictureUrl);
}
