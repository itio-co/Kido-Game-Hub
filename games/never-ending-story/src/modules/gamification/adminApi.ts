/**
 * Achievement admin API (gamification 1.2.0): God routes under /api/god/achievements*, mounted by the god module.
 * The caller passes the principal and a `can(action)` that goes through the same PBAC as every other God tool:
 *   GET    /achievements              achievements:read   tiers + metrics + reward types + migration state
 *   GET    /achievements/metrics      achievements:read   the metric registry
 *   GET    /achievements/metrics/values?metric=&player=&limit=  achievements:read  stored metric values per player
 *   GET    /achievements/reward-types achievements:read
 *   GET    /achievements/stats        achievements:read   grants per achievement (reversed completions not counted)
 *   POST   /achievements              achievements:write  create
 *   PUT    /achievements/:key         achievements:write  change (key and kind are fixed)
 *   DELETE /achievements/:key         achievements:write  deactivate (soft delete: the row and every grant stay)
 * Every write is one db.batch: the row change plus a gam_audit row (before/after JSON), then the rules cache is dropped
 * so the edit applies at once on this isolate (others within RULES_TTL_MS). Needs migrations 020 and 021.
 */
import type { Principal } from '../../lib/roles';
import { METRICS, metricOf } from './metrics';
import type { AchievementRule } from './rules';
import { checkRule, reasonOf, rewardTypes } from './admin';
import { OPERATORS } from './metrics';
import { auditInsert, hasMetricsTable, invalidateRules, ruleOf, type GamDb, type RuleRow } from './server';

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow' },
});
const fail = (status: number, error: string, extra: Record<string, unknown> = {}) => json({ ok: false, error, ...extra }, status);

/** The admin action names (added to the policy catalog in src/lib/policies.ts). Writes are never implied by read. */
export const ACH_READ = 'achievements:read';
export const ACH_WRITE = 'achievements:write';

type DefRow = RuleRow & { id: number; created_at: number; updated_at: number; created_by: string | null; updated_by: string | null };
const COLS = '"key", kind, threshold, scope, scope_key, period, repeatable, unique_winner, reward_type, reward_amount, active, sort';
const NEW_COLS = 'metric_key, operator, tier, created_by, updated_by';
const SELECT = `SELECT id, ${COLS}, created_at, updated_at, ${NEW_COLS} FROM achievement_defs`;
/** Before migration 021 the new columns do not exist: read the list with empty values (ruleOf maps the legacy `kind`). */
const SELECT_OLD = SELECT.replace(NEW_COLS, 'NULL AS metric_key, NULL AS operator, NULL AS tier, NULL AS created_by, NULL AS updated_by');

const defView = (r: DefRow, ordinal = 1) => ({ ...ruleOf(r, ordinal), id: r.id, createdAt: r.created_at, updatedAt: r.updated_at, createdBy: r.created_by, updatedBy: r.updated_by });
/** auditInsert serialises the snapshots itself: pass the object (a string would be encoded twice). */
const ruleJson = (r: AchievementRule): AchievementRule => r;

/** Label stored in created_by / updated_by and gam_audit.actor_label: never a token or an id longer than 8 characters. */
export function actorLabel(who: Principal): string {
  return who.playerId ? `${who.role}:${who.playerId.slice(0, 8)}` : `${who.role}:${who.via}`;
}

const migrated = new WeakSet<object>();
/** True once 020 (table) and 021 (metric_key, tier, created_by / updated_by, player_metrics) ran and gam_audit exists. Only a positive answer is cached. */
async function ready(db: GamDb): Promise<boolean> {
  if (migrated.has(db)) return true;
  try {
    const r = await db.prepare(
      `SELECT (SELECT count(*) FROM pragma_table_info('achievement_defs') WHERE name IN ('metric_key','operator','tier','created_by','updated_by')) AS cols,
              (SELECT count(*) FROM sqlite_master WHERE type='table' AND name='gam_audit') AS audit`,
    ).first<{ cols: number; audit: number }>();
    if (r && Number(r.cols) === 5 && Number(r.audit) === 1) { migrated.add(db); return true; }
  } catch { /* fall through */ }
  return false;
}

async function readBody(req: Request): Promise<unknown | typeof BAD> {
  try { return await req.json(); } catch { return BAD; }
}
const BAD = Symbol('bad-json');

