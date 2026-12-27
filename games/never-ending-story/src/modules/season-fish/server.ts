/**
 * Worker API of the season fish collection (season-fish 0.1.0), mounted by worker/index.ts:
 * - GET  /api/season/fish        current season's fish catalog (public); with a player token also that player's collection
 *                                for currentSeason().id (season-scoped rows; a new season starts from empty rows).
 * - POST /api/season/fish/award  { awardId, gameId, levelId, seasonId? } for the signed-in player.
 * The server verifies the game against the catalog, decides the first-clear bonus from its own ledger, picks the
 * species, is idempotent by (player, awardId) and rate-limits new awards per player. Tables are created on first use
 * (migration worker/migrations/037_season_fish.sql). Positive-only: an award only ever adds fish.
 */
import './seasonItems.ts';
import { currentFishSeason, fishSeasonPublic } from './catalog.ts';
import {
  RATE_LIMIT_PER_MINUTE, awardRandomUnit, drawSeasonFishBatch, dropsFor, fishRewardFor, levelKey, validateAwardRequest, type AlbumCounts,
} from './domain.ts';

type Stmt = {
  bind(...args: unknown[]): Stmt;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta?: { changes?: number } }>;
};
export type SeasonFishDb = { prepare(sql: string): Stmt; batch(stmts: Stmt[]): Promise<unknown> };

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const err = (status: number, error: string) => json({ ok: false, error }, status);

export const SEASON_TABLE_SQL = [
  `CREATE TABLE IF NOT EXISTS season_fish_collection (
    player_id TEXT NOT NULL,
    season_id TEXT NOT NULL,
    species_id TEXT NOT NULL,
    count INTEGER NOT NULL DEFAULT 0 CHECK (count >= 0),
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (player_id, season_id, species_id)
  )`,
  `CREATE TABLE IF NOT EXISTS season_fish_ledger (
    player_id TEXT NOT NULL,
    award_id TEXT NOT NULL,
    season_id TEXT NOT NULL,
    game_id TEXT NOT NULL,
    level_id TEXT NOT NULL,
    drops_json TEXT NOT NULL,
    count INTEGER NOT NULL CHECK (count >= 1),
    first_clear INTEGER NOT NULL DEFAULT 0 CHECK (first_clear IN (0, 1)),
    created_at INTEGER NOT NULL,
    PRIMARY KEY (player_id, award_id)
  )`,
  'CREATE INDEX IF NOT EXISTS season_fish_ledger_level ON season_fish_ledger (player_id, season_id, game_id, level_id)',
  'CREATE INDEX IF NOT EXISTS season_fish_ledger_time ON season_fish_ledger (player_id, created_at)',
];

let ready: Promise<void> | null = null;
export function ensureSeasonTables(db: SeasonFishDb): Promise<void> {
  if (!ready) ready = db.batch(SEASON_TABLE_SQL.map((sql) => db.prepare(sql))).then(() => undefined).catch((e) => { ready = null; throw e; });
  return ready;
}

async function snapshot(db: SeasonFishDb, playerId: string, seasonId: string) {
  const rows = (await db.prepare('SELECT species_id, count FROM season_fish_collection WHERE player_id = ? AND season_id = ?').bind(playerId, seasonId).all<{ species_id: string; count: number }>()).results;
  const counts: AlbumCounts = {};
  for (const r of rows) if (Number(r.count) > 0) counts[r.species_id] = Number(r.count);
  const ledger = (await db.prepare('SELECT award_id, game_id, level_id FROM season_fish_ledger WHERE player_id = ? AND season_id = ? ORDER BY created_at ASC LIMIT 1000').bind(playerId, seasonId).all<{ award_id: string; game_id: string; level_id: string }>()).results;
  return {
    counts,
    cleared: [...new Set(ledger.map((l) => levelKey(l.game_id, l.level_id)))],
    awardIds: ledger.map((l) => l.award_id),
  };
}

