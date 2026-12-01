/** After an explicit admin-password login, omit the player bearer so the cookie can act as break-glass. */
export const GOD_PASSWORD_SESSION_KEY = 'nesg.god.passwordSession.v1';

export function preferPasswordSession(on: boolean): void {
  try {
    if (on) sessionStorage.setItem(GOD_PASSWORD_SESSION_KEY, '1');
    else sessionStorage.removeItem(GOD_PASSWORD_SESSION_KEY);
  } catch {
    /* ignore */
  }
}

export function usingPasswordSession(read: (key: string) => string | null = defaultSessionRead): boolean {
  return read(GOD_PASSWORD_SESSION_KEY) === '1';
}

function defaultSessionRead(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Headers for a God API call. After a password login, the player bearer is omitted so the cookie wins. */
export function godRequestHeaders(
  playerHeaders: Record<string, string>,
  preferCookie: boolean,
  extra?: HeadersInit,
): Record<string, string> {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (!preferCookie) Object.assign(headers, playerHeaders);
  if (!extra) return headers;
  if (extra instanceof Headers) {
    extra.forEach((value, key) => { headers[key] = value; });
    return headers;
  }
  return { ...headers, ...(extra as Record<string, string>) };
}
