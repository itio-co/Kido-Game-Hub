/**
 * Client entry of the gamification module: registers the coin item kind + Streak Coin item, and reads the server
 * wallet (display only; the server ledger is the truth). Coins live in the player's bag (กระเป๋า) as one stack.
 */
import { registerItems, registerKinds, type Item, type ItemKindRecord } from '../item';
import { apiCall } from '../../lib/cloudSync';
import { appStorage } from '../../lib/deployment';
import { readPlayerId } from '../../lib/playerId';
import catalog from './items.json' with { type: 'json' };
import { definitionsFor } from './rules';

export { GAM_VERSION } from './version';
export { definitionsFor, streakBlockDef, type StreakBlockDef } from './rules';

registerKinds(catalog.kinds as ItemKindRecord[]);
registerItems(catalog.items as Item[]);

/** Item slug of each currency (the bag shows coins as that item with a count). */
export const CURRENCY_ITEMS: Readonly<Record<string, string>> = Object.fromEntries(
  definitionsFor().currencies.map((c) => [c.id, c.itemSlug]),
);

export type Unlock = { achievementId: string; periodKey: string; badge: boolean; coins: { currency: string; amount: number } };
export type Wallet = { balances: Record<string, number>; at: number; stale: boolean };

export const WALLET_KEY = 'nesg.wallet.v1';
export const WALLET_EVENT = 'nes-wallet';

type Cached = { playerId: string; balances: Record<string, number>; at: number };

function cleanBalances(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const n = Number(v);
    if (/^[a-z0-9-]{1,40}$/.test(k) && Number.isFinite(n) && n >= 0) out[k] = Math.floor(n);
  }
  return out;
}

/** Last wallet loaded for this player (stale = from cache). Zero balances when nothing was loaded yet. */
export function readWallet(): Wallet {
  try {
    const c = JSON.parse(appStorage.getItem(WALLET_KEY) ?? 'null') as Cached | null;
    if (c && c.playerId === readPlayerId().playerId) return { balances: cleanBalances(c.balances), at: c.at, stale: true };
  } catch { /* no storage or bad JSON */ }
  return { balances: {}, at: 0, stale: true };
}

/** GET /players/me/wallet. Offline or before the server knows the player: the cached wallet. */
export async function fetchWallet(): Promise<Wallet> {
  const res = await apiCall('players/me/wallet');
  if (!res || !res.ok) return readWallet();
  try {
    const body = (await res.json()) as { wallet?: { balances?: unknown } };
    const balances = cleanBalances(body.wallet?.balances);
    const at = Date.now();
    try { appStorage.setItem(WALLET_KEY, JSON.stringify({ playerId: readPlayerId().playerId, balances, at } satisfies Cached)); } catch { /* full */ }
    try { window.dispatchEvent(new CustomEvent(WALLET_EVENT, { detail: { balances } })); } catch { /* no window */ }
    return { balances, at, stale: false };
  } catch {
    return readWallet();
  }
}

/** Bag view of a wallet: item slugs to show and their stack counts (coins with a zero balance are hidden). */
export function walletStacks(w: Wallet): { ids: string[]; counts: Record<string, number> } {
  const ids: string[] = [];
  const counts: Record<string, number> = {};
  for (const [currency, slug] of Object.entries(CURRENCY_ITEMS)) {
    const n = w.balances[currency] ?? 0;
    if (n > 0) { ids.push(slug); counts[slug] = n; }
  }
  return { ids, counts };
}

/** Unlocks from a STREAK_EVENT detail (shape-checked; the server sends them). */
export function unlocksOf(detail: unknown): Unlock[] {
  const raw = (detail as { unlocks?: unknown } | null)?.unlocks;
  if (!Array.isArray(raw)) return [];
  return raw.filter((u): u is Unlock => !!u && typeof (u as Unlock).achievementId === 'string' && typeof (u as Unlock).coins?.amount === 'number');
}
