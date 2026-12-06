/**
 * Game Design Proposals (GDP): validation and D1 storage. D1 is the source of truth; markdown in itio-co/nes-gdp-game
 * is compiled into seeds.generated.ts and only seeds rows. A seeded row is refreshed from a newer seed_rev until someone edits it
 * in God (an edit or status change clears seed_rev). A seed refresh never overwrites status or superseded_by: God owns those.
 * Tables come from migrations/017_gdp.sql; ensureGdpTables also creates them so a Worker deployed before the SQL still works.
 */
import { GDP_SEEDS, type GdpSeed } from './seeds.generated';
import { GDD_LINK_STATUSES, GDP_ID_RE, GDP_STATUSES, type GdpStatus } from './statuses';
import { GDP_TYPES, isGdpType, type GdpType } from './types';
import { GDP_KINDS, GDP_LEGACY_BY_NEW, GDP_LEGACY_ID_RE, GDP_LEGACY_MAP, GDP_PREVIOUS_IDS, canonicalGdpId, gdpIdFor, gdpKindOf, gdpNumberOf, gdpPrefixOf, isGdpKind, type GdpKind } from './ids';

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
export { GDP_KINDS, GDP_LEGACY_ID_RE, canonicalGdpId, gdpKindOf, isGdpKind, type GdpKind };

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
  kind                 TEXT NOT NULL DEFAULT 'game',
  legacy_id            TEXT,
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
  'CREATE INDEX IF NOT EXISTS gdp_proposals_kind ON gdp_proposals (kind, id)',
  'CREATE INDEX IF NOT EXISTS gdp_proposals_legacy ON gdp_proposals (legacy_id)',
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
  /** Repo kind from the id prefix: game | event | feature. */
  kind: GdpKind;
  /** Pre-split id (GDP-NNNN) for the 16 GDPs that existed at the split. */
  legacyId: string | null;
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
/** Resource view of a GDP for PBAC: its kind, id and tags (module ids plus its type). */
export type GdpResource = { kind: GdpKind; id: string | null; legacyId: string | null; tags: string[] };
export const gdpResourceOf = (g: Pick<Gdp, 'kind' | 'id' | 'legacyId' | 'modules' | 'type'>): GdpResource =>
  ({ kind: g.kind, id: g.id, legacyId: g.legacyId, tags: [...g.modules, ...(g.type ? [g.type] : [])] });

