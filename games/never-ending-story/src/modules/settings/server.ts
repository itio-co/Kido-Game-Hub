/**
 * Settings storage and API (module `settings`). Values live in D1 `god_meta` (no migration):
 *   settings:<ns>:<id>[@<scope>]  { values: { <field>: value }, public }   (every field except `rules` fields)
 *   settings-audit                last AUDIT_MAX changes
 * `rules` fields are written through the rules store (`rules:<ruleSet>[@scope]`, rules-audit too), so GET /api/rules, star rules and any
 * override saved before this module keep working. The Worker has no registry: the page posts the wire schema with each save and the
 * Worker checks the values against it (schema.ts) plus hard limits. Clients re-check on read (registry.ts).
 *   GET    /api/settings                         public: { ok, settings: { 'ns:id[@scope]': values } } (public rows only)
 *   GET    /api/god/settings                     { ok, settings: { key: { values, public } }, rules, audit }
 *   PUT    /api/god/settings/<ns>/<id>?scope=s   body { schema, values }
 *   DELETE /api/god/settings/<ns>/<id>?scope=s   body { schema }: back to the code defaults (settings row and rules fields)
 * God routes need `settings:configure` AND the flag `feature:settings-admin`; writing a `rules` field also needs `rules:configure`.
 */
import type { Principal } from '../../lib/roles';
import { validateRuleSet, type RuleSet } from '../rules/engine.ts';
import { listOverrides, saveOverride, actorLabel, type RulesDb } from '../rules/server.ts';
import { keyOf } from '../rules/registry.ts';
import { NAME_RE, SCOPE_RE, fieldErrors, settingsKey, wireSchemaErrors, type Problem, type Values, type WireField, type WireSchema } from './schema.ts';
import { parseTiers, tierErrors } from './tiers.ts';

export const SETTINGS_PREFIX = 'settings:';
export const SETTINGS_AUDIT_KEY = 'settings-audit';
export const AUDIT_MAX = 50;
export const SETTINGS_ACTION = 'settings:configure';
export const SETTINGS_FLAG = 'feature:settings-admin';
export const RULES_WRITE_ACTION = 'rules:configure';
export type SettingsDb = RulesDb;
export type StoredRow = { values: Values; public: boolean };
export type SettingsAudit = { at: number; actor: string; key: string; action: 'set' | 'reset'; fields: string[]; before: Values | null; after: Values | null };

const json = (data: unknown, status = 200, extra: Record<string, string> = {}) => new Response(JSON.stringify(data), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow', ...extra },
});
const fail = (status: number, error: string, extra: Record<string, unknown> = {}) => json({ ok: false, error, ...extra }, status);
const parse = <T>(s: unknown): T | null => { try { return JSON.parse(String(s)) as T; } catch { return null; } };
const UPSERT = 'INSERT INTO god_meta (key, value, updated_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at';

const ready = new WeakSet<object>();
async function ensure(db: SettingsDb): Promise<void> {
  if (ready.has(db)) return;
  await db.prepare('CREATE TABLE IF NOT EXISTS god_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at INTEGER NOT NULL)').run();
  ready.add(db);
}

const isRow = (r: unknown): r is StoredRow => !!r && typeof r === 'object' && !!(r as StoredRow).values && typeof (r as StoredRow).values === 'object' && !Array.isArray((r as StoredRow).values);

/** Every stored row, `ns:id[@scope]` -> row. `publicOnly` drops rows saved with public: false. */
export async function listSettingRows(db: SettingsDb, publicOnly = false): Promise<Record<string, StoredRow>> {
  await ensure(db);
  const { results } = await db.prepare('SELECT key, value FROM god_meta WHERE key LIKE ?').bind(`${SETTINGS_PREFIX}%`).all<{ key: string; value: string }>();
  const out: Record<string, StoredRow> = {};
  for (const r of results) {
    const row = parse<StoredRow>(r.value);
    if (isRow(row) && (!publicOnly || row.public !== false)) out[r.key.slice(SETTINGS_PREFIX.length)] = { values: row.values, public: row.public !== false };
  }
  return out;
}

export async function readSettingsAudit(db: SettingsDb): Promise<SettingsAudit[]> {
  await ensure(db);
  const row = await db.prepare('SELECT value FROM god_meta WHERE key=?').bind(SETTINGS_AUDIT_KEY).first<{ value: string }>();
  const all = parse<SettingsAudit[]>(row?.value);
  return Array.isArray(all) ? all.filter((a) => a && typeof a.key === 'string') : [];
}

/** GET /api/settings: what players' devices apply. Short edge cache, like /api/rules. */
export async function publicSettings(db: SettingsDb): Promise<Response> {
  const rows = await listSettingRows(db, true);
  return json({ ok: true, settings: Object.fromEntries(Object.entries(rows).map(([k, r]) => [k, r.values])) }, 200, { 'cache-control': 'public, max-age=30' });
}

