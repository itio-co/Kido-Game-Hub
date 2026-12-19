/**
 * D1 for domain groups and the linked GitHub identity (nes-pbac, migration 024). The Worker also creates these tables on first
 * use (ensureGroupTables), so a deploy before the SQL is safe. Pure rules live in groups.ts.
 *
 * Tokens: GitHub OAuth access tokens are used once to read `GET /user` and are never stored. Only the numeric GitHub user id and
 * the login are kept (player_github_links). The OAuth `state` and PKCE verifier live in github_link_pending for 10 minutes
 * (state stored as a SHA-256 hash).
 */
import {
  A_GOD_ONLY_DOMAINS, GROUP_IDS, DOMAIN_REPO, canManageGroup, domainOf, effectiveGroups, groupState, isGroupId, levelOf, parseScope, teamSlug,
  type GroupId, type GrantActor, type PrincipalGroup,
} from './groups.ts';
import { groupActions } from './groups.ts';
import type { Policy } from './policies';

interface Stmt {
  bind(...args: unknown[]): Stmt;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta: { changes?: number } }>;
}
export interface GroupDb { prepare(query: string): Stmt }

export const GROUP_TABLES_SQL = [
  `CREATE TABLE IF NOT EXISTS rbac_groups (
  id               TEXT PRIMARY KEY,
  domain           TEXT NOT NULL,
  level            TEXT NOT NULL,
  repo             TEXT NOT NULL,
  github_team_slug TEXT NOT NULL,
  created_at       INTEGER NOT NULL
)`,
  `CREATE TABLE IF NOT EXISTS player_groups (
  player_id  TEXT NOT NULL,
  group_id   TEXT NOT NULL,
  scope      TEXT NOT NULL DEFAULT '',
  granted_by TEXT NOT NULL,
  granted_at INTEGER NOT NULL,
  PRIMARY KEY (player_id, group_id, scope)
)`,
  'CREATE INDEX IF NOT EXISTS player_groups_group ON player_groups (group_id)',
  `CREATE TABLE IF NOT EXISTS rbac_group_audit (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  at        INTEGER NOT NULL,
  player_id TEXT NOT NULL,
  group_id  TEXT NOT NULL,
  scope     TEXT NOT NULL DEFAULT '',
  action    TEXT NOT NULL,
  actor_id  TEXT NOT NULL,
  via       TEXT NOT NULL,
  reason    TEXT NOT NULL DEFAULT ''
)`,
  'CREATE INDEX IF NOT EXISTS rbac_group_audit_at ON rbac_group_audit (at DESC, id DESC)',
  `CREATE TABLE IF NOT EXISTS player_github_links (
  player_id        TEXT PRIMARY KEY,
  github_user_id   INTEGER NOT NULL UNIQUE,
  login            TEXT NOT NULL,
  linked_at        INTEGER NOT NULL,
  last_verified_at INTEGER
)`,
  `CREATE TABLE IF NOT EXISTS github_link_pending (
  state_hash TEXT PRIMARY KEY,
  player_id  TEXT NOT NULL,
  verifier   TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
)`,
  'CREATE INDEX IF NOT EXISTS github_link_pending_player ON github_link_pending (player_id)',
  `CREATE TABLE IF NOT EXISTS github_sync_log (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  at     INTEGER NOT NULL,
  team   TEXT NOT NULL,
  login  TEXT NOT NULL,
  action TEXT NOT NULL,
  ok     INTEGER NOT NULL,
  note   TEXT NOT NULL DEFAULT ''
)`,
  'CREATE INDEX IF NOT EXISTS github_sync_log_at ON github_sync_log (at DESC, id DESC)',
];

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const ensured = new WeakSet<object>();

/** Create the group tables and the 9 catalog rows (idempotent). Marked healthy only after success. */
export async function ensureGroupTables(db: GroupDb, nowMs: number = Date.now()): Promise<void> {
  if (ensured.has(db as object)) return;
  for (const sql of GROUP_TABLES_SQL) await db.prepare(sql).run();
  for (const id of GROUP_IDS) {
    await db.prepare('INSERT OR IGNORE INTO rbac_groups (id, domain, level, repo, github_team_slug, created_at) VALUES (?,?,?,?,?,?)')
      .bind(id, domainOf(id), levelOf(id), DOMAIN_REPO[domainOf(id)].repo, teamSlug(id), nowMs).run();
  }
  ensured.add(db as object);
}

/**
 * The 9 seed policies (game, event, feature): one allow policy per group, limited to its domain's GDPs (resource.kind).
 * Infra has none: nes-infra holds no GDPs; its groups only drive a_god GitHub team access (team sync).
 */
