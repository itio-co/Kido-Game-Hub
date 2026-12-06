/**
 * D1 load/save for rbac_policies, idempotent table+seed heal, audit, and a ~15s in-memory cache.
 * Migration 013 creates the tables; 012 is reserved for books. Safe if the Worker deploys before the SQL.
 */

import type { Principal } from './roles';
import { ensureGroupTables, groupSeedPolicies, loadPlayerGroups } from './groupStore';
import {
  GOD_GDP_SEED_ACTIONS,
  GOD_GDP_SEED_KINDS,
  GOD_INVITES_SEED_ACTIONS,
  GOD_SEED_ACTIONS,
  NEVER_GDP_SEED_ACTIONS,
  POLICY_ACTIONS,
  WISH_GRANT_SEED_ACTIONS,
  actionsFor as actionsFromPolicies,
  can as canWithPolicies,
  parseActions,
  parseSubjects,
  validateCondition,
  type Policy,
  type PolicyAction,
  type PolicyCondition,
  type PolicyEffect,
  type PolicyResource,
  type PolicySubject,
} from './policies';

interface Stmt {
  bind(...args: unknown[]): Stmt;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta: { changes?: number } }>;
}
export interface PolicyDb {
  prepare(query: string): Stmt;
}

export const SEED_POLICIES_META = 'seed_policies_v1';
/** 0.9.0: god gets gdp:read + gdp:comment on databases seeded before the gdp module existed (and on fresh ones). */
export const SEED_POLICIES_GDP_META = 'seed_policies_gdp_v1';
export const SEED_POLICIES_INVITES_META = 'seed_policies_invites_v1';
/** 0.9.1: service-account roles wish_grant / never_gdp and their seed policies. */
export const SEED_POLICIES_SERVICE_META = 'seed_policies_service_v1';
/** nes-pbac: the nine `<domain>:<level>` group policies, and the god GDP policy limited to game + feature (no default event:read). */
export const SEED_POLICIES_GROUPS_META = 'seed_policies_groups_v1';
export const POLICY_CACHE_MS = 15_000;

export const POLICY_TABLES_SQL = [
  `CREATE TABLE IF NOT EXISTS rbac_roles (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  builtin    INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
)`,
  `CREATE TABLE IF NOT EXISTS rbac_policies (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  effect      TEXT NOT NULL,
  subjects    TEXT NOT NULL,
  actions     TEXT NOT NULL,
  conditions  TEXT NOT NULL DEFAULT 'null',
  enabled     INTEGER NOT NULL DEFAULT 1,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL,
  updated_by  TEXT NOT NULL
)`,
  `CREATE TABLE IF NOT EXISTS rbac_policy_audit (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  at          INTEGER NOT NULL,
  policy_id   TEXT NOT NULL,
  action      TEXT NOT NULL,
  actor_id    TEXT NOT NULL,
  via         TEXT NOT NULL,
  before_json TEXT,
  after_json  TEXT
)`,
  'CREATE INDEX IF NOT EXISTS rbac_policy_audit_at ON rbac_policy_audit (at DESC, id DESC)',
];

const BUILTIN_ROLES: { id: string; name: string }[] = [
  { id: 'player', name: 'Player' },
  { id: 'god', name: 'God' },
  { id: 'super_god', name: 'Super God' },
  // 0.10.0: catalog row only, so the policy table shows it. Nobody is assigned a_god in D1; the Worker reads NES_A_GOD_IDS.
  { id: 'a_god', name: 'A God' },
  { id: 'wish_grant', name: 'Wish grant' },
  { id: 'never_gdp', name: 'NEVER GDP' },
];

/** Player-rank ids must not be assigned to a service account (and vice versa). */
export const PLAYER_RANK_ROLES = ['player', 'god', 'super_god', 'a_god'] as const;
export const SERVICE_SEED_ROLES = ['wish_grant', 'never_gdp'] as const;

export type PolicyRole = { id: string; name: string; builtin: boolean };

