/**
 * NES system (service) accounts for bots such as grant-a-wish and NEVER GDP. Not players: no row in `players`, no kido-auth.
 * The bearer token is shown once on create/rotate; D1 keeps only its SHA-256 hex. Tokens start with `nessa_` so the gate
 * can tell them apart from player tokens without a second lookup.
 * Authorization is RBAC: the account is a principal (role plus optional per-account policy) evaluated with `can()`.
 * `scopes_json` is kept as a display/compat snapshot and is not the feature gate. Creating an account with omitted
 * role and scopes still defaults to `wish_grant`, so existing wish bots do not gain GDP write.
 */
import type { Principal } from '../../lib/roles';
import { NEVER_GDP_SEED_ACTIONS, WISH_GRANT_SEED_ACTIONS, type PolicyAction } from '../../lib/policies';
import { PLAYER_RANK_ROLES, ensurePolicyTables, ensureServiceActionsPolicy } from '../../lib/policyStore';

export const SERVICE_PREFIX = 'nessa_';
export const WISH_SERVICE_SCOPES = ['wishes:read_accepted', 'wishes:set_progress', 'wishes:set_released'] as const;
export const GDP_SERVICE_SCOPES = ['gdp:read', 'gdp:comment', 'gdp:write'] as const;
export const SERVICE_SCOPES = [...WISH_SERVICE_SCOPES, ...GDP_SERVICE_SCOPES] as const;
export type ServiceScope = (typeof SERVICE_SCOPES)[number];
export type ServiceAccount = { id: string; name: string; role: string; scopes: ServiceScope[] };

export const SERVICE_TABLE_SQL = `CREATE TABLE IF NOT EXISTS service_accounts (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  role         TEXT NOT NULL DEFAULT 'system',
  scopes_json  TEXT NOT NULL,
  token_hash   TEXT NOT NULL UNIQUE,
  created_by   TEXT NOT NULL,
  created_at   INTEGER NOT NULL,
  rotated_at   INTEGER,
  last_used_at INTEGER,
  revoked_at   INTEGER
)`;

interface Stmt {
  bind(...args: unknown[]): Stmt;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta: { changes?: number } }>;
}
export interface ServiceDb { prepare(query: string): Stmt }

const enc = new TextEncoder();
export async function tokenHash(token: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(token)));
  return [...d].map((x) => x.toString(16).padStart(2, '0')).join('');
}
const b64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export function newServiceToken(bytes: Uint8Array = crypto.getRandomValues(new Uint8Array(32))): string {
  return SERVICE_PREFIX + b64url(bytes);
}
export const isServiceToken = (t: string) => t.startsWith(SERVICE_PREFIX);

let ensured: ServiceDb | null = null;
export async function ensureServiceTable(db: ServiceDb): Promise<void> {
  if (ensured === db) return;
  await db.prepare(SERVICE_TABLE_SQL).run();
  ensured = db;
}

export function cleanScopes(raw: unknown): ServiceScope[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const out = [...new Set(raw)];
  return out.every((s) => (SERVICE_SCOPES as readonly unknown[]).includes(s)) ? (out as ServiceScope[]) : null;
}

function parseScopes(json: unknown): ServiceScope[] {
  try { return cleanScopes(JSON.parse(String(json))) ?? []; } catch { return []; }
}

function sameScopes(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((x) => b.includes(x));
}

/** Map a posted scope list onto a seed service role, or null for a custom mix. */
export function roleFromScopes(scopes: readonly string[]): 'wish_grant' | 'never_gdp' | null {
  if (sameScopes(scopes, WISH_GRANT_SEED_ACTIONS) || sameScopes(scopes, WISH_SERVICE_SCOPES)) return 'wish_grant';
  if (sameScopes(scopes, NEVER_GDP_SEED_ACTIONS) || sameScopes(scopes, GDP_SERVICE_SCOPES)) return 'never_gdp';
  return null;
}

export function scopesForRole(role: string): ServiceScope[] {
  if (role === 'wish_grant') return [...WISH_SERVICE_SCOPES];
  if (role === 'never_gdp') return [...GDP_SERVICE_SCOPES];
  return [];
}

export function servicePrincipal(acct: { name: string; role?: string | null }): Principal {
  return { role: acct.role && acct.role !== 'system' ? acct.role : 'system', via: 'token', playerId: null, serviceName: acct.name };
}

export async function isAssignableServiceRole(db: ServiceDb, role: string): Promise<boolean> {
  if (!role || role === 'system' || (PLAYER_RANK_ROLES as readonly string[]).includes(role)) return false;
  try {
    const row = await db.prepare('SELECT id FROM rbac_roles WHERE id=?').bind(role).first();
    return !!row;
  } catch {
    return (['wish_grant', 'never_gdp'] as readonly string[]).includes(role);
  }
}

/** The active (not revoked) account for a bearer token, stamping last_used_at. Null for anything else. */
export async function serviceByToken(db: ServiceDb, token: string, now = Date.now()): Promise<ServiceAccount | null> {
  if (!isServiceToken(token)) return null;
  await ensureServiceTable(db);
  const row = await db.prepare('SELECT id, name, role, scopes_json FROM service_accounts WHERE token_hash=? AND revoked_at IS NULL')
    .bind(await tokenHash(token)).first<{ id: string; name: string; role: string; scopes_json: string }>();
  if (!row) return null;
  await db.prepare('UPDATE service_accounts SET last_used_at=? WHERE id=?').bind(now, row.id).run();
  return { id: row.id, name: row.name, role: String(row.role || 'system'), scopes: parseScopes(row.scopes_json) };
}

