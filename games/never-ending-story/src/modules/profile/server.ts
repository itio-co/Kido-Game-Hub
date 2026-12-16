/**
 * Profile storage and API (module `profile`). Stored profiles live in their own D1 tables (migration 029_profiles.sql, also in
 * worker/schema.sql; apply at release):
 *   profiles       (ns, id, profile_id) -> label, when_json, values_json, hidden, is_added, updated_at, updated_by
 *   profile_audit  id, at, actor, key, action, prev_json, next_json, revert_of; capped at AUDIT_MAX rows (old rows deleted on insert)
 * The Worker has no registry: the God page posts the wire schema (fields + default profile ids) with each save and the Worker
 * checks the values against it plus hard limits. Clients re-check on read (registry.ts).
 *   GET    /api/profiles                               public: { ok, profiles: { 'ns:id:profileId': row } }, cached 30 s
 *   GET    /api/god/profiles                           { ok, profiles, audit }
 *   PUT    /api/god/profiles/<ns>/<id>/<profileId>     body { schema, profile: { label?, when?, values } }
 *   DELETE /api/god/profiles/<ns>/<id>/<profileId>     body { schema }: default profile -> back to code; added profile -> removed
 * God routes need `profile:configure` AND the flag `feature:profile-admin` (God has the flag by default, players never).
 */
import type { Principal } from '../../lib/roles';
import { actorLabel, type RulesDb } from '../rules/server.ts';
import { NAME_RE, PROFILE_LIMITS, isCondition, profileKey, profileMetaErrors, profileValueErrors, profileWireSchemaErrors, type Problem, type ProfileWireSchema } from './schema.ts';
import type { StoredProfile } from './registry.ts';

export const AUDIT_MAX = 50;
export const PROFILE_ACTION = 'profile:configure';
export const PROFILE_FLAG = 'feature:profile-admin';
export type ProfileDb = RulesDb;
export type ProfileAudit = { at: number; actor: string; key: string; action: 'set' | 'reset' | 'remove' | 'hide' | 'restore' | 'revert'; before: StoredProfile | null; after: StoredProfile | null; /** Audit id, used by POST /profiles/revert. */ id?: string; /** Set on a revert: the id of the entry whose previous state was restored. */ revertOf?: string };

const json = (data: unknown, status = 200, extra: Record<string, string> = {}) => new Response(JSON.stringify(data), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow', ...extra },
});
const fail = (status: number, error: string, extra: Record<string, unknown> = {}) => json({ ok: false, error, ...extra }, status);
const parse = <T>(s: unknown): T | null => { try { return JSON.parse(String(s)) as T; } catch { return null; } };
const UPSERT = 'INSERT INTO profiles (ns, id, profile_id, label, when_json, values_json, hidden, is_added, updated_at, updated_by) VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(ns, id, profile_id) DO UPDATE SET label=excluded.label, when_json=excluded.when_json, values_json=excluded.values_json, hidden=excluded.hidden, is_added=excluded.is_added, updated_at=excluded.updated_at, updated_by=excluded.updated_by';

type ProfileRow = { ns: string; id: string; profile_id: string; label: string | null; when_json: string | null; values_json: string; hidden: number; is_added: number };
type AuditRow = { id: string; at: number; actor: string; key: string; action: ProfileAudit['action']; prev_json: string | null; next_json: string | null; revert_of: string | null };

/** Every stored profile, `ns:id:profileId` -> row. */
export async function listProfileRows(db: ProfileDb): Promise<Record<string, StoredProfile>> {
  const { results } = await db.prepare('SELECT ns, id, profile_id, label, when_json, values_json, hidden, is_added FROM profiles').all<ProfileRow>();
  const out: Record<string, StoredProfile> = {};
  for (const r of results) {
    const values = parse<StoredProfile['values']>(r.values_json);
    if (!values || typeof values !== 'object' || Array.isArray(values)) continue;
    const when = r.when_json ? parse<unknown[]>(r.when_json) : null;
    out[profileKey(r.ns, r.id, r.profile_id)] = {
      values,
      ...(typeof r.label === 'string' ? { label: r.label } : {}),
      ...(Array.isArray(when) ? { when: when.filter(isCondition) } : {}),
      ...(r.hidden ? { hidden: true } : {}),
    };
  }
  return out;
}