export function groupSeedPolicies(nowMs: number): Policy[] {
  return GROUP_IDS.filter((g) => !A_GOD_ONLY_DOMAINS.includes(domainOf(g))).map((g) => ({
    id: `pol_seed_group_${g.replace(':', '_')}`,
    name: `Group ${g}`,
    effect: 'allow' as const,
    subjects: [{ type: 'group' as const, id: g }],
    actions: groupActions(g) as Policy['actions'],
    conditions: { all: [{ attr: 'resource.kind' as const, op: 'eq' as const, value: domainOf(g) }] },
    enabled: true,
    created_at: nowMs,
    updated_at: nowMs,
    updated_by: 'seed',
  }));
}

const sha256Hex = async (text: string) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, '0')).join('');

// ---- principal groups (cached 15 s per isolate, like the policies)
export const GROUP_CACHE_MS = 15_000;
type Loaded = { groups: PrincipalGroup[]; githubLinked: boolean; raw: PrincipalGroup[] };
type Raw = { githubLinked: boolean; raw: PrincipalGroup[] };
const caches = new WeakMap<object, Map<string, { at: number; v: Raw }>>();
export function invalidateGroupCache(db: GroupDb, playerId?: string): void {
  const m = caches.get(db as object);
  if (!m) return;
  if (playerId) m.delete(playerId); else m.clear();
}

async function readGroups(db: GroupDb, playerId: string): Promise<Raw> {
  const { results } = await db.prepare('SELECT group_id, scope FROM player_groups WHERE player_id=? ORDER BY group_id, scope').bind(playerId).all<{ group_id: string; scope: string }>();
  const raw = (results ?? []).filter((r) => isGroupId(r.group_id)).map((r) => ({ id: r.group_id as GroupId, scope: r.scope ?? '' }));
  const link = await db.prepare('SELECT 1 AS n FROM player_github_links WHERE player_id=?').bind(playerId).first();
  const githubLinked = !!link;
  return { raw, githubLinked };
}

/**
 * Groups in effect for a player (write/admin only with a linked GitHub account; infra only for an a_god, so pass the resolved role).
 * Missing tables read as none and are healed.
 */
export async function loadPlayerGroups(db: GroupDb, playerId: string, role: string, nowMs: number = Date.now()): Promise<Loaded> {
  let m = caches.get(db as object);
  if (!m) { m = new Map(); caches.set(db as object, m); }
  const hit = m.get(playerId);
  if (hit && nowMs - hit.at < GROUP_CACHE_MS) return { ...hit.v, groups: effectiveGroups(hit.v.raw, hit.v.githubLinked, role) };
  let v: Raw;
  try {
    v = await readGroups(db, playerId);
  } catch (e) {
    if (!/no such table/i.test(message(e))) throw e;
    await ensureGroupTables(db, nowMs);
    v = await readGroups(db, playerId);
  }
  m.set(playerId, { at: nowMs, v });
  return { ...v, groups: effectiveGroups(v.raw, v.githubLinked, role) };
}

// ---- management
export type GroupMember = { playerId: string; nickname: string; role: string; group: GroupId; scope: string; state: 'active' | 'pending-link'; githubLogin: string | null; grantedAt: number };

export async function listGroupMembers(db: GroupDb): Promise<GroupMember[]> {
  await ensureGroupTables(db);
  const { results } = await db.prepare(
    `SELECT g.player_id, g.group_id, g.scope, g.granted_at, p.nickname, p.role, l.login
       FROM player_groups g
       LEFT JOIN players p ON p.playerId = g.player_id
       LEFT JOIN player_github_links l ON l.player_id = g.player_id
      ORDER BY g.group_id, g.granted_at, g.player_id LIMIT 1000`,
  ).all<{ player_id: string; group_id: string; scope: string; granted_at: number; nickname: string | null; role: string | null; login: string | null }>();
  return (results ?? []).filter((r) => isGroupId(r.group_id)).map((r) => {
    const group = r.group_id as GroupId;
    return {
      playerId: r.player_id, nickname: r.nickname ?? '', role: r.role ?? 'player', group, scope: r.scope ?? '',
      state: groupState({ id: group, scope: r.scope ?? '' }, !!r.login), githubLogin: r.login, grantedAt: Number(r.granted_at) || 0,
    };
  });
}

export type GrantError = 'target-not-a-god' | 'forbidden' | 'admin-needs-super' | 'bad-group' | 'bad-scope' | 'scope-write-only' | 'scope-wrong-domain' | 'bad-player' | 'not-registered' | 'target-not-god' | 'self-admin';
export type GrantResult = { ok: true; changed: boolean; state: 'active' | 'pending-link' } | { ok: false; error: GrantError };