/** Problems with posted values against the posted schema (codes as in schema.ts / tiers.ts). Every schema field must be present. */
export function checkValues(schema: WireSchema, values: unknown): Problem[] {
  if (!values || typeof values !== 'object' || Array.isArray(values)) return [{ code: 'values' }];
  const v = values as Values;
  const ids = new Set(schema.fields.map((f) => f.id));
  if (Object.keys(v).some((k) => !ids.has(k))) return [{ code: 'unknownField' }];
  const out: Problem[] = [];
  for (const f of schema.fields) {
    out.push(...fieldErrors(f, v[f.id] === undefined ? null : v[f.id]));
    if (f.type === 'rules' && f.tiers && !out.some((p) => p.field === f.id)) {
      const t = parseTiers(v[f.id] as RuleSet, f.metrics, f.tiers);
      if (!t) out.push({ field: f.id, code: 'tierShape' });
      else out.push(...tierErrors(f.metrics, f.tiers, t).map((p) => ({ ...p, field: f.id })));
    }
  }
  return out;
}

async function bodyOf(req: Request): Promise<Record<string, unknown> | null> {
  try { const b = await req.json(); return b && typeof b === 'object' ? (b as Record<string, unknown>) : null; } catch { return null; }
}

/** God routes under /settings. `can` is the caller's PBAC check. Returns null when the path is not ours. */
export async function settingsGodApi(req: Request, db: SettingsDb, path: string, who: Principal, can: (action: string) => Promise<boolean>, now = Date.now()): Promise<Response | null> {
  if (path !== '/settings' && !path.startsWith('/settings/')) return null;
  if (!(await can(SETTINGS_ACTION)) || !(await can(SETTINGS_FLAG))) return fail(403, 'forbidden');
  if (path === '/settings' && req.method === 'GET') {
    return json({ ok: true, settings: await listSettingRows(db), rules: await listOverrides(db), audit: await readSettingsAudit(db) });
  }
  const m = /^\/settings\/([^/]+)\/([^/]+)$/.exec(path);
  const ns = m ? decodeURIComponent(m[1]) : '', id = m ? decodeURIComponent(m[2]) : '';
  const scope = new URL(req.url).searchParams.get('scope') || '';
  if (!m || !NAME_RE.test(ns) || !NAME_RE.test(id) || (scope && !SCOPE_RE.test(scope))) return fail(404, 'no such settings');
  if (req.method !== 'PUT' && req.method !== 'DELETE') return fail(405, 'method');
  const body = await bodyOf(req);
  const schemaProblems = wireSchemaErrors(body?.schema);
  if (schemaProblems.length) return fail(400, 'invalid-settings', { problems: schemaProblems.map((detail) => ({ code: 'schema', vars: { detail } })) });
  const schema = body!.schema as WireSchema;
  const rulesFields = schema.fields.filter((f): f is Extract<WireField, { type: 'rules' }> => f.type === 'rules');
  if (rulesFields.length && !(await can(RULES_WRITE_ACTION))) return fail(403, 'forbidden');
  const key = settingsKey(ns, id, scope);
  await ensure(db);
  const beforeRow = parse<StoredRow>((await db.prepare('SELECT value FROM god_meta WHERE key=?').bind(SETTINGS_PREFIX + key).first<{ value: string }>())?.value);
  const before = isRow(beforeRow) ? beforeRow.values : null;
  let after: Values | null = null;

  if (req.method === 'PUT') {
    const problems = checkValues(schema, body!.values);
    if (problems.length) return fail(400, 'invalid-settings', { problems });
    const values = body!.values as Values;
    for (const f of rulesFields) if (validateRuleSet(values[f.id]).length) return fail(400, 'invalid-settings', { problems: [{ field: f.id, code: 'rules' }] });
    after = Object.fromEntries(schema.fields.filter((f) => f.type !== 'rules').map((f) => [f.id, values[f.id]]));
    for (const f of rulesFields) await saveOverride(db, keyOf(f.ruleSet, scope || null), values[f.id] as RuleSet, who, now);
  } else {
    const stored = await listOverrides(db);
    for (const f of rulesFields) { const k = keyOf(f.ruleSet, scope || null); if (stored[k]) await saveOverride(db, k, null, who, now); }
  }
  const row: SettingsAudit = { at: now, actor: actorLabel(who), key, action: after ? 'set' : 'reset', fields: schema.fields.map((f) => f.id), before, after };
  const log = [row, ...(await readSettingsAudit(db))].slice(0, AUDIT_MAX);
  const keep = after && Object.keys(after).length;
  await db.batch([
    keep ? db.prepare(UPSERT).bind(SETTINGS_PREFIX + key, JSON.stringify({ values: after, public: schema.public !== false }), now) : db.prepare('DELETE FROM god_meta WHERE key=?').bind(SETTINGS_PREFIX + key),
    db.prepare(UPSERT).bind(SETTINGS_AUDIT_KEY, JSON.stringify(log), now),
  ]);
  return json({ ok: true, audit: row });
}
