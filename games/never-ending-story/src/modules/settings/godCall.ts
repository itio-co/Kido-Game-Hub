/**
 * God API client used by the in-game settings sheet (module `settings`). Uses the player's bearer and same-origin cookies.
 * Does not import the god module (god already imports settings). A thrown error has `.code` (and `.status`) for the form.
 */
import { playerAuthHeaders } from '../../lib/cloudSync';
import { appBase } from '../../lib/deployment';

export class SettingsApiError extends Error {
  constructor(public status: number, public code: string) {
    super(code);
  }
}

export async function godCall<T = Record<string, unknown>>(path: string, init: RequestInit = {}): Promise<T> {
  const url = new URL(`api/god/${path}`, `${location.origin}${appBase()}/`).href;
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json', ...playerAuthHeaders(), ...(init.headers as Record<string, string> | undefined) },
    });
  } catch {
    throw new SettingsApiError(0, 'network');
  }
  let data: Record<string, unknown> = {};
  try { data = await res.json(); } catch { /* non-JSON */ }
  if (!res.ok || data.ok !== true) throw new SettingsApiError(res.ok ? 503 : res.status, String(data.error ?? (res.ok ? 'no-api' : res.status)));
  return data as T;
}

export const settingsErrorCode = (e: unknown): string | null => (e instanceof SettingsApiError ? e.code : 'network');
