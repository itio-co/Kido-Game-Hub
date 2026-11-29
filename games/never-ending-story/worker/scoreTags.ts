/**
 * 0.7.0 score tags (migration 007). Best-effort: a database without the new columns/table keeps working,
 * the tags are just not stored. The User-Agent always comes from the request header.
 */
import { clampTags, type StoredTags } from '../src/lib/scoreTags';

type Db = { prepare(sql: string): { bind(...a: unknown[]): { run(): Promise<unknown> } } };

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

export async function logWin(db: Db, row: { playerId: string; game: string; difficulty: unknown; score: unknown; tags: StoredTags; now: number }): Promise<void> {
  const diff = typeof row.difficulty === 'string' && /^[a-z]{1,16}$/.test(row.difficulty) ? row.difficulty : null;
  const n = Number(row.score);
  const score = row.score == null || !Number.isFinite(n) ? null : Math.max(0, Math.min(10_000_000, Math.round(n)));
  const t = row.tags;
  try {
    await db.prepare(
      `INSERT INTO win_reports (playerId,game,difficulty,score,device_type,platform,display_mode,user_agent,autocomplete_used,assisted_inputs,created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    ).bind(row.playerId, row.game, diff, score, t.device_type, t.platform, t.display_mode, t.user_agent, t.autocomplete_used, t.assisted_inputs, row.now).run();
  } catch {
    // Before migration 007: no win_reports table yet.
  }
}