/** Body sections between these markers are redacted for callers without gdp:secret_read. */
export const SECRET_START = '<!-- secret:start -->';
export const SECRET_END = '<!-- secret:end -->';
export const SECRET_PLACEHOLDER = '[secret redacted]';
export const hasSecrets = (body: string) => body.includes(SECRET_START);
export function redactSecrets(body: string): string {
  let out = '';
  let i = 0;
  for (;;) {
    const a = body.indexOf(SECRET_START, i);
    if (a < 0) return out + body.slice(i);
    out += body.slice(i, a) + SECRET_PLACEHOLDER;
    const b = body.indexOf(SECRET_END, a + SECRET_START.length);
    if (b < 0) return out;
    i = b + SECRET_END.length;
  }
}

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
    const raw = typeof o.supersededBy === 'string' ? o.supersededBy.trim() : '';
    const by = canonicalGdpId(raw) ?? '';
    if (!GDP_ID_RE.test(by) && !GDP_LEGACY_ID_RE.test(by)) return { ok: false, error: 'bad-superseded-by' };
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
  const id = String(row.id);
  const out: Gdp = {
    id,
    kind: isGdpKind(row.kind) && gdpKindOf(id) === row.kind ? row.kind : (gdpKindOf(id) ?? 'game'),
    legacyId: row.legacy_id ? String(row.legacy_id) : (GDP_LEGACY_BY_NEW[id] ?? null),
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

const isDup = (e: unknown) => /duplicate column/i.test(String((e as Error)?.message ?? e));

/**
 * Concurrency-safe heal for the id split (the SQL file migrations/024_pbac.sql is the release path and rebuilds the table; this
 * only adds columns and renames rows with plain UPDATEs, so two isolates racing on a cold start cannot lose data):
 * kind + legacy_id columns, GDP-NNNN rows renamed to GAME-/EVENT-/FEATURE-, and gdp_events / gdp_comments / superseded_by
 * pointed at the new ids. Rows whose new id already exists are left alone.
 */
export async function healGdpIds(db: GdpDb): Promise<void> {
  for (const col of ["kind TEXT NOT NULL DEFAULT 'game'", 'legacy_id TEXT']) {
    try { await db.prepare(`ALTER TABLE gdp_proposals ADD COLUMN ${col}`).run(); } catch (e) { if (!isDup(e)) throw e; }
  }
  const stale = await db.prepare("SELECT (SELECT count(*) FROM gdp_proposals WHERE id LIKE 'GDP-%') + (SELECT count(*) FROM gdp_events WHERE gdp_id LIKE 'GDP-%') + (SELECT count(*) FROM gdp_comments WHERE gdp_id LIKE 'GDP-%') AS n").first<{ n: number }>();
  if (Number(stale?.n) > 0) {
    for (const [old, next] of Object.entries(GDP_LEGACY_MAP)) {
      await db.prepare('UPDATE gdp_proposals SET id=?, legacy_id=? WHERE id=? AND NOT EXISTS (SELECT 1 FROM gdp_proposals WHERE id=?)').bind(next, old, old, next).run();
      await db.prepare('UPDATE gdp_proposals SET superseded_by=? WHERE superseded_by=?').bind(next, old).run();
      await db.prepare('UPDATE gdp_events SET gdp_id=? WHERE gdp_id=?').bind(next, old).run();
      await db.prepare('UPDATE gdp_comments SET gdp_id=? WHERE gdp_id=?').bind(next, old).run();
    }
  }
  await renumberEvents(db);
  for (const k of GDP_KINDS) {
    await db.prepare('UPDATE gdp_proposals SET kind=? WHERE id LIKE ? AND kind<>?').bind(k, `${gdpPrefixOf(k)}-%`, k).run();
  }
}

/**
 * Event GDPs were renumbered into story order (GDP_PREVIOUS_IDS). A row still on its first EVENT id (its legacy_id says which GDP it
 * is) moves to the current id, with its history, comments, superseded_by and gdp: group scopes. Two steps through a REMAP- id, because
 * the new numbers reuse old ones (EVENT-0003 -> EVENT-0002 while EVENT-0002 -> EVENT-0005). A target that already exists is left alone.
 */
async function renumberEvents(db: GdpDb): Promise<void> {
  const moves = Object.entries(GDP_PREVIOUS_IDS).map(([old, prev]) => ({ old, prev, next: GDP_LEGACY_MAP[old] })).filter((m) => m.next && m.next !== m.prev);
  const refs = ['UPDATE gdp_proposals SET superseded_by=? WHERE superseded_by=?', 'UPDATE gdp_events SET gdp_id=? WHERE gdp_id=?', 'UPDATE gdp_comments SET gdp_id=? WHERE gdp_id=?'];
  const scopes = 'UPDATE OR IGNORE player_groups SET scope=? WHERE scope=?';
  const move = async (to: string, from: string) => {
    for (const q of refs) await db.prepare(q).bind(to, from).run();
    try { await db.prepare(scopes).bind(`gdp:${to}`, `gdp:${from}`).run(); } catch (e) { if (!/no such table/i.test(String((e as Error)?.message ?? e))) throw e; }
  };
  for (const m of moves) {
    const r = await db.prepare('UPDATE gdp_proposals SET id=? WHERE id=? AND legacy_id=?').bind(`REMAP-${m.prev}`, m.prev, m.old).run();
    if (Number(r?.meta?.changes ?? 0) > 0) await move(`REMAP-${m.prev}`, m.prev);
  }
  for (const m of moves) {
    const tmp = `REMAP-${m.prev}`;
    const r = await db.prepare('UPDATE gdp_proposals SET id=? WHERE id=? AND NOT EXISTS (SELECT 1 FROM gdp_proposals WHERE id=?)').bind(m.next, tmp, m.next).run();
    if (Number(r?.meta?.changes ?? 0) > 0) await move(m.next, tmp);
  }
}

/** Create tables, heal the id split and apply repo seeds, once per isolate and D1 binding. Seeds are game GDPs only. */
export async function ensureGdpTables(db: GdpDb, seeds: readonly GdpSeed[] = GDP_SEEDS, nowMs: number = Date.now()): Promise<void> {
  if (ensured.has(db as object)) return;
  for (const sql of GDP_TABLES_SQL) {
    try { await db.prepare(sql).run(); } catch (e) {
      // A table from before the split has no kind/legacy_id yet: the kind/legacy indexes wait for healGdpIds.
      if (/no such column/i.test(String((e as Error)?.message ?? e)) && /^CREATE INDEX/.test(sql)) continue;
      throw e;
    }
  }
  try {
    await db.prepare(`ALTER TABLE gdp_proposals ADD COLUMN type TEXT NOT NULL DEFAULT ''`).run();
  } catch (e) {
    if (!isDup(e)) throw e;
  }
  await healGdpIds(db);
  await db.prepare('CREATE INDEX IF NOT EXISTS gdp_proposals_kind ON gdp_proposals (kind, id)').run();
  await db.prepare('CREATE INDEX IF NOT EXISTS gdp_proposals_legacy ON gdp_proposals (legacy_id)').run();
  await healNullGameSeedRev(db, seeds, nowMs);
  for (const s of seeds) if (/^GAME-\d{4}$/.test(s.id)) await applySeed(db, s, nowMs);
  ensured.add(db as object);
}

/** One-shot flag: prod GAME rows had seed_rev cleared by a God status change or a never-gdp PUT, so applySeed would skip them. */
export const GDP_GAME_NULL_SEED_REV_HEAL = 'gdp_game_null_seed_rev_heal_v1';

/**
 * Reclaim GAME seed rows whose seed_rev is NULL, once. Sets seed_rev=0 so applySeed can refresh content.
 * Status stays untouched (applySeed does not write status on conflict). Later God edits clear seed_rev again
 * and stay protected because this flag is already set.
 */
async function healNullGameSeedRev(db: GdpDb, seeds: readonly GdpSeed[], nowMs: number): Promise<void> {
  try {
    await db.prepare('CREATE TABLE IF NOT EXISTS god_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at INTEGER NOT NULL)').run();
  } catch (e) {
    if (!isDup(e) && !/already exists/i.test(String((e as Error)?.message ?? e))) throw e;
  }
  const meta = await db.prepare('SELECT value FROM god_meta WHERE key=?').bind(GDP_GAME_NULL_SEED_REV_HEAL).first<{ value: string }>();
  if (meta) return;
  for (const s of seeds) {
    if (!/^GAME-\d{4}$/.test(s.id)) continue;
    await db.prepare('UPDATE gdp_proposals SET seed_rev=0 WHERE id=? AND seed_rev IS NULL').bind(s.id).run();
  }
  await db.prepare('INSERT INTO god_meta (key, value, updated_at) VALUES (?,?,?) ON CONFLICT(key) DO NOTHING')
    .bind(GDP_GAME_NULL_SEED_REV_HEAL, '1', nowMs).run();
}

/** Insert a seed, or refresh a still-seeded row from a newer seed_rev. Edited rows (seed_rev NULL) are never touched. A refresh never overwrites status or superseded_by. */
export async function applySeed(db: GdpDb, s: GdpSeed, nowMs: number): Promise<boolean> {
  const kind = gdpKindOf(s.id) ?? 'game';
  const r = await db.prepare(`INSERT INTO gdp_proposals (id, title, status, type, kind, legacy_id, superseded_by, modules_json, gdd_modules_json, source_wish_ids_json, target_version, author, body, created_at, updated_at, created_by, updated_by, seed_rev)
VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
ON CONFLICT(id) DO UPDATE SET title=excluded.title, type=excluded.type, kind=excluded.kind, legacy_id=COALESCE(excluded.legacy_id, gdp_proposals.legacy_id), modules_json=excluded.modules_json,
  gdd_modules_json=excluded.gdd_modules_json, source_wish_ids_json=excluded.source_wish_ids_json, target_version=excluded.target_version,
  author=excluded.author, body=excluded.body, updated_at=excluded.updated_at, updated_by='seed', seed_rev=excluded.seed_rev
WHERE gdp_proposals.seed_rev IS NOT NULL AND gdp_proposals.seed_rev < excluded.seed_rev`)
    .bind(s.id, s.title, s.status, s.type ?? '', kind, s.legacyId ?? GDP_LEGACY_BY_NEW[s.id] ?? null, s.supersededBy, JSON.stringify(s.modules), JSON.stringify(s.gddModules), JSON.stringify(s.sourceWishIds), s.targetVersion, s.author, s.body, s.createdAt, nowMs, 'seed', 'seed', s.seedRev)
    .run();
  if (!r.meta.changes) return false;
  await event(db, s.id, nowMs, 'seed', 'seed', null, s.status, `seed_rev ${s.seedRev}`);
  return true;
}

async function event(db: GdpDb, id: string, at: number, actor: string, action: string, from: string | null, to: string | null, note: string | null): Promise<void> {
  await db.prepare('INSERT INTO gdp_events (gdp_id, at, actor, action, from_status, to_status, note) VALUES (?,?,?,?,?,?,?)').bind(id, at, actor, action, from, to, note).run();
}

const COLS = 'id, title, status, type, kind, legacy_id, superseded_by, modules_json, gdd_modules_json, source_wish_ids_json, target_version, author, created_at, updated_at, updated_by, seed_rev';

async function readRow(db: GdpDb, id: string): Promise<Record<string, unknown> | null> {
  return db.prepare(`SELECT ${COLS}, body FROM gdp_proposals WHERE id=?`).bind(id).first();
}

/** The stored id for an id the caller typed: canonical ids as is, GDP-NNNN through legacy_id. Null when no such GDP (or a malformed id). */
export async function resolveGdpId(db: GdpDb, input: string): Promise<string | null> {
  await ensureGdpTables(db);
  if (GDP_ID_RE.test(input)) {
    return (await db.prepare('SELECT id FROM gdp_proposals WHERE id=?').bind(input).first<{ id: string }>())?.id ?? null;
  }
  if (GDP_LEGACY_ID_RE.test(input)) {
    // legacy_id first (new GDPs may carry one), then the frozen map (a row created with its new id directly, before the heal ran).
    const mapped = canonicalGdpId(input) ?? input;
    return (await db.prepare('SELECT id FROM gdp_proposals WHERE legacy_id=? OR id=? OR id=? ORDER BY (id=?) DESC LIMIT 1').bind(input, input, mapped, input).first<{ id: string }>())?.id ?? null;
  }
  return null;
}

/** The PBAC resource of one GDP (kind, id, tags) for the route gate; null when it does not exist. */
export async function gdpResource(db: GdpDb, input: string): Promise<GdpResource | null> {
  const id = await resolveGdpId(db, input);
  if (!id) return null;
  const row = await readRow(db, id);
  return row ? gdpResourceOf(rowToGdp(row, false)) : null;
}

export type GdpAccess = {
  /** May this caller see the row? Called with the row's resource. */
  read(resource: GdpResource): boolean;
};

export async function listGdps(db: GdpDb, params: URLSearchParams, access?: GdpAccess): Promise<GdpResult> {
  await ensureGdpTables(db);
  const status = params.get('status') ?? '';
  if (status && !isGdpStatus(status)) return bad(400, 'bad-status');
  const kind = params.get('kind') ?? '';
  if (kind && !isGdpKind(kind)) return bad(400, 'bad-kind');
  const { results } = await db.prepare(`SELECT ${COLS} FROM gdp_proposals ORDER BY id DESC LIMIT 500`).all();
  let rows = (results ?? []).map((r) => rowToGdp(r, false));
  if (access) rows = rows.filter((g) => access.read(gdpResourceOf(g)));
  const byStatus: Record<string, number> = Object.fromEntries(GDP_STATUSES.map((s) => [s, 0]));
  const byKind: Record<string, number> = Object.fromEntries(GDP_KINDS.map((k) => [k, 0]));
  for (const g of rows) { byStatus[g.status] = (byStatus[g.status] ?? 0) + 1; byKind[g.kind] = (byKind[g.kind] ?? 0) + 1; }
  const shown = rows.filter((g) => (!status || g.status === status) && (!kind || g.kind === kind));
  return ok({ gdps: shown, counts: byStatus, kinds: byKind, total: rows.length });
}

export async function readGdp(db: GdpDb, input: string, opts: { secrets?: boolean } = {}): Promise<GdpResult> {
  const id = await resolveGdpId(db, input);
  if (!id) return bad(404, 'not-found');
  const row = await readRow(db, id);
  if (!row) return bad(404, 'not-found');
  const { results } = await db.prepare('SELECT at, actor, action, from_status, to_status, note FROM gdp_events WHERE gdp_id=? ORDER BY at DESC, id DESC LIMIT 50').bind(id).all();
  const events = (results ?? []).map((e) => ({ at: Number(e.at) || 0, actor: actorRole(e.actor), action: String(e.action), from: e.from_status ?? null, to: e.to_status ?? null, note: e.note ?? null }));
  const { results: by } = await db.prepare('SELECT id FROM gdp_proposals WHERE superseded_by=? ORDER BY id').bind(id).all<{ id: string }>();
  const gdp = rowToGdp(row, true);
  const redacted = !opts.secrets && hasSecrets(gdp.body ?? '');
  if (redacted) gdp.body = redactSecrets(gdp.body ?? '');
  return ok({ gdp, events, supersedes: (by ?? []).map((r) => r.id), redacted });
}

/** Which kind a create request is for: an explicit id wins, then `kind`, default game. null = invalid. */
export function createTarget(input: unknown): { kind: GdpKind; id: string | null } | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const o = input as Record<string, unknown>;
  if (o.id != null && o.id !== '') {
    if (typeof o.id !== 'string' || !GDP_ID_RE.test(o.id)) return null;
    const k = gdpKindOf(o.id);
    if (o.kind != null && o.kind !== '' && o.kind !== k) return null;
    return k ? { kind: k, id: o.id } : null;
  }
  if (o.kind == null || o.kind === '') return { kind: 'game', id: null };
  return isGdpKind(o.kind) ? { kind: o.kind, id: null } : null;
}

