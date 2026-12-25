/**
 * BoardLeaderboardDO (binding BOARD_LEADERBOARD): SQLite-backed Durable Object, one instance per board key
 * "<game>:<scope>:<id>" (e.g. "meawdoku:easy:1" per level, "meawdoku:challenge:<id>" per challenge).
 * Game-agnostic: columns are generic and game details live in meta_json, so any game reuses it unchanged.
 *
 * Tables (ctx.storage.sql):
 *   histogram(id = 1, bucket_width, total_players, counts)  ONE row: counts is a packed JSON array of MAX_BUCKETS (50)
 *                                                          integers, so a histogram read/write touches 1 row (~200 bytes)
 *   top_scores(player_id PK, display_name, score, tie_breaker, meta_json, updated_at)  capped at TOP_LIMIT (100) rows
 *
 * Percentile (histogram) and Top-100 (top_scores) are independent: a submit with includeTop=false updates only the
 * histogram. No in-memory authoritative state, so hibernation/eviction is safe. SQL is synchronous and every write
 * path runs without await, so a submit is atomic within the DO's single thread (wrapped in transactionSync).
 */
import {
  DEFAULT_BUCKET_WIDTH, DEFAULT_TOP_LIMIT, MAX_BUCKETS, TOP_LIMIT,
  bucketIndex, cleanDisplayName, histogramBuckets, packHistogram, readMetaJson, rewidthHistogram, standingFor,
  unpackHistogram, widthForScore,
  type ScoreSubmission, type TopEntry,
} from '../src/lib/boardLeaderboard.ts';

interface SqlCursorLike<T> { toArray(): T[]; }
interface SqlStorageLike { exec<T = Record<string, unknown>>(query: string, ...bindings: unknown[]): SqlCursorLike<T>; }
interface DoStateLike {
  storage: {
    sql: SqlStorageLike;
    transactionSync?<T>(fn: () => T): T;
  };
}

type TopRow = { player_id: string; display_name: string; score: number; tie_breaker: number; meta_json: string; updated_at: number };
type HistRow = { bucket_width: number; total_players: number; counts: string };

export type PublicTopEntry = Omit<TopEntry, 'playerId' | 'updatedAt'> & { rank: number; isMe: boolean };
export type MeSummary = { score: number; rank: number; percentile: number; displayName: string; inTop: boolean };

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

const fromRow = (r: TopRow): TopEntry => ({
  playerId: r.player_id, displayName: r.display_name, score: r.score, tieBreaker: r.tie_breaker,
  meta: readMetaJson(r.meta_json), updatedAt: r.updated_at,
});

const ORDER = 'score DESC, tie_breaker ASC, updated_at ASC, player_id ASC';

export class BoardLeaderboardDO {
  private readonly ctx: DoStateLike;
  private readonly sql: SqlStorageLike;