type Cache = { at: number; policies: Policy[]; roles: PolicyRole[] };
// Keyed by the D1 binding so tests that share one isolate across many stand-in DBs stay isolated.
const caches = new WeakMap<object, Cache>();
/**
 * D1 bindings whose rbac_* tables are known healthy in this isolate. Set only after a successful run, never an in-flight
 * Promise: awaiting another request's promise can throw "Cannot perform I/O on behalf of a different request" in Workers.
 * Concurrent first calls each run the idempotent heal.
 */
const ensured = new WeakSet<object>();

export function invalidatePolicyCache(db?: PolicyDb): void {
  if (db) caches.delete(db as object);
  else {
    // ponytail: no global clear without a db; tests pass the db they used.
  }
}

function cacheOf(db: PolicyDb): Cache | undefined {
  return caches.get(db as object);
}
function setCache(db: PolicyDb, next: Cache): void {
  caches.set(db as object, next);
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Seed flags are written last, so '1' on all of them means the tables exist and the defaults were seeded. */
async function policyTablesSeeded(db: PolicyDb): Promise<boolean> {
  try {
    const { results } = await db.prepare('SELECT key, value FROM god_meta WHERE key IN (?,?,?,?,?)')
      .bind(SEED_POLICIES_META, SEED_POLICIES_GDP_META, SEED_POLICIES_SERVICE_META, SEED_POLICIES_INVITES_META, SEED_POLICIES_GROUPS_META).all<{ key: string; value: string }>();
    const done = new Set((results ?? []).filter((r) => r.value === '1').map((r) => r.key));
    return done.has(SEED_POLICIES_META) && done.has(SEED_POLICIES_GDP_META) && done.has(SEED_POLICIES_SERVICE_META) && done.has(SEED_POLICIES_INVITES_META) && done.has(SEED_POLICIES_GROUPS_META);
  } catch {
    return false;
  }
}

async function setSeedFlag(db: PolicyDb, key: string, nowMs: number): Promise<void> {
  try {
    await db.prepare('INSERT INTO god_meta (key, value, updated_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at')
      .bind(key, '1', nowMs).run();
  } catch (e) {
    // Fresh DBs always have god_meta (ensureTables in godApi). If not, skip the flag; next call will no-op after unique policy ids exist.
    if (!/no such table/i.test(message(e))) throw e;
  }
}

async function ensurePolicyTablesOnce(db: PolicyDb, nowMs: number): Promise<void> {
  for (const sql of POLICY_TABLES_SQL) await db.prepare(sql).run();
  for (const role of BUILTIN_ROLES) {
    await db.prepare('INSERT OR IGNORE INTO rbac_roles (id, name, builtin, created_at) VALUES (?,?,?,?)')
      .bind(role.id, role.name, 1, 0).run();
  }
  const meta = await db.prepare('SELECT value FROM god_meta WHERE key=?').bind(SEED_POLICIES_META).first<{ value: string }>();
  if (meta?.value !== '1') {
    await seedDefaultPolicies(db, nowMs);
    await setSeedFlag(db, SEED_POLICIES_META, nowMs);
  }
  const gdpMeta = await db.prepare('SELECT value FROM god_meta WHERE key=?').bind(SEED_POLICIES_GDP_META).first<{ value: string }>();
  if (gdpMeta?.value !== '1') {
    await seedGdpPolicy(db, nowMs);
    await setSeedFlag(db, SEED_POLICIES_GDP_META, nowMs);
  }
  const invMeta = await db.prepare('SELECT value FROM god_meta WHERE key=?').bind(SEED_POLICIES_INVITES_META).first<{ value: string }>();
  if (invMeta?.value !== '1') {
    await insertSeedPolicy(db, {
      id: 'pol_seed_god_invites',
      name: 'God reviews the Open Beta waiting list',
      effect: 'allow',
      subjects: [{ type: 'role', id: 'god' }],
      actions: GOD_INVITES_SEED_ACTIONS,
      conditions: null,
      enabled: true,
      created_at: nowMs,
      updated_at: nowMs,
      updated_by: 'seed',
    });
    await setSeedFlag(db, SEED_POLICIES_INVITES_META, nowMs);
  }
  const svcMeta = await db.prepare('SELECT value FROM god_meta WHERE key=?').bind(SEED_POLICIES_SERVICE_META).first<{ value: string }>();
  if (svcMeta?.value !== '1') {
    await seedServicePolicies(db, nowMs);
    await migrateServiceAccountRoles(db, nowMs);
    await setSeedFlag(db, SEED_POLICIES_SERVICE_META, nowMs);
  }
  const grpMeta = await db.prepare('SELECT value FROM god_meta WHERE key=?').bind(SEED_POLICIES_GROUPS_META).first<{ value: string }>();
  if (grpMeta?.value !== '1') {
    await ensureGroupTables(db, nowMs);
    for (const p of groupSeedPolicies(nowMs)) await insertSeedPolicy(db, p);
    await limitGodGdpPolicy(db, nowMs);
    await setSeedFlag(db, SEED_POLICIES_GROUPS_META, nowMs);
  }
  invalidatePolicyCache(db);
}

/** One extra allow policy so existing databases (seeded before 0.9.0) also let god read GDPs. Removing it later is not undone. */
async function seedGdpPolicy(db: PolicyDb, nowMs: number): Promise<void> {
  const existing = await db.prepare('SELECT id FROM rbac_policies WHERE id=?').bind('pol_seed_god_gdp').first();
  if (existing) return;
  const p: Policy = {
    id: 'pol_seed_god_gdp',
    name: 'God reads and comments on Game Design Proposals',
    effect: 'allow',
    subjects: [{ type: 'role', id: 'god' }],
    actions: GOD_GDP_SEED_ACTIONS,
    conditions: null,
    enabled: true,
    created_at: nowMs,
    updated_at: nowMs,
    updated_by: 'seed',
  };
  await db.prepare('INSERT OR IGNORE INTO rbac_policies (id, name, effect, subjects, actions, conditions, enabled, created_at, updated_at, updated_by) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .bind(p.id, p.name, p.effect, JSON.stringify(p.subjects), JSON.stringify(p.actions), 'null', 1, p.created_at, p.updated_at, p.updated_by).run();
  await writePolicyAudit(db, { at: nowMs, policyId: p.id, action: 'seed', actorId: 'seed', via: 'seed', before: null, after: p });
}


function sameActions(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((x) => b.includes(x));
}

function parseScopeList(json: unknown): string[] {
  try {
    const raw = JSON.parse(String(json));
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

async function insertSeedPolicy(db: PolicyDb, p: Policy): Promise<void> {
  const existing = await db.prepare('SELECT id FROM rbac_policies WHERE id=?').bind(p.id).first();
  if (existing) return;
  await db.prepare('INSERT OR IGNORE INTO rbac_policies (id, name, effect, subjects, actions, conditions, enabled, created_at, updated_at, updated_by) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .bind(p.id, p.name, p.effect, JSON.stringify(p.subjects), JSON.stringify(p.actions), JSON.stringify(p.conditions), 1, p.created_at, p.updated_at, p.updated_by).run();
  await writePolicyAudit(db, { at: p.created_at, policyId: p.id, action: 'seed', actorId: 'seed', via: 'seed', before: null, after: p });
}

/**
 * nes-pbac decision: a plain god keeps reading and commenting on game and feature GDPs but gets no default event:read (events can hold
 * secrets; only event-group members read them). Only touches the untouched seed row (updated_by 'seed', no condition yet).
 */
async function limitGodGdpPolicy(db: PolicyDb, nowMs: number): Promise<void> {
  const row = await db.prepare('SELECT conditions, updated_by FROM rbac_policies WHERE id=?').bind('pol_seed_god_gdp').first<{ conditions: string; updated_by: string }>();
  if (!row || row.updated_by !== 'seed' || row.conditions !== 'null') return;
  const conditions: PolicyCondition = { all: [{ attr: 'resource.kind', op: 'in', value: [...GOD_GDP_SEED_KINDS] }] };
  await db.prepare('UPDATE rbac_policies SET conditions=?, updated_at=?, updated_by=? WHERE id=? AND updated_by=?').bind(JSON.stringify(conditions), nowMs, 'seed', 'pol_seed_god_gdp', 'seed').run();
  const after = (await readAllPolicies(db)).find((p) => p.id === 'pol_seed_god_gdp') ?? null;
  await writePolicyAudit(db, { at: nowMs, policyId: 'pol_seed_god_gdp', action: 'update', actorId: 'seed', via: 'seed', before: null, after });
}

/** Seed wish_grant and never_gdp policies on fresh and existing databases. */
async function seedServicePolicies(db: PolicyDb, nowMs: number): Promise<void> {
  await insertSeedPolicy(db, {
    id: 'pol_seed_wish_grant',
    name: 'Wish grant bot (accepted wishes only)',
    effect: 'allow',
    subjects: [{ type: 'role', id: 'wish_grant' }],
    actions: WISH_GRANT_SEED_ACTIONS,
    conditions: null,
    enabled: true,
    created_at: nowMs,
    updated_at: nowMs,
    updated_by: 'seed',
  });
  await insertSeedPolicy(db, {
    id: 'pol_seed_never_gdp',
    name: 'NEVER GDP bot',
    effect: 'allow',
    subjects: [{ type: 'role', id: 'never_gdp' }],
    actions: NEVER_GDP_SEED_ACTIONS,
    conditions: null,
    enabled: true,
    created_at: nowMs,
    updated_at: nowMs,
    updated_by: 'seed',
  });
}

/**
 * Map pre-RBAC service_accounts.role='system' rows onto wish_grant / never_gdp, or a per-account
 * policy that targets the service name when the stored scopes are a custom mix.
 */
async function migrateServiceAccountRoles(db: PolicyDb, nowMs: number): Promise<void> {
  let rows: { id: string; name: string; role: string; scopes_json: string }[] = [];
  try {
    const res = await db.prepare('SELECT id, name, role, scopes_json FROM service_accounts').all<{ id: string; name: string; role: string; scopes_json: string }>();
    rows = res.results ?? [];
  } catch (e) {
    if (/no such table/i.test(message(e))) return;
    throw e;
  }
  for (const r of rows) {
    if (r.role && r.role !== 'system') continue;
    const scopes = parseScopeList(r.scopes_json);
    if (sameActions(scopes, WISH_GRANT_SEED_ACTIONS)) {
      await db.prepare('UPDATE service_accounts SET role=? WHERE id=?').bind('wish_grant', r.id).run();
    } else if (sameActions(scopes, NEVER_GDP_SEED_ACTIONS)) {
      await db.prepare('UPDATE service_accounts SET role=? WHERE id=?').bind('never_gdp', r.id).run();
    } else if (scopes.length) {
      const actions = parseActions(scopes);
      if (actions) await ensureServiceActionsPolicy(db, r.id, r.name, actions, nowMs);
    }
  }
}

/** Allow-policy bound to one service account by name, used for custom scope mixes. */
export async function ensureServiceActionsPolicy(
  db: PolicyDb,
  accountId: string,
  serviceName: string,
  actions: PolicyAction[],
  nowMs: number = Date.now(),
): Promise<void> {
  const parsed = parseActions(actions);
  if (!parsed) return;
  const id = `pol_sa_${accountId}`.slice(0, 44);
  const p: Policy = {
    id,
    name: `Service account ${serviceName}`,
    effect: 'allow',
    subjects: [{ type: 'service', id: serviceName }],
    actions: parsed,
    conditions: null,
    enabled: true,
    created_at: nowMs,
    updated_at: nowMs,
    updated_by: 'seed',
  };
  const existing = await db.prepare('SELECT id FROM rbac_policies WHERE id=?').bind(id).first();
  if (existing) {
    await db.prepare('UPDATE rbac_policies SET name=?, actions=?, subjects=?, updated_at=?, updated_by=? WHERE id=?')
      .bind(p.name, JSON.stringify(p.actions), JSON.stringify(p.subjects), nowMs, 'seed', id).run();
  } else {
    await db.prepare('INSERT INTO rbac_policies (id, name, effect, subjects, actions, conditions, enabled, created_at, updated_at, updated_by) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .bind(p.id, p.name, p.effect, JSON.stringify(p.subjects), JSON.stringify(p.actions), 'null', 1, p.created_at, p.updated_at, p.updated_by).run();
    await writePolicyAudit(db, { at: nowMs, policyId: p.id, action: 'seed', actorId: 'seed', via: 'seed', before: null, after: p });
  }
  invalidatePolicyCache(db);
}

/** Heal missing rbac_* tables at most once per isolate+D1 (skipped when the seed flag shows they are healthy). */
export async function ensurePolicyTables(db: PolicyDb, nowMs: number = Date.now()): Promise<void> {
  const key = db as object;
  if (ensured.has(key)) return;
  if (!(await policyTablesSeeded(db))) await ensurePolicyTablesOnce(db, nowMs);
  ensured.add(key);
}

async function seedDefaultPolicies(db: PolicyDb, nowMs: number): Promise<void> {
  const existing = await db.prepare('SELECT id FROM rbac_policies WHERE id=?').bind('pol_seed_god_pet').first();
  if (existing) return;
  const pet: Policy = {
    id: 'pol_seed_god_pet',
    name: 'GOD Pet',
    effect: 'allow',
    subjects: [{ type: 'role', id: 'god' }, { type: 'role', id: 'super_god' }],
    actions: ['god_pet:use'],
    conditions: null,
    enabled: true,
    created_at: nowMs,
    updated_at: nowMs,
    updated_by: 'seed',
  };
  const admin: Policy = {
    id: 'pol_seed_god_admin',
    name: 'God admin',
    effect: 'allow',
    subjects: [{ type: 'role', id: 'god' }],
    actions: GOD_SEED_ACTIONS,
    conditions: null,
    enabled: true,
    created_at: nowMs,
    updated_at: nowMs,
    updated_by: 'seed',
  };
  for (const p of [pet, admin]) {
    await db.prepare('INSERT OR IGNORE INTO rbac_policies (id, name, effect, subjects, actions, conditions, enabled, created_at, updated_at, updated_by) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .bind(p.id, p.name, p.effect, JSON.stringify(p.subjects), JSON.stringify(p.actions), 'null', 1, p.created_at, p.updated_at, p.updated_by).run();
    await writePolicyAudit(db, { at: nowMs, policyId: p.id, action: 'seed', actorId: 'seed', via: 'seed', before: null, after: p });
  }
}

function rowToPolicy(row: Record<string, unknown>): Policy | null {
  const subjects = parseSubjects(row.subjects);
  const actions = (() => {
    let raw = row.actions;
    if (typeof raw === 'string') {
      try { raw = JSON.parse(raw); } catch { return null; }
    }
    if (!Array.isArray(raw)) return null;
    const out: PolicyAction[] = [];
    for (const item of raw) {
      if (typeof item === 'string' && (POLICY_ACTIONS as readonly string[]).includes(item) && !out.includes(item as PolicyAction)) out.push(item as PolicyAction);
    }
    return out.length ? out : null;
  })();
  const cond = validateCondition(row.conditions);
  if (!subjects || !actions || !cond.ok) return null;
  if (row.effect !== 'allow' && row.effect !== 'deny') return null;
  if (typeof row.id !== 'string' || typeof row.name !== 'string') return null;
  return {
    id: row.id,
    name: row.name,
    effect: row.effect,
    subjects,
    actions,
    conditions: cond.condition,
    enabled: Number(row.enabled) === 1,
    created_at: Number(row.created_at) || 0,
    updated_at: Number(row.updated_at) || 0,
    updated_by: String(row.updated_by ?? ''),
  };
}

async function readAllPolicies(db: PolicyDb): Promise<Policy[]> {
  const { results } = await db.prepare('SELECT id, name, effect, subjects, actions, conditions, enabled, created_at, updated_at, updated_by FROM rbac_policies').all();
  return (results ?? []).map((r) => rowToPolicy(r)).filter((p): p is Policy => !!p);
}

async function readAllRoles(db: PolicyDb): Promise<PolicyRole[]> {
  const { results } = await db.prepare('SELECT id, name, builtin FROM rbac_roles ORDER BY builtin DESC, id').all<{ id: string; name: string; builtin: number }>();
  const rows = results ?? [];
  if (!rows.length) return BUILTIN_ROLES.map((r) => ({ ...r, builtin: true }));
  return rows.map((r) => ({ id: r.id, name: r.name, builtin: Number(r.builtin) === 1 }));
}

async function loadCache(db: PolicyDb, nowMs: number): Promise<Cache> {
  const hit = cacheOf(db);
  if (hit && nowMs - hit.at < POLICY_CACHE_MS) return hit;
  const [policies, roles] = await Promise.all([readAllPolicies(db), readAllRoles(db)]);
  const next = { at: nowMs, policies, roles };
  setCache(db, next);
  return next;
}

export async function listPolicies(db: PolicyDb, nowMs: number = Date.now()): Promise<Policy[]> {
  return (await loadCache(db, nowMs)).policies;
}

export async function listPolicyRoles(db: PolicyDb, nowMs: number = Date.now()): Promise<PolicyRole[]> {
  return (await loadCache(db, nowMs)).roles;
}

/**
 * Attach the player's PBAC groups (nes-pbac) to a god-or-higher token principal. Everything else (players, service accounts,
 * the password session) has none. A group read failure means no groups: fail closed.
 */
export async function withGroups(db: PolicyDb, principal: Principal, nowMs: number = Date.now()): Promise<Principal> {
  if (principal.groups !== undefined || !principal.playerId || principal.via !== 'token' || principal.serviceName || principal.role === 'player') return principal;
  try {
    const g = await loadPlayerGroups(db as unknown as Parameters<typeof loadPlayerGroups>[0], principal.playerId, principal.role, nowMs);
    return { ...principal, groups: g.groups, githubLinked: g.githubLinked };
  } catch {
    return { ...principal, groups: [], githubLinked: false };
  }
}

export async function canFor(db: PolicyDb, principal: Principal, action: string, resource: PolicyResource = null, nowMs: number = Date.now()): Promise<boolean> {
  const { policies } = await loadCache(db, nowMs);
  return canWithPolicies(await withGroups(db, principal, nowMs), action, resource, policies, nowMs);
}

/** One policy + group load, then synchronous checks (per-row filtering of a list). */
export async function checkerFor(db: PolicyDb, principal: Principal, nowMs: number = Date.now()): Promise<(action: string, resource?: PolicyResource) => boolean> {
  const { policies } = await loadCache(db, nowMs);
  const who = await withGroups(db, principal, nowMs);
  return (action, resource = null) => canWithPolicies(who, action, resource, policies, nowMs);
}

export async function actionsFor(db: PolicyDb, principal: Principal, nowMs: number = Date.now()): Promise<PolicyAction[]> {
  try {
    const { policies } = await loadCache(db, nowMs);
    return actionsFromPolicies(await withGroups(db, principal, nowMs), policies, nowMs);
  } catch (e) {
    if (!/no such table/i.test(message(e))) throw e;
    await ensurePolicyTables(db, nowMs);
    const { policies } = await loadCache(db, nowMs);
    return actionsFromPolicies(await withGroups(db, principal, nowMs), policies, nowMs);
  }
}

export type PolicyAuditAction = 'create' | 'update' | 'disable' | 'enable' | 'delete' | 'seed';

export async function writePolicyAudit(db: PolicyDb, row: {
  at: number;
  policyId: string;
  action: PolicyAuditAction;
  actorId: string;
  via: string;
  before: Policy | null;
  after: Policy | null;
}): Promise<void> {
  await db.prepare('INSERT INTO rbac_policy_audit (at, policy_id, action, actor_id, via, before_json, after_json) VALUES (?,?,?,?,?,?,?)')
    .bind(row.at, row.policyId, row.action, row.actorId, row.via, row.before ? JSON.stringify(publicPolicy(row.before)) : null, row.after ? JSON.stringify(publicPolicy(row.after)) : null).run();
}

/** Public policy JSON: never includes tokens or secrets (policies do not store them). */
export function publicPolicy(p: Policy): Record<string, unknown> {
  return {
    id: p.id,
    name: p.name,
    effect: p.effect,
    subjects: p.subjects,
    actions: p.actions,
    conditions: p.conditions,
    enabled: p.enabled,
    created_at: p.created_at,
    updated_at: p.updated_at,
    updated_by: p.updated_by,
  };
}

export type PolicyInput = {
  name?: unknown;
  effect?: unknown;
  subjects?: unknown;
  actions?: unknown;
  conditions?: unknown;
  enabled?: unknown;
};

export function validatePolicyInput(input: PolicyInput): { ok: true; name: string; effect: PolicyEffect; subjects: PolicySubject[]; actions: PolicyAction[]; conditions: PolicyCondition | null; enabled: boolean } | { ok: false; error: string } {
  const name = typeof input.name === 'string' ? input.name.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 80) : '';
  if (!name) return { ok: false, error: 'bad-name' };
  if (input.effect !== 'allow' && input.effect !== 'deny') return { ok: false, error: 'bad-effect' };
  const subjects = parseSubjects(input.subjects);
  if (!subjects) return { ok: false, error: 'bad-subjects' };
  const actions = parseActions(input.actions);
  if (!actions) return { ok: false, error: 'bad-actions' };
  const cond = validateCondition(input.conditions);
  if (!cond.ok) return { ok: false, error: cond.error };
  const enabled = input.enabled === false || input.enabled === 0 || input.enabled === '0' ? false : true;
  return { ok: true, name, effect: input.effect, subjects, actions, conditions: cond.condition, enabled };
}

function newPolicyId(): string {
  const bytes = new Uint8Array(9);
  crypto.getRandomValues(bytes);
  return 'pol_' + [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function createPolicy(db: PolicyDb, input: PolicyInput, actorId: string, via: string, nowMs: number = Date.now()): Promise<{ ok: true; policy: Policy } | { ok: false; error: string }> {
  const parsed = validatePolicyInput(input);
  if (!parsed.ok) return parsed;
  const policy: Policy = {
    id: newPolicyId(),
    name: parsed.name,
    effect: parsed.effect,
    subjects: parsed.subjects,
    actions: parsed.actions,
    conditions: parsed.conditions,
    enabled: parsed.enabled,
    created_at: nowMs,
    updated_at: nowMs,
    updated_by: actorId,
  };
  await db.prepare('INSERT INTO rbac_policies (id, name, effect, subjects, actions, conditions, enabled, created_at, updated_at, updated_by) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .bind(policy.id, policy.name, policy.effect, JSON.stringify(policy.subjects), JSON.stringify(policy.actions), JSON.stringify(policy.conditions), policy.enabled ? 1 : 0, policy.created_at, policy.updated_at, policy.updated_by).run();
  await writePolicyAudit(db, { at: nowMs, policyId: policy.id, action: 'create', actorId, via, before: null, after: policy });
  invalidatePolicyCache(db);
  return { ok: true, policy };
}

export async function updatePolicy(db: PolicyDb, id: string, input: PolicyInput, actorId: string, via: string, nowMs: number = Date.now()): Promise<{ ok: true; policy: Policy } | { ok: false; error: string; status?: number }> {
  const current = await getPolicy(db, id);
  if (!current) return { ok: false, error: 'not-found', status: 404 };
  const parsed = validatePolicyInput({
    name: input.name ?? current.name,
    effect: input.effect ?? current.effect,
    subjects: input.subjects ?? current.subjects,
    actions: input.actions ?? current.actions,
    conditions: input.conditions === undefined ? current.conditions : input.conditions,
    enabled: input.enabled === undefined ? current.enabled : input.enabled,
  });
  if (!parsed.ok) return parsed;
  const policy: Policy = {
    ...current,
    name: parsed.name,
    effect: parsed.effect,
    subjects: parsed.subjects,
    actions: parsed.actions,
    conditions: parsed.conditions,
    enabled: parsed.enabled,
    updated_at: nowMs,
    updated_by: actorId,
  };
  await db.prepare('UPDATE rbac_policies SET name=?, effect=?, subjects=?, actions=?, conditions=?, enabled=?, updated_at=?, updated_by=? WHERE id=?')
    .bind(policy.name, policy.effect, JSON.stringify(policy.subjects), JSON.stringify(policy.actions), JSON.stringify(policy.conditions), policy.enabled ? 1 : 0, policy.updated_at, policy.updated_by, id).run();
  const action = current.enabled !== policy.enabled ? (policy.enabled ? 'enable' : 'disable') : 'update';
  await writePolicyAudit(db, { at: nowMs, policyId: id, action, actorId, via, before: current, after: policy });
  invalidatePolicyCache(db);
  return { ok: true, policy };
}

export async function setPolicyEnabled(db: PolicyDb, id: string, enabled: boolean, actorId: string, via: string, nowMs: number = Date.now()): Promise<{ ok: true; policy: Policy } | { ok: false; error: string; status?: number }> {
  const current = await getPolicy(db, id);
  if (!current) return { ok: false, error: 'not-found', status: 404 };
  if (current.enabled === enabled) return { ok: true, policy: current };
  return updatePolicy(db, id, { ...current, enabled }, actorId, via, nowMs);
}

export async function deletePolicy(db: PolicyDb, id: string, actorId: string, via: string, nowMs: number = Date.now()): Promise<{ ok: true } | { ok: false; error: string; status?: number }> {
  const current = await getPolicy(db, id);
  if (!current) return { ok: false, error: 'not-found', status: 404 };
  await db.prepare('DELETE FROM rbac_policies WHERE id=?').bind(id).run();
  await writePolicyAudit(db, { at: nowMs, policyId: id, action: 'delete', actorId, via, before: current, after: null });
  invalidatePolicyCache(db);
  return { ok: true };
}

export async function getPolicy(db: PolicyDb, id: string): Promise<Policy | null> {
  const row = await db.prepare('SELECT id, name, effect, subjects, actions, conditions, enabled, created_at, updated_at, updated_by FROM rbac_policies WHERE id=?').bind(id).first();
  return row ? rowToPolicy(row) : null;
}

const ROLE_ID_RE = /^[a-z][a-z0-9_]{1,31}$/;

export async function createPolicyRole(db: PolicyDb, input: { id?: unknown; name?: unknown }, nowMs: number = Date.now()): Promise<{ ok: true; role: PolicyRole } | { ok: false; error: string; status?: number }> {
  const id = typeof input.id === 'string' ? input.id.trim() : '';
  const name = typeof input.name === 'string' ? input.name.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 40) : '';
  if (!ROLE_ID_RE.test(id)) return { ok: false, error: 'bad-role-id' };
  if (!name) return { ok: false, error: 'bad-name' };
  const exists = await db.prepare('SELECT id FROM rbac_roles WHERE id=?').bind(id).first();
  if (exists) return { ok: false, error: 'role-exists', status: 409 };
  await db.prepare('INSERT INTO rbac_roles (id, name, builtin, created_at) VALUES (?,?,?,?)').bind(id, name, 0, nowMs).run();
  invalidatePolicyCache(db);
  return { ok: true, role: { id, name, builtin: false } };
}

export async function listPolicyAudit(db: PolicyDb, limit = 50, offset = 0): Promise<{ rows: unknown[]; total: number }> {
  const total = Number((await db.prepare('SELECT count(*) AS n FROM rbac_policy_audit').first<{ n: number }>())?.n ?? 0);
  const { results } = await db.prepare('SELECT id, at, policy_id, action, actor_id, via, before_json, after_json FROM rbac_policy_audit ORDER BY at DESC, id DESC LIMIT ? OFFSET ?').bind(limit, offset).all();
  return { rows: results ?? [], total };
}
