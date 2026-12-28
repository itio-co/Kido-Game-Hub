// Shared helpers for the NES production D1 move to APAC (docs/d1-apac-move.md).
// Sources: local SQLite file (node:sqlite) or remote D1 over the REST /query API.
// Credentials come from env only: CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN (D1 read for the source, D1 edit for the target).
import { createHash } from 'node:crypto';
import fs from 'node:fs';

export const PROD_D1_ID = '65eaf360-4c9b-4a55-a8ec-e4d0be0e9d18';
export const DEV_D1_ID = '6a7404ed-8e15-447d-800f-a8eea69af505';
const INTERNAL = new Set(['_cf_KV', 'sqlite_sequence']);

export const q = (name) => '"' + String(name).replace(/"/g, '""') + '"';

/** "local:/path/file.sqlite" or "d1:<database uuid>". */
export function parseEndpoint(spec) {
  if (typeof spec !== 'string') throw new Error('missing endpoint (local:<file> or d1:<uuid>)');
  if (spec.startsWith('local:')) return { kind: 'local', id: spec.slice(6) };
  if (spec.startsWith('d1:')) {
    const id = spec.slice(3).toLowerCase();
    if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error('bad D1 id in ' + spec);
    return { kind: 'd1', id };
  }
  throw new Error('endpoint must start with local: or d1: ' + spec);
}

export function sameEndpoint(a, b) {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'd1') return a.id === b.id;
  const real = (p) => { try { return fs.realpathSync(p); } catch { return p; } };
  return real(a.id) === real(b.id);
}

const READ_RE = /^\s*(SELECT|PRAGMA\s+(table_info|foreign_key_check|foreign_keys|foreign_key_list)\b)/i;

