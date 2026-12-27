/**
 * Server (Worker / D1) API for the shared consumable bag (item-bag 0.1.0).
 * Follows the wallet pattern (player_wallet + coin_ledger): consumable_ledger is append-only and audited by idem_key,
 * player_consumables caches the balance per (player_id, item_id). Every balance is >= 0 (CHECK + guarded insert).
 * Tables are created on first use, so preview works before the migration file is applied.
 *
 * Routes (player bearer):
 *   GET  /api/bag/consumables          -> { ok, counts, items }   (grants the one-time starter helpers first)
 *   POST /api/bag/consumables/consume  -> { itemId, qty?, idemKey, game? }  atomic spend, 409 when not enough
 * Routes (God bearer: god / super_god / a_god):
 *   POST /api/god/bag/consumables/grant -> { playerId, itemId, amount, idemKey?, reason? }  positive grant
 */
import { helperById, listHelpers } from './catalog.ts';

type Stmt = {
  bind(...args: unknown[]): Stmt;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta?: { changes?: number } }>;
};
export type BagDb = {
  prepare(sql: string): Stmt;
  batch(stmts: Stmt[]): Promise<{ meta?: { changes?: number } }[]>;
};

export const BAG_SCHEMA: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS consumable_ledger (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  player_id     TEXT NOT NULL REFERENCES players(playerId),
  item_id       TEXT NOT NULL,
  delta         INTEGER NOT NULL CHECK (delta <> 0),
  kind          TEXT NOT NULL CHECK (kind IN ('earn','spend')),
  reason        TEXT NOT NULL,
  game_id       TEXT,
  actor         TEXT NOT NULL DEFAULT 'server',
  balance_after INTEGER NOT NULL CHECK (balance_after >= 0),
  idem_key      TEXT NOT NULL UNIQUE,
  created_at    INTEGER NOT NULL
)`,
  `CREATE INDEX IF NOT EXISTS consumable_ledger_player ON consumable_ledger (player_id, item_id, id)`,
  `CREATE TABLE IF NOT EXISTS player_consumables (
  player_id      TEXT NOT NULL REFERENCES players(playerId),
  item_id        TEXT NOT NULL,
  balance        INTEGER NOT NULL DEFAULT 0 CHECK (balance >= 0),
  last_ledger_id INTEGER REFERENCES consumable_ledger(id),
  updated_at     INTEGER NOT NULL,
  PRIMARY KEY (player_id, item_id)
)`,
];

let ensured: Promise<void> | null = null;
export function ensureBagTables(db: BagDb): Promise<void> {
  ensured ??= db.batch(BAG_SCHEMA.map((sql) => db.prepare(sql))).then(() => undefined).catch((e) => { ensured = null; throw e; });
  return ensured;
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const err = (status: number, message: string, extra?: Record<string, unknown>) => json({ ok: false, error: message, ...(extra ?? {}) }, status);

async function readBody(req: Request): Promise<Record<string, unknown>> {
  try {
    const v = await req.json();
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

const IDEM_RE = /^[A-Za-z0-9:_-]{8,100}$/;
const GAME_RE = /^[a-z0-9-]{1,40}$/;
const MAX_GRANT = 999;

/** Bring the balance cache up to the newest ledger row of this item. */
function syncStmt(db: BagDb, pid: string, item: string, now: number): Stmt {
  return db.prepare(
    `INSERT INTO player_consumables (player_id, item_id, balance, last_ledger_id, updated_at)
     SELECT l.player_id, l.item_id, l.balance_after, l.id, ? FROM consumable_ledger l
     WHERE l.player_id=? AND l.item_id=? AND l.id > COALESCE((SELECT last_ledger_id FROM player_consumables WHERE player_id=? AND item_id=?), 0)
     ORDER BY l.id DESC LIMIT 1
     ON CONFLICT(player_id, item_id) DO UPDATE SET balance=excluded.balance, last_ledger_id=excluded.last_ledger_id, updated_at=excluded.updated_at`,
  ).bind(now, pid, item, pid, item);
}

export async function countsOf(db: BagDb, pid: string): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  for (const h of listHelpers()) counts[h.id] = 0;
  const { results } = await db.prepare('SELECT item_id, balance FROM player_consumables WHERE player_id=?').bind(pid).all<{ item_id: string; balance: number }>();
  for (const r of results) if (helperById(r.item_id)) counts[r.item_id] = Math.max(0, Number(r.balance) || 0);
  return counts;
}

/** Positive credit, idempotent by idemKey (append-only ledger row + balance cache in one batch). */
export async function grantConsumable(db: BagDb, pid: string, item: string, amount: number, reason: string, idemKey: string, actor = 'server', now = Date.now()): Promise<{ granted: boolean; balance: number }> {
  const n = Math.floor(amount);
  if (!helperById(item)) throw new Error('unknown item');
  if (!Number.isFinite(n) || n <= 0 || n > MAX_GRANT) throw new Error('bad amount');
  const res = await db.batch([
    db.prepare(
      `INSERT INTO consumable_ledger (player_id, item_id, delta, kind, reason, actor, balance_after, idem_key, created_at)
       SELECT ?, ?, ?, 'earn', ?, ?, COALESCE((SELECT balance FROM player_consumables WHERE player_id=? AND item_id=?), 0) + ?, ?, ?
       WHERE NOT EXISTS (SELECT 1 FROM consumable_ledger WHERE idem_key=?)`,
    ).bind(pid, item, n, reason.slice(0, 200), actor.slice(0, 80), pid, item, n, idemKey, now, idemKey),
    syncStmt(db, pid, item, now),
  ]);
  const granted = Number(res[0]?.meta?.changes ?? 0) > 0;
  const row = await db.prepare('SELECT balance FROM player_consumables WHERE player_id=? AND item_id=?').bind(pid, item).first<{ balance: number }>();
  return { granted, balance: Number(row?.balance ?? 0) };
}

/** One-time starter helpers (e.g. 3 หลอดไฟคำใบ้) so every player can try the bag. */
export async function grantStarter(db: BagDb, pid: string, now = Date.now()): Promise<void> {
  for (const h of listHelpers()) {
    if (h.starter > 0) await grantConsumable(db, pid, h.id, h.starter, 'starter', `starter:${h.id}:${pid}`, 'server', now);
  }
}

export type SpendResult = { ok: true; duplicate: boolean; counts: Record<string, number> } | { ok: false; error: 'insufficient'; counts: Record<string, number> };

/**
 * Atomic spend: the ledger row is inserted only when the cached balance covers qty (guard in the SELECT),
 * and balance_after is computed inside the same statement, so concurrent spends can never go below 0.
 * A repeated idemKey changes nothing and returns the current counts.
 */
export async function spendConsumable(db: BagDb, pid: string, item: string, qty: number, idemKey: string, game: string | null, now = Date.now()): Promise<SpendResult> {
  const key = `spend:${pid}:${idemKey}`;
  const before = await db.prepare('SELECT 1 AS ok FROM consumable_ledger WHERE idem_key=?').bind(key).first<{ ok: number }>();
  if (before?.ok) return { ok: true, duplicate: true, counts: await countsOf(db, pid) };
  const res = await db.batch([
    db.prepare(
      `INSERT INTO consumable_ledger (player_id, item_id, delta, kind, reason, game_id, actor, balance_after, idem_key, created_at)
       SELECT player_id, item_id, ?, 'spend', 'use', ?, 'player', balance - ?, ?, ? FROM player_consumables
       WHERE player_id=? AND item_id=? AND balance >= ?
       ON CONFLICT(idem_key) DO NOTHING`,
    ).bind(-qty, game, qty, key, now, pid, item, qty),
    syncStmt(db, pid, item, now),
  ]);
  const counts = await countsOf(db, pid);
  if (Number(res[0]?.meta?.changes ?? 0) > 0) return { ok: true, duplicate: false, counts };
  const again = await db.prepare('SELECT 1 AS ok FROM consumable_ledger WHERE idem_key=?').bind(key).first<{ ok: number }>();
  if (again?.ok) return { ok: true, duplicate: true, counts };
  return { ok: false, error: 'insufficient', counts };
}

function itemsView() {
  return listHelpers().map((h) => ({ id: h.id, effect: h.effect, games: h.games.map((g) => g.id) }));
}

/** Player routes under /api/bag. `pid` is the authenticated player. Returns null when the path is not ours. */
export async function bagApi(req: Request, db: BagDb, path: string, pid: string): Promise<Response | null> {
  if (path !== '/consumables' && path !== '/consumables/consume') return null;
  await ensureBagTables(db);
  if (path === '/consumables' && req.method === 'GET') {
    await grantStarter(db, pid);
    return json({ ok: true, counts: await countsOf(db, pid), items: itemsView() });
  }
  if (path === '/consumables/consume' && req.method === 'POST') {
    const b = await readBody(req);
    const itemId = String(b.itemId ?? '');
    if (!helperById(itemId)) return err(400, 'unknown item');
    const qty = b.qty === undefined ? 1 : Number(b.qty);
    if (!Number.isInteger(qty) || qty < 1 || qty > 99) return err(400, 'bad qty');
    const idemKey = String(b.idemKey ?? '');
    if (!IDEM_RE.test(idemKey)) return err(400, 'bad idemKey');
    const game = b.game === undefined || b.game === null ? null : String(b.game);
    if (game !== null && !GAME_RE.test(game)) return err(400, 'bad game');
    await grantStarter(db, pid);
    const out = await spendConsumable(db, pid, itemId, qty, idemKey, game);
    if (!out.ok) return err(409, 'insufficient', { counts: out.counts });
    return json({ ok: true, duplicate: out.duplicate, counts: out.counts });
  }
  return err(405, 'method');
}

/** God route POST /api/god/bag/consumables/grant. `god` is the authenticated God player (or null). */
export async function bagGodApi(req: Request, db: BagDb, path: string, god: { playerId: string; isGod: boolean } | null): Promise<Response | null> {
  if (path !== '/bag/consumables/grant') return null;
  if (req.method !== 'POST') return err(405, 'method');
  if (!god) return err(401, 'unauthorized');
  if (!god.isGod) return err(403, 'forbidden');
  const b = await readBody(req);
  const pid = String(b.playerId ?? '');
  if (!/^[A-Za-z0-9_-]{4,80}$/.test(pid)) return err(400, 'bad playerId');
  const itemId = String(b.itemId ?? '');
  if (!helperById(itemId)) return err(400, 'unknown item');
  const amount = Number(b.amount);
  if (!Number.isInteger(amount) || amount < 1 || amount > MAX_GRANT) return err(400, 'bad amount');
  const idem = b.idemKey === undefined ? crypto.randomUUID() : String(b.idemKey);
  if (!IDEM_RE.test(idem)) return err(400, 'bad idemKey');
  const reason = typeof b.reason === 'string' && b.reason.trim() ? b.reason.trim() : 'god-grant';
  await ensureBagTables(db);
  const exists = await db.prepare('SELECT 1 AS ok FROM players WHERE playerId=?').bind(pid).first<{ ok: number }>();
  if (!exists?.ok) return err(404, 'player not found');
  const out = await grantConsumable(db, pid, itemId, amount, reason, `grant:${pid}:${idem}`, `god:${god.playerId.slice(0, 8)}`);
  return json({ ok: true, granted: out.granted, playerId: pid, itemId, balance: out.balance, counts: await countsOf(db, pid) });
}
