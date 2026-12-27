/**
 * Client cache of the consumable bag (item-bag 0.1.0).
 * The server (D1 player_consumables + consumable_ledger) is the truth. The device keeps the last counts in
 * localStorage (nesg.consumables.v1) so the bag and hint buttons render at once and keep working offline:
 * an offline spend lowers the cached count and is queued, then replayed (same idemKey, so never twice) on the next sync.
 * State lives on globalThis so a standalone minigame chunk and the host share one cache and one change event.
 */
import { apiCall } from '../../lib/cloudSync';
import { appStorage } from '../../lib/deployment';
import { readPlayerId } from '../../lib/playerId';
import { HINT_BULB, helperById, listHelpers } from './catalog.ts';

export const CONSUMABLES_KEY = 'nesg.consumables.v1';
export const CONSUMABLES_EVENT = 'nes-consumables';

type Pending = { itemId: string; qty: number; idemKey: string; game?: string };
type Cached = { playerId: string; counts: Record<string, number>; pending: Pending[]; at: number };

type BagState = { memory: Cached | null };
const STATE_KEY = Symbol.for('nes.item-bag.state');
const holder = globalThis as typeof globalThis & { [STATE_KEY]?: BagState };
const state: BagState = (holder[STATE_KEY] ??= { memory: null });

export type BagView = { counts: Record<string, number>; stale: boolean };

function cleanCounts(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const n = Number(v);
    if (/^[a-z0-9-]{1,40}$/.test(k) && Number.isFinite(n) && n >= 0) out[k] = Math.floor(n);
  }
  return out;
}

function cleanPending(raw: unknown): Pending[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((p): p is Pending => !!p && typeof p === 'object' && typeof p.itemId === 'string' && typeof p.idemKey === 'string' && Number.isInteger(p.qty) && p.qty > 0).slice(-200);
}

function pid(): string {
  try { return readPlayerId().playerId; } catch { return ''; }
}

function load(): Cached {
  const me = pid();
  if (state.memory && state.memory.playerId === me) return state.memory;
  try {
    const c = JSON.parse(appStorage.getItem(CONSUMABLES_KEY) ?? 'null') as Cached | null;
    if (c && c.playerId === me) {
      state.memory = { playerId: me, counts: cleanCounts(c.counts), pending: cleanPending(c.pending), at: Number(c.at) || 0 };
      return state.memory;
    }
  } catch { /* no storage or bad JSON */ }
  state.memory = { playerId: me, counts: {}, pending: [], at: 0 };
  return state.memory;
}

function save(c: Cached): void {
  state.memory = c;
  try { appStorage.setItem(CONSUMABLES_KEY, JSON.stringify(c)); } catch { /* full */ }
  try { window.dispatchEvent(new CustomEvent(CONSUMABLES_EVENT, { detail: { counts: view(c) } })); } catch { /* no window */ }
}

/** Counts minus spends still waiting to reach the server. */
function view(c: Cached): Record<string, number> {
  const out = { ...c.counts };
  for (const p of c.pending) out[p.itemId] = Math.max(0, (out[p.itemId] ?? 0) - p.qty);
  return out;
}

export function readBag(): BagView {
  const c = load();
  return { counts: view(c), stale: true };
}

export function bagCount(itemId: string = HINT_BULB): number {
  return readBag().counts[itemId] ?? 0;
}

/** Bulbs available for hint fallback. */
export const hintBulbs = (): number => bagCount(HINT_BULB);

function newIdem(): string {
  try { return crypto.randomUUID(); } catch { return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`; }
}

async function post(path: string, body: unknown): Promise<{ status: number; body: Record<string, unknown> } | null> {
  const res = await apiCall(path, { method: 'POST', body: JSON.stringify(body) });
  if (!res) return null;
  let data: Record<string, unknown> = {};
  try { data = (await res.json()) as Record<string, unknown>; } catch { /* not json */ }
  return { status: res.status, body: data };
}

function applyServerCounts(data: Record<string, unknown>): boolean {
  if (!data || data.ok !== true || !data.counts || typeof data.counts !== 'object') return false;
  const c = load();
  save({ ...c, counts: cleanCounts(data.counts), at: Date.now() });
  return true;
}

let syncing: Promise<BagView> | null = null;

/** Replay queued offline spends, then GET the server counts. Offline: the cached view. */
export function syncBag(): Promise<BagView> {
  if (syncing) return syncing;
  syncing = (async () => {
    const start = load();
    for (const p of [...start.pending]) {
      const r = await post('bag/consumables/consume', { itemId: p.itemId, qty: p.qty, idemKey: p.idemKey, game: p.game });
      if (!r) return readBag();
      if (r.status >= 500) return readBag();
      // 2xx applied (or duplicate); 4xx (e.g. not enough on the server) -> drop it and trust the server counts.
      const c = load();
      const pending = c.pending.filter((x) => x.idemKey !== p.idemKey);
      if (r.status < 300 && applyServerCounts(r.body)) {
        const after = load();
        save({ ...after, pending });
      } else {
        save({ ...c, pending });
      }
    }
    const res = await apiCall('bag/consumables');
    if (res && res.ok) {
      try { applyServerCounts((await res.json()) as Record<string, unknown>); } catch { /* keep cache */ }
    }
    return readBag();
  })().finally(() => { syncing = null; });
  return syncing;
}

export type ConsumeResult = { ok: boolean; count: number; offline: boolean };

/**
 * Spend `qty` of a helper. Online: the server decides atomically (never below 0). Offline: allowed only when the
 * cached count covers it; the spend is queued and replayed later.
 */
export async function consumeHelper(itemId: string, qty = 1, game?: string): Promise<ConsumeResult> {
  if (!helperById(itemId)) return { ok: false, count: 0, offline: false };
  const n = Math.max(1, Math.floor(qty));
  if (bagCount(itemId) < n) return { ok: false, count: bagCount(itemId), offline: false };
  const idemKey = newIdem();
  const r = await post('bag/consumables/consume', { itemId, qty: n, idemKey, game });
  if (r && r.status < 300 && applyServerCounts(r.body)) return { ok: true, count: bagCount(itemId), offline: false };
  if (r && r.status >= 400 && r.status < 500) {
    if (r.body && r.body.counts) applyServerCounts({ ok: true, counts: r.body.counts });
    else void syncBag();
    return { ok: false, count: bagCount(itemId), offline: false };
  }
  // Offline / server unreachable: optimistic local spend, queued.
  const c = load();
  if ((view(c)[itemId] ?? 0) < n) return { ok: false, count: view(c)[itemId] ?? 0, offline: true };
  save({ ...c, pending: [...c.pending, { itemId, qty: n, idemKey, game }] });
  return { ok: true, count: bagCount(itemId), offline: true };
}

/** Spend one หลอดไฟคำใบ้ for a hint after the free per-board hints ran out. */
export const consumeHintBulb = (game?: string): Promise<ConsumeResult> => consumeHelper(HINT_BULB, 1, game);

/** Every helper with its cached count (for the bag tab). Helpers at 0 are listed too, so the tab explains them. */
export function bagRows(): { id: string; count: number }[] {
  const counts = readBag().counts;
  return listHelpers().map((h) => ({ id: h.id, count: counts[h.id] ?? 0 }));
}

/** Subscribe to bag changes (same page). Returns the unsubscribe. */
export function onBagChange(fn: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const h = () => fn();
  window.addEventListener(CONSUMABLES_EVENT, h);
  window.addEventListener('storage', h);
  return () => { window.removeEventListener(CONSUMABLES_EVENT, h); window.removeEventListener('storage', h); };
}
