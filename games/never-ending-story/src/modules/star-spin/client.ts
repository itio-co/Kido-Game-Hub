/**
 * Client API & offline localStorage fallback for Star Spin (GAME-0013).
 * - Fetches presets & quotas from /api/wheel/presets (falls back to BUILTIN_PRESETS offline).
 * - Calls POST /api/wheel/spin for server-authoritative prize spins, updating gamification wallet cache.
 * - Saves player party wheels to D1 (/api/wheel/party) with offline localStorage fallback + sync.
 * - Creates/revokes/loads/copies party wheel share links (/api/wheel/share/:code).
 */
import { apiCall } from '../../lib/cloudSync';
import { appStorage } from '../../lib/deployment';
import { applyWalletBalance } from '../gamification';
import { BUILTIN_PRESETS, clonePreset } from './presets';
import type { SpinRecord, WheelPreset } from './engine';

export const LOCAL_PARTY_KEY = 'nesg.starSpin.partyWheels.v1';
export const LOCAL_HISTORY_KEY = 'nesg.starSpin.history.v1';

export type QuotaInfo = { remaining: number | null; nextAvailableAt: number | null; used: number };

export type WheelCatalogResponse = {
  ready: boolean;
  presets: WheelPreset[];
  myPartyWheels: WheelPreset[];
  quotas: Record<string, QuotaInfo>;
  unshownSpin: SpinRecord | null;
};

export function readLocalPartyWheels(): WheelPreset[] {
  try {
    const raw = JSON.parse(appStorage.getItem(LOCAL_PARTY_KEY) ?? '[]');
    if (Array.isArray(raw)) return raw as WheelPreset[];
  } catch { /* ignore */ }
  return [];
}

export function writeLocalPartyWheels(list: readonly WheelPreset[]): void {
  try { appStorage.setItem(LOCAL_PARTY_KEY, JSON.stringify(list)); } catch { /* full */ }
}

export function readLocalHistory(): SpinRecord[] {
  try {
    const raw = JSON.parse(appStorage.getItem(LOCAL_HISTORY_KEY) ?? '[]');
    if (Array.isArray(raw)) return raw as SpinRecord[];
  } catch { /* ignore */ }
  return [];
}

export function appendLocalHistory(entry: SpinRecord): SpinRecord[] {
  const next = [entry, ...readLocalHistory()].slice(0, 40);
  try { appStorage.setItem(LOCAL_HISTORY_KEY, JSON.stringify(next)); } catch { /* full */ }
  return next;
}

export async function fetchWheelCatalog(): Promise<WheelCatalogResponse> {
  const localParty = readLocalPartyWheels();
  try {
    const res = await apiCall('wheel/presets');
    if (res && res.ok) {
      const body = (await res.json()) as {
        ready?: boolean;
        presets?: WheelPreset[];
        myPartyWheels?: WheelPreset[];
        quotas?: Record<string, QuotaInfo>;
        unshownSpin?: SpinRecord | null;
      };
      const serverParty = Array.isArray(body.myPartyWheels) ? body.myPartyWheels : [];
      // Merge any offline-only local party wheels not yet on server
      const serverIds = new Set(serverParty.map((p) => p.id));
      const mergedParty = [...serverParty, ...localParty.filter((p) => !serverIds.has(p.id))];
      writeLocalPartyWheels(mergedParty);
      return {
        ready: !!body.ready,
        presets: Array.isArray(body.presets) && body.presets.length ? body.presets : BUILTIN_PRESETS.map(clonePreset),
        myPartyWheels: mergedParty,
        quotas: body.quotas ?? {},
        unshownSpin: body.unshownSpin ?? null,
      };
    }
  } catch { /* offline fallback */ }
  return {
    ready: false,
    presets: BUILTIN_PRESETS.map(clonePreset),
    myPartyWheels: localParty,
    quotas: {},
    unshownSpin: null,
  };
}

export type PrizeSpinReply =
  | { ok: true; idempotent: boolean; spin: SpinRecord; starBalance: number | null; quotaRemaining: number | null; nextAvailableAt: number | null }
  | { ok: false; error: string; nextAvailableAt?: number | null };

