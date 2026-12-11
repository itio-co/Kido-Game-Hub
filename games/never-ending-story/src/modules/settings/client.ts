/**
 * Browser side of settings: keep the stored values on this device (so they apply offline) and refresh them from GET /api/settings.
 * Call `startSettings()` once at app start (after the rules start); `refreshSettings()` any time after a God edit.
 */
import { apiCall } from '../../lib/cloudSync';
import { appStorage } from '../../lib/deployment';
import { setSettingOverrides } from './registry.ts';

const KEY = 'nesg.settings.v1';

export function loadCachedSettings(): void {
  try { const raw = appStorage.getItem(KEY); if (raw) setSettingOverrides(JSON.parse(raw)); } catch { /* keep code defaults */ }
}

export async function refreshSettings(): Promise<boolean> {
  const res = await apiCall('settings', {}, false);
  if (!res || !res.ok) return false;
  try {
    const body = (await res.json()) as { ok?: boolean; settings?: Record<string, unknown> };
    if (!body.ok || !body.settings || typeof body.settings !== 'object') return false;
    setSettingOverrides(body.settings);
    try { appStorage.setItem(KEY, JSON.stringify(body.settings)); } catch { /* private mode */ }
    return true;
  } catch { return false; }
}

export function startSettings(): Promise<boolean> {
  loadCachedSettings();
  return refreshSettings();
}
