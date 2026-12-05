import { appBase } from '../../lib/deployment';
import { playerAuthHeaders } from '../../lib/cloudSync';
import { godRequestHeaders, usingPasswordSession } from './authHeaders';
/** Admin API client. Session lives in an HttpOnly cookie and, for a signed-in player, their game token as Bearer. Nothing secret is stored in JS or logged. */
function apiUrl(): string {
  return new URL('api/god/', `${location.origin}${appBase()}/`).href;
}

export { GOD_PASSWORD_SESSION_KEY, godRequestHeaders, preferPasswordSession, usingPasswordSession } from './authHeaders';

export class ApiError extends Error {
  constructor(public status: number, public code: string, public data: Record<string, unknown> = {}) {
    super(code);
  }
}

/** True when this browser has a game player session. Does not return or log the token. */
export function hasPlayerSession(): boolean {
  return Boolean(playerAuthHeaders().authorization);
}

/** cookieOnly: omit the player bearer. bearerOnly: send it even after a password login (fallback when the cookie route fails). */
export type GodRequestInit = RequestInit & { cookieOnly?: boolean; bearerOnly?: boolean };

export async function god<T = Record<string, unknown>>(path: string, init: GodRequestInit = {}): Promise<T> {
  const { cookieOnly = false, bearerOnly = false, ...rest } = init;
  let res: Response;
  try {
    const headers = godRequestHeaders(playerAuthHeaders(), !bearerOnly && (cookieOnly || usingPasswordSession()), rest.headers);
    res = await fetch(apiUrl() + path, { ...rest, credentials: 'same-origin', headers });
  } catch {
    throw new ApiError(0, 'network');
  }
  let data: Record<string, unknown> = {};
  try { data = await res.json(); } catch { /* non-JSON */ }
  if (!res.ok || data.ok !== true) throw new ApiError(res.ok ? 503 : res.status, String(data.error ?? (res.ok ? 'no-api' : res.status)), data);
  return data as T;
}

export const fmtDate = (ms: unknown) => (typeof ms === 'number' && ms > 0 ? new Date(ms).toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short' }) : '–');
export const fmtTime = (ms: unknown) => (typeof ms === 'number' ? `${(ms / 1000).toFixed(1)}s` : '–');
export const short = (id: unknown) => String(id ?? '').slice(0, 8);