export async function requestPrizeSpin(presetId: string, requestId: string): Promise<PrizeSpinReply> {
  try {
    const res = await apiCall('wheel/spin', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ presetId, requestId }),
    });
    if (!res) return { ok: false, error: 'offline' };
    const body = (await res.json()) as PrizeSpinReply & { starBalance?: number | null };
    if (res.ok && body.ok) {
      if (typeof body.starBalance === 'number') {
        applyWalletBalance('star', body.starBalance);
      }
      return body;
    }
    return { ok: false, error: (body as { error?: string }).error ?? `http-${res.status}`, nextAvailableAt: (body as { nextAvailableAt?: number | null }).nextAvailableAt };
  } catch {
    return { ok: false, error: 'network' };
  }
}

export async function markSpinShown(spinId: number): Promise<void> {
  try {
    await apiCall(`wheel/spins/${spinId}/shown`, { method: 'POST' });
  } catch { /* non-fatal */ }
}

export async function savePartyWheel(preset: WheelPreset): Promise<{ ok: boolean; synced: boolean; preset: WheelPreset; error?: string }> {
  // Always save locally first (offline-first!)
  const local = readLocalPartyWheels();
  const nextLocal = [...local.filter((p) => p.id !== preset.id), preset];
  writeLocalPartyWheels(nextLocal);
  try {
    const res = await apiCall('wheel/party', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(preset),
    });
    if (res && res.ok) {
      const body = (await res.json()) as { preset?: WheelPreset };
      const saved = body.preset ?? preset;
      writeLocalPartyWheels([...local.filter((p) => p.id !== saved.id && p.id !== preset.id), saved]);
      return { ok: true, synced: true, preset: saved };
    }
  } catch { /* offline */ }
  return { ok: true, synced: false, preset };
}

export async function deletePartyWheel(id: string): Promise<void> {
  writeLocalPartyWheels(readLocalPartyWheels().filter((p) => p.id !== id));
  try {
    await apiCall(`wheel/party/${encodeURIComponent(id)}`, { method: 'DELETE' });
  } catch { /* offline */ }
}

export async function createPartyShareLink(presetId: string): Promise<{ ok: boolean; code?: string; error?: string }> {
  try {
    const res = await apiCall(`wheel/party/${encodeURIComponent(presetId)}/share`, { method: 'POST' });
    if (!res) return { ok: false, error: 'offline' };
    const body = (await res.json()) as { ok?: boolean; code?: string; error?: string };
    return res.ok && body.code ? { ok: true, code: body.code } : { ok: false, error: body.error ?? 'share-failed' };
  } catch {
    return { ok: false, error: 'network' };
  }
}

export async function revokePartyShareLink(presetId: string): Promise<boolean> {
  try {
    const res = await apiCall(`wheel/party/${encodeURIComponent(presetId)}/share`, { method: 'DELETE' });
    return !!res?.ok;
  } catch {
    return false;
  }
}

export async function fetchSharedPartyWheel(code: string): Promise<{ ok: boolean; preset?: WheelPreset; error?: string }> {
  try {
    const res = await apiCall(`wheel/share/${encodeURIComponent(code)}`);
    if (!res) return { ok: false, error: 'offline' };
    const body = (await res.json()) as { ok?: boolean; preset?: WheelPreset; error?: string };
    return res.ok && body.preset ? { ok: true, preset: body.preset } : { ok: false, error: body.error ?? 'not-found' };
  } catch {
    return { ok: false, error: 'network' };
  }
}

export async function copySharedPartyWheel(code: string): Promise<{ ok: boolean; preset?: WheelPreset; error?: string }> {
  try {
    const res = await apiCall(`wheel/share/${encodeURIComponent(code)}/copy`, { method: 'POST' });
    if (!res) return { ok: false, error: 'offline' };
    const body = (await res.json()) as { ok?: boolean; preset?: WheelPreset; error?: string };
    if (res.ok && body.preset) {
      const local = readLocalPartyWheels();
      writeLocalPartyWheels([...local.filter((p) => p.id !== body.preset!.id), body.preset]);
      return { ok: true, preset: body.preset };
    }
    return { ok: false, error: body.error ?? 'copy-failed' };
  } catch {
    return { ok: false, error: 'network' };
  }
}

export function partyShareUrlFor(code: string): string {
  if (typeof window === 'undefined') return `#/play/star-spin?share=${encodeURIComponent(code)}`;
  const url = new URL(window.location.href);
  url.hash = `#/play/star-spin?share=${encodeURIComponent(code)}`;
  return url.toString();
}
