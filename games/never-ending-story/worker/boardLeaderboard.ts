/**
 * Worker routes for per-board leaderboards (Durable Object BoardLeaderboardDO, binding BOARD_LEADERBOARD).
 *   POST /api/leaderboard/:challengeId/score   (Bearer required) submit a finished board
 *        body { score, tieBreaker?, meta?, includeTop? }
 *   GET  /api/leaderboard/:challengeId         (Bearer optional) top list + my standing (?limit=, ?includeTop=0)
 *
 * :challengeId is one segment ("meawdoku:easy:1", "meawdoku%3Achallenge%3Aeasy-1", "share:<code>") or the
 * three-segment built-in form "<game>/<scope>/<id>". One Leaderboard DO per Challenge.
 * "1 person = 1 voice": the player's best score per board lives in the thin D1 table board_player_best,
 * PK (player_id, board_key), read/written by primary key only (never COUNT/ORDER BY over players).
 * The DO hears only about a first clear or a strictly higher best.
 */
import { challengeIdFromSegments, parseScoreBody, cleanDisplayName, type ScoreSubmission } from '../src/lib/boardLeaderboard.ts';

export { BoardLeaderboardDO } from './boardLeaderboardDO.ts';

export interface BoardLeaderboardStub {
  fetch(input: Request | string, init?: RequestInit): Promise<Response>;
}
export interface BoardLeaderboardNamespace {
  idFromName(name: string): unknown;
  get(id: unknown): BoardLeaderboardStub;
  getByName?(name: string): BoardLeaderboardStub;
}

interface D1Like {
  prepare(sql: string): {
    bind(...args: unknown[]): {
      first<T = Record<string, unknown>>(): Promise<T | null>;
      run(): Promise<{ meta?: { changes?: number } }>;
    };
  };
}

export interface BoardLeaderboardEnv {
  DB: D1Like;
  BOARD_LEADERBOARD?: BoardLeaderboardNamespace;
}

const json = (data: unknown, status = 200, cache = 'no-store') =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cache } });

const TABLE_SQL = `CREATE TABLE IF NOT EXISTS board_player_best (
  player_id TEXT NOT NULL,
  board_key TEXT NOT NULL,
  best_score INTEGER NOT NULL,
  tie_breaker INTEGER NOT NULL DEFAULT 0,
  meta_json TEXT NOT NULL DEFAULT '{}',
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (player_id, board_key)
)`;
const tableReady = new WeakSet<object>();

async function ensureTable(db: D1Like): Promise<void> {
  if (tableReady.has(db as object)) return;
  await db.prepare(TABLE_SQL).bind().run();
  tableReady.add(db as object);
}

type BestRow = { best_score: number };

async function readBest(db: D1Like, playerId: string, key: string): Promise<BestRow | null> {
  return db.prepare('SELECT best_score FROM board_player_best WHERE player_id = ? AND board_key = ?').bind(playerId, key).first<BestRow>();
}

function stubFor(ns: BoardLeaderboardNamespace, key: string): BoardLeaderboardStub {
  return ns.getByName ? ns.getByName(key) : ns.get(ns.idFromName(key));
}

async function nicknameOf(db: D1Like, playerId: string): Promise<string> {
  const row = await db.prepare('SELECT nickname FROM players WHERE playerId = ?').bind(playerId).first<{ nickname: string | null }>().catch(() => null);
  return cleanDisplayName(row?.nickname ?? '');
}

const ROUTE = /^\/leaderboard\/(.+?)(\/score)?$/;

type DoView = { ok?: boolean; totalPlayers: number; bucketWidth?: number; top: unknown[]; me: { rank: number; percentile: number; displayName?: string; inTop?: boolean; score?: number } | null };

/**
 * Returns null when the path is not a board-leaderboard route.
 * `playerId` is the authenticated player (null = anonymous).
 */