export async function readProfileAudit(db: ProfileDb): Promise<ProfileAudit[]> {
  const { results } = await db.prepare('SELECT id, at, actor, key, action, prev_json, next_json, revert_of FROM profile_audit ORDER BY seq DESC LIMIT ?').bind(AUDIT_MAX).all<AuditRow>();
  return results.map((a) => ({ id: a.id, at: a.at, actor: a.actor, key: a.key, action: a.action, before: a.prev_json ? parse<StoredProfile>(a.prev_json) : null, after: a.next_json ? parse<StoredProfile>(a.next_json) : null, ...(a.revert_of ? { revertOf: a.revert_of } : {}) }));
}

/** Statements that write (or delete) one stored profile and append its audit row, keeping the newest AUDIT_MAX audit rows. */
function writeStmts(db: ProfileDb, key: string, after: StoredProfile | null, isAdded: boolean, audit: ProfileAudit, now: number, who: string) {
  const [ns, id, pid] = key.split(':');
  return [
    after
      ? db.prepare(UPSERT).bind(ns, id, pid, after.label ?? null, after.when ? JSON.stringify(after.when) : null, JSON.stringify(after.values ?? {}), after.hidden ? 1 : 0, isAdded ? 1 : 0, now, who)
      : db.prepare('DELETE FROM profiles WHERE ns=? AND id=? AND profile_id=?').bind(ns, id, pid),
    db.prepare('INSERT INTO profile_audit (id, at, actor, key, action, prev_json, next_json, revert_of) VALUES (?,?,?,?,?,?,?,?)')
      .bind(audit.id, audit.at, audit.actor, audit.key, audit.action, audit.before ? JSON.stringify(audit.before) : null, audit.after ? JSON.stringify(audit.after) : null, audit.revertOf ?? null),
    db.prepare('DELETE FROM profile_audit WHERE seq NOT IN (SELECT seq FROM profile_audit ORDER BY seq DESC LIMIT ?)').bind(AUDIT_MAX),
  ];
}

/** GET /api/profiles: what games' devices apply. Short edge cache, like /api/settings. */
export async function publicProfiles(db: ProfileDb): Promise<Response> {
  return json({ ok: true, profiles: await listProfileRows(db) }, 200, { 'cache-control': 'public, max-age=30' });
}

async function bodyOf(req: Request): Promise<Record<string, unknown> | null> {
  try { const b = await req.json(); return b && typeof b === 'object' ? (b as Record<string, unknown>) : null; } catch { return null; }
}

/** God routes under /profiles. `can` is the caller's PBAC check. Returns null when the path is not ours. */
export async function profileGodApi(req: Request, db: ProfileDb, path: string, who: Principal, can: (action: string) => Promise<boolean>, now = Date.now()): Promise<Response | null> {
  if (path !== '/profiles' && !path.startsWith('/profiles/')) return null;
  if (!(await can(PROFILE_ACTION)) || !(await can(PROFILE_FLAG))) return fail(403, 'forbidden');
  if (path === '/profiles') return req.method === 'GET' ? json({ ok: true, profiles: await listProfileRows(db), audit: await readProfileAudit(db) }) : fail(405, 'method');
  if (path === '/profiles/revert') return req.method === 'POST' ? revertProfile(req, db, who, now) : fail(405, 'method');
  const m = /^\/profiles\/([^/]+)\/([^/]+)\/([^/]+)$/.exec(path);
  const [ns, id, pid] = m ? [m[1], m[2], m[3]].map(decodeURIComponent) : ['', '', ''];
  if (!m || !NAME_RE.test(ns) || !NAME_RE.test(id) || !NAME_RE.test(pid)) return fail(404, 'no such profile');
  if (req.method !== 'PUT' && req.method !== 'DELETE') return fail(405, 'method');
  const body = await bodyOf(req);
  const schemaProblems = profileWireSchemaErrors(body?.schema);
  if (schemaProblems.length) return fail(400, 'invalid-profile', { problems: schemaProblems.map((detail) => ({ code: 'schema', vars: { detail } })) });
  const schema = body!.schema as ProfileWireSchema;
  const key = profileKey(ns, id, pid);
  const rows = await listProfileRows(db);
  const before = rows[key] ?? null;
  const isDefault = schema.defaults.includes(pid);
  let after: StoredProfile | null = null;
  let toggle: 'hide' | 'restore' | null = null;

  if (req.method === 'PUT' && body && (body.action === 'hide' || body.action === 'restore')) {
    // Hide / restore a default profile: only the hidden flag changes; stored values, label and conditions stay.
    if (!isDefault) return fail(400, 'invalid-profile', { problems: [{ code: 'notDefault' }] });
    toggle = body.action;
    const row: StoredProfile = { ...(before ?? { values: {} }) };
    if (toggle === 'hide') row.hidden = true; else delete row.hidden;
    const empty = !row.hidden && !Object.keys(row.values).length && row.label === undefined && row.when === undefined;
    after = empty ? null : row;
  } else if (req.method === 'PUT') {
    const p = body!.profile;
    if (!p || typeof p !== 'object' || Array.isArray(p)) return fail(400, 'invalid-profile', { problems: [{ code: 'values' }] });
    const prof = p as Record<string, unknown>;
    const problems: Problem[] = [...profileMetaErrors(prof), ...profileValueErrors(schema.fields, prof.values)];
    if (problems.length) return fail(400, 'invalid-profile', { problems });
    const prefix = `${ns}:${id}:`;
    const ids = new Set([...schema.defaults, ...Object.keys(rows).filter((k) => k.startsWith(prefix)).map((k) => k.slice(prefix.length))]);
    if (!ids.has(pid) && ids.size >= PROFILE_LIMITS.profiles) return fail(400, 'invalid-profile', { problems: [{ code: 'tooMany' }] });
    after = { values: prof.values as StoredProfile['values'] };
    if (typeof prof.label === 'string' && prof.label.trim()) after.label = prof.label.trim();
    if (prof.hidden === true && isDefault) after.hidden = true;
    else if (prof.hidden === undefined && before?.hidden && isDefault) after.hidden = true;
    if (Array.isArray(prof.when)) after.when = [...new Map((prof.when as Record<string, unknown>[]).map((w) => [JSON.stringify(Object.entries(w).sort()), w])).values()] as StoredProfile['when'];
  } else if (!before) {
    return json({ ok: true, audit: null });
  }
  const action: ProfileAudit['action'] = toggle ?? (after ? 'set' : isDefault ? 'reset' : 'remove');
  if (toggle && JSON.stringify(before) === JSON.stringify(after)) return json({ ok: true, audit: null });
  const row: ProfileAudit = { id: auditId(now), at: now, actor: actorLabel(who), key, action, before, after };
  await db.batch(writeStmts(db, key, after, !isDefault, row, now, actorLabel(who)));
  return json({ ok: true, audit: row });
}

