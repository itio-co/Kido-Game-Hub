/**
 * Player roles: player < god < super_god. Pure policy plus the D1 helpers shared by the Worker and the
 * God admin API. The Worker never trusts a role sent by a client; it reads `players.role` from D1.
 * `super_god` is also what a God admin password session acts as. Roles are owned by NES (not kido-auth).
 * See docs/online-leaderboard.md.
 */

export const ROLES = ['player', 'god', 'super_god'] as const;
export type Role = (typeof ROLES)[number];

const RANK: Record<Role, number> = { player: 0, god: 1, super_god: 2 };

export function isRole(value: unknown): value is Role {
  return typeof value === 'string' && (ROLES as readonly string[]).includes(value);
}

/** Unknown or missing stored values are the lowest role, never an error and never a higher one. */
export function normalizeRole(value: unknown): Role {
  return isRole(value) ? value : 'player';
}

/** True when `have` is a built-in role at least `need`. Custom roles do not outrank player. */
export function atLeast(have: string, need: Role): boolean {
  if (!isRole(have)) return false;
  return RANK[have] >= RANK[need];
}

/** Who is acting: a God admin password session (no player) or a player's bearer token. System accounts set `serviceName`. */
export type Principal = { role: string; via: 'password' | 'token'; playerId: string | null; serviceName?: string };

export type RoleChangeError = 'bad-role' | 'not-allowed' | 'password-required' | 'self-change' | 'not-registered' | 'confirm-required' | 'last-super-god';

export type RoleChangeInput = {
  actor: Principal;
  target: { playerId: string; role: Role; registered: boolean };
  next: unknown;
  /** Demoting a super god needs this explicit flag. */
  confirmSuperGod?: boolean;
  /** True when at least one D1 row already has role super_god. Defaults to true (bootstrap closed). */
  superGodExists?: boolean;
  /** How many players currently have role super_god. Required to block demoting the last one. */
  superGodCount?: number;
};

/**
 * Whether `actor` may move `target` to `next`.
 * - Only a super god may change roles, except the one-time bootstrap below.
 * - Bootstrap: if no D1 super_god exists yet, a god may promote themself to super_god once.
 *   After any super_god exists, that path closes.
 * - A super god (password session or player token) may grant or revoke god and super_god.
 * - A player token cannot change its own role, except the bootstrap path.
 * - Only a registered player can hold a role: an unclaimed playerId is public on the leaderboard and anyone could claim it.
 * - The last remaining super_god cannot be demoted (`last-super-god`).
 */
export function checkRoleChange(input: RoleChangeInput): { ok: true; next: Role; changed: boolean; bootstrap?: boolean } | { ok: false; error: RoleChangeError } {
  const { actor, target } = input;
  if (!isRole(input.next)) return { ok: false, error: 'bad-role' };
  const next = input.next;
  const superGodExists = input.superGodExists !== false;
  if (
    !superGodExists
    && actor.role === 'god'
    && actor.via === 'token'
    && actor.playerId
    && actor.playerId === target.playerId
    && target.role === 'god'
    && next === 'super_god'
    && target.registered
  ) {
    return { ok: true, next, changed: true, bootstrap: true };
  }
  if (!atLeast(actor.role, 'super_god')) return { ok: false, error: 'not-allowed' };
  if (actor.playerId && actor.playerId === target.playerId) return { ok: false, error: 'self-change' };
  if (next === target.role) return { ok: true, next, changed: false };
  if (next !== 'player' && !target.registered) return { ok: false, error: 'not-registered' };
  if (target.role === 'super_god' && input.confirmSuperGod !== true) return { ok: false, error: 'confirm-required' };
  if (target.role === 'super_god' && next !== 'super_god' && (input.superGodCount ?? 0) <= 1) return { ok: false, error: 'last-super-god' };
  return { ok: true, next, changed: true };
}

/** Prefix of the production player appointed as the first super god at release (0.7.6). */
export const SEED_SUPER_GOD_PREFIX = '1eebd11c';
export const SEED_META_KEY = 'seed_super_god_1eebd11c';

