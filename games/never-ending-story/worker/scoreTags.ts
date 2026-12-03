/**
 * 0.7.0 score tags (migration 007). Best-effort: a database without the new columns/table keeps working,
 * the tags are just not stored. The User-Agent always comes from the request header.
 * 0.8.6 (migration 014): optional client_id is unique when set, so a retried /streak/win is stored once.
 */
import { clampTags, type StoredTags } from '../src/lib/scoreTags';

type Db = { prepare(sql: string): { bind(...a: unknown[]): { run(): Promise<{ meta?: { changes?: number } }> } } };

export function tagsFrom(req: Request, raw: unknown): StoredTags {
  return clampTags(raw, req.headers.get('user-agent'));
}

/** Tag a stored run once (the first submit that carries tags wins; later copies never overwrite). */
export async function tagRun(db: Db, sessionId: string, t: StoredTags): Promise<void> {
  try {
    await db.prepare(
      `UPDATE runs SET device_type=?, platform=?, display_mode=?, user_agent=?, autocomplete_used=?, assisted_inputs=?
       WHERE sessionId=? AND device_type IS NULL AND user_agent IS NULL`,
    ).bind(t.device_type, t.platform, t.display_mode, t.user_agent, t.autocomplete_used, t.assisted_inputs, sessionId).run();
  } catch {
    // Before migration 007: no tag columns yet.
  }
}

export type LogWinResult = 'inserted' | 'duplicate' | 'skipped';

export async function logWin(db: Db, row: {
  playerId: string; game: string; difficulty: unknown; score: unknown; tags: StoredTags; now: number;
  /** Stable id from the client's ledger; omitted by older clients. */
  clientId?: string | null;
}): Promise<LogWinResult> {
  const diff = typeof row.difficulty === 'string' && /^[a-z]{1,16}$/.test(row.difficulty) ? row.difficulty : null;
  const n = Number(row.score);
  const score = row.score == null || !Number.isFinite(n) ? null : Math.max(0, Math.min(10_000_000, Math.round(n)));
  const t = row.tags;
  const clientId = row.clientId ?? null;
  try {
    const res = await db.prepare(
      `INSERT INTO win_reports (playerId,game,difficulty,score,device_type,platform,display_mode,user_agent,autocomplete_used,assisted_inputs,created_at,client_id)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
       ON CONFLICT DO NOTHING`,
    ).bind(row.playerId, row.game, diff, score, t.device_type, t.platform, t.display_mode, t.user_agent, t.autocomplete_used, t.assisted_inputs, row.now, clientId).run();
    if (clientId && (res.meta?.changes ?? 0) === 0) return 'duplicate';
    return 'inserted';
  } catch {
    // Before migration 007 (no table) or 014 (no client_id column): do not block the streak.
    return 'skipped';
  }
}

/** Drop a reserved client_id so a later retry can count, after the streak write failed. */
export async function unlogWin(db: Db, clientId: string): Promise<void> {
  try {
    await db.prepare('DELETE FROM win_reports WHERE client_id=?').bind(clientId).run();
  } catch {
    // Before migration 014: nothing to undo.
  }
}
