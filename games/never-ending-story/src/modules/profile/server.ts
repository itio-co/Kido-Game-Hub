/**
 * Profile storage and API (module `profile`). Stored profiles live in D1 `god_meta` (no migration), like `settings`:
 *   profile:<ns>:<id>:<profileId>   { label?, when?, values: { <field>: value } }   (a God override of a default, or an added profile)
 *   profile-audit                   last AUDIT_MAX changes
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
import { NAME_RE, PROFILE_LIMITS, profileKey, profileMetaErrors, profileValueErrors, profileWireSchemaErrors, type Problem, type ProfileWireSchema } from './schema.ts';
import type { StoredProfile } from './registry.ts';

export const PROFILE_PREFIX = 'profile:';
export const PROFILE_AUDIT_KEY = 'profile-audit';
export const AUDIT_MAX = 50;
export const PROFILE_ACTION = 'profile:configure';
export const PROFILE_FLAG = 'feature:profile-admin';
export type ProfileDb = RulesDb;
export type ProfileAudit = { at: number; actor: string; key: string; action: 'set' | 'reset' | 'remove'; before: StoredProfile | null; after: StoredProfile | null };

const json = (data: unknown, status = 200, extra: Record<string, string> = {}) => new Response(JSON.stringify(data), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow', ...extra },
});
const fail = (status: number, error: string, extra: Record<string, unknown> = {}) => json({ ok: false, error, ...extra }, status);
const parse = <T>(s: unknown): T | null => { try { return JSON.parse(String(s)) as T; } catch { return null; } };
const UPSERT = 'INSERT INTO god_meta (key, value, updated_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at';

const ready = new WeakSet<object>();
async function ensure(db: ProfileDb): Promise<void> {
  if (ready.has(db)) return;
  await db.prepare('CREATE TABLE IF NOT EXISTS god_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at INTEGER NOT NULL)').run();
  ready.add(db);
}

const isRow = (r: unknown): r is StoredProfile => !!r && typeof r === 'object' && !!(r as StoredProfile).values && typeof (r as StoredProfile).values === 'object' && !Array.isArray((r as StoredProfile).values);

/** Every stored profile, `ns:id:profileId` -> row. */
export async function listProfileRows(db: ProfileDb): Promise<Record<string, StoredProfile>> {
  await ensure(db);
  const { results } = await db.prepare('SELECT key, value FROM god_meta WHERE key LIKE ?').bind(`${PROFILE_PREFIX}%`).all<{ key: string; value: string }>();
  const out: Record<string, StoredProfile> = {};
  for (const r of results) {
    const row = parse<StoredProfile>(r.value);
    if (isRow(row)) out[r.key.slice(PROFILE_PREFIX.length)] = row;
  }
  return out;
}

export async function readProfileAudit(db: ProfileDb): Promise<ProfileAudit[]> {
  await ensure(db);
  const row = await db.prepare('SELECT value FROM god_meta WHERE key=?').bind(PROFILE_AUDIT_KEY).first<{ value: string }>();
  const all = parse<ProfileAudit[]>(row?.value);
  return Array.isArray(all) ? all.filter((a) => a && typeof a.key === 'string') : [];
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
  const m = /^\/profiles\/([^/]+)\/([^/]+)\/([^/]+)$/.exec(path);
  const [ns, id, pid] = m ? [m[1], m[2], m[3]].map(decodeURIComponent) : ['', '', ''];
  if (!m || !NAME_RE.test(ns) || !NAME_RE.test(id) || !NAME_RE.test(pid)) return fail(404, 'no such profile');
  if (req.method !== 'PUT' && req.method !== 'DELETE') return fail(405, 'method');
  const body = await bodyOf(req);
  const schemaProblems = profileWireSchemaErrors(body?.schema);
  if (schemaProblems.length) return fail(400, 'invalid-profile', { problems: schemaProblems.map((detail) => ({ code: 'schema', vars: { detail } })) });
  const schema = body!.schema as ProfileWireSchema;
  const key = profileKey(ns, id, pid);
  await ensure(db);
  const rows = await listProfileRows(db);
  const before = rows[key] ?? null;
  const isDefault = schema.defaults.includes(pid);
  let after: StoredProfile | null = null;

  if (req.method === 'PUT') {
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
    if (Array.isArray(prof.when)) after.when = [...new Set(prof.when as string[])];
  } else if (!before) {
    return json({ ok: true, audit: null });
  }
  const action: ProfileAudit['action'] = after ? 'set' : isDefault ? 'reset' : 'remove';
  const row: ProfileAudit = { at: now, actor: actorLabel(who), key, action, before, after };
  const log = [row, ...(await readProfileAudit(db))].slice(0, AUDIT_MAX);
  await db.batch([
    after ? db.prepare(UPSERT).bind(PROFILE_PREFIX + key, JSON.stringify(after), now) : db.prepare('DELETE FROM god_meta WHERE key=?').bind(PROFILE_PREFIX + key),
    db.prepare(UPSERT).bind(PROFILE_AUDIT_KEY, JSON.stringify(log), now),
  ]);
  return json({ ok: true, audit: row });
}
