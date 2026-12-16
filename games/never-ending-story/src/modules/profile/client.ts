/**
 * Browser side of profiles: keep what God stored on this device (so games pick the right profile offline) and refresh it from
 * GET /api/profiles. Call `startProfiles()` once at app start; `refreshProfiles()` any time after a God edit. Same as settings.
 */
import { apiCall } from '../../lib/cloudSync';
import { appStorage } from '../../lib/deployment';
import { setProfileOverrides } from './registry.ts';

const KEY = 'nesg.profiles.v1';

export function loadCachedProfiles(): void {
  try { const raw = appStorage.getItem(KEY); if (raw) setProfileOverrides(JSON.parse(raw)); } catch { /* keep code defaults */ }
}

export async function refreshProfiles(): Promise<boolean> {
  const res = await apiCall('profiles', {}, false);
  if (!res || !res.ok) return false;
  try {
    const body = (await res.json()) as { ok?: boolean; profiles?: Record<string, unknown> };
    if (!body.ok || !body.profiles || typeof body.profiles !== 'object') return false;
    setProfileOverrides(body.profiles);
    try { appStorage.setItem(KEY, JSON.stringify(body.profiles)); } catch { /* private mode */ }
    return true;
  } catch { return false; }
}

export function startProfiles(): Promise<boolean> {
  loadCachedProfiles();
  return refreshProfiles();
}
