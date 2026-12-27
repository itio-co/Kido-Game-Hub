import { normalizeAppBase } from '../../lib/deployment';
import { atLeast, parseAGodIds, playerRoleByTokenHash, planSeedSuperGod, superGodExists, withRoleColumns, SEED_META_KEY, SEED_SUPER_GOD_PREFIX, type Principal, type Role } from '../../lib/roles';
import { actionsFor, canFor, checkerFor, ensurePolicyTables, withGroups } from '../../lib/policyStore';
import { godTitles } from '../../lib/groups';
import { actionsFor as actionsFromPolicies, isSuperGodPrincipal } from '../../lib/policies';
import { createSnapshot, listSnapshots, readSnapshot, revokeSnapshot, snapshotPath, type SnapshotStore } from './snapshot';
import { WISH_MAX_BODY_BYTES, createWish, listWishes, markWishesRead, parseWish, readWish, readWishShot, reviseWish, setWishStatus, withdrawWish, ensureWishTable, WISH_ACCEPTED_FLAG, WISH_READ_STATUSES, wishActor, type WishAction } from './wish';
import { WISH_CHAT_MAX_BODY_BYTES, listWishMessages, postWishMessage, toggleWishReaction } from './wishChat';
import { userAdminApi } from '../user-admin/server';
import { liveRunFilter, runIsEvidence, voidRun, type GamDb } from '../gamification/server';
import { achievementAdminApi } from '../gamification/adminApi';
import { SERVICE_SCOPES, isServiceToken, serviceByToken, servicePrincipal } from '../user-admin/server';
import { shareGodApi } from '../share/server';
import { inviteGodApi } from '../invite/server';
import { gdpApi } from '../gdp/server';
import { rulesGodApi, type RulesDb } from '../rules/server.ts';
import { starRulesApi, STAR_FLAG } from '../star-rules/server.ts';
import { settingsGodApi } from '../settings/server.ts';
import { profileGodApi } from '../profile/server.ts';
import { quizDecksGodApi } from '../quiz-dash/server.ts';
import { wheelGodApi } from '../star-spin/server.ts';
import { corporateGodApi, type CorpEnv } from '../corporate-connect/server.ts';
import { readWorkerSecret } from '../../lib/workerSecret';
import { eventModules, mergeEvents, stepsFor, type FlowCase } from './eventsCatalog.ts';
import editorData from '../../../worker/editor-data.generated.ts';
/**
 * "Game of Dev" admin API under /never/api/god/*.
 * Auth: Worker secret GOD_ADMIN_PASSWORD (SHA-256 hex of the password, or the plain password) -> HMAC-signed session cookie (12h).
 * Token hashes are never selected or returned.
 * Roles (player < god < super_god, see src/lib/roles.ts): owned by NES in D1, not by kido-auth. Feature gates use
 * `can(principal, action)` (policies in D1). Super god and the password session always allow.
 * Principal order: a valid player bearer token wins over a live admin password cookie when both are present, so a leftover
 * cookie cannot elevate a signed-in player. If the bearer is missing or invalid, the cookie still works as break-glass
 * (the client omits the bearer after an explicit password login). GET /me is open to any authenticated principal and
 * returns role + actions (never a token). Opening /never/god still requires `admin:access`.
 * System-account tokens (`nessa_…`) are RBAC principals (role + policies). serviceApi still only exposes wish and GDP routes.
 * User Management routes (players, LINE, role audit, system accounts, policies) are delegated to the user-admin module.
 */
/** Structural D1/KV shapes so this module typechecks with the app tsconfig (no Workers types). */
interface GodStatement {
  bind(...args: unknown[]): GodStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta: { changes?: number } }>;
}
interface GodDb {
  prepare(query: string): GodStatement;
  batch(statements: GodStatement[]): Promise<{ meta: { changes?: number } }[]>;
}
interface GodKv {
  get(key: string, type: 'json'): Promise<unknown>;
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
}
export interface GodEnv {
  DB: GodDb;
  ASSETS_KV: GodKv;
  /** Workers Static Assets; modules.json lives at "<base>/modules.json" there (public requests are blocked by the Worker). */
  ASSETS?: { fetch(req: Request): Promise<Response> };
  GOD_ADMIN_PASSWORD?: string;
  /** Secrets Store binding; different name from the secret_text. */
  GOD_ADMIN_PASSWORD_STORE?: { get(): Promise<string | null | undefined> };
  APP_BASE?: string;
  /** Comma-separated full player ids that act as a_god (plain-text var, never stored in D1). */
  NES_A_GOD_IDS?: string;
  /** nes-pbac: all names only, set as Worker vars/secrets (see docs). Unset = the GitHub features are a safe no-op. */
  GDP_GITHUB_TOKEN?: string;
  GITHUB_OAUTH_CLIENT_ID?: string;
  GITHUB_OAUTH_CLIENT_SECRET?: string;
  GITHUB_APP_ID?: string;
  GITHUB_APP_PRIVATE_KEY?: string;
  GITHUB_ORG?: string;
  GITHUB_TEAM_SYNC?: string;
  GITHUB_SYNC_ENFORCE?: string;
}

const cookieName = (env: GodEnv) => env.APP_BASE && env.APP_BASE !== '/never' ? `nes_god_${normalizeAppBase(env.APP_BASE).slice(1).replaceAll('/', '_')}` : 'nes_god';
const SESSION_MS = 12 * 3600 * 1000;
const MAX_FAILS = 5;
const LOCK_MS = 15 * 60 * 1000;
const GAMES = ['cross', 'jig', 'slide', 'stirfry'];
const GAME_DIFFS: Record<string, string[]> = { cross: ['easy', 'medium', 'hard'], jig: ['easy', 'medium', 'hard'], slide: ['easy', 'medium', 'hard'], stirfry: ['easy', 'normal', 'hard'] };
const DIFFS = ['easy', 'medium', 'hard'];
const DAY = 86400000;

const enc = new TextEncoder();
const json = (data: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow', ...extra },
  });