export async function achievementAdminApi(
  req: Request, db: GamDb, path: string, who: Principal, can: (action: string) => Promise<boolean>, now: number = Date.now(),
): Promise<Response | null> {
  if (path !== '/achievements' && !path.startsWith('/achievements/')) return null;
  const need = async (action: string) => ((await can(action)) ? null : fail(403, 'forbidden'));
  const method = req.method;

  if (method === 'GET') {
    const blocked = await need(ACH_READ);
    if (blocked) return blocked;
    if (path === '/achievements/reward-types') return json({ ok: true, rewardTypes: rewardTypes() });
    if (path === '/achievements/metrics') return json({ ok: true, metrics: METRICS });
    if (path === '/achievements/metrics/values') return metricValues(db, new URL(req.url).searchParams);
    if (path === '/achievements/stats') return stats(db);
    if (path !== '/achievements') return fail(404, 'no-such-endpoint');
    const isReady = await ready(db);
    let rows: DefRow[];
    try {
      rows = (await db.prepare(isReady ? `${SELECT} ORDER BY sort, metric_key, tier, threshold, id` : `${SELECT_OLD} ORDER BY sort, threshold, id`).all<DefRow>()).results;
    } catch {
      return fail(503, 'migration-missing');
    }
    return json({
      ok: true, ready: isReady, rows: rows.map((r, i) => defView(r, rows.slice(0, i + 1).filter((x) => (x.metric_key || x.kind) === (r.metric_key || r.kind)).length)),
      metrics: METRICS, operators: OPERATORS, rewardTypes: rewardTypes(),
    });
  }

  const blocked = await need(ACH_WRITE);
  if (blocked) return blocked;
  if (!(await ready(db))) return fail(503, 'migration-missing');
  const actor = { role: who.role, via: who.via, playerId: who.playerId };
  const label = actorLabel(who);

  if (path === '/achievements' && method === 'POST') {
    const input = await readBody(req);
    if (input === BAD) return fail(400, 'bad-json');
    const checked = checkRule(input, null);
    if (!checked.ok) return fail(400, 'invalid', { errors: checked.errors });
    const reason = reasonOf((input as Record<string, unknown>).reason, 'achievement created');
    if (!reason.ok) return fail(400, 'invalid', { errors: [{ field: 'reason', code: 'bad-reason' }] });
    const r = checked.rule;
    if (await db.prepare('SELECT 1 AS ok FROM achievement_defs WHERE "key"=?').bind(r.key).first()) return fail(409, 'key-exists');
    // No tier given: the next free one of this metric. A given tier must be free (unique per metric).
    if (!Object.prototype.hasOwnProperty.call(input, 'tier')) {
      const top = await db.prepare('SELECT max(tier) AS n FROM achievement_defs WHERE metric_key=?').bind(r.metricKey).first<{ n: number | null }>();
      r.tier = Number(top?.n ?? 0) + 1;
    } else if (await tierTaken(db, r.metricKey, r.tier, r.key)) return fail(409, 'tier-exists');
    try {
      await db.batch([
        db.prepare(
          `INSERT INTO achievement_defs ("key", kind, metric_key, operator, tier, threshold, scope, scope_key, period, repeatable, unique_winner, reward_type, reward_amount, active, sort, created_at, updated_at, created_by, updated_by)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        ).bind(r.key, r.metricKey, r.metricKey, r.operator, r.tier, r.threshold, r.scope, r.scopeKey, r.period, r.repeatable ? 1 : 0, r.uniqueWinner ? 1 : 0, r.reward?.type ?? null, r.reward?.amount ?? null, r.active ? 1 : 0, r.sort, now, now, label, label),
        auditInsert(db, actor, 'achievement-def-create', null, reason.reason, null, ruleJson(r), now),
      ]);
    } catch {
      return fail(409, 'key-exists'); // lost a race with the same key; any other constraint was checked above
    }
    invalidateRules(db);
    return json({ ok: true, row: await one(db, r.key) }, 201);
  }

  const m = /^\/achievements\/([^/]+)$/.exec(path);
  if (m && (method === 'PUT' || method === 'DELETE')) {
    const key = decodeURIComponent(m[1]);
    const current = await one(db, key);
    if (!current) return fail(404, 'not-found');
    const { id: _id, createdAt: _c, updatedAt: _u, createdBy: _cb, updatedBy: _ub, ...before } = current;
    let next: AchievementRule;
    let reasonText: string;
    if (method === 'DELETE') {
      const r = reasonOf(new URL(req.url).searchParams.get('reason') ?? undefined, 'achievement deactivated');
      if (!r.ok) return fail(400, 'invalid', { errors: [{ field: 'reason', code: 'bad-reason' }] });
      next = { ...before, active: false };
      reasonText = r.reason;
    } else {
      const input = await readBody(req);
      if (input === BAD) return fail(400, 'bad-json');
      const checked = checkRule(input, before);
      if (!checked.ok) return fail(400, 'invalid', { errors: checked.errors });
      const r = reasonOf((input as Record<string, unknown>).reason, 'achievement updated');
      if (!r.ok) return fail(400, 'invalid', { errors: [{ field: 'reason', code: 'bad-reason' }] });
      next = checked.rule;
      reasonText = r.reason;
      if (next.tier !== before.tier && (await tierTaken(db, next.metricKey, next.tier, key))) return fail(409, 'tier-exists');
    }
    const action = method === 'DELETE' ? 'achievement-def-deactivate' : 'achievement-def-update';
    await db.batch([
      db.prepare(
        `UPDATE achievement_defs SET operator=?, tier=?, threshold=?, scope=?, scope_key=?, period=?, repeatable=?, unique_winner=?, reward_type=?, reward_amount=?, active=?, sort=?, updated_at=?, updated_by=? WHERE "key"=?`,
      ).bind(next.operator, next.tier, next.threshold, next.scope, next.scopeKey, next.period, next.repeatable ? 1 : 0, next.uniqueWinner ? 1 : 0, next.reward?.type ?? null, next.reward?.amount ?? null, next.active ? 1 : 0, next.sort, now, label, key),
      auditInsert(db, actor, action, null, reasonText, ruleJson(before), ruleJson(next), now),
    ]);
    invalidateRules(db);
    return json({ ok: true, row: await one(db, key) });
  }
  return fail(m ? 405 : 404, m ? 'method-not-allowed' : 'no-such-endpoint');
}

/** Is this tier of the metric used by another achievement? (unique index achievement_defs_metric_tier) */
async function tierTaken(db: GamDb, metricKey: string, tier: number, exceptKey: string): Promise<boolean> {
  return !!(await db.prepare('SELECT 1 AS ok FROM achievement_defs WHERE metric_key=? AND tier=? AND "key"<>?').bind(metricKey, tier, exceptKey).first());
}

/**
 * Stored metric values, highest first: `?metric=` (a registry key, required), `?player=` (id or id prefix, 4+ characters),
 * `?limit=` (1..200, default 50). God only (achievements:read). Values are the last ones a feature stored: the streak
 * writes at each counted win, so a break shows at the player's next win.
 */
async function metricValues(db: GamDb, q: URLSearchParams): Promise<Response> {
  const metric = q.get('metric') ?? '';
  if (!metricOf(metric)) return fail(400, 'unknown-metric');
  const player = (q.get('player') ?? '').trim();
  if (player && !/^[A-Za-z0-9_-]{4,64}$/.test(player)) return fail(400, 'bad-player');
  const limit = Math.min(200, Math.max(1, Math.floor(Number(q.get('limit') ?? 50)) || 50));
  if (!(await hasMetricsTable(db))) return json({ ok: true, ready: false, rows: [] });
  const { results } = await db.prepare(
    `SELECT m.player_id, COALESCE(NULLIF(p.nickname,''), '') AS nickname, m.value, m.run_key, m.updated_at
     FROM player_metrics m LEFT JOIN players p ON p.playerId = m.player_id
     WHERE m.metric_key=?${player ? ' AND m.player_id LIKE ?' : ''} ORDER BY m.value DESC, m.updated_at DESC LIMIT ?`,
  ).bind(...[metric, ...(player ? [`${player}%`] : []), limit]).all<{ player_id: string; nickname: string; value: number; run_key: string; updated_at: number }>();
  return json({
    ok: true, ready: true, metric,
    rows: results.map((r) => ({ playerId: r.player_id, nickname: r.nickname, value: Number(r.value), runKey: r.run_key, updatedAt: Number(r.updated_at) })),
  });
}

type DefView = ReturnType<typeof defView>;
async function one(db: GamDb, key: string): Promise<DefView | null> {
  const r = await db.prepare(`${SELECT} WHERE "key"=?`).bind(key).first<DefRow>();
  return r ? defView(r) : null;
}

/** Grants per achievement. A completion that was reversed (void run) is not counted; `reversed` says how many were. */
async function stats(db: GamDb): Promise<Response> {
  let grants: { key: string; grants: number; players: number; reversed: number; last_at: number | null }[] = [];
  try {
    grants = (await db.prepare(
      `SELECT pa.achievement_id AS key,
              sum(CASE WHEN rv.completion_id IS NULL THEN 1 ELSE 0 END) AS grants,
              count(DISTINCT CASE WHEN rv.completion_id IS NULL THEN pa.origin_player_id END) AS players,
              sum(CASE WHEN rv.completion_id IS NULL THEN 0 ELSE 1 END) AS reversed,
              max(pa.completed_at) AS last_at
       FROM player_achievements pa LEFT JOIN achievement_reversals rv ON rv.completion_id = pa.id
       GROUP BY pa.achievement_id`,
    ).all<{ key: string; grants: number; players: number; reversed: number; last_at: number | null }>()).results;
  } catch { /* before migration 015a: nothing was ever granted */ }
  const byKey = new Map(grants.map((g) => [g.key, g]));
  let keys: string[] = [];
  try { keys = (await db.prepare('SELECT "key" FROM achievement_defs ORDER BY sort, threshold, id').all<{ key: string }>()).results.map((r) => r.key); } catch { /* before migration 020 */ }
  const all = [...keys, ...grants.map((g) => g.key).filter((k) => !keys.includes(k))];
  return json({
    ok: true,
    stats: all.map((key) => {
      const g = byKey.get(key);
      return { key, grants: Number(g?.grants ?? 0), players: Number(g?.players ?? 0), reversed: Number(g?.reversed ?? 0), lastAt: g?.last_at ?? null, defined: keys.includes(key) };
    }),
  });
}
