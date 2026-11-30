import { appBase } from '../../lib/deployment';
import { playerAuthHeaders } from '../../lib/cloudSync';
/** Admin API client. Session lives in an HttpOnly cookie and, for a god / super_god player, their game token as Bearer. Nothing secret is stored in JS or logged. */
function apiUrl(): string {
  return new URL('api/god/', `${location.origin}${appBase()}/`).href;
}

export class ApiError extends Error {
  constructor(public status: number, public code: string, public data: Record<string, unknown> = {}) {
    super(code);
  }
}

/** True when this browser has a game player session. Does not return or log the token. */
export function hasPlayerSession(): boolean {
  return Boolean(playerAuthHeaders().authorization);
}

export async function god<T = Record<string, unknown>>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    const headers = { 'content-type': 'application/json', ...playerAuthHeaders(), ...(init.headers ?? {}) };
    res = await fetch(apiUrl() + path, { ...init, credentials: 'same-origin', headers });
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