export async function seasonFishApi(req: Request, db: SeasonFishDb, path: string, playerId: string | null, nowMs: number = Date.now()): Promise<Response> {
  const season = currentFishSeason(nowMs);
  if (path === '/season/fish' && req.method === 'GET') {
    let collection = null;
    await ensureSeasonTables(db);
    if (playerId) {
      collection = await snapshot(db, playerId, season.id);
    }
    return json({ ok: true, season: fishSeasonPublic(season), collection });
  }
  if (path === '/season/fish/award' && req.method === 'POST') {
    if (!playerId) return err(401, 'unauthorized');
    let body: unknown = null;
    try { body = await req.json(); } catch { return err(400, 'bad-body'); }
    const v = validateAwardRequest(body, nowMs);
    if (!v.ok) return err(400, v.error);
    const { awardId, gameId, levelId, seasonId, draws } = v.value;
    await ensureSeasonTables(db);

    const prior = await db.prepare('SELECT drops_json, count, first_clear FROM season_fish_ledger WHERE player_id = ? AND award_id = ?')
      .bind(playerId, awardId).first<{ drops_json: string; count: number; first_clear: number }>();
    if (prior) {
      const drops = JSON.parse(prior.drops_json) as string[];
      return json({ ok: true, duplicate: true, drops, count: Number(prior.count), bonus: Number(prior.first_clear) ? 1 : 0, firstClear: !!Number(prior.first_clear), collection: await snapshot(db, playerId, seasonId) });
    }

    // Revision 2: leftover ปลาทู lives = 0 means no draw rights. Nothing is written.
    if (draws === 0) {
      return json({ ok: true, duplicate: false, skipped: true, drops: [], count: 0, bonus: 0, firstClear: false, rights: 0, collection: await snapshot(db, playerId, seasonId) });
    }

    const recent = await db.prepare('SELECT COUNT(*) AS n FROM season_fish_ledger WHERE player_id = ? AND created_at > ?')
      .bind(playerId, nowMs - 60_000).first<{ n: number }>();
    if (Number(recent?.n ?? 0) >= RATE_LIMIT_PER_MINUTE) return err(429, 'rate-limited');

    const seen = await db.prepare('SELECT 1 AS ok FROM season_fish_ledger WHERE player_id = ? AND season_id = ? AND game_id = ? AND level_id = ? LIMIT 1')
      .bind(playerId, seasonId, gameId, levelId).first<{ ok: number }>();
    const batch = draws !== null;
    const reward = batch
      ? { base: draws, bonus: 0, count: draws, firstClear: false }
      : fishRewardFor({ won: true, firstClear: !seen });
    // All N fish of this win are drawn here, in this one request.
    const drops = batch ? drawSeasonFishBatch(season, reward.count, awardRandomUnit(awardId)) : dropsFor(season, awardId, reward.count);
    const perSpecies = new Map<string, number>();
    for (const id of drops) perSpecies.set(id, (perSpecies.get(id) ?? 0) + 1);
    // One D1 transaction (db.batch) for the whole batch: collection rows are added only while this award has no ledger
    // row yet, then the ledger row is inserted with INSERT OR IGNORE. A concurrent retry of the same awardId therefore
    // adds no fish twice, and either every fish of the batch is stored or none is.
    const notYet = 'NOT EXISTS (SELECT 1 FROM season_fish_ledger WHERE player_id = ? AND award_id = ?)';
    await db.batch([
      ...[...perSpecies].map(([species, n]) => db.prepare(`INSERT INTO season_fish_collection (player_id, season_id, species_id, count, updated_at)
        SELECT ?, ?, ?, ?, ? WHERE ${notYet}
        ON CONFLICT(player_id, season_id, species_id) DO UPDATE SET count = count + excluded.count, updated_at = excluded.updated_at`)
        .bind(playerId, seasonId, species, n, nowMs, playerId, awardId)),
      db.prepare('INSERT OR IGNORE INTO season_fish_ledger (player_id, award_id, season_id, game_id, level_id, drops_json, count, first_clear, created_at) VALUES (?,?,?,?,?,?,?,?,?)')
        .bind(playerId, awardId, seasonId, gameId, levelId, JSON.stringify(drops), drops.length, reward.firstClear ? 1 : 0, nowMs),
    ]);
    const stored = await db.prepare('SELECT drops_json, count, first_clear FROM season_fish_ledger WHERE player_id = ? AND award_id = ?')
      .bind(playerId, awardId).first<{ drops_json: string; count: number; first_clear: number }>();
    const finalDrops = stored ? JSON.parse(stored.drops_json) as string[] : drops;
    const same = JSON.stringify(finalDrops) === JSON.stringify(drops);
    return json({
      ok: true, duplicate: !same, drops: finalDrops, count: finalDrops.length,
      bonus: stored && Number(stored.first_clear) ? 1 : 0, firstClear: !!(stored && Number(stored.first_clear)),
      ...(batch ? { rights: draws } : {}),
      collection: await snapshot(db, playerId, seasonId),
    });
  }
  return err(404, 'not-found');
}