export type SeedPlan =
  | { action: 'skip-missing' }
  | { action: 'skip-ambiguous'; count: number }
  | { action: 'already'; playerId: string }
  | { action: 'appoint'; playerId: string; from: Role };

/** Decide how to apply the release seed. Never writes; the Worker applies a successful plan once. A missing match is skipped, not retried. */
export function planSeedSuperGod(rows: { playerId: string; role: unknown }[]): SeedPlan {
  if (rows.length === 0) return { action: 'skip-missing' };
  if (rows.length !== 1) return { action: 'skip-ambiguous', count: rows.length };
  const row = rows[0]!;
  if (typeof row.playerId !== 'string' || !row.playerId.startsWith(SEED_SUPER_GOD_PREFIX) || row.playerId.length < 8 || row.playerId.length > 64) {
    return { action: 'skip-ambiguous', count: rows.length };
  }
  const from = normalizeRole(row.role);
  if (from === 'super_god') return { action: 'already', playerId: row.playerId };
  return { action: 'appoint', playerId: row.playerId, from };
}


/** Structural D1 shape so this file typechecks with the app tsconfig (no Workers types). */
interface RoleStatement {
  bind(...args: unknown[]): RoleStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<{ meta: { changes?: number } }>;
}
export interface RoleDb {
  prepare(query: string): RoleStatement;
}

/** Same SQL as worker/schema.sql and worker/migrations/004_roles.sql. SQLite has no ADD COLUMN IF NOT EXISTS. */
export const ROLE_COLUMNS_SQL = [
  "ALTER TABLE players ADD COLUMN role TEXT NOT NULL DEFAULT 'player'",
  'ALTER TABLE players ADD COLUMN role_updated_at INTEGER',
  'ALTER TABLE players ADD COLUMN role_updated_by TEXT',
];

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Adds the role columns when a database predates them. Safe to run any number of times. */
export async function ensureRoleColumns(db: RoleDb): Promise<void> {
  for (const sql of ROLE_COLUMNS_SQL) {
    try { await db.prepare(sql).run(); } catch (e) { if (!/duplicate column/i.test(message(e))) throw e; }
  }
}

/**
 * Run `work`; if the database has no role columns yet, add them once and retry.
 * The happy path costs nothing, and a Worker deployed before the migration heals itself.
 */
export async function withRoleColumns<T>(db: RoleDb, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (e) {
    if (!/no such column/i.test(message(e)) || !/role/i.test(message(e))) throw e;
    await ensureRoleColumns(db);
    return work();
  }
}

/** The player behind a bearer token hash, with a normalized role. Null when the token matches nobody. */
export async function playerRoleByTokenHash(db: RoleDb, tokenHash: string): Promise<{ playerId: string; role: Role } | null> {
  const row = await withRoleColumns(db, () => db.prepare('SELECT playerId, role FROM players WHERE token_hash=?').bind(tokenHash).first<{ playerId: string; role: unknown }>());
  if (row) return { playerId: row.playerId, role: normalizeRole(row.role) };
  // Extra device tokens (LINE sign-in on another device, or a merged player's token now pointing at its primary).
  // A database without the player_tokens table simply has none.
  try {
    const extra = await db.prepare('SELECT p.playerId, p.role FROM player_tokens t JOIN players p ON p.playerId=t.playerId WHERE t.token_hash=?')
      .bind(tokenHash).first<{ playerId: string; role: unknown }>();
    return extra ? { playerId: extra.playerId, role: normalizeRole(extra.role) } : null;
  } catch {
    return null;
  }
}

/** True when at least one player row is already super_god. */
export async function superGodExists(db: RoleDb): Promise<boolean> {
  const row = await withRoleColumns(db, () => db.prepare("SELECT 1 AS n FROM players WHERE role='super_god' LIMIT 1").first<{ n: number }>());
  return !!row;
}

