/**
 * Client entry of the gamification module: registers the coin item kind + Streak Coin item, and reads the server
 * wallet (display only; the server ledger is the truth). Coins live in the player's bag (กระเป๋า) as one stack.
 */
import { registerItems, registerKinds, type Item, type ItemKindRecord } from '../item';
import { apiCall } from '../../lib/cloudSync';
import { appStorage } from '../../lib/deployment';
import { readPlayerId } from '../../lib/playerId';
import catalog from './items.json' with { type: 'json' };
import { definitionsFor, seedRules } from './rules';

export { GAM_VERSION } from './version';
export { definitionsFor, streakBlockDef, type StreakBlockDef } from './rules';
export { default as AchievementList } from './AchievementList.svelte';
export { default as AchievementsPage } from './AchievementsPage.svelte';
export { default as AchievementIcon } from './AchievementIcon.svelte';
export { buildCatalog, type AchievementCatalog, type AchievementEntry, type AchievementGroup, type AchievementInput } from './catalog';
export { registerAchievementIcon, achievementIconIds, glyphFor, tierIconId, firstClearIconId } from './icons';
export { ACHIEVEMENTS_PAGE_FLAG } from './flag';
export { default as AchievementAdmin } from './AchievementAdmin.svelte';

registerKinds(catalog.kinds as ItemKindRecord[]);
registerItems(catalog.items as Item[]);

/** Item slug of each currency (the bag shows coins as that item with a count). */
export const CURRENCY_ITEMS: Readonly<Record<string, string>> = Object.fromEntries(
  definitionsFor().currencies.map((c) => [c.id, c.itemSlug]),
);

export type Unlock = { achievementId: string; metricKey: string; periodKey: string; badge: boolean; threshold: number; coins: { currency: string; amount: number } | null };
/** One row of the achievement list (server `GET /players/me/achievements`). `value` = the metric's current value; `earned` = times earned. */
export type AchievementRowData = {
  key: string; metricKey: string; operator: '>='; threshold: number; tier: number; repeatable: boolean;
  reward: { type: string; amount: number } | null; value: number; earned: number;
};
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

export const ACHIEVEMENTS_KEY = 'nesg.achievements.v1';

function cleanRows(raw: unknown): AchievementRowData[] {
  if (!Array.isArray(raw)) return [];
  const out: AchievementRowData[] = [];
  for (const r of raw as Record<string, unknown>[]) {
    if (!r || typeof r.key !== 'string' || typeof r.metricKey !== 'string' || !/^[a-z0-9_-]{1,40}$/.test(r.key + '') || !Number.isFinite(Number(r.threshold)) || Number(r.threshold) < 1) continue;
    const reward = r.reward && typeof r.reward === 'object' && Number((r.reward as { amount?: unknown }).amount) >= 1 && typeof (r.reward as { type?: unknown }).type === 'string'
      ? { type: (r.reward as { type: string }).type, amount: Math.floor(Number((r.reward as { amount: unknown }).amount)) } : null;
    out.push({ key: r.key, metricKey: r.metricKey, operator: '>=', threshold: Math.floor(Number(r.threshold)), tier: Math.max(1, Math.floor(Number(r.tier)) || out.length + 1), repeatable: !!r.repeatable, reward, value: Math.max(0, Math.floor(Number(r.value) || 0)), earned: Math.max(0, Math.floor(Number(r.earned) || 0)) });
  }
  return out;
}

/** Last achievement list loaded for this player; before the first load (or offline on a new device) the built-in seed rules with nothing earned. */
export function readAchievements(): AchievementRowData[] {
  try {
    const c = JSON.parse(appStorage.getItem(ACHIEVEMENTS_KEY) ?? 'null') as { playerId: string; rows: unknown } | null;
    if (c && c.playerId === readPlayerId().playerId) {
      const rows = cleanRows(c.rows);
      if (rows.length) return rows;
    }
  } catch { /* no storage or bad JSON */ }
  return seedRules().filter((r) => r.active).map((r) => ({ key: r.key, metricKey: r.metricKey, operator: r.operator, threshold: r.threshold, tier: r.tier, repeatable: r.repeatable, reward: r.reward, value: 0, earned: 0 }));
}

/** GET /players/me/achievements. Offline or before the server knows the player: the cached list. */
export async function fetchAchievements(): Promise<AchievementRowData[]> {
  const res = await apiCall('players/me/achievements');
  if (!res || !res.ok) return readAchievements();
  try {
    const rows = cleanRows(((await res.json()) as { rows?: unknown }).rows);
    if (!rows.length) return readAchievements();
    try { appStorage.setItem(ACHIEVEMENTS_KEY, JSON.stringify({ playerId: readPlayerId().playerId, rows })); } catch { /* full */ }
    return rows;
  } catch {
    return readAchievements();
  }
}

/** Currencies hidden from the player bag (1.3.0: streak-coin is dormant; 1.5.0: star is always shown when balance > 0). */
export const HIDDEN_CURRENCIES: ReadonlySet<string> = new Set(['streak-coin']);

/** Update one currency balance in the client cache and broadcast WALLET_EVENT (after a server-confirmed credit such as Star Spin). */
export function applyWalletBalance(currency: string, balance: number): Wallet {
  const cur = readWallet();
  const nextBalance = Math.max(0, Math.floor(Number(balance) || 0));
  const balances = { ...cur.balances, [currency]: nextBalance };
  const at = Date.now();
  try { appStorage.setItem(WALLET_KEY, JSON.stringify({ playerId: readPlayerId().playerId, balances, at } satisfies Cached)); } catch { /* full */ }
  try { window.dispatchEvent(new CustomEvent(WALLET_EVENT, { detail: { balances } })); } catch { /* no window */ }
  return { balances, at, stale: false };
}

/** Bag view of a wallet: item slugs to show and their stack counts (zero balances and HIDDEN_CURRENCIES are hidden). */
export function walletStacks(w: Wallet): { ids: string[]; counts: Record<string, number> } {
  const ids: string[] = [];
  const counts: Record<string, number> = {};
  for (const [currency, slug] of Object.entries(CURRENCY_ITEMS)) {
    if (HIDDEN_CURRENCIES.has(currency)) continue;
    const n = w.balances[currency] ?? 0;
    if (n > 0) { ids.push(slug); counts[slug] = n; }
  }
  return { ids, counts };
}

/** Unlocks from a STREAK_EVENT detail (shape-checked; the server sends them). */
export function unlocksOf(detail: unknown): Unlock[] {
  const raw = (detail as { unlocks?: unknown } | null)?.unlocks;
  if (!Array.isArray(raw)) return [];
  return raw.filter((u): u is Unlock => !!u && typeof (u as Unlock).achievementId === 'string' && ((u as Unlock).coins === null || typeof (u as Unlock).coins?.amount === 'number'));
}