/**
 * Grant `group` (optionally scoped) to a player. Rules: canManageGroup for the actor; the target must be a registered god or higher
 * (`targetRole` is the resolved role, so a listed a_god counts); nobody grants themself an admin group (use another super_god).
 */
export async function grantGroup(
  db: GroupDb,
  actor: GrantActor & { playerId?: string | null },
  actorLabel: string,
  input: { playerId: unknown; group: unknown; scope?: unknown; reason?: unknown },
  targetRole: (playerId: string) => Promise<{ registered: boolean; role: string } | null>,
  nowMs: number = Date.now(),
): Promise<GrantResult> {
  await ensureGroupTables(db, nowMs);
  if (!isGroupId(input.group)) return { ok: false, error: 'bad-group' };
  const group = input.group;
  const can = canManageGroup(actor, group);
  if (!can.ok) return { ok: false, error: can.error as GrantError };
  const parsed = parseScope(input.scope, group);
  if (!parsed.ok) return { ok: false, error: parsed.error as GrantError };
  const playerId = typeof input.playerId === 'string' ? input.playerId.trim() : '';
  if (!/^[A-Za-z0-9-]{8,64}$/.test(playerId)) return { ok: false, error: 'bad-player' };
  if (levelOf(group) === 'admin' && actor.playerId && actor.playerId === playerId) return { ok: false, error: 'self-admin' };
  const target = await targetRole(playerId);
  if (!target || !target.registered) return { ok: false, error: 'not-registered' };
  if (target.role === 'player') return { ok: false, error: 'target-not-god' };
  if (A_GOD_ONLY_DOMAINS.includes(domainOf(group)) && target.role !== 'a_god') return { ok: false, error: 'target-not-a-god' };
  const r = await db.prepare('INSERT OR IGNORE INTO player_groups (player_id, group_id, scope, granted_by, granted_at) VALUES (?,?,?,?,?)')
    .bind(playerId, group, parsed.scope, actorLabel, nowMs).run();
  const changed = !!r.meta.changes;
  if (changed) await audit(db, nowMs, playerId, group, parsed.scope, 'grant', actorLabel, actor.via, String(input.reason ?? '').slice(0, 200));
  invalidateGroupCache(db, playerId);
  const linked = await db.prepare('SELECT 1 AS n FROM player_github_links WHERE player_id=?').bind(playerId).first();
  return { ok: true, changed, state: groupState({ id: group, scope: parsed.scope }, !!linked) };
}

export type RevokeResult = { ok: true; changed: boolean } | { ok: false; error: GrantError };
export async function revokeGroup(
  db: GroupDb,
  actor: GrantActor,
  actorLabel: string,
  input: { playerId: unknown; group: unknown; scope?: unknown; reason?: unknown },
  nowMs: number = Date.now(),
): Promise<RevokeResult> {
  await ensureGroupTables(db, nowMs);
  if (!isGroupId(input.group)) return { ok: false, error: 'bad-group' };
  const group = input.group;
  const can = canManageGroup(actor, group);
  if (!can.ok) return { ok: false, error: can.error as GrantError };
  const parsed = parseScope(input.scope, group);
  if (!parsed.ok) return { ok: false, error: parsed.error as GrantError };
  const playerId = typeof input.playerId === 'string' ? input.playerId.trim() : '';
  if (!/^[A-Za-z0-9-]{8,64}$/.test(playerId)) return { ok: false, error: 'bad-player' };
  const r = await db.prepare('DELETE FROM player_groups WHERE player_id=? AND group_id=? AND scope=?').bind(playerId, group, parsed.scope).run();
  const changed = !!r.meta.changes;
  if (changed) await audit(db, nowMs, playerId, group, parsed.scope, 'revoke', actorLabel, actor.via, String(input.reason ?? '').slice(0, 200));
  invalidateGroupCache(db, playerId);
  return { ok: true, changed };
}

async function audit(db: GroupDb, at: number, playerId: string, group: string, scope: string, action: string, actorId: string, via: string, reason: string): Promise<void> {
  await db.prepare('INSERT INTO rbac_group_audit (at, player_id, group_id, scope, action, actor_id, via, reason) VALUES (?,?,?,?,?,?,?,?)')
    .bind(at, playerId, group, scope, action, actorId, via, reason).run();
}

