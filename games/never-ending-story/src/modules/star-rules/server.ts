/**
 * Star rules API (module `star-rules`), mounted by the god module under /api/god/star-rules. A friendly layer over the rules store:
 * the body carries thresholds, the Worker checks them (known shape, sane numbers, monotonic limits), builds the 3 / 2 / 1 rule set with
 * the same code the client uses, and saves it as `rules:stars:<gameId>[@<scope>]`. Needs `minigame:configure` AND the flag `feature:rules-admin`.
 *   GET    /star-rules                          { ok, rules: { 'stars:<game>[@scope]': RuleSet }, audit }
 *   PUT    /star-rules/<gameId>?scope=<scope>   body { metrics: { <id>: { three, two } }, flags?: [id] }  (metric ids and direction come from `better` per id)
 *   DELETE /star-rules/<gameId>?scope=<scope>   back to the code default
 */
import type { Principal } from '../../lib/roles';
import { validateRuleSet } from '../rules/engine.ts';
import { SCOPE_RE, keyOf } from '../rules/registry.ts';
import { listOverrides, readAudit, saveOverride, type RulesDb } from '../rules/server.ts';
import { GAME_ID_RE, STAR_PREFIX, buildStarRuleSet, starId, starSettingsErrors, type StarMetric, type StarSettings } from './api.ts';

export const STAR_ACTION = 'minigame:configure';
export const STAR_FLAG = 'feature:rules-admin';

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow' },
});
const fail = (status: number, error: string, extra: Record<string, unknown> = {}) => json({ ok: false, error, ...extra }, status);

/**
 * The Worker has no game registry, so the body names the metrics it sets: `{ metrics: { trips: { three, two, better } }, flags }`.
 * Returns the validated settings plus the metric list to build from, or the problems.
 */
function parseBody(raw: unknown): { metrics: StarMetric[]; settings: StarSettings } | string[] {
  const b = raw as { metrics?: Record<string, { three?: unknown; two?: unknown; better?: unknown }>; flags?: unknown } | null;
  if (!b || typeof b !== 'object' || !b.metrics || typeof b.metrics !== 'object') return ['metrics missing'];
  const ids = Object.keys(b.metrics);
  if (ids.length < 1 || ids.length > 8) return ['1 to 8 metrics'];
  const metrics: StarMetric[] = [];
  const settings: StarSettings = { metrics: {}, flags: [] };
  for (const id of ids) {
    const m = b.metrics[id];
    if (!/^[A-Za-z][A-Za-z0-9_.-]{0,31}$/.test(id) || !m || (m.better !== 'lower' && m.better !== 'higher')) return [`${id}: bad metric`];
    metrics.push({ id, better: m.better });
    settings.metrics[id] = { three: (m.three ?? null) as number | null, two: (m.two ?? null) as number | null };
  }
  if (b.flags !== undefined) {
    if (!Array.isArray(b.flags) || b.flags.length > 8 || b.flags.some((f) => typeof f !== 'string' || !/^[A-Za-z][A-Za-z0-9_.-]{0,31}$/.test(f))) return ['flags: bad list'];
    settings.flags = [...new Set(b.flags as string[])];
  }
  const errors = starSettingsErrors(metrics, settings);
  return errors.length ? errors : { metrics, settings };
}

export async function starRulesApi(req: Request, db: RulesDb, path: string, who: Principal, can: (action: string) => Promise<boolean>, now = Date.now()): Promise<Response | null> {
  if (path !== '/star-rules' && !path.startsWith('/star-rules/')) return null;
  if (!(await can(STAR_ACTION)) || !(await can(STAR_FLAG))) return fail(403, 'forbidden');
  if (path === '/star-rules' && req.method === 'GET') return json({ ok: true, rules: await listOverrides(db, STAR_PREFIX), audit: await readAudit(db, STAR_PREFIX) });
  const m = /^\/star-rules\/([^/]+)$/.exec(path);
  const gameId = m ? decodeURIComponent(m[1]) : '';
  const scope = new URL(req.url).searchParams.get('scope') || '';
  if (!m || !GAME_ID_RE.test(gameId) || (scope && !SCOPE_RE.test(scope))) return fail(404, 'no such star rule');
  const key = keyOf(starId(gameId), scope);
  if (req.method === 'PUT') {
    let body: unknown = null;
    try { body = await req.json(); } catch { /* handled below */ }
    const parsed = parseBody(body);
    if (Array.isArray(parsed)) return fail(400, 'invalid-star-rule', { problems: parsed });
    const set = buildStarRuleSet(parsed.metrics, parsed.settings);
    const problems = validateRuleSet(set);
    if (problems.length) return fail(400, 'invalid-star-rule', { problems });
    return json({ ok: true, audit: await saveOverride(db, key, set, who, now) });
  }
  if (req.method === 'DELETE') return json({ ok: true, audit: await saveOverride(db, key, null, who, now) });
  return fail(405, 'method');
}