export async function createGdp(db: GdpDb, input: unknown, actor: string, nowMs: number = Date.now()): Promise<GdpResult> {
  await ensureGdpTables(db);
  const target = createTarget(input);
  if (!target) return bad(400, 'bad-kind');
  const parsed = parseGdpFields(input, false);
  if (!parsed.ok) return bad(400, parsed.error);
  const f = parsed.fields as GdpFields;
  const author = f.author || actorRole(actor);
  const legacyRaw = (input as { legacyId?: unknown }).legacyId;
  const legacy = legacyRaw == null || legacyRaw === '' ? null : typeof legacyRaw === 'string' && GDP_LEGACY_ID_RE.test(legacyRaw) ? legacyRaw : undefined;
  if (legacy === undefined) return bad(400, 'bad-legacy-id');
  // Without an explicit id: the next number for the kind. Retry on a concurrent insert of the same id.
  for (let attempt = 0; attempt < 3; attempt++) {
    let next = target.id;
    if (!next) {
      const top = await db.prepare('SELECT id FROM gdp_proposals WHERE id LIKE ? ORDER BY id DESC LIMIT 1').bind(`${gdpPrefixOf(target.kind)}-%`).first<{ id: string }>();
      const n = (top ? gdpNumberOf(top.id) ?? 0 : 0) + 1;
      if (n > 9999) return bad(409, 'id-space-full');
      next = gdpIdFor(target.kind, n);
    }
    try {
      await db.prepare(`INSERT INTO gdp_proposals (id, title, status, type, kind, legacy_id, superseded_by, modules_json, gdd_modules_json, source_wish_ids_json, target_version, author, body, created_at, updated_at, created_by, updated_by, seed_rev)
VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,NULL)`)
        .bind(next, f.title, 'proposed', f.type ?? '', target.kind, legacy, null, JSON.stringify(f.modules), JSON.stringify(f.gddModules), JSON.stringify(f.sourceWishIds), f.targetVersion, author, f.body, nowMs, nowMs, actor, actor)
        .run();
    } catch (e) {
      if (/UNIQUE|constraint/i.test(String((e as Error)?.message ?? e))) { if (target.id) return bad(409, 'exists'); continue; }
      throw e;
    }
    await event(db, next, nowMs, actor, 'create', null, 'proposed', null);
    const row = await readRow(db, next);
    return ok({ gdp: rowToGdp(row!, true) }, 201);
  }
  return bad(409, 'conflict');
}

