/**
 * Game Design Proposals (GDP): validation and D1 storage. D1 is the source of truth; markdown in itio-co/nes-gdp
 * is compiled into seeds.generated.ts and only seeds rows. A seeded row is refreshed from a newer seed_rev until someone edits it
 * in God (an edit or status change clears seed_rev). Tables come from migrations/017_gdp.sql; ensureGdpTables also
 * creates them so a Worker deployed before the SQL still works.
 */
import { GDP_SEEDS, type GdpSeed } from './seeds.generated';
import { GDD_LINK_STATUSES, GDP_ID_RE, GDP_STATUSES, type GdpStatus } from './statuses';
import { GDP_TYPES, isGdpType, type GdpType } from './types';

interface Stmt {
  bind(...args: unknown[]): Stmt;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta: { changes?: number } }>;
}
export interface GdpDb {
  prepare(query: string): Stmt;
}

export { GDP_STATUSES, GDD_LINK_STATUSES, GDP_ID_RE, type GdpStatus };
export { GDP_TYPES, isGdpType, type GdpType };

const MODULE_ID_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;
const WISH_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
const VERSION_RE = /^\d{1,3}\.\d{1,3}\.\d{1,3}$/;
export const GDP_MAX_TITLE = 200;
export const GDP_MAX_BODY = 100_000;
export const GDP_MAX_AUTHOR = 80;
export const GDP_MAX_LIST = 30;
export const GDP_MAX_WISHES = 50;
export const GDP_MAX_NOTE = 500;

export const GDP_TABLES_SQL = [
  `CREATE TABLE IF NOT EXISTS gdp_proposals (
  id                   TEXT PRIMARY KEY,
  title                TEXT NOT NULL,
  status               TEXT NOT NULL DEFAULT 'proposed',
  type                 TEXT NOT NULL DEFAULT '',
  superseded_by        TEXT,
  modules_json         TEXT NOT NULL DEFAULT '[]',
  gdd_modules_json     TEXT NOT NULL DEFAULT '[]',
  source_wish_ids_json TEXT NOT NULL DEFAULT '[]',
  target_version       TEXT,
  author               TEXT NOT NULL DEFAULT '',
  body                 TEXT NOT NULL DEFAULT '',
  created_at           INTEGER NOT NULL,
  updated_at           INTEGER NOT NULL,
  created_by           TEXT NOT NULL,
  updated_by           TEXT NOT NULL,
  seed_rev             INTEGER
)`,
  'CREATE INDEX IF NOT EXISTS gdp_proposals_status ON gdp_proposals (status, id)',
  `CREATE TABLE IF NOT EXISTS gdp_events (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  gdp_id      TEXT NOT NULL,
  at          INTEGER NOT NULL,
  actor       TEXT NOT NULL,
  action      TEXT NOT NULL,
  from_status TEXT,
  to_status   TEXT,
  note        TEXT
)`,
  'CREATE INDEX IF NOT EXISTS gdp_events_gdp ON gdp_events (gdp_id, at, id)',
  `CREATE TABLE IF NOT EXISTS gdp_comments (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  gdp_id      TEXT NOT NULL,
  author_id   TEXT NOT NULL,
  author_name TEXT NOT NULL DEFAULT '',
  body        TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  deleted_at  INTEGER,
  deleted_by  TEXT
)`,
  'CREATE INDEX IF NOT EXISTS gdp_comments_gdp ON gdp_comments (gdp_id, created_at, id)',
];
export const GDP_MAX_COMMENT = 4000;

export type Gdp = {
  id: string;
  title: string;
  status: GdpStatus;
  type: GdpType | null;
  supersededBy: string | null;
  modules: string[];
  gddModules: string[];
  sourceWishIds: string[];
  targetVersion: string | null;
  author: string;
  createdAt: number;
  updatedAt: number;
  /** Role part of the last editor (never a player id). */
  updatedBy: string;
  seeded: boolean;
  body?: string;
};