const fail = (status: number, error: string) => json({ ok: false, error }, status);

async function digest(s: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)));
}
const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
/** Rate-limit key: IPv6 rotates within a /64, so lock the /64 prefix. */
function clientKey(req: Request): string {
  const ip = req.headers.get('cf-connecting-ip') ?? 'unknown';
  return ip.includes(':') ? ip.split(':').slice(0, 4).join(':') + '::/64' : ip;
}
function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}
async function hmac(secret: string, msg: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(`nes-god-session:${secret}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(msg)));
  return btoa(String.fromCharCode(...sig)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function readCookie(req: Request, name: string): string | null {
  for (const part of (req.headers.get('cookie') ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return null;
}
async function sessionOk(req: Request, secret: string, env: GodEnv): Promise<boolean> {
  const raw = readCookie(req, cookieName(env));
  if (!raw) return false;
  const [exp, sig] = raw.split('.');
  if (!exp || !sig || !(Number(exp) > Date.now())) return false;
  const want = await hmac(secret, exp);
  return sameBytes(enc.encode(sig), enc.encode(want));
}
const cookie = (value: string, maxAge: number, env: GodEnv) =>
  `${cookieName(env)}=${value}; Path=${normalizeAppBase(env.APP_BASE)}; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;

/** Player behind a Bearer token. The admin password secret is not needed: the token hash is the identity. */
async function principalFromBearer(req: Request, env: GodEnv): Promise<Principal | null> {
  const m = /^Bearer\s+(\S+)$/i.exec(req.headers.get('authorization') ?? '');
  // System-account tokens are never players; they are handled by serviceApi before this gate.
  if (m && !isServiceToken(m[1])) {
    const found = await playerRoleByTokenHash(env.DB, hex(await digest(m[1])), parseAGodIds(env.NES_A_GOD_IDS));
    if (found) return { role: found.role, via: 'token', playerId: found.playerId };
  }
  return null;
}

const PASSWORD_PRINCIPAL: Principal = { role: 'super_god', via: 'password', playerId: null };

/** Who is calling: a player's bearer token (role from D1) first, else the God admin password session (super_god, no player). Null = nobody. */
async function principalOf(req: Request, env: GodEnv): Promise<Principal | null> {
  const fromToken = await principalFromBearer(req, env);
  if (fromToken) return fromToken;
  const secret = await readWorkerSecret(env, 'GOD_ADMIN_PASSWORD');
  if (secret && (await sessionOk(req, secret, env))) return PASSWORD_PRINCIPAL;
  return null;
}

async function meResponse(env: GodEnv, who: Principal): Promise<Response> {
  const bootstrapEligible = who.role === 'god' && who.via === 'token' && !(await superGodExists(env.DB));
  // Super god and the password session are all-allow by definition (evaluate), so no policy rows are needed: no D1 read, nothing to fail.
  const actions = isSuperGodPrincipal(who) ? actionsFromPolicies(who, []) : await actionsFor(env.DB, who);
  // nes-pbac: groups in effect (write/admin only with a linked GitHub account) and the titles they give: "<Domain> GOD" / "GOD of <scope>".
  const withG = who.role === 'player' ? who : await withGroups(env.DB, who);
  const groups = (withG.groups ?? []).map((g) => ({ id: g.id, scope: g.scope }));
  return json({ ok: true, role: who.role, via: who.via, playerId: who.playerId, bootstrapEligible, actions, groups, titles: godTitles(withG.groups ?? []), githubLinked: withG.githubLinked ?? false });
}

/**
 * Gate an endpoint on a minimum role. Returns the caller, or a ready 401 (no valid session or token) / 403 (valid, role too low) Response.
 *   const who = await requireRole(req, env, 'god');
 *   if (who instanceof Response) return who;
 * The role always comes from the server (password session cookie or D1), never from anything the client sends.
 */
export async function requireRole(req: Request, env: GodEnv, min: Role = 'god'): Promise<Principal | Response> {
  const who = await principalOf(req, env);
  if (!who) return fail(401, 'unauthorized');
  return atLeast(who.role, min) ? who : fail(403, 'forbidden');
}

export async function requirePolicy(req: Request, env: GodEnv, action: string, resource?: { owner?: string | null; room?: string | null } | null): Promise<Principal | Response> {
  const who = await principalOf(req, env);
  if (!who) return fail(401, 'unauthorized');
  await ensurePolicyTables(env.DB);
  return (await canFor(env.DB, who, action, resource ?? null)) ? who : fail(403, 'forbidden');
}

/**
 * Per D1 binding: set only after the setup finished. Never store the in-flight Promise: a Workers isolate serves many
 * requests, and awaiting a promise created by another request can throw "Cannot perform I/O on behalf of a different request".
 * Two requests racing on a cold isolate each run the idempotent CREATE IF NOT EXISTS; that is cheap and safe.
 */
const tablesReady = new WeakSet<object>();
const seedReady = new WeakSet<object>();

const GOD_TABLES = ['god_login', 'god_meta', 'god_role_audit'];

async function godTablesPresent(env: GodEnv): Promise<boolean> {
  try {
    const { results } = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('god_login','god_meta','god_role_audit')").all<{ name: string }>();
    return GOD_TABLES.every((t) => results.some((r) => r.name === t));
  } catch {
    return false;
  }
}

async function ensureTables(env: GodEnv): Promise<void> {
  const key = env.DB as object;
  if (tablesReady.has(key)) return;
  // One read tells a healthy database apart; the four CREATEs only run when something is missing.
  if (!(await godTablesPresent(env))) {
    await env.DB.prepare('CREATE TABLE IF NOT EXISTS god_login (ip TEXT PRIMARY KEY, fails INTEGER NOT NULL DEFAULT 0, locked_until INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL)').run();
    await env.DB.prepare('CREATE TABLE IF NOT EXISTS god_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at INTEGER NOT NULL)').run();
    await env.DB.prepare('CREATE TABLE IF NOT EXISTS god_role_audit (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, player_id TEXT NOT NULL, from_role TEXT NOT NULL, to_role TEXT NOT NULL, actor_id TEXT NOT NULL, via TEXT NOT NULL, reason TEXT NOT NULL)').run();
    await env.DB.prepare('CREATE INDEX IF NOT EXISTS god_role_audit_at ON god_role_audit (at DESC, id DESC)').run();
  }
  tablesReady.add(key);
}

async function writeRoleAudit(env: GodEnv, row: { at: number; playerId: string; from: Role; to: Role; actorId: string; via: string; reason: string }): Promise<void> {
  await env.DB.prepare('INSERT INTO god_role_audit (at, player_id, from_role, to_role, actor_id, via, reason) VALUES (?,?,?,?,?,?,?)')
    .bind(row.at, row.playerId, row.from, row.to, row.actorId, row.via, row.reason).run();
}

/**
 * Appoint the production player whose id starts with 1eebd11c as super_god, once.
 * Safe to call on every god API request: no-ops when already applied, skipped, or the player is not there yet.
 * If the prefix matches nobody or more than one player, the seed is skipped and is not retried.
 */
async function ensureSeedSuperGodOnce(env: GodEnv): Promise<void> {
  const meta = await env.DB.prepare('SELECT value FROM god_meta WHERE key=?').bind(SEED_META_KEY).first<{ value: string }>();
  const value = meta?.value ?? '';
  if (value === 'skip-ambiguous' || value === 'skip-missing' || value.startsWith('already:') || value.startsWith('appointed:')) return;
  const { results } = await withRoleColumns(env.DB, () => env.DB.prepare('SELECT playerId, role FROM players WHERE playerId LIKE ?').bind(`${SEED_SUPER_GOD_PREFIX}%`).all<{ playerId: string; role: unknown }>());
  const plan = planSeedSuperGod(results ?? []);
  const now = Date.now();
  const setMeta = (next: string) => env.DB.prepare('INSERT INTO god_meta (key, value, updated_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at').bind(SEED_META_KEY, next, now).run();
  if (plan.action === 'skip-missing') { await setMeta('skip-missing'); return; }
  if (plan.action === 'skip-ambiguous') { await setMeta('skip-ambiguous'); return; }
  if (plan.action === 'already') { await setMeta(`already:${plan.playerId}`); return; }
  const res = await env.DB.prepare('UPDATE players SET role=?, role_updated_at=?, role_updated_by=? WHERE playerId=? AND role=?')
    .bind('super_god', now, 'seed', plan.playerId, plan.from).run();
  if (!res.meta.changes) return;
  await writeRoleAudit(env, { at: now, playerId: plan.playerId, from: plan.from, to: 'super_god', actorId: 'seed', via: 'seed', reason: 'seed' });
  await setMeta(`appointed:${plan.playerId}`);
}

async function ensureSeedSuperGod(env: GodEnv): Promise<void> {
  const key = env.DB as object;
  if (seedReady.has(key)) return;
  await ensureSeedSuperGodOnce(env);
  seedReady.add(key);
}

async function login(req: Request, env: GodEnv): Promise<Response> {
  const secret = await readWorkerSecret(env, 'GOD_ADMIN_PASSWORD');
  if (!secret) return fail(503, 'not-configured');
  await ensureTables(env);
  const ip = clientKey(req);
  const now = Date.now();
  // Independent reads, so one D1 round trip of waiting instead of two.
  const [, row] = await Promise.all([
    ensureSeedSuperGod(env),
    env.DB.prepare('SELECT fails, locked_until FROM god_login WHERE ip=?').bind(ip).first<{ fails: number; locked_until: number }>(),
  ]);
  if (row && row.locked_until > now) return json({ ok: false, error: 'locked', retryAfterSec: Math.ceil((row.locked_until - now) / 1000) }, 429);
  let password = '';
  try { password = String(((await req.json()) as { password?: unknown }).password ?? ''); } catch { /* empty */ }
  // The secret may hold the SHA-256 hex of the password (preferred) or the plain password.
  const given = await digest(password);
  const good = /^[0-9a-f]{64}$/i.test(secret)
    ? sameBytes(enc.encode(hex(given)), enc.encode(secret.toLowerCase()))
    : sameBytes(given, await digest(secret));
  if (!good) {
    const fails = (row && row.locked_until <= now && row.fails >= MAX_FAILS ? 0 : row?.fails ?? 0) + 1;
    const lockedUntil = fails >= MAX_FAILS ? now + LOCK_MS : 0;
    await env.DB.prepare('INSERT INTO god_login (ip,fails,locked_until,updated_at) VALUES (?,?,?,?) ON CONFLICT(ip) DO UPDATE SET fails=excluded.fails, locked_until=excluded.locked_until, updated_at=excluded.updated_at')
      .bind(ip, fails, lockedUntil, now).run();
    return json({ ok: false, error: lockedUntil ? 'locked' : 'bad-password', attemptsLeft: Math.max(0, MAX_FAILS - fails) }, lockedUntil ? 429 : 401);
  }
  if (row) await env.DB.prepare('DELETE FROM god_login WHERE ip=?').bind(ip).run();
  const exp = String(now + SESSION_MS);
  // role + actions ride along so the client can show the GOD float at once, without waiting for a second round trip.
  return json({ ok: true, expiresAt: Number(exp), role: PASSWORD_PRINCIPAL.role, via: PASSWORD_PRINCIPAL.via, actions: actionsFromPolicies(PASSWORD_PRINCIPAL, []) }, 200, { 'set-cookie': cookie(`${exp}.${await hmac(secret, exp)}`, SESSION_MS / 1000, env) });
}

const safeJson = (s: unknown) => { try { return JSON.parse(String(s ?? 'null')); } catch { return null; } };

/** Funnel steps derived from progress_json written by the game client (src/lib/cloudSync.ts eventDoc). */
const STEPS: { id: string; test: (p: Record<string, unknown>, status: string) => boolean }[] = [
  { id: 'started', test: () => true },
  { id: 'evidence1', test: (p) => Array.isArray(p.evidence) && p.evidence.length >= 1 },
  { id: 'evidenceAll', test: (p) => Array.isArray(p.evidence) && p.evidence.length >= 4 },
  { id: 'poster', test: (p) => p.posterShown === true },
  { id: 'deduced', test: (p) => p.deduced === true },
  { id: 'solved', test: (p) => p.solved === true },
  { id: 'reward', test: (p) => p.reward === true },
  { id: 'completed', test: (_p, s) => s === 'completed' },
];

async function dashboard(env: GodEnv, acceptedActions = false): Promise<Response> {
  const now = Date.now();
  const one = async (sql: string, ...args: unknown[]) => (await env.DB.prepare(sql).bind(...args).first<{ n: number }>())?.n ?? 0;
  const [players, runs, active24, active7, new7] = await Promise.all([
    one('SELECT count(*) n FROM players'),
    one('SELECT count(*) n FROM runs'),
    one('SELECT count(*) n FROM players WHERE last_seen>=?', now - DAY),
    one('SELECT count(*) n FROM players WHERE last_seen>=?', now - 7 * DAY),
    one('SELECT count(*) n FROM players WHERE created_at>=?', now - 7 * DAY),
  ]);
  const byGame = (await env.DB.prepare('SELECT game, difficulty, count(*) n, max(score) best FROM runs GROUP BY game, difficulty ORDER BY game, difficulty').all()).results;
  const recentRuns = await withTags(
    (tags) => env.DB.prepare(
      `SELECT r.sessionId, r.playerId, COALESCE(NULLIF(p.nickname,''), r.nickname) nickname, r.game, r.difficulty, r.score, r.timeMs, r.verified, r.ts${tags}
       FROM runs r LEFT JOIN players p ON p.playerId=r.playerId ORDER BY r.ts DESC LIMIT 10`).all(),
    'r.',
  );
  const recentWins = await optionalRows(() => env.DB.prepare(
    `SELECT w.id, w.playerId, COALESCE(NULLIF(p.nickname,''), '') nickname, w.game, w.difficulty, w.score, w.created_at ts,
       w.device_type, w.platform, w.display_mode, w.user_agent, w.autocomplete_used, w.assisted_inputs
     FROM win_reports w LEFT JOIN players p ON p.playerId=w.playerId ORDER BY w.created_at DESC, w.id DESC LIMIT 10`).all());
  const recentPlayers = (await env.DB.prepare('SELECT playerId, nickname, created_at, last_seen FROM players ORDER BY created_at DESC LIMIT 10').all()).results;
  // 0.8.2: unread Wish count for the admin nav badge. null before the wish table exists.
  // nes-wish-accepted-actions: with the flag, a wish that was accepted counts as read.
  if (acceptedActions) { try { await ensureWishTable(env.DB); } catch { /* no wish table yet: optionalCount returns null */ } }
  const unreadWishes = await optionalCount(`SELECT count(*) n FROM god_wishes WHERE read_at IS NULL${acceptedActions ? ` AND COALESCE(status,'new') NOT IN (${WISH_READ_STATUSES.map((x) => `'${x}'`).join(',')})` : ''}`);
  return json({ ok: true, now, counts: { players, runs, active24, active7, new7 }, unreadWishes, byGame, recentRuns, recentWins, recentPlayers });

  async function optionalCount(sql: string): Promise<number | null> {
    try {
      return Number((await env.DB.prepare(sql).first<{ n: number }>())?.n ?? 0);
    } catch (e) {
      if (!/no such table/i.test(String((e as Error)?.message ?? e))) throw e;
      return null;
    }
  }
}

/** 0.7.0 score tags (migration 007). Older databases have no tag columns: read the rows without them. */
const TAG_COLS = ['device_type', 'platform', 'display_mode', 'user_agent', 'autocomplete_used', 'assisted_inputs'];
async function withTags(q: (tags: string) => Promise<{ results: unknown[] }>, alias = ''): Promise<unknown[]> {
  try {
    return (await q(TAG_COLS.map((c) => `, ${alias}${c}`).join(''))).results;
  } catch (e) {
    if (!/no such column/i.test(String((e as Error)?.message ?? e))) throw e;
    return (await q('')).results;
  }
}
/** Rows from a table that may not exist yet (before migration 007). */
async function optionalRows(q: () => Promise<{ results: unknown[] }>): Promise<unknown[]> {
  try {
    return (await q()).results;
  } catch (e) {
    if (!/no such table/i.test(String((e as Error)?.message ?? e))) throw e;
    return [];
  }
}

async function games(env: GodEnv): Promise<Response> {
  const stats = (await env.DB.prepare(
    `SELECT game, difficulty, count(*) runs, count(DISTINCT playerId) players, max(score) best, min(timeMs) fastest, avg(score) avg, sum(verified) verified
     FROM runs GROUP BY game, difficulty`).all()).results;
  const byRuleset = (await env.DB.prepare(
    `SELECT game, ruleset, count(*) runs, count(DISTINCT playerId) players, max(score) best
     FROM runs GROUP BY game, ruleset ORDER BY game, ruleset`).all()).results;
  return json({ ok: true, games: GAMES, difficulties: DIFFS, gameDiffs: GAME_DIFFS, stats, byRuleset });
}

async function board(env: GodEnv, game: string, diff: string, ruleset: string): Promise<Response> {
  if (!GAME_DIFFS[game]?.includes(diff)) return fail(400, 'bad-game');
  const filter = (ruleset ? ' AND r.ruleset=?' : '') + (await liveRunFilter(env.DB as unknown as GamDb));
  const stmt = env.DB.prepare(
    `SELECT r.sessionId, r.playerId, COALESCE(NULLIF(p.nickname,''), r.nickname) nickname, r.score, r.timeMs, r.seed, r.verified, r.integrity_ok, r.version, r.ruleset, r.ts
     FROM runs r LEFT JOIN players p ON p.playerId=r.playerId WHERE r.game=? AND r.difficulty=?${filter} ORDER BY r.score DESC, r.timeMs ASC LIMIT 200`,
  );
  const { results } = ruleset ? await stmt.bind(game, diff, ruleset).all() : await stmt.bind(game, diff).all();
  return json({ ok: true, game, difficulty: diff, ruleset: ruleset || null, rows: results });
}

/** nes-god-event-detail: the module registry (modules.json), the same source as GET /modules. Read-only. */
async function readRegistry(req: Request, env: GodEnv): Promise<{ modules?: Record<string, unknown>[] } | null> {
  let reg: unknown = null;
  if (env.ASSETS) {
    const res = await env.ASSETS.fetch(new Request(new URL(`${normalizeAppBase(env.APP_BASE)}/modules.json`, req.url)));
    if (res.ok) reg = await res.json().catch(() => null);
  }
  reg ??= await env.ASSETS_KV.get('/modules.json', 'json');
  return (reg as { modules?: Record<string, unknown>[] } | null) ?? null;
}

/** Cases the flow editor has design data for (compiled into the Worker, God-only). */
function flowCases(): FlowCase[] {
  const events = (editorData as { events?: Record<string, { caseDoc?: { case?: Record<string, unknown> } }> }).events ?? {};
  return Object.entries(events).flatMap(([key, d]) => {
    const c = d?.caseDoc?.case;
    const id = typeof c?.id === 'string' ? c.id : key;
    return [{ id, event: typeof c?.event === 'string' ? c.event : undefined }];
  });
}

// nes-god-event-detail: every event module is listed (Case 01 and Case 02), joined with the D1 play stats.
// Before, the list was only the eventIds present in player_events, so an event nobody synced (Case 02, God-only) was missing.
async function events(req: Request, env: GodEnv): Promise<Response> {
  const rows = (await env.DB.prepare('SELECT eventId, status, progress_json FROM player_events').all<{ eventId: string; status: string; progress_json: string }>()).results;
  // nes-god-event-detail: each event counts its own funnel steps (Case 02 has its own chapters).
  const out: Record<string, { eventId: string; started: number; completed: number; funnel: Record<string, number>; steps: string[] }> = {};
  for (const r of rows) {
    const steps = stepsFor(r.eventId, STEPS);
    const e = (out[r.eventId] ??= { eventId: r.eventId, started: 0, completed: 0, funnel: Object.fromEntries(steps.map((s) => [s.id, 0])), steps: steps.map((s) => s.id) });
    const p = (safeJson(r.progress_json) ?? {}) as Record<string, unknown>;
    e.started += 1;
    if (r.status === 'completed') e.completed += 1;
    for (const s of steps) if (s.test(p, r.status)) e.funnel[s.id] += 1;
  }
  const modules = eventModules(await readRegistry(req, env), flowCases());
  const ids = new Set([...modules.map((m) => m.eventId), ...Object.keys(out)]);
  for (const id of ids) {
    if (out[id]) continue;
    const steps = stepsFor(id, STEPS);
    out[id] = { eventId: id, started: 0, completed: 0, funnel: Object.fromEntries(steps.map((s) => [s.id, 0])), steps: steps.map((s) => s.id) };
  }
  return json({ ok: true, steps: STEPS.map((s) => s.id), events: mergeEvents(modules, Object.values(out), {}) });
}

function snapStore(kv: GodKv): SnapshotStore {
  return {
    get: (key, type) => (type === 'json' ? kv.get(key, 'json') : kv.get(key)),
    put: (key, value, options) => kv.put(key, value, options),
    delete: (key) => kv.delete(key),
  };
}


/** Store a Wish. The caller already passed `requirePolicy(..., 'wishes:create')`. */
async function postWish(req: Request, env: GodEnv, secret: string, who: Principal, acceptedActions: boolean): Promise<Response> {
  const origin = new URL(req.url).origin;
  const appBase = normalizeAppBase(env.APP_BASE);
  const base = `${origin}${appBase}/api/god`;
  const length = Number(req.headers.get('content-length') ?? 0);
  if (length > WISH_MAX_BODY_BYTES) return fail(413, 'too-large');
  let text = '';
  try { text = await req.text(); } catch { return fail(400, 'bad-json'); }
  if (new TextEncoder().encode(text).length > WISH_MAX_BODY_BYTES) return fail(413, 'too-large');
  let input: unknown = null;
  try { input = JSON.parse(text); } catch { return fail(400, 'bad-json'); }
  const parsed = parseWish(input, req.headers.get('user-agent') ?? '', Date.now());
  if (!('id' in parsed)) return json(parsed.body, parsed.status);
  const result = await createWish({
    db: env.DB,
    base,
    who,
    acceptedActions,
    inspect: async (document) => {
      const made = await createSnapshot(snapStore(env.ASSETS_KV), secret, document, '7d');
      if ('error' in made) return null;
      return { url: new URL(snapshotPath(appBase, made.id, made.token), req.url).href, expiresAt: made.expiresAt };
    },
  }, parsed);
  return json(result.body, result.status);
}

/** Read wishes (god and above) or mark them read (super_god only; the caller must already have passed that gate). */
async function readWishes(req: Request, env: GodEnv, path: string, acceptedActions = false): Promise<Response> {
  const origin = new URL(req.url).origin;
  const appBase = normalizeAppBase(env.APP_BASE);
  const base = `${origin}${appBase}/api/god`;
  const send = (r: { status: number; body: Record<string, unknown> }) => json(r.body, r.status);
  if (path === '/wishes' && req.method === 'GET') return send(await listWishes(env.DB, new URL(req.url).searchParams, base, false, acceptedActions));
  if (path === '/wishes/mark-read' && req.method === 'POST') {
    let input: unknown = null;
    try { input = await req.json(); } catch { return fail(400, 'bad-json'); }
    return send(await markWishesRead(env.DB, input, Date.now()));
  }
  const shot = /^\/wishes\/([^/]+)\/(?:screenshot|images\/(\d{1,2}))$/.exec(path);
  if (shot && req.method === 'GET') {
    const found = await readWishShot(env.DB, decodeURIComponent(shot[1]), false, shot[2] ? Number(shot[2]) : 0);
    if (!found) return fail(404, 'not-found');
    return new Response(found.bytes.buffer as ArrayBuffer, { headers: { 'content-type': found.mime, 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex, nofollow' } });
  }
  const one = /^\/wishes\/([^/]+)$/.exec(path);
  if (one && req.method === 'GET') return send(await readWish(env.DB, decodeURIComponent(one[1]), base));
  return fail(404, 'no-such-endpoint');
}

const base = (req: Request, env: GodEnv) => `${new URL(req.url).origin}${normalizeAppBase(env.APP_BASE)}/api/god`;

/**
 * Bearer `nessa_…` (NES system account). Only the wish and GDP routes exist here; anything else is 403.
 * Authorization goes through `can()` on the account as an RBAC principal. Unknown or revoked token is 401.
 * Wish status changes and GDP writes are audited as `service:<name>`. Wish GETs stay accepted-only even if the
 * account also has the broader `wishes:read` action.
 */
async function serviceApi(req: Request, env: GodEnv, path: string, token: string): Promise<Response> {
  const acct = await serviceByToken(env.DB, token);
  if (!acct) return fail(401, 'unauthorized');
  await ensurePolicyTables(env.DB);
  const who = servicePrincipal(acct);
  const allowed = (action: string) => canFor(env.DB, who, action);
  const canReadAccepted = async () => (await allowed('wishes:read_accepted')) || (await allowed('wishes:read'));
  const send = (r: { status: number; body: Record<string, unknown> }) => json(r.body, r.status);
  const b = base(req, env);
  if (req.method === 'GET' && path === '/me') {
    const actions = await actionsFor(env.DB, who);
    const scopes = SERVICE_SCOPES.filter((a) => actions.includes(a));
    return json({ ok: true, role: acct.role, via: 'service', name: acct.name, actions, scopes });
  }
  if (req.method === 'GET' && path === '/wishes') {
    if (!(await canReadAccepted())) return fail(403, 'forbidden');
    return send(await listWishes(env.DB, new URL(req.url).searchParams, b, true));
  }
  const shot = /^\/wishes\/([^/]+)\/(?:screenshot|images\/(\d{1,2}))$/.exec(path);
  if (shot && req.method === 'GET') {
    if (!(await canReadAccepted())) return fail(403, 'forbidden');
    const found = await readWishShot(env.DB, decodeURIComponent(shot[1]), true, shot[2] ? Number(shot[2]) : 0);
    if (!found) return fail(404, 'not-found');
    return new Response(found.bytes.buffer as ArrayBuffer, { headers: { 'content-type': found.mime, 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' } });
  }
  const one = /^\/wishes\/([^/]+)$/.exec(path);
  if (one && req.method === 'GET') {
    if (!(await canReadAccepted())) return fail(403, 'forbidden');
    return send(await readWish(env.DB, decodeURIComponent(one[1]), b, true));
  }
  const move = /^\/wishes\/([^/]+)\/(progress|released)$/.exec(path);
  if (move && req.method === 'POST') {
    if (!(await allowed(move[2] === 'progress' ? 'wishes:set_progress' : 'wishes:set_released'))) return fail(403, 'forbidden');
    let input: unknown = null;
    try { input = await req.json(); } catch { return fail(400, 'bad-json'); }
    return send(await setWishStatus(env.DB, decodeURIComponent(move[1]), move[2] as WishAction, input, `service:${acct.name}`, Date.now(), b));
  }
  if (path === '/gdp' || path.startsWith('/gdp/')) {
    const gdp = await gdpApi(req, env, path, who, await checkerFor(env.DB, who));
    return gdp ?? fail(404, 'no-such-endpoint');
  }
  return fail(403, 'forbidden');
}

async function godWishMove(req: Request, env: GodEnv, id: string, action: WishAction, who: Principal, acceptedActions = false): Promise<Response> {
  let input: unknown = {};
  if (action === 'progress' || action === 'released') {
    try { input = await req.json(); } catch { return fail(400, 'bad-json'); }
  }
  const r = await setWishStatus(env.DB, id, action, input, wishActor(who), Date.now(), base(req, env), acceptedActions);
  return json(r.body, r.status);
}

export async function godApi(req: Request, env: GodEnv, path: string): Promise<Response> {
  const bearerToken = /^Bearer\s+(\S+)$/i.exec(req.headers.get('authorization') ?? '')?.[1];
  if (bearerToken && isServiceToken(bearerToken)) return serviceApi(req, env, path, bearerToken);
  if (path === '/login' && req.method === 'POST') return login(req, env);
  if (path === '/logout' && req.method === 'POST') return json({ ok: true }, 200, { 'set-cookie': cookie('', 0, env) });
  // A player bearer already identifies the caller. Skip the admin password secret
  // and skip repeating table-heal after the first request in this isolate.
  if (path === '/me' && req.method === 'GET') {
    const hasBearer = /^Bearer\s+\S+$/i.test(req.headers.get('authorization') ?? '');
    if (hasBearer) {
      await ensureTables(env);
      await ensureSeedSuperGod(env);
      const fromToken = await principalFromBearer(req, env);
      if (fromToken) return meResponse(env, fromToken);
    }
    // Password session cookie alone: answer without touching D1 (this is the call right after a God login).
    const pw = await readWorkerSecret(env, 'GOD_ADMIN_PASSWORD');
    if (pw && (await sessionOk(req, pw, env))) return meResponse(env, PASSWORD_PRINCIPAL);
  }
  const secret = await readWorkerSecret(env, 'GOD_ADMIN_PASSWORD');
  if (!secret) return fail(503, 'not-configured');
  await ensureTables(env);
  await ensureSeedSuperGod(env);
  const snap = /^\/snapshots\/([A-Za-z0-9_-]{32,80})$/.exec(path);
  if (snap && req.method === 'GET') {
    const token = new URL(req.url).searchParams.get('t') ?? '';
    const result = await readSnapshot(snapStore(env.ASSETS_KV), secret, snap[1], token);
    if (!result.ok) return fail(result.error === 'bad-token' ? 401 : 410, result.error);
    return json({ ok: true, title: result.title, expiresAt: result.expiresAt, document: result.document });
  }
  await ensurePolicyTables(env.DB);
  const who = await principalOf(req, env);
  if (!who) return fail(401, 'unauthorized');
  const deny = async (action: string) => (await canFor(env.DB, who, action)) ? null : fail(403, 'forbidden');
  if (path === '/me' && req.method === 'GET') return meResponse(env, who);
  const owned = await userAdminApi(req, env, path, who);
  if (owned) return owned;
  const gdp = (path === '/gdp' || path.startsWith('/gdp/')) ? await gdpApi(req, env, path, who, await checkerFor(env.DB, who)) : null;
  if (gdp) return gdp;
  // 1.3.0 achievements: achievements:read / achievements:write are checked inside (same can() as above).
  const achievements = await achievementAdminApi(req, env.DB as unknown as GamDb, path, who, (action) => canFor(env.DB, who, action));
  if (achievements) return achievements;
  // rules + star-rules (0.1.0): rules:configure / minigame:configure and the flag feature:rules-admin, checked inside.
  const rulesDb = env.DB as unknown as RulesDb;
  const rulesOut = await rulesGodApi(req, rulesDb, path, who, async (action) => (await canFor(env.DB, who, action)) && (await canFor(env.DB, who, STAR_FLAG)))
    ?? await starRulesApi(req, rulesDb, path, who, (action) => canFor(env.DB, who, action))
    // settings 0.1.0: settings:configure + feature:settings-admin (+ rules:configure for rules fields), checked inside.
    ?? await settingsGodApi(req, rulesDb, path, who, (action) => canFor(env.DB, who, action))
    // profile 0.1.0: profile:configure + feature:profile-admin, checked inside.
    ?? await profileGodApi(req, rulesDb, path, who, (action) => canFor(env.DB, who, action))
    ?? await quizDecksGodApi(req, rulesDb, path, who, (action) => canFor(env.DB, who, action));
  if (rulesOut) return rulesOut;
  // star-spin 0.1.0: God Wheel Editor (/api/god/wheels*).
  const wheelsOut = (path === '/wheels' || path.startsWith('/wheels/'))
    ? await (async () => {
        const blocked = await deny('admin:access');
        if (blocked) return blocked;
        const actor = who.playerId ? `${who.role}:${who.playerId.slice(0, 8)}` : `${who.role}:${who.via}`;
        return wheelGodApi(req, env.DB as unknown as GamDb, path, actor);
      })()
    : null;
  if (wheelsOut) return wheelsOut;
  // corporate-connect 0.1.0: God Tenant Overview (/api/god/tenants*).
  const tenantsOut = (path === '/tenants' || path.startsWith('/tenants/'))
    ? await (async () => {
        const flagOk = await canFor(env.DB, who, 'feature:corporate-connect');
        if (!flagOk) return fail(403, 'forbidden');
        const [canManage, canAudit] = await Promise.all([
          canFor(env.DB, who, 'tenant:manage'),
          canFor(env.DB, who, 'tenant:audit'),
        ]);
        const actor = who.playerId ? `${who.role}:${who.playerId.slice(0, 8)}` : `${who.role}:${who.via}`;
        return corporateGodApi(req, env as unknown as CorpEnv, path, {
          actorId: actor,
          actorRole: who.role,
          canManage,
          canAudit,
        });
      })()
    : null;
  if (tenantsOut) return tenantsOut;
  if (path === '/snapshots' && req.method === 'POST') {
    const blocked = await deny('snapshots:write');
    if (blocked) return blocked;
    let body: { ttl?: unknown; document?: unknown } = {};
    try { body = await req.json() as { ttl?: unknown; document?: unknown }; } catch { return fail(400, 'bad-json'); }
    const made = await createSnapshot(snapStore(env.ASSETS_KV), secret, body.document, typeof body.ttl === 'string' ? body.ttl : '');
    if ('error' in made) return fail(made.error === 'too-large' ? 413 : 400, made.error);
    const url = new URL(snapshotPath(normalizeAppBase(env.APP_BASE), made.id, made.token), req.url).href;
    return json({ ok: true, id: made.id, expiresAt: made.expiresAt, url });
  }
  // Wish #16: the thread on a wish. The wish author, or a wish moderator (wishes:moderate), checked in wishChat.ts.
  const chat = /^\/wishes\/([^/]+)\/messages(?:\/(\d{1,12})\/reactions)?$/.exec(path);
  if (chat && (req.method === 'GET' || req.method === 'POST')) {
    const moderate = await canFor(env.DB, who, 'wishes:moderate');
    const send = (r: { status: number; body: Record<string, unknown> }) => json(r.body, r.status);
    if (req.method === 'GET') {
      if (chat[2]) return fail(404, 'no-such-endpoint');
      return send(await listWishMessages(env.DB, chat[1], who, moderate));
    }
    const length = Number(req.headers.get('content-length') ?? 0);
    if (length > WISH_CHAT_MAX_BODY_BYTES) return fail(413, 'too-large');
    let input: unknown = null;
    try {
      const text = await req.text();
      if (new TextEncoder().encode(text).length > WISH_CHAT_MAX_BODY_BYTES) return fail(413, 'too-large');
      input = JSON.parse(text);
    } catch { return fail(400, 'bad-json'); }
    if (chat[2]) return send(await toggleWishReaction(env.DB, chat[1], chat[2], who, moderate, input, Date.now()));
    return send(await postWishMessage(env.DB, chat[1], who, moderate, input, Date.now()));
  }
  const acceptedActions = async () => canFor(env.DB, who, WISH_ACCEPTED_FLAG);
  if (path === '/wishes' && req.method === 'POST') {
    const blocked = await deny('wishes:create');
    if (blocked) return blocked;
    return postWish(req, env, secret, who, await acceptedActions());
  }
  if ((path === '/wishes' || path.startsWith('/wishes/')) && req.method === 'GET') {
    const blocked = await deny('wishes:read');
    if (blocked) return blocked;
    return readWishes(req, env, path, await acceptedActions());
  }
  // 2.21.0: the author pulls back a wish God has not decided on yet: edit and resend (PUT) or delete. wishes:create + author-only + status new, checked in wish.ts.
  const own = /^\/wishes\/([A-Za-z0-9_-]{16,64})$/.exec(path);
  if (own && (req.method === 'PUT' || req.method === 'DELETE')) {
    const blocked = await deny('wishes:create');
    if (blocked) return blocked;
    if (req.method === 'DELETE') {
      const r = await withdrawWish(env.DB, own[1], who, Date.now());
      return json(r.body, r.status);
    }
    const length = Number(req.headers.get('content-length') ?? 0);
    if (length > WISH_MAX_BODY_BYTES) return fail(413, 'too-large');
    let input: unknown = null;
    try { input = JSON.parse(await req.text()); } catch { return fail(400, 'bad-json'); }
    const r = await reviseWish(env.DB, own[1], who, input, Date.now(), base(req, env));
    return json(r.body, r.status);
  }
  const decide = /^\/wishes\/([^/]+)\/(accept|reject)$/.exec(path);
  if (decide && req.method === 'POST') {
    const blocked = await deny('wishes:moderate');
    if (blocked) return blocked;
    return godWishMove(req, env, decodeURIComponent(decide[1]), decide[2] as WishAction, who, await acceptedActions());
  }
  // nes-wish-accepted-actions: cancel an accepted wish that is not in progress -> «ยกเลิก» (cancelled). Only with the flag.
  const cancel = /^\/wishes\/([^/]+)\/cancel$/.exec(path);
  if (cancel && req.method === 'POST') {
    const blocked = await deny('wishes:moderate');
    if (blocked) return blocked;
    if (!(await acceptedActions())) return fail(404, 'no-such-endpoint');
    return godWishMove(req, env, decodeURIComponent(cancel[1]), 'cancel', who, true);
  }
  const move = /^\/wishes\/([^/]+)\/(progress|released)$/.exec(path);
  if (move && req.method === 'POST') {
    const blocked = await deny(move[2] === 'progress' ? 'wishes:set_progress' : 'wishes:set_released');
    if (blocked) return blocked;
    return godWishMove(req, env, decodeURIComponent(move[1]), move[2] as WishAction, who);
  }
  if (path === '/shares' || path.startsWith('/shares/')) {
    const blocked = await deny('shares:read');
    if (blocked) return blocked;
    const out = await shareGodApi(req, env, path);
    if (out) return out;
  }
  if (path === '/invites' || path.startsWith('/invites/')) {
    const out = await inviteGodApi(req, env, path, { playerId: who.playerId, label: who.via === 'password' ? 'password' : 'token' }, (action) => deny(action));
    if (out) return out;
  }
  if (path === '/wishes/mark-read' && req.method === 'POST') {
    const blocked = await deny('wishes:mark_read');
    if (blocked) return blocked;
    return readWishes(req, env, path);
  }
  if (path === '/dashboard' && req.method === 'GET') {
    const blocked = await deny('dashboard:read');
    if (blocked) return blocked;
    return dashboard(env, await canFor(env.DB, who, WISH_ACCEPTED_FLAG));
  }
  if (path === '/games' && req.method === 'GET') {
    const blocked = await deny('games:read');
    if (blocked) return blocked;
    return games(env);
  }
  let m = /^\/games\/([a-z]+)\/board$/.exec(path);
  if (m && req.method === 'GET') {
    const blocked = await deny('games:read');
    if (blocked) return blocked;
    return board(env, m[1], new URL(req.url).searchParams.get('difficulty') ?? 'easy', new URL(req.url).searchParams.get('ruleset') ?? '');
  }
  m = /^\/runs\/([^/]{8,80})$/.exec(path);
  if (m && req.method === 'DELETE') {
    const blocked = await deny('runs:delete');
    if (blocked) return blocked;
    const sessionId = decodeURIComponent(m[1]);
    const gdb = env.DB as unknown as GamDb;
    // 2.13.4: a run that is gamification evidence (a streak day) is voided, never deleted: boards hide it and every
    // award it proved is reversed with compensating rows under one gam_audit row.
    if (await runIsEvidence(gdb, sessionId)) {
      const out = await voidRun(gdb, sessionId, who, 'God removed run', Date.now());
      return json({ ok: true, voided: true, reversed: out.reversed });
    }
    const r = await env.DB.prepare('DELETE FROM runs WHERE sessionId=?').bind(sessionId).run();
    return r.meta.changes ? json({ ok: true }) : fail(404, 'not-found');
  }
  if (path === '/events' && req.method === 'GET') {
    const blocked = await deny('events:read');
    if (blocked) return blocked;
    return events(req, env);
  }
  if (path === '/snapshots' && req.method === 'GET') {
    const blocked = await deny('snapshots:read');
    if (blocked) return blocked;
    return json({ ok: true, snapshots: await listSnapshots(snapStore(env.ASSETS_KV)) });
  }
  if (snap && req.method === 'DELETE') {
    const blocked = await deny('snapshots:write');
    if (blocked) return blocked;
    return (await revokeSnapshot(snapStore(env.ASSETS_KV), snap[1])) ? json({ ok: true }) : fail(404, 'not-found');
  }
  if (path === '/modules' && req.method === 'GET') {
    const blocked = await deny('modules:read');
    if (blocked) return blocked;
    let reg: unknown = null;
    if (env.ASSETS) {
      const res = await env.ASSETS.fetch(new Request(new URL(`${normalizeAppBase(env.APP_BASE)}/modules.json`, req.url)));
      if (res.ok) reg = await res.json().catch(() => null);
    }
    reg ??= await env.ASSETS_KV.get('/modules.json', 'json');
    return reg ? json({ ok: true, registry: reg }) : fail(404, 'no-registry');
  }
  return fail(404, 'no-such-endpoint');
}