const view = (r: Record<string, unknown>) => ({
  id: r.id, name: r.name, role: r.role, scopes: parseScopes(r.scopes_json), createdBy: r.created_by,
  createdAt: r.created_at, rotatedAt: r.rotated_at ?? null, lastUsedAt: r.last_used_at ?? null, revokedAt: r.revoked_at ?? null,
});
const COLS = 'id, name, role, scopes_json, created_by, created_at, rotated_at, last_used_at, revoked_at';

export async function listServiceAccounts(db: ServiceDb) {
  await ensureServiceTable(db);
  const { results } = await db.prepare(`SELECT ${COLS} FROM service_accounts ORDER BY created_at DESC`).all<Record<string, unknown>>();
  return results.map(view);
}

type Out = { status: number; body: Record<string, unknown> };
const NAME_RE = /^[a-z0-9][a-z0-9-]{1,47}$/;

/** Create an account. The plaintext token is returned once in this response and never stored. */
export async function createServiceAccount(db: ServiceDb, input: unknown, createdBy: string, now = Date.now()): Promise<Out> {
  const b = (input && typeof input === 'object' ? input : {}) as { name?: unknown; scopes?: unknown; role?: unknown };
  const name = typeof b.name === 'string' ? b.name.trim() : '';
  if (!NAME_RE.test(name)) return { status: 400, body: { ok: false, error: 'bad-name' } };
  const postedRole = typeof b.role === 'string' ? b.role.trim() : '';
  const postedScopes = b.scopes == null ? null : cleanScopes(b.scopes);
  if (b.scopes != null && !postedScopes) return { status: 400, body: { ok: false, error: 'bad-scopes' } };
  await ensureServiceTable(db);
  await ensurePolicyTables(db, now);
  let role = postedRole;
  let scopes: ServiceScope[];
  let custom: ServiceScope[] | null = null;
  if (role) {
    if (!(await isAssignableServiceRole(db, role))) return { status: 400, body: { ok: false, error: 'bad-role' } };
    scopes = postedScopes ?? scopesForRole(role);
  } else if (postedScopes) {
    const mapped = roleFromScopes(postedScopes);
    if (mapped) {
      role = mapped;
      scopes = postedScopes;
    } else {
      role = 'system';
      scopes = postedScopes;
      custom = postedScopes;
    }
  } else {
    role = 'wish_grant';
    scopes = [...WISH_SERVICE_SCOPES];
  }
  const dup = await db.prepare('SELECT id FROM service_accounts WHERE name=? AND revoked_at IS NULL').bind(name).first();
  if (dup) return { status: 409, body: { ok: false, error: 'name-taken' } };
  const id = `sa_${b64url(crypto.getRandomValues(new Uint8Array(9)))}`;
  const token = newServiceToken();
  await db.prepare('INSERT INTO service_accounts (id, name, role, scopes_json, token_hash, created_by, created_at) VALUES (?,?,?,?,?,?,?)')
    .bind(id, name, role, JSON.stringify(scopes), await tokenHash(token), createdBy, now).run();
  if (custom) await ensureServiceActionsPolicy(db, id, name, custom as PolicyAction[], now);
  const row = await db.prepare(`SELECT ${COLS} FROM service_accounts WHERE id=?`).bind(id).first<Record<string, unknown>>();
  return { status: 200, body: { ok: true, account: view(row ?? {}), token } };
}

export async function setServiceAccountRole(db: ServiceDb, id: string, input: unknown, now = Date.now()): Promise<Out> {
  const role = (input && typeof input === 'object' && typeof (input as { role?: unknown }).role === 'string')
    ? (input as { role: string }).role.trim() : '';
  await ensureServiceTable(db);
  await ensurePolicyTables(db, now);
  if (!(await isAssignableServiceRole(db, role))) return { status: 400, body: { ok: false, error: 'bad-role' } };
  const scopes = JSON.stringify(scopesForRole(role));
  const res = await db.prepare('UPDATE service_accounts SET role=?, scopes_json=? WHERE id=? AND revoked_at IS NULL').bind(role, scopes, id).run();
  if (!res.meta.changes) return { status: 404, body: { ok: false, error: 'not-found' } };
  const row = await db.prepare(`SELECT ${COLS} FROM service_accounts WHERE id=?`).bind(id).first<Record<string, unknown>>();
  return { status: 200, body: { ok: true, account: view(row ?? {}) } };
}

export async function rotateServiceAccount(db: ServiceDb, id: string, now = Date.now()): Promise<Out> {
  await ensureServiceTable(db);
  const token = newServiceToken();
  const res = await db.prepare('UPDATE service_accounts SET token_hash=?, rotated_at=? WHERE id=? AND revoked_at IS NULL').bind(await tokenHash(token), now, id).run();
  if (!res.meta.changes) return { status: 404, body: { ok: false, error: 'not-found' } };
  const row = await db.prepare(`SELECT ${COLS} FROM service_accounts WHERE id=?`).bind(id).first<Record<string, unknown>>();
  return { status: 200, body: { ok: true, account: view(row ?? {}), token } };
}

export async function revokeServiceAccount(db: ServiceDb, id: string, now = Date.now()): Promise<Out> {
  await ensureServiceTable(db);
  const res = await db.prepare('UPDATE service_accounts SET revoked_at=? WHERE id=? AND revoked_at IS NULL').bind(now, id).run();
  if (!res.meta.changes) return { status: 404, body: { ok: false, error: 'not-found' } };
  return { status: 200, body: { ok: true } };
}