export async function boardLeaderboardApi(req: Request, env: BoardLeaderboardEnv, path: string, playerId: string | null): Promise<Response | null> {
  const m = ROUTE.exec(path);
  if (!m) return null;
  const isScore = !!m[2];
  const key = challengeIdFromSegments(m[1]!.split('/'));
  if (!key) return json({ ok: false, error: 'bad challenge' }, 400);
  if (!env.BOARD_LEADERBOARD) return json({ ok: false, error: 'leaderboard unavailable' }, 503);
  const stub = stubFor(env.BOARD_LEADERBOARD, key);
  const url = new URL(req.url);
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit')) || 100));
  const includeTop = url.searchParams.get('includeTop') !== '0';

  if (!isScore && req.method === 'GET') {
    await ensureTable(env.DB);
    const mine = playerId ? await readBest(env.DB, playerId, key) : null;
    const q = new URLSearchParams({ limit: String(limit) });
    if (!includeTop) q.set('includeTop', '0');
    if (playerId && mine) { q.set('player', playerId); q.set('score', String(mine.best_score)); }
    const res = await stub.fetch('https://board-leaderboard/board?' + q.toString());
    const data = (await res.json()) as DoView;
    if (data.me && !data.me.displayName && playerId) data.me.displayName = await nicknameOf(env.DB, playerId);
    // Anonymous reads may sit in a short shared cache; personal reads never do.
    return json({ ...data, challengeId: key }, res.status, playerId ? 'private, no-store' : 'public, max-age=15');
  }

  if (isScore && req.method === 'POST') {
    if (!playerId) return json({ ok: false, error: 'unauthorized' }, 401);
    let body: unknown;
    try { body = await req.json(); } catch { return json({ ok: false, error: 'bad json' }, 400); }
    const sub = parseScoreBody(body);
    if (!sub) return json({ ok: false, error: 'bad score' }, 400);
    await ensureTable(env.DB);
    const displayName = await nicknameOf(env.DB, playerId);
    const now = Date.now();
    const metaJson = JSON.stringify(sub.meta);

    // Compare-and-set on the PK so two concurrent submits from the same player cannot both count as "first".
    let prevBest: number | null = null;
    let changed = false;
    for (let attempt = 0; attempt < 4 && !changed; attempt++) {
      const prev = await readBest(env.DB, playerId, key);
      prevBest = prev ? Number(prev.best_score) : null;
      if (prevBest !== null && sub.score <= prevBest) break;
      if (prevBest === null) {
        const r = await env.DB.prepare(
          'INSERT OR IGNORE INTO board_player_best (player_id, board_key, best_score, tie_breaker, meta_json, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
        ).bind(playerId, key, sub.score, sub.tieBreaker, metaJson, now).run();
        changed = (r.meta?.changes ?? 0) > 0;
      } else {
        const r = await env.DB.prepare(
          `UPDATE board_player_best SET best_score = ?, tie_breaker = ?, meta_json = ?, updated_at = ?
           WHERE player_id = ? AND board_key = ? AND best_score = ?`,
        ).bind(sub.score, sub.tieBreaker, metaJson, now, playerId, key, prevBest).run();
        changed = (r.meta?.changes ?? 0) > 0;
      }
    }

    if (!changed) {
      const stored = await readBest(env.DB, playerId, key);
      const best = stored ? Number(stored.best_score) : sub.score;
      const q = new URLSearchParams({ limit: String(limit), player: playerId, score: String(best) });
      if (!sub.includeTop) q.set('includeTop', '0');
      const res = await stub.fetch('https://board-leaderboard/board?' + q.toString());
      const data = (await res.json()) as DoView;
      return json({
        ok: true, challengeId: key, totalPlayers: data.totalPlayers, rank: data.me?.rank ?? null, percentile: data.me?.percentile ?? null,
        isNewBest: false, prevBest: best, bestScore: best, top: data.top, me: data.me ? { ...data.me, displayName } : null,
      });
    }

    const payload: ScoreSubmission = {
      playerId, displayName, score: sub.score, prevBest, tieBreaker: sub.tieBreaker, meta: sub.meta, includeTop: sub.includeTop,
    };
    let data: DoView;
    try {
      const res = await stub.fetch('https://board-leaderboard/submit?limit=' + limit, { method: 'POST', body: JSON.stringify(payload) });
      if (!res.ok) throw new Error('do ' + res.status);
      data = (await res.json()) as DoView;
    } catch {
      // Roll the stored best back so a retry can still count this score in the histogram.
      if (prevBest === null) {
        await env.DB.prepare('DELETE FROM board_player_best WHERE player_id = ? AND board_key = ? AND best_score = ?').bind(playerId, key, sub.score).run();
      } else {
        await env.DB.prepare('UPDATE board_player_best SET best_score = ? WHERE player_id = ? AND board_key = ? AND best_score = ?').bind(prevBest, playerId, key, sub.score).run();
      }
      return json({ ok: false, error: 'leaderboard unavailable' }, 503);
    }
    if (!sub.includeTop) data.top = [];
    return json({
      ok: true, challengeId: key, totalPlayers: data.totalPlayers, rank: data.me?.rank ?? null, percentile: data.me?.percentile ?? null,
      isNewBest: true, prevBest, bestScore: sub.score, top: data.top, me: data.me ? { ...data.me, displayName } : null,
    });
  }

  return json({ ok: false, error: 'method' }, 405);
}
