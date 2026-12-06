/**
 * Browser side of the rule sets: keep the stored overrides on this device (so rules still apply offline) and refresh them from
 * GET /api/rules. Call `startRules()` once at app start; `refreshRules()` any time after a God edit.
 */
import { apiCall } from '../../lib/cloudSync';
import { appStorage } from '../../lib/deployment';
import { setRuleOverrides } from './registry.ts';

const KEY = 'nesg.rules.v1';

/** Apply the copy saved on this device. Synchronous, so the first result of a session already uses it. */
export function loadCachedRules(): void {
  try { const raw = appStorage.getItem(KEY); if (raw) setRuleOverrides(JSON.parse(raw)); } catch { /* keep code defaults */ }
}

/** Fetch the overrides and apply + save them. Resolves false when offline or the server did not answer (the cached copy stays). */
export async function refreshRules(): Promise<boolean> {
  const res = await apiCall('rules', {}, false);
  if (!res || !res.ok) return false;
  try {
    const body = (await res.json()) as { ok?: boolean; rules?: Record<string, unknown> };
    if (!body.ok || !body.rules || typeof body.rules !== 'object') return false;
    setRuleOverrides(body.rules);
    try { appStorage.setItem(KEY, JSON.stringify(body.rules)); } catch { /* private mode */ }
    return true;
  } catch { return false; }
}

export function startRules(): Promise<boolean> {
  loadCachedRules();
  return refreshRules();
}