class LocalDb {
  constructor(file, { create = false, readOnly = false } = {}) {
    this.kind = 'local';
    this.file = file;
    this.create = create;
    this.readOnly = readOnly;
    this.db = null;
  }
  async open() {
    const { DatabaseSync } = await import('node:sqlite');
    if (!fs.existsSync(this.file)) {
      if (!this.create) throw new Error('local database not found: ' + this.file);
      this.db = new DatabaseSync(this.file);
    } else {
      this.db = new DatabaseSync(this.file, { readOnly: this.readOnly });
    }
    return this;
  }
  async query(sql, params = []) {
    return this.db.prepare(sql).all(...params).map((r) => ({ ...r }));
  }
  async batch(stmts) {
    this.db.exec('BEGIN');
    try {
      for (const s of stmts) this.db.prepare(s.sql).run(...(s.params ?? []));
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }
  close() { this.db?.close(); }
}

class D1Db {
  constructor(id) {
    this.kind = 'd1';
    this.id = id;
    this.account = process.env.CLOUDFLARE_ACCOUNT_ID;
    this.token = process.env.CLOUDFLARE_API_TOKEN;
    if (!this.account || !this.token) throw new Error('set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN in the environment');
  }
  async open() { return this; }
  async post(body) {
    const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${this.account}/d1/database/${this.id}/query`, {
      method: 'POST',
      headers: { authorization: 'Bearer ' + this.token, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json.success === false) {
      const msg = (json.errors ?? []).map((e) => e.message).join('; ') || res.status;
      throw new Error('D1 query failed (' + res.status + '): ' + msg);
    }
    return json.result;
  }
  async query(sql, params = []) {
    const result = await this.post(params.length ? { sql, params } : { sql });
    return result[0].results ?? [];
  }
  /** Statements run in order in one transaction. */
  async batch(stmts) {
    await this.post({ batch: stmts.map((s) => ({ sql: s.sql, params: s.params ?? [] })) });
  }
  close() {}
}

export async function openEndpoint(ep, opts = {}) {
  const db = ep.kind === 'local' ? new LocalDb(ep.id, opts) : new D1Db(ep.id);
  return db.open();
}

/** Wrap a database so any non-read statement throws before it is sent. Used for the source. */
export function readOnly(db) {
  return {
    kind: db.kind,
    query(sql, params) {
      if (!READ_RE.test(sql) || /;\s*\S/.test(sql)) throw new Error('source is read-only, refused: ' + sql.slice(0, 60));
      return db.query(sql, params);
    },
    batch() { throw new Error('source is read-only, refused batch write'); },
    close() { db.close(); },
  };
}

export async function readSchema(db) {
  const rows = await db.query('SELECT type, name, tbl_name, sql FROM sqlite_master ORDER BY type, name');
  return rows
    .filter((r) => !INTERNAL.has(r.name) && !String(r.name).startsWith('sqlite_'))
    .map((r) => ({ type: r.type, name: r.name, tbl_name: r.tbl_name, sql: r.sql ?? null }));
}

export async function userTables(db) {
  const schema = await readSchema(db);
  return schema.filter((r) => r.type === 'table' || r.type === 'view').map((r) => r.name).sort();
}

export async function tableColumns(db, table) {
  return (await tableColumnInfo(db, table)).map((c) => c.name);
}

/** Column names with declared types (for affinity). */
export async function tableColumnInfo(db, table) {
  const info = await db.query(`PRAGMA table_info(${q(table)})`);
  return info.map((c) => ({ name: c.name, type: c.type ?? '' }));
}

/** SQLite gives INTEGER affinity only when the declared type contains "INT". */
export function hasIntegerAffinity(declType) {
  return /INT/i.test(String(declType ?? ''));
}

/** Target must hold no user objects (a fresh D1 only has _cf_KV). */
export async function assertTargetEmpty(db) {
  const schema = await readSchema(db);
  if (schema.length) throw new Error('target is not empty (' + schema.length + ' objects, e.g. ' + schema[0].name + '); use a fresh database');
}

function canonValue(v) {
  if (v === null || v === undefined) return 'n;';
  if (typeof v === 'bigint') return 'i:' + v.toString() + ';';
  if (typeof v === 'number') return (Number.isInteger(v) ? 'i:' : 'r:') + String(v) + ';';
  if (typeof v === 'boolean') return 'i:' + (v ? 1 : 0) + ';';
  if (v instanceof Uint8Array || Array.isArray(v)) return 'b:' + Buffer.from(v).toString('hex') + ';';
  if (typeof v === 'object' && Array.isArray(v.data)) return 'b:' + Buffer.from(v.data).toString('hex') + ';';
  const s = String(v);
  return 's:' + Buffer.byteLength(s) + ':' + s + ';';
}

export function canonRow(row, cols) {
  return cols.map((c) => canonValue(row[c])).join('');
}

/** Order-independent content hash of a table: sha256 over the sorted canonical rows. */
export async function tableDigest(db, table, cols) {
  const rows = await db.query(`SELECT * FROM ${q(table)}`);
  const enc = rows.map((r) => canonRow(r, cols)).sort();
  const h = createHash('sha256');
  for (const e of enc) h.update(e);
  return { rows: rows.length, sha256: h.digest('hex') };
}

export async function readSequence(db) {
  const has = await db.query("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'sqlite_sequence'");
  if (!has.length) return [];
  // seq has no affinity; keep its storage class (typeof) because JSON turns INTEGER 5 and REAL 5.0 into the same number.
  const rows = await db.query('SELECT name, seq, typeof(seq) AS seq_type FROM sqlite_sequence ORDER BY name');
  return rows.map((r) => ({ name: r.name, seq: Number(r.seq), seq_type: r.seq_type }));
}

/** Prefix for typeof() aliases that no column of the table uses. */
export function storageAlias(cols) {
  let a = '__sc';
  while (cols.some((c) => String(c).startsWith(a))) a += '_';
  return a;
}

/**
 * Order-independent digest of the storage class (typeof) of every value in a table.
 * The value hash goes through JSON, where INTEGER 5 and REAL 5.0 look identical, so this catches
 * integer-vs-real differences in columns without INTEGER affinity. Reads only typeof(), not the values.
 */
export async function tableStorageDigest(db, table, cols) {
  const alias = storageAlias(cols);
  const sel = cols.map((c, i) => `typeof(${q(c)}) AS ${q(alias + i)}`).join(', ');
  const rows = await db.query(`SELECT ${sel} FROM ${q(table)}`);
  const enc = rows.map((r) => cols.map((c, i) => r[alias + i]).join(',')).sort();
  const h = createHash('sha256');
  for (const e of enc) h.update(e + ';');
  const classes = {};
  for (const e of enc) for (const t of e.split(',')) classes[t] = (classes[t] ?? 0) + 1;
  return { rows: rows.length, sha256: h.digest('hex'), classes };
}

export function schemaKey(o) {
  return o.type + ' ' + o.name + ' ' + (o.sql ?? '').replace(/\s+/g, ' ').trim();
}