export async function updateGdp(db: GdpDb, input0: string, input: unknown, actor: string, nowMs: number = Date.now(), opts: { secrets?: boolean } = {}): Promise<GdpResult> {
  const id = await resolveGdpId(db, input0);
  if (!id) return bad(404, 'not-found');
  const row = await readRow(db, id);
  if (!row) return bad(404, 'not-found');
  const expected = (input as { updatedAt?: unknown } | null)?.updatedAt;
  if (typeof expected === 'number' && expected !== Number(row.updated_at)) return bad(409, 'conflict', { gdp: rowToGdp(row, true) });
  const parsed = parseGdpFields(input, true);
  if (!parsed.ok) return bad(400, parsed.error);
  const f = parsed.fields;
  const cur = rowToGdp(row, true);
  // Without gdp:secret_read the caller only ever saw the redacted body: sending it back unchanged keeps the secrets, any other body is refused.
  let body = f.body ?? cur.body ?? '';
  if (!opts.secrets && hasSecrets(cur.body ?? '') && f.body !== undefined) {
    if (f.body !== redactSecrets(cur.body ?? '')) return bad(403, 'secret-protected');
    body = cur.body ?? '';
  }
  const next = {
    title: f.title ?? cur.title,
    body,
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
  const out = rowToGdp((await readRow(db, id))!, true);
  if (!opts.secrets) out.body = redactSecrets(out.body ?? '');
  return ok({ gdp: out });
}

export async function setGdpStatus(db: GdpDb, input0: string, input: unknown, actor: string, nowMs: number = Date.now()): Promise<GdpResult> {
  const id = await resolveGdpId(db, input0);
  if (!id) return bad(404, 'not-found');
  const row = await readRow(db, id);
  if (!row) return bad(404, 'not-found');
  const cur = rowToGdp(row, false);
  const change = checkStatusChange(cur, input);
  if (!change.ok) return bad(change.error === 'same-status' ? 409 : 400, change.error);
  let supersededBy: string | null = null;
  if (change.supersededBy) {
    supersededBy = await resolveGdpId(db, change.supersededBy);
    if (!supersededBy) return bad(400, 'superseded-by-missing');
  }
  await db.prepare('UPDATE gdp_proposals SET status=?, superseded_by=?, updated_at=?, updated_by=?, seed_rev=NULL WHERE id=?')
    .bind(change.to, supersededBy, nowMs, actor, id).run();
  await event(db, id, nowMs, actor, 'status', cur.status, change.to, change.note || (supersededBy ? `by ${supersededBy}` : null));
  const out = rowToGdp((await readRow(db, id))!, true);
  out.body = hasSecrets(out.body ?? '') ? redactSecrets(out.body ?? '') : out.body;
  return ok({ gdp: out });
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
export async function listGdpComments(db: GdpDb, input: string, actor: string): Promise<GdpResult> {
  const id = await resolveGdpId(db, input);
  if (!id) return bad(404, 'not-found');
  const { results } = await db.prepare('SELECT id, author_id, author_name, body, created_at FROM gdp_comments WHERE gdp_id=? AND deleted_at IS NULL ORDER BY created_at, id LIMIT 500').bind(id).all();
  return ok({ comments: (results ?? []).map((r) => rowToComment(r, actor)) });
}

export function parseCommentBody(input: unknown): string | null {
  const raw = input && typeof input === 'object' ? (input as { body?: unknown }).body : null;
  if (typeof raw !== 'string') return null;
  const body = clean(raw).replace(/\r\n?/g, '\n').trim();
  return body && body.length <= GDP_MAX_COMMENT ? body : null;
}

export async function addGdpComment(db: GdpDb, input0: string, input: unknown, author: GdpAuthor, nowMs: number = Date.now()): Promise<GdpResult> {
  const id = await resolveGdpId(db, input0);
  if (!id) return bad(404, 'not-found');
  const body = parseCommentBody(input);
  if (!body) return bad(400, 'bad-comment');
  const name = oneLine(author.name).slice(0, GDP_MAX_AUTHOR) || actorRole(author.actor);
  await db.prepare('INSERT INTO gdp_comments (gdp_id, author_id, author_name, body, created_at) VALUES (?,?,?,?,?)').bind(id, author.actor, name, body, nowMs).run();
  const row = await db.prepare('SELECT id, author_id, author_name, body, created_at FROM gdp_comments WHERE gdp_id=? AND author_id=? ORDER BY id DESC LIMIT 1').bind(id, author.actor).first();
  return ok({ comment: rowToComment(row!, author.actor) }, 201);
}

/** Soft delete. The author may delete their own comment; `moderate` (gdp:moderate) may delete any. */
export async function deleteGdpComment(db: GdpDb, input0: string, commentId: number, actor: string, moderate: boolean, nowMs: number = Date.now()): Promise<GdpResult> {
  const id = await resolveGdpId(db, input0);
  if (!id || !Number.isInteger(commentId) || commentId < 1) return bad(404, 'not-found');
  const row = await db.prepare('SELECT author_id FROM gdp_comments WHERE id=? AND gdp_id=? AND deleted_at IS NULL').bind(commentId, id).first<{ author_id: string }>();
  if (!row) return bad(404, 'not-found');
  if (row.author_id !== actor && !moderate) return bad(403, 'forbidden');
  await db.prepare('UPDATE gdp_comments SET deleted_at=?, deleted_by=? WHERE id=?').bind(nowMs, actor, commentId).run();
  return ok({ deleted: commentId });
}
