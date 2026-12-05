/**
 * After LINE OAuth, send the player back only to a same-app path (no open redirect).
 * Pure helpers: the caller passes the app base (e.g. /never).
 */

/**
 * Same-app path only. Rejects the LINE callback path itself to avoid a redirect loop.
 */
export function safeAppPath(path: string | undefined, base: string): string | null {
  if (!path || typeof path !== 'string') return null;
  const trimmed = path.trim();
  if (trimmed.includes('..') || trimmed.includes('\\') || trimmed.startsWith('//')) return null;
  if (!trimmed.startsWith(`${base}/`) && trimmed !== base && trimmed !== `${base}/`) return null;
  const noHashQuery = trimmed.split('#')[0].split('?')[0];
  if (noHashQuery === `${base}/callback` || noHashQuery.endsWith('/callback')) return null;
  return trimmed;
}

/** Where to send the player after /callback: a safe returnTo, else the game hash route. */
export function callbackReturnPath(
  saved: { hash?: string; returnTo?: string } | null | undefined,
  base: string,
): string {
  const safe = safeAppPath(saved?.returnTo, base);
  if (safe) return safe;
  return `${base}/${saved?.hash && saved.hash.startsWith('#') ? saved.hash : '#/'}`;
}