  constructor(ctx: DoStateLike) {
    this.ctx = ctx;
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS histogram (
      id INTEGER PRIMARY KEY CHECK (id = 1), bucket_width INTEGER NOT NULL, total_players INTEGER NOT NULL, counts TEXT NOT NULL)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS top_scores (
      player_id TEXT PRIMARY KEY, display_name TEXT NOT NULL, score INTEGER NOT NULL,
      tie_breaker INTEGER NOT NULL DEFAULT 0, meta_json TEXT NOT NULL DEFAULT '{}', updated_at INTEGER NOT NULL)`);
    this.sql.exec('INSERT OR IGNORE INTO histogram (id, bucket_width, total_players, counts) VALUES (1, ?, 0, ?)', DEFAULT_BUCKET_WIDTH, packHistogram([]));
  }

  private tx<T>(fn: () => T): T {
    return typeof this.ctx.storage.transactionSync === 'function' ? this.ctx.storage.transactionSync(fn) : fn();
  }

  /** The single packed histogram row (1 row read). */
  private hist(): { width: number; total: number; counts: number[] } {
    const r = this.sql.exec<HistRow>('SELECT bucket_width, total_players, counts FROM histogram WHERE id = 1').toArray()[0];
    return {
      width: r && Number(r.bucket_width) > 0 ? Number(r.bucket_width) : DEFAULT_BUCKET_WIDTH,
      total: r ? Number(r.total_players) : 0,
      counts: unpackHistogram(r?.counts),
    };
  }

  private saveHist(width: number, total: number, counts: number[]): void {
    this.sql.exec('UPDATE histogram SET bucket_width = ?, total_players = ?, counts = ? WHERE id = 1', width, total, packHistogram(counts));
  }

  private topRows(limit = TOP_LIMIT): TopEntry[] {
    return this.sql.exec<TopRow>(`SELECT * FROM top_scores ORDER BY ${ORDER} LIMIT ?`, limit).toArray().map(fromRow);
  }

  private exactRank(playerId: string): number | null {
    const me = this.sql.exec<TopRow>('SELECT * FROM top_scores WHERE player_id = ?', playerId).toArray()[0];
    if (!me) return null;
    const ahead = this.sql.exec<{ n: number }>(
      `SELECT COUNT(*) AS n FROM top_scores WHERE score > ? OR (score = ? AND tie_breaker < ?)
         OR (score = ? AND tie_breaker = ? AND updated_at < ?)
         OR (score = ? AND tie_breaker = ? AND updated_at = ? AND player_id < ?)`,
      me.score, me.score, me.tie_breaker, me.score, me.tie_breaker, me.updated_at, me.score, me.tie_breaker, me.updated_at, me.player_id,
    ).toArray()[0];
    return Number(ahead?.n ?? 0) + 1;
  }

  private upsertTop(s: ScoreSubmission, now: number): void {
    const mine = this.sql.exec<{ player_id: string }>('SELECT player_id FROM top_scores WHERE player_id = ?', s.playerId).toArray()[0];
    if (!mine) {
      const count = Number(this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM top_scores').toArray()[0]?.n ?? 0);
      if (count >= TOP_LIMIT) {
        const last = this.topRows(TOP_LIMIT)[TOP_LIMIT - 1];
        if (last) {
          const beats = s.score > last.score || (s.score === last.score && s.tieBreaker < last.tieBreaker);
          if (!beats) return;
        }
      }
    }
    this.sql.exec(
      `INSERT INTO top_scores (player_id, display_name, score, tie_breaker, meta_json, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(player_id) DO UPDATE SET display_name = excluded.display_name, score = excluded.score,
         tie_breaker = excluded.tie_breaker, meta_json = excluded.meta_json, updated_at = excluded.updated_at`,
      s.playerId, cleanDisplayName(s.displayName), s.score, s.tieBreaker, JSON.stringify(s.meta ?? {}), now,
    );
    this.sql.exec(
      `DELETE FROM top_scores WHERE player_id NOT IN (SELECT player_id FROM top_scores ORDER BY ${ORDER} LIMIT ?)`,
      TOP_LIMIT,
    );
  }

  private view(playerId: string | null, score: number | null, limit: number, includeTop: boolean) {
    const h = this.hist();
    const rows: PublicTopEntry[] = includeTop
      ? this.topRows(Math.min(TOP_LIMIT, Math.max(1, limit))).map((e, i) => ({
          rank: i + 1, displayName: e.displayName, score: e.score, tieBreaker: e.tieBreaker, meta: e.meta,
          isMe: !!playerId && e.playerId === playerId,
        }))
      : [];
    let me: MeSummary | null = null;
    if (playerId && score !== null) {
      const exact = includeTop ? this.exactRank(playerId) : null;
      const st = standingFor(score, h.counts, h.total, h.width, exact);
      const name = this.sql.exec<{ display_name: string }>('SELECT display_name FROM top_scores WHERE player_id = ?', playerId).toArray()[0]?.display_name ?? '';
      me = { score, rank: st.rank, percentile: st.percentile, displayName: name, inTop: exact !== null };
    }
    return { totalPlayers: h.total, bucketWidth: h.width, top: rows, me };
  }

  /**
   * Record a new best (first clear or improvement). The Worker never calls this for a replay that does not beat
   * the player's stored best (1 person = 1 voice).
   */
  recordBest(s: ScoreSubmission, now = Date.now(), limit = DEFAULT_TOP_LIMIT) {
    this.tx(() => {
      let { width, total, counts } = this.hist();
      // Auto-double the width and merge adjacent pairs until every score fits in MAX_BUCKETS slots.
      const next = widthForScore(Math.max(s.score, s.prevBest ?? 0), width);
      if (next !== width) { counts = rewidthHistogram(counts, width, next); width = next; }
      const nb = bucketIndex(s.score, width);
      if (s.prevBest === null) {
        total += 1;
        counts[nb] = (counts[nb] ?? 0) + 1;
      } else {
        // The old slot is computed with the width AFTER any resize, so the previous best leaves its (merged) slot.
        const ob = bucketIndex(s.prevBest, width);
        if (ob !== nb) {
          counts[ob] = Math.max(0, (counts[ob] ?? 0) - 1);
          counts[nb] = (counts[nb] ?? 0) + 1;
        }
      }
      this.saveHist(width, total, counts);
      if (s.includeTop !== false) this.upsertTop(s, now);
    });
    return this.view(s.playerId, s.score, limit, true);
  }

  snapshot(playerId: string | null, score: number | null, limit = DEFAULT_TOP_LIMIT, includeTop = true) {
    return this.view(playerId, score, limit, includeTop);
  }

  /** Test/debug helper: packed histogram, width, totals, row counts. */
  histogram() {
    const h = this.hist();
    const rows = Number(this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM histogram').toArray()[0]?.n ?? 0);
    return {
      bucketWidth: h.width, totalPlayers: h.total, counts: h.counts, buckets: histogramBuckets(h.counts, h.width),
      histogramRows: rows, maxBuckets: MAX_BUCKETS,
      topCount: Number(this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM top_scores').toArray()[0]?.n ?? 0),
    };
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const limit = Math.min(TOP_LIMIT, Math.max(1, Number(url.searchParams.get('limit')) || DEFAULT_TOP_LIMIT));
    const includeTop = url.searchParams.get('includeTop') !== '0';
    if (url.pathname === '/submit' && req.method === 'POST') {
      const s = (await req.json()) as ScoreSubmission;
      return json({ ok: true, ...this.recordBest(s, Date.now(), limit) });
    }
    if (url.pathname === '/board' && req.method === 'GET') {
      const pid = url.searchParams.get('player');
      const raw = url.searchParams.get('score');
      const score = raw !== null && /^\d+$/.test(raw) ? Number(raw) : null;
      return json({ ok: true, ...this.snapshot(pid, score, limit, includeTop) });
    }
    if (url.pathname === '/histogram' && req.method === 'GET') return json({ ok: true, ...this.histogram() });
    return json({ ok: false, error: 'not found' }, 404);
  }
}
