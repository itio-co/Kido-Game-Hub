/**
 * Rule set storage and API (module `rules`). Overrides live in D1 `god_meta` (no migration): key `rules:<id>` or `rules:<id>@<scope>`
 * holds the JSON rule set; key `rules-audit` holds the last AUDIT_MAX changes. The Worker has no registry, so it validates the
 * shape and limits only (engine.validateRuleSet); wrappers such as star-rules add their own checks before calling `saveOverride`.
 *   GET    /api/rules              public: { ok, rules: { <key>: RuleSet } } (clients apply it; same data a player can compute from)
 *   GET    /api/god/rules          rules:configure: { ok, rules, audit }
 *   PUT    /api/god/rules/<key>    rules:configure: body { ruleSet }
 *   DELETE /api/god/rules/<key>    rules:configure: back to the code default
 */
import type { Principal } from '../../lib/roles';
import { validateRuleSet, type RuleSet } from './engine.ts';
import { ID_RE, SCOPE_RE } from './registry.ts';

interface Stmt {
  bind(...args: unknown[]): Stmt;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta: { changes?: number } }>;
}
export interface RulesDb {
  prepare(query: string): Stmt;
  batch(statements: Stmt[]): Promise<unknown[]>;
}

export const RULES_PREFIX = 'rules:';
export const AUDIT_KEY = 'rules-audit';
export const AUDIT_MAX = 50;
export const RULES_ACTION = 'rules:configure';
export type AuditRow = { at: number; actor: string; key: string; action: 'set' | 'reset'; before: RuleSet | null; after: RuleSet | null };

const KEY_RE = new RegExp(`^${ID_RE.source.slice(1, -1)}(@${SCOPE_RE.source.slice(1, -1)})?$`);
export const validKey = (key: string): boolean => KEY_RE.test(key);

const json = (data: unknown, status = 200, extra: Record<string, string> = {}) => new Response(JSON.stringify(data), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow', ...extra },
});
const fail = (status: number, error: string, extra: Record<string, unknown> = {}) => json({ ok: false, error, ...extra }, status);

const ready = new WeakSet<object>();
async function ensure(db: RulesDb): Promise<void> {
  if (ready.has(db)) return;
  await db.prepare('CREATE TABLE IF NOT EXISTS god_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at INTEGER NOT NULL)').run();
  ready.add(db);
}

const parse = <T>(s: unknown): T | null => { try { return JSON.parse(String(s)) as T; } catch { return null; } };
const UPSERT = 'INSERT INTO god_meta (key, value, updated_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at';

/** Every stored override whose key starts with `prefix` (after `rules:`), as { key: RuleSet }. Rows that do not parse or validate are skipped. */
export async function listOverrides(db: RulesDb, prefix = ''): Promise<Record<string, RuleSet>> {
  await ensure(db);
  const { results } = await db.prepare('SELECT key, value FROM god_meta WHERE key LIKE ?').bind(`${RULES_PREFIX}${prefix}%`).all<{ key: string; value: string }>();
  const out: Record<string, RuleSet> = {};
  for (const r of results) {
    const set = parse<RuleSet>(r.value);
    if (set && !validateRuleSet(set).length) out[r.key.slice(RULES_PREFIX.length)] = set;
  }
  return out;
}

export async function readAudit(db: RulesDb, prefix = ''): Promise<AuditRow[]> {
  await ensure(db);
  const row = await db.prepare('SELECT value FROM god_meta WHERE key=?').bind(AUDIT_KEY).first<{ value: string }>();
  const all = parse<AuditRow[]>(row?.value) ?? [];
  return Array.isArray(all) ? all.filter((a) => a && typeof a.key === 'string' && a.key.startsWith(prefix)) : [];
}

/** Label kept in the audit: role and the first 8 characters of the player id, never a token. */
export const actorLabel = (who: Principal): string => (who.playerId ? `${who.role}:${who.playerId.slice(0, 8)}` : `${who.role}:${who.via}`);

/** Store (set) or clear (set = null) one override and append the audit row, in one batch. The caller has already validated `set`. */
export async function saveOverride(db: RulesDb, key: string, set: RuleSet | null, who: Principal, now = Date.now()): Promise<AuditRow> {
  await ensure(db);
  const before = parse<RuleSet>((await db.prepare('SELECT value FROM god_meta WHERE key=?').bind(RULES_PREFIX + key).first<{ value: string }>())?.value);
  const row: AuditRow = { at: now, actor: actorLabel(who), key, action: set ? 'set' : 'reset', before: before ?? null, after: set };
  const log = [row, ...(await readAudit(db))].slice(0, AUDIT_MAX);
  await db.batch([
    set ? db.prepare(UPSERT).bind(RULES_PREFIX + key, JSON.stringify(set), now) : db.prepare('DELETE FROM god_meta WHERE key=?').bind(RULES_PREFIX + key),
    db.prepare(UPSERT).bind(AUDIT_KEY, JSON.stringify(log), now),
  ]);
  return row;
}

/** GET /api/rules for every client. Short edge cache: a change reaches players within a minute. */
export async function publicRules(db: RulesDb): Promise<Response> {
  return json({ ok: true, rules: await listOverrides(db) }, 200, { 'cache-control': 'public, max-age=30' });
}

async function bodyOf(req: Request): Promise<unknown> {
  try { return await req.json(); } catch { return null; }
}

/** God routes under /rules. `can` is the caller's PBAC check. Returns null when the path is not ours. */
export async function rulesGodApi(req: Request, db: RulesDb, path: string, who: Principal, can: (action: string) => Promise<boolean>, now = Date.now()): Promise<Response | null> {
  if (path !== '/rules' && !path.startsWith('/rules/')) return null;
  if (!(await can(RULES_ACTION))) return fail(403, 'forbidden');
  if (path === '/rules' && req.method === 'GET') return json({ ok: true, rules: await listOverrides(db), audit: await readAudit(db) });
  const m = /^\/rules\/([^/]+)$/.exec(path);
  const key = m ? decodeURIComponent(m[1]) : '';
  if (!m || !validKey(key)) return fail(404, 'no such rule set');
  if (req.method === 'PUT') {
    const set = ((await bodyOf(req)) as { ruleSet?: unknown } | null)?.ruleSet;
    const problems = validateRuleSet(set);
    if (problems.length) return fail(400, 'invalid-rule-set', { problems });
    return json({ ok: true, audit: await saveOverride(db, key, set as RuleSet, who, now) });
  }
  if (req.method === 'DELETE') return json({ ok: true, audit: await saveOverride(db, key, null, who, now) });
  return fail(405, 'method');
}