export type GdpResult = { status: number; body: Record<string, unknown> };
const bad = (status: number, error: string, extra: Record<string, unknown> = {}): GdpResult => ({ status, body: { ok: false, error, ...extra } });
const ok = (body: Record<string, unknown>, status = 200): GdpResult => ({ status, body: { ok: true, ...body } });

export const isGdpStatus = (v: unknown): v is GdpStatus => typeof v === 'string' && (GDP_STATUSES as readonly string[]).includes(v);
export const gdpIdOf = (n: number) => `GDP-${String(n).padStart(4, '0')}`;

const clean = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '');
const oneLine = (s: string) => clean(s).replace(/[\r\n\t]+/g, ' ').trim();

/** Array or comma/space separated string -> unique ids matching `re`. null = invalid. */
export function parseIdList(raw: unknown, re: RegExp, max: number): string[] | null {
  if (raw == null || raw === '') return [];
  const items = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(/[\s,]+/) : null;
  if (!items) return null;
  const out: string[] = [];
  for (const item of items) {
    if (typeof item !== 'string') return null;
    const v = item.trim();
    if (!v) continue;
    if (!re.test(v)) return null;
    if (!out.includes(v)) out.push(v);
  }
  return out.length > max ? null : out;
}
export const parseModules = (raw: unknown) => parseIdList(raw, MODULE_ID_RE, GDP_MAX_LIST);
export const parseWishIds = (raw: unknown) => parseIdList(raw, WISH_ID_RE, GDP_MAX_WISHES);

export type GdpFields = {
  title: string;
  body: string;
  type: GdpType | null;
  modules: string[];
  gddModules: string[];
  sourceWishIds: string[];
  targetVersion: string | null;
  author: string;
};

/** Validate create/edit input. `partial` keeps missing keys out of the result (edit). */
export function parseGdpFields(input: unknown, partial: boolean): { ok: true; fields: Partial<GdpFields> } | { ok: false; error: string } {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { ok: false, error: 'bad-input' };
  const o = input as Record<string, unknown>;
  const has = (k: string) => k in o && o[k] !== undefined;
  const fields: Partial<GdpFields> = {};
  if (has('title') || !partial) {
    if (typeof o.title !== 'string') return { ok: false, error: 'bad-title' };
    const title = oneLine(o.title);
    if (!title || title.length > GDP_MAX_TITLE) return { ok: false, error: 'bad-title' };
    fields.title = title;
  }
  if (has('body')) {
    if (typeof o.body !== 'string') return { ok: false, error: 'bad-body' };
    const body = clean(o.body).replace(/\r\n?/g, '\n');
    if (body.length > GDP_MAX_BODY) return { ok: false, error: 'body-too-large' };
    fields.body = body;
  } else if (!partial) fields.body = '';
  if (has('type') || !partial) {
    const raw = o.type;
    if (raw == null || raw === '') fields.type = null;
    else if (isGdpType(raw)) fields.type = raw;
    else return { ok: false, error: 'bad-type' };
  }
  for (const [key, name, parse] of [['modules', 'modules', parseModules], ['gddModules', 'gdd-modules', parseModules], ['sourceWishIds', 'source-wish-ids', parseWishIds]] as const) {
    if (has(key)) {
      const list = parse(o[key]);
      if (!list) return { ok: false, error: `bad-${name}` };
      fields[key] = list;
    } else if (!partial) fields[key] = [];
  }
  if (has('targetVersion')) {
    const v = o.targetVersion === null ? '' : typeof o.targetVersion === 'string' ? o.targetVersion.trim() : null;
    if (v === null || (v && !VERSION_RE.test(v))) return { ok: false, error: 'bad-target-version' };
    fields.targetVersion = v || null;
  } else if (!partial) fields.targetVersion = null;
  if (has('author')) {
    if (typeof o.author !== 'string') return { ok: false, error: 'bad-author' };
    const a = oneLine(o.author);
    if (a.length > GDP_MAX_AUTHOR) return { ok: false, error: 'bad-author' };
    fields.author = a;
  } else if (!partial) fields.author = '';
  return { ok: true, fields };
}