let seq = 0;
const auditId = (now: number): string => (now.toString(36) + '-' + (seq++).toString(36) + '-' + Math.random().toString(36).slice(2, 8));

/**
 * POST /api/god/profiles/revert { auditId, schema }: restore the previous state stored in that audit entry (or remove the
 * stored row if the profile had none) as a new audited change, so the revert can be reverted too. The previous values are
 * checked against the posted current schema; if they no longer validate, 409 with the problems.
 */
async function revertProfile(req: Request, db: ProfileDb, who: Principal, now: number): Promise<Response> {
  const body = await bodyOf(req);
  if (!body || typeof body.auditId !== 'string') return fail(400, 'invalid-profile', { problems: [{ code: 'auditId' }] });
  const schemaProblems = profileWireSchemaErrors(body.schema);
  if (schemaProblems.length) return fail(400, 'invalid-profile', { problems: schemaProblems.map((detail) => ({ code: 'schema', vars: { detail } })) });
  const schema = body.schema as ProfileWireSchema;
  const log0 = await readProfileAudit(db);
  const entry = log0.find((a) => a.id === body.auditId);
  if (!entry) return fail(404, 'no such audit entry');
  const parts = entry.key.split(':');
  if (parts.length !== 3) return fail(409, 'cannot-revert', { reason: 'bad key' });
  const [ns, id, pid] = parts;
  const target = entry.before;
  if (target) {
    const problems: Problem[] = [...profileMetaErrors(target as unknown as Record<string, unknown>)];
    // An empty values object means "no stored values" (a row kept only for the hidden flag): nothing to validate.
    if (Object.keys(target.values ?? {}).length) problems.push(...profileValueErrors(schema.fields, target.values));
    if (problems.length) return fail(409, 'cannot-revert', { reason: 'previous values no longer match the schema', problems });
  }
  const before = (await listProfileRows(db))[entry.key] ?? null;
  const after = target ? { ...target } : null;
  if (JSON.stringify(before) === JSON.stringify(after)) return fail(409, 'cannot-revert', { reason: 'already in that state' });
  const row: ProfileAudit = { id: auditId(now), at: now, actor: actorLabel(who), key: entry.key, action: 'revert' as ProfileAudit['action'], before, after, revertOf: entry.id };
  await db.batch(writeStmts(db, entry.key, after, !schema.defaults.includes(pid), row, now, actorLabel(who)));
  return json({ ok: true, audit: row });
}