export async function listGroupAudit(db: GroupDb, limit = 100): Promise<Record<string, unknown>[]> {
  await ensureGroupTables(db);
  const { results } = await db.prepare('SELECT at, player_id, group_id, scope, action, actor_id, via, reason FROM rbac_group_audit ORDER BY at DESC, id DESC LIMIT ?').bind(Math.min(Math.max(limit, 1), 500)).all();
  return (results ?? []).map((r) => ({ at: Number(r.at) || 0, playerId: String(r.player_id).slice(0, 8), group: r.group_id, scope: r.scope, action: r.action, actor: String(r.actor_id).split(':')[0], via: r.via, reason: r.reason }));
}

// ---- GitHub identity
export type GithubLink = { playerId: string; githubUserId: number; login: string; linkedAt: number };

export async function getGithubLink(db: GroupDb, playerId: string): Promise<GithubLink | null> {
  try {
    const r = await db.prepare('SELECT player_id, github_user_id, login, linked_at FROM player_github_links WHERE player_id=?').bind(playerId).first<{ player_id: string; github_user_id: number; login: string; linked_at: number }>();
    return r ? { playerId: r.player_id, githubUserId: Number(r.github_user_id), login: r.login, linkedAt: Number(r.linked_at) || 0 } : null;
  } catch (e) {
    if (!/no such table/i.test(message(e))) throw e;
    return null;
  }
}

export type LinkResult = { ok: true; login: string } | { ok: false; error: 'github-taken' | 'bad-github-user' };
/** Store the numeric id + login. One GitHub account belongs to one player; a player has one GitHub account (re-linking replaces it). */
export async function setGithubLink(db: GroupDb, playerId: string, githubUserId: number, login: string, nowMs: number = Date.now()): Promise<LinkResult> {
  await ensureGroupTables(db, nowMs);
  if (!Number.isSafeInteger(githubUserId) || githubUserId < 1 || typeof login !== 'string' || login.length < 1 || login.length > 39) return { ok: false, error: 'bad-github-user' };
  const other = await db.prepare('SELECT player_id FROM player_github_links WHERE github_user_id=?').bind(githubUserId).first<{ player_id: string }>();
  if (other && other.player_id !== playerId) return { ok: false, error: 'github-taken' };
  await db.prepare(`INSERT INTO player_github_links (player_id, github_user_id, login, linked_at, last_verified_at) VALUES (?,?,?,?,?)
    ON CONFLICT(player_id) DO UPDATE SET github_user_id=excluded.github_user_id, login=excluded.login, last_verified_at=excluded.last_verified_at`)
    .bind(playerId, githubUserId, login, nowMs, nowMs).run();
  invalidateGroupCache(db, playerId);
  return { ok: true, login };
}

export async function removeGithubLink(db: GroupDb, playerId: string): Promise<boolean> {
  await ensureGroupTables(db);
  const r = await db.prepare('DELETE FROM player_github_links WHERE player_id=?').bind(playerId).run();
  invalidateGroupCache(db, playerId);
  return !!r.meta.changes;
}

const PENDING_MS = 10 * 60 * 1000;
const randomToken = (bytes: number) => [...crypto.getRandomValues(new Uint8Array(bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');

/** One-time OAuth state + PKCE verifier for `playerId` (10 minutes). Only the hash of `state` is stored. */
export async function createLinkPending(db: GroupDb, playerId: string, nowMs: number = Date.now()): Promise<{ state: string; verifier: string }> {
  await ensureGroupTables(db, nowMs);
  await db.prepare('DELETE FROM github_link_pending WHERE expires_at < ?').bind(nowMs).run(); // round 5: keep the player's other pending states, so two tabs can each finish their own save
  const state = randomToken(24);
  const verifier = randomToken(32);
  await db.prepare('INSERT INTO github_link_pending (state_hash, player_id, verifier, created_at, expires_at) VALUES (?,?,?,?,?)')
    .bind(await sha256Hex(state), playerId, verifier, nowMs, nowMs + PENDING_MS).run();
  return { state, verifier };
}

/** Consume a state: valid once, for the same player, before it expires. Returns the verifier. */
export async function consumeLinkPending(db: GroupDb, playerId: string, state: string, nowMs: number = Date.now()): Promise<string | null> {
  await ensureGroupTables(db, nowMs);
  if (!/^[0-9a-f]{48}$/.test(state)) return null;
  const hash = await sha256Hex(state);
  const row = await db.prepare('SELECT player_id, verifier, expires_at FROM github_link_pending WHERE state_hash=?').bind(hash).first<{ player_id: string; verifier: string; expires_at: number }>();
  if (!row) return null;
  await db.prepare('DELETE FROM github_link_pending WHERE state_hash=?').bind(hash).run();
  if (row.player_id !== playerId || Number(row.expires_at) < nowMs) return null;
  return row.verifier;
}