/** Status change rules: a real change, superseded needs another existing GDP. */
export function checkStatusChange(current: { id: string; status: GdpStatus }, input: unknown): { ok: true; to: GdpStatus; supersededBy: string | null; note: string } | { ok: false; error: string } {
  if (!input || typeof input !== 'object') return { ok: false, error: 'bad-input' };
  const o = input as Record<string, unknown>;
  if (!isGdpStatus(o.status)) return { ok: false, error: 'bad-status' };
  const note = typeof o.note === 'string' ? oneLine(o.note).slice(0, GDP_MAX_NOTE) : '';
  if (o.status === 'superseded') {
    const by = typeof o.supersededBy === 'string' ? o.supersededBy.trim() : '';
    if (!GDP_ID_RE.test(by)) return { ok: false, error: 'bad-superseded-by' };
    if (by === current.id) return { ok: false, error: 'self-supersede' };
    if (current.status === 'superseded') return { ok: false, error: 'same-status' };
    return { ok: true, to: 'superseded', supersededBy: by, note };
  }
  if (o.status === current.status) return { ok: false, error: 'same-status' };
  return { ok: true, to: o.status, supersededBy: null, note };
}

const parseJsonList = (raw: unknown): string[] => {
  try {
    const v = JSON.parse(String(raw ?? '[]'));
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch { return []; }
};
/** "god:<playerId>" -> "god". Player ids never leave the server through this module. */
export const actorRole = (actor: unknown) => String(actor ?? '').split(':')[0] || 'unknown';

export function rowToGdp(row: Record<string, unknown>, withBody: boolean): Gdp {
  const out: Gdp = {
    id: String(row.id),
    title: String(row.title ?? ''),
    status: isGdpStatus(row.status) ? row.status : 'proposed',
    type: isGdpType(row.type) ? row.type : null,
    supersededBy: row.superseded_by ? String(row.superseded_by) : null,
    modules: parseJsonList(row.modules_json),
    gddModules: parseJsonList(row.gdd_modules_json),
    sourceWishIds: parseJsonList(row.source_wish_ids_json),
    targetVersion: row.target_version ? String(row.target_version) : null,
    author: String(row.author ?? ''),
    createdAt: Number(row.created_at) || 0,
    updatedAt: Number(row.updated_at) || 0,
    updatedBy: actorRole(row.updated_by),
    seeded: row.seed_rev != null,
  };
  if (withBody) out.body = String(row.body ?? '');
  return out;
}

const ensured = new WeakSet<object>();

/** Create tables and apply repo seeds, once per isolate and D1 binding. */
export async function ensureGdpTables(db: GdpDb, seeds: readonly GdpSeed[] = GDP_SEEDS, nowMs: number = Date.now()): Promise<void> {
  if (ensured.has(db as object)) return;
  for (const sql of GDP_TABLES_SQL) await db.prepare(sql).run();
  try {
    await db.prepare(`ALTER TABLE gdp_proposals ADD COLUMN type TEXT NOT NULL DEFAULT ''`).run();
  } catch (e) {
    if (!/duplicate column/i.test(String((e as Error)?.message ?? e))) throw e;
  }
  for (const s of seeds) await applySeed(db, s, nowMs);
  ensured.add(db as object);
}

/** Insert a seed, or refresh a still-seeded row from a newer seed_rev. Edited rows (seed_rev NULL) are never touched. */
export async function applySeed(db: GdpDb, s: GdpSeed, nowMs: number): Promise<boolean> {
  const r = await db.prepare(`INSERT INTO gdp_proposals (id, title, status, type, superseded_by, modules_json, gdd_modules_json, source_wish_ids_json, target_version, author, body, created_at, updated_at, created_by, updated_by, seed_rev)
VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
ON CONFLICT(id) DO UPDATE SET title=excluded.title, status=excluded.status, type=excluded.type, superseded_by=excluded.superseded_by, modules_json=excluded.modules_json,
  gdd_modules_json=excluded.gdd_modules_json, source_wish_ids_json=excluded.source_wish_ids_json, target_version=excluded.target_version,
  author=excluded.author, body=excluded.body, updated_at=excluded.updated_at, updated_by='seed', seed_rev=excluded.seed_rev
WHERE gdp_proposals.seed_rev IS NOT NULL AND gdp_proposals.seed_rev < excluded.seed_rev`)
    .bind(s.id, s.title, s.status, s.type ?? '', s.supersededBy, JSON.stringify(s.modules), JSON.stringify(s.gddModules), JSON.stringify(s.sourceWishIds), s.targetVersion, s.author, s.body, s.createdAt, nowMs, 'seed', 'seed', s.seedRev)
    .run();
  if (!r.meta.changes) return false;
  await event(db, s.id, nowMs, 'seed', 'seed', null, s.status, `seed_rev ${s.seedRev}`);
  return true;
}

async function event(db: GdpDb, id: string, at: number, actor: string, action: string, from: string | null, to: string | null, note: string | null): Promise<void> {
  await db.prepare('INSERT INTO gdp_events (gdp_id, at, actor, action, from_status, to_status, note) VALUES (?,?,?,?,?,?,?)').bind(id, at, actor, action, from, to, note).run();
}

const COLS = 'id, title, status, type, superseded_by, modules_json, gdd_modules_json, source_wish_ids_json, target_version, author, created_at, updated_at, updated_by, seed_rev';

async function readRow(db: GdpDb, id: string): Promise<Record<string, unknown> | null> {
  return db.prepare(`SELECT ${COLS}, body FROM gdp_proposals WHERE id=?`).bind(id).first();
}

export async function listGdps(db: GdpDb, params: URLSearchParams): Promise<GdpResult> {
  await ensureGdpTables(db);
  const status = params.get('status') ?? '';
  if (status && !isGdpStatus(status)) return bad(400, 'bad-status');
  const { results } = status
    ? await db.prepare(`SELECT ${COLS} FROM gdp_proposals WHERE status=? ORDER BY id DESC LIMIT 500`).bind(status).all()
    : await db.prepare(`SELECT ${COLS} FROM gdp_proposals ORDER BY id DESC LIMIT 500`).all();
  const { results: counts } = await db.prepare('SELECT status, count(*) AS n FROM gdp_proposals GROUP BY status').all<{ status: string; n: number }>();
  const byStatus: Record<string, number> = Object.fromEntries(GDP_STATUSES.map((s) => [s, 0]));
  for (const c of counts ?? []) if (isGdpStatus(c.status)) byStatus[c.status] = Number(c.n) || 0;
  return ok({ gdps: (results ?? []).map((r) => rowToGdp(r, false)), counts: byStatus, total: Object.values(byStatus).reduce((a, b) => a + b, 0) });
}

export async function readGdp(db: GdpDb, id: string): Promise<GdpResult> {
  await ensureGdpTables(db);
  if (!GDP_ID_RE.test(id)) return bad(404, 'not-found');
  const row = await readRow(db, id);
  if (!row) return bad(404, 'not-found');
  const { results } = await db.prepare('SELECT at, actor, action, from_status, to_status, note FROM gdp_events WHERE gdp_id=? ORDER BY at DESC, id DESC LIMIT 50').bind(id).all();
  const events = (results ?? []).map((e) => ({ at: Number(e.at) || 0, actor: actorRole(e.actor), action: String(e.action), from: e.from_status ?? null, to: e.to_status ?? null, note: e.note ?? null }));
  const { results: by } = await db.prepare('SELECT id FROM gdp_proposals WHERE superseded_by=? ORDER BY id').bind(id).all<{ id: string }>();
  return ok({ gdp: rowToGdp(row, true), events, supersedes: (by ?? []).map((r) => r.id) });
}

export async function createGdp(db: GdpDb, input: unknown, actor: string, nowMs: number = Date.now()): Promise<GdpResult> {
  await ensureGdpTables(db);
  const parsed = parseGdpFields(input, false);
  if (!parsed.ok) return bad(400, parsed.error);
  const f = parsed.fields as GdpFields;
  const author = f.author || actorRole(actor);
  // Retry on a concurrent insert of the same next id.
  for (let attempt = 0; attempt < 3; attempt++) {
    const top = await db.prepare('SELECT id FROM gdp_proposals ORDER BY id DESC LIMIT 1').first<{ id: string }>();
    const next = gdpIdOf((top ? Number(top.id.slice(4)) : 0) + 1);
    if (Number(next.slice(4)) > 9999) return bad(409, 'id-space-full');
    try {
      await db.prepare(`INSERT INTO gdp_proposals (id, title, status, type, superseded_by, modules_json, gdd_modules_json, source_wish_ids_json, target_version, author, body, created_at, updated_at, created_by, updated_by, seed_rev)
VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,NULL)`)
        .bind(next, f.title, 'proposed', f.type ?? '', null, JSON.stringify(f.modules), JSON.stringify(f.gddModules), JSON.stringify(f.sourceWishIds), f.targetVersion, author, f.body, nowMs, nowMs, actor, actor)
        .run();
    } catch (e) {
      if (/UNIQUE|constraint/i.test(String((e as Error)?.message ?? e))) continue;
      throw e;
    }
    await event(db, next, nowMs, actor, 'create', null, 'proposed', null);
    const row = await readRow(db, next);
    return ok({ gdp: rowToGdp(row!, true) }, 201);
  }
  return bad(409, 'conflict');
}

export async function updateGdp(db: GdpDb, id: string, input: unknown, actor: string, nowMs: number = Date.now()): Promise<GdpResult> {
  await ensureGdpTables(db);
  if (!GDP_ID_RE.test(id)) return bad(404, 'not-found');
  const row = await readRow(db, id);
  if (!row) return bad(404, 'not-found');
  const expected = (input as { updatedAt?: unknown } | null)?.updatedAt;
  if (typeof expected === 'number' && expected !== Number(row.updated_at)) return bad(409, 'conflict', { gdp: rowToGdp(row, true) });
  const parsed = parseGdpFields(input, true);
  if (!parsed.ok) return bad(400, parsed.error);
  const f = parsed.fields;
  const cur = rowToGdp(row, true);
  const next = {
    title: f.title ?? cur.title,
    body: f.body ?? cur.body ?? '',
    type: f.type !== undefined ? f.type : cur.type,
    modules: f.modules ?? cur.modules,
    gddModules: f.gddModules ?? cur.gddModules,
    sourceWishIds: f.sourceWishIds ?? cur.sourceWishIds,
    targetVersion: f.targetVersion !== undefined ? f.targetVersion : cur.targetVersion,
    author: f.author !== undefined ? f.author : cur.author,
  };
  await db.prepare(`UPDATE gdp_proposals SET title=?, body=?, type=?, modules_json=?, gdd_modules_json=?, source_wish_ids_json=?, target_version=?, author=?, updated_at=?, updated_by=?, seed_rev=NULL WHERE id=?`)
    .bind(next.title, next.body, next.type ?? '', JSON.stringify(next.modules), JSON.stringify(next.gddModules), JSON.stringify(next.sourceWishIds), next.targetVersion, next.author, nowMs, actor, id)
    .run();
  await event(db, id, nowMs, actor, 'edit', null, null, null);
  return ok({ gdp: rowToGdp((await readRow(db, id))!, true) });
}

export async function setGdpStatus(db: GdpDb, id: string, input: unknown, actor: string, nowMs: number = Date.now()): Promise<GdpResult> {
  await ensureGdpTables(db);
  if (!GDP_ID_RE.test(id)) return bad(404, 'not-found');
  const row = await readRow(db, id);
  if (!row) return bad(404, 'not-found');
  const cur = rowToGdp(row, false);
  const change = checkStatusChange(cur, input);
  if (!change.ok) return bad(change.error === 'same-status' ? 409 : 400, change.error);
  if (change.supersededBy) {
    const target = await db.prepare('SELECT id FROM gdp_proposals WHERE id=?').bind(change.supersededBy).first();
    if (!target) return bad(400, 'superseded-by-missing');
  }
  await db.prepare('UPDATE gdp_proposals SET status=?, superseded_by=?, updated_at=?, updated_by=?, seed_rev=NULL WHERE id=?')
    .bind(change.to, change.supersededBy, nowMs, actor, id).run();
  await event(db, id, nowMs, actor, 'status', cur.status, change.to, change.note || (change.supersededBy ? `by ${change.supersededBy}` : null));
  return ok({ gdp: rowToGdp((await readRow(db, id))!, true) });
}

export type GdpComment = { id: number; body: string; authorName: string; authorRole: string; createdAt: number; mine: boolean };

/** Comment author as stored: actor (role:playerId or 'password') plus a display name. */
export type GdpAuthor = { actor: string; name: string };

function rowToComment(row: Record<string, unknown>, actor: string): GdpComment {
  return {
    id: Number(row.id),
    body: String(row.body ?? ''),
    authorName: String(row.author_name ?? ''),
    authorRole: actorRole(row.author_id),
    createdAt: Number(row.created_at) || 0,
    mine: String(row.author_id) === actor,
  };
}

/** Live comments of one GDP, oldest first. Player ids stay on the server; `mine` tells the caller which are theirs. */
export async function listGdpComments(db: GdpDb, id: string, actor: string): Promise<GdpResult> {
  await ensureGdpTables(db);
  if (!GDP_ID_RE.test(id)) return bad(404, 'not-found');
  if (!(await db.prepare('SELECT id FROM gdp_proposals WHERE id=?').bind(id).first())) return bad(404, 'not-found');
  const { results } = await db.prepare('SELECT id, author_id, author_name, body, created_at FROM gdp_comments WHERE gdp_id=? AND deleted_at IS NULL ORDER BY created_at, id LIMIT 500').bind(id).all();
  return ok({ comments: (results ?? []).map((r) => rowToComment(r, actor)) });
}

export function parseCommentBody(input: unknown): string | null {
  const raw = input && typeof input === 'object' ? (input as { body?: unknown }).body : null;
  if (typeof raw !== 'string') return null;
  const body = clean(raw).replace(/\r\n?/g, '\n').trim();
  return body && body.length <= GDP_MAX_COMMENT ? body : null;
}

export async function addGdpComment(db: GdpDb, id: string, input: unknown, author: GdpAuthor, nowMs: number = Date.now()): Promise<GdpResult> {
  await ensureGdpTables(db);
  if (!GDP_ID_RE.test(id)) return bad(404, 'not-found');
  if (!(await db.prepare('SELECT id FROM gdp_proposals WHERE id=?').bind(id).first())) return bad(404, 'not-found');
  const body = parseCommentBody(input);
  if (!body) return bad(400, 'bad-comment');
  const name = oneLine(author.name).slice(0, GDP_MAX_AUTHOR) || actorRole(author.actor);
  await db.prepare('INSERT INTO gdp_comments (gdp_id, author_id, author_name, body, created_at) VALUES (?,?,?,?,?)').bind(id, author.actor, name, body, nowMs).run();
  const row = await db.prepare('SELECT id, author_id, author_name, body, created_at FROM gdp_comments WHERE gdp_id=? AND author_id=? ORDER BY id DESC LIMIT 1').bind(id, author.actor).first();
  return ok({ comment: rowToComment(row!, author.actor) }, 201);
}

/** Soft delete. The author may delete their own comment; `moderate` (gdp:write) may delete any. */
export async function deleteGdpComment(db: GdpDb, id: string, commentId: number, actor: string, moderate: boolean, nowMs: number = Date.now()): Promise<GdpResult> {
  await ensureGdpTables(db);
  if (!GDP_ID_RE.test(id) || !Number.isInteger(commentId) || commentId < 1) return bad(404, 'not-found');
  const row = await db.prepare('SELECT author_id FROM gdp_comments WHERE id=? AND gdp_id=? AND deleted_at IS NULL').bind(commentId, id).first<{ author_id: string }>();
  if (!row) return bad(404, 'not-found');
  if (row.author_id !== actor && !moderate) return bad(403, 'forbidden');
  await db.prepare('UPDATE gdp_comments SET deleted_at=?, deleted_by=? WHERE id=?').bind(nowMs, actor, commentId).run();
  return ok({ deleted: commentId });
}
