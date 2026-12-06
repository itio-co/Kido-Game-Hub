/**
 * Worker handlers for invites and the waiting list (module `invite`).
 *
 * Public API (no player token needed, throttled): GET /invite/gate, POST /invite/join, POST /invite/status.
 * Player API: GET /invite/me (their personal code + counts). God API: inviteGodApi (requests, codes, flag).
 * Registration hook: registerGate + applyReferrer, called by POST /players/register.
 *
 * Flag `feature:referral-waiting-list` (default ON): only a `beta_player` (or a God role) may play.
 * An account created through an invite or a challenge (share) link gets `beta_player` automatically.
 * Anyone else must log in (LINE); a login with no invite is created as `player` and waits for a God
 * to grant `beta_player`. When OFF, anyone may join (and is granted `beta_player` so a later turn-on
 * does not lock them out).
 * Resolution: D1 `god_meta['feature:referral-waiting-list']` wins; else legacy `god_meta.invite_mode`
 * (`beta` = on, `public` = off); else the Worker var INVITE_MODE with the same meaning; unset means ON.
 * Existing players are never touched by the gate. No `players` row exists for a waiting invitee.
 * Tokens, tickets and IPs are only ever stored as SHA-256 hashes.
 */
import { hasBetaAccess, parseAGodIds, resolveRole } from '../../lib/roles';
import {
  THROTTLE, WAITING_LIST_FLAG, codeProblem, formatCode, isRequestStatus, newInviteCode, normalizeCode, parseMode, parseWaitingList,
  type CodeKind, type CodeProblem, type RequestStatus,
} from './rules';

type Stmt = {
  bind(...a: unknown[]): Stmt;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta?: { changes?: number } }>;
};
export type InviteDb = { prepare(q: string): Stmt };
export type InviteEnv = { DB: InviteDb; INVITE_MODE?: string; NES_A_GOD_IDS?: string };

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const err = (status: number, error: string, extra?: Record<string, unknown>) => json({ ok: false, error, ...extra }, status);

const ID_RE = /^[A-Za-z0-9-]{8,64}$/;
const cleanNick = (s: unknown) => String(s ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 24);

async function sha256Hex(s: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  return [...d].map((b) => b.toString(16).padStart(2, '0')).join('');
}
function newSecret(): string {
  const b = crypto.getRandomValues(new Uint8Array(24));
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}
const newId = () => 'iv_' + newSecret().slice(0, 20);
function bearer(req: Request): string | null {
  const m = /^Bearer\s+(\S+)$/i.exec(req.headers.get('authorization') ?? '');
  return m ? m[1] : null;
}
async function body(req: Request): Promise<Record<string, unknown>> {
  try { const v = JSON.parse(await req.text()); return v && typeof v === 'object' ? (v as Record<string, unknown>) : {}; } catch { return {}; }
}
async function ipKey(req: Request): Promise<string> {
  const ip = req.headers.get('cf-connecting-ip') || req.headers.get('x-forwarded-for') || 'unknown';
  return 'ip:' + (await sha256Hex(ip)).slice(0, 24);
}

// ---------------------------------------------------------------------------
// tables (the Worker also creates them on first use, like the other late migrations)
// ---------------------------------------------------------------------------

const TABLES_SQL = [
  `CREATE TABLE IF NOT EXISTS invite_codes (
    code TEXT PRIMARY KEY, kind TEXT NOT NULL DEFAULT 'player', owner_player_id TEXT, max_uses INTEGER, uses INTEGER NOT NULL DEFAULT 0,
    expires_at INTEGER, revoked_at INTEGER, auto_approve INTEGER NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '', created_by TEXT, created_at INTEGER NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS invite_codes_owner ON invite_codes (owner_player_id, kind)',
  `CREATE TABLE IF NOT EXISTS invite_requests (
    id TEXT PRIMARY KEY, player_id TEXT NOT NULL UNIQUE, nickname TEXT NOT NULL DEFAULT '', code TEXT NOT NULL, referrer_player_id TEXT,
    status TEXT NOT NULL DEFAULT 'pending', ticket_hash TEXT NOT NULL, ip_hash TEXT, created_at INTEGER NOT NULL,
    decided_at INTEGER, decided_by TEXT, decision_note TEXT NOT NULL DEFAULT '', registered_at INTEGER)`,
  'CREATE INDEX IF NOT EXISTS invite_requests_status ON invite_requests (status, created_at DESC)',
  'CREATE INDEX IF NOT EXISTS invite_requests_referrer ON invite_requests (referrer_player_id, status)',
  'CREATE TABLE IF NOT EXISTS invite_attempts (key TEXT NOT NULL, kind TEXT NOT NULL, at INTEGER NOT NULL)',
  'CREATE INDEX IF NOT EXISTS invite_attempts_key ON invite_attempts (key, kind, at)',
  'CREATE TABLE IF NOT EXISTS god_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at INTEGER NOT NULL)',
];
const PLAYER_COLUMNS_SQL = [
  'ALTER TABLE players ADD COLUMN referred_by_player_id TEXT',
  'ALTER TABLE players ADD COLUMN referred_by_invite_code TEXT',
  'ALTER TABLE players ADD COLUMN referred_by_share_code TEXT',
  'ALTER TABLE players ADD COLUMN referred_at INTEGER',
];
const ensured = new WeakSet<object>();
export async function ensureInviteTables(db: InviteDb): Promise<void> {
  if (ensured.has(db)) return;
  for (const sql of TABLES_SQL) await db.prepare(sql).run();
  for (const sql of PLAYER_COLUMNS_SQL) {
    try { await db.prepare(sql).run(); } catch (e) { if (!/duplicate column/i.test(e instanceof Error ? e.message : String(e))) throw e; }
  }
  ensured.add(db);
}

// ---------------------------------------------------------------------------
// feature:referral-waiting-list (global flag; default ON)
// ---------------------------------------------------------------------------

export const FLAG_KEY = WAITING_LIST_FLAG;
/** @deprecated 0.10.0 key; still read when FLAG_KEY is unset. */
export const MODE_KEY = 'invite_mode';

export type FlagSource = 'god' | 'legacy' | 'env' | 'default';
export type WaitingListFlag = { waitingList: boolean; source: FlagSource };

function flagView(f: WaitingListFlag) {
  return { waitingList: f.waitingList, mode: f.waitingList ? 'beta' : 'public', source: f.source, flag: FLAG_KEY };
}

async function metaValue(db: InviteDb, key: string): Promise<string | null> {
  const row = await db.prepare('SELECT value FROM god_meta WHERE key=?').bind(key).first<{ value: string }>();
  return row?.value ?? null;
}

export async function waitingListFlag(env: InviteEnv): Promise<WaitingListFlag> {
  await ensureInviteTables(env.DB);
  const stored = parseWaitingList(await metaValue(env.DB, FLAG_KEY));
  if (stored !== null) return { waitingList: stored, source: 'god' };
  const legacy = parseMode(await metaValue(env.DB, MODE_KEY));
  if (legacy) return { waitingList: legacy === 'beta', source: 'legacy' };
  const fromEnv = parseMode(env.INVITE_MODE);
  return fromEnv ? { waitingList: fromEnv === 'beta', source: 'env' } : { waitingList: true, source: 'default' };
}

/** @deprecated use waitingListFlag; kept so older call sites that expect `{ mode }` still compile. */
export async function inviteMode(env: InviteEnv): Promise<{ mode: 'beta' | 'public'; source: FlagSource }> {
  const f = await waitingListFlag(env);
  return { mode: f.waitingList ? 'beta' : 'public', source: f.source };
}


export const BETA_HEAL_META = 'seed_beta_player_v1';

/** One-shot: every already-registered plain player becomes beta_player. God roles are left alone. */
export async function healBetaPlayers(db: InviteDb, now: number): Promise<number> {
  await ensureInviteTables(db);
  const done = await db.prepare('SELECT value FROM god_meta WHERE key=?').bind(BETA_HEAL_META).first<{ value: string }>();
  if (done) return 0;
  const r = await db.prepare(
    "UPDATE players SET role='beta_player', role_updated_at=?, role_updated_by='heal:beta_player' WHERE role='player' AND token_hash IS NOT NULL",
  ).bind(now).run();
  await db.prepare('INSERT INTO god_meta (key, value, updated_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at')
    .bind(BETA_HEAL_META, '1', now).run();
  return Number(r.meta?.changes ?? 0);
}

/** Grant beta_player without touching a God role. */
export async function grantBetaPlayer(db: InviteDb, playerId: string, now: number, by: string): Promise<void> {
  await db.prepare("UPDATE players SET role='beta_player', role_updated_at=?, role_updated_by=? WHERE playerId=? AND role='player'")
    .bind(now, by, playerId).run();
}

/** Put a logged-in player (LINE, no invite) on the waiting list so a God can grant beta_player. */
export async function openWaitingRequest(env: InviteEnv, playerId: string, nickname: string, now: number): Promise<{ ticket: string; requestId: string }> {
  await ensureInviteTables(env.DB);
  const existing = await env.DB.prepare('SELECT id, ticket_hash FROM invite_requests WHERE player_id=?').bind(playerId).first<{ id: string; ticket_hash: string }>();
  if (existing) return { ticket: '', requestId: existing.id };
  const ticket = newSecret();
  const id = newId();
  await env.DB.prepare(
    `INSERT INTO invite_requests (id, player_id, nickname, code, referrer_player_id, status, ticket_hash, ip_hash, created_at, decided_at, decided_by, decision_note)
     VALUES (?,?,?,?,'',?,?,NULL,?,NULL,NULL,'')`,
  ).bind(id, playerId, nickname, 'LINE', 'pending', await sha256Hex(ticket), now).run();
  return { ticket, requestId: id };
}

// ---------------------------------------------------------------------------
// throttle
// ---------------------------------------------------------------------------

async function recent(db: InviteDb, key: string, kind: string, since: number): Promise<number> {
  const r = await db.prepare('SELECT COUNT(*) AS n FROM invite_attempts WHERE key=? AND kind=? AND at>=?').bind(key, kind, since).first<{ n: number }>();
  return Number(r?.n ?? 0);
}
async function note(db: InviteDb, key: string, kind: string, now: number): Promise<void> {
  await db.prepare('INSERT INTO invite_attempts (key, kind, at) VALUES (?,?,?)').bind(key, kind, now).run();
  if (Math.random() < 0.05) await db.prepare('DELETE FROM invite_attempts WHERE at<?').bind(now - 24 * 3600_000).run();
}

// ---------------------------------------------------------------------------
// codes
// ---------------------------------------------------------------------------

type CodeRecord = {
  code: string; kind: CodeKind; owner_player_id: string | null; max_uses: number | null; uses: number;
  expires_at: number | null; revoked_at: number | null; auto_approve: number; note: string; created_by: string | null; created_at: number;
};
async function loadCode(db: InviteDb, code: string): Promise<CodeRecord | null> {
  return db.prepare('SELECT * FROM invite_codes WHERE code=?').bind(code).first<CodeRecord>();
}

/** Atomically take one use. False when the code is revoked, expired or used up (re-read to know which). */
async function takeUse(db: InviteDb, code: string, now: number): Promise<boolean> {
  const r = await db.prepare(
    `UPDATE invite_codes SET uses=uses+1 WHERE code=? AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>?) AND (max_uses IS NULL OR uses<max_uses)`,
  ).bind(code, now).run();
  return (r.meta?.changes ?? 0) > 0;
}
const giveUseBack = (db: InviteDb, code: string) => db.prepare('UPDATE invite_codes SET uses=MAX(uses-1,0) WHERE code=?').bind(code).run();

/** The player's personal code; created on first ask. */
export async function personalCode(db: InviteDb, playerId: string, now: number): Promise<string> {
  await ensureInviteTables(db);
  const have = await db.prepare("SELECT code FROM invite_codes WHERE owner_player_id=? AND kind='player' AND revoked_at IS NULL ORDER BY created_at LIMIT 1").bind(playerId).first<{ code: string }>();
  if (have) return have.code;
  for (let i = 0; i < 8; i++) {
    const code = newInviteCode();
    const r = await db.prepare("INSERT INTO invite_codes (code, kind, owner_player_id, created_by, created_at) VALUES (?, 'player', ?, ?, ?) ON CONFLICT(code) DO NOTHING")
      .bind(code, playerId, playerId, now).run();
    if ((r.meta?.changes ?? 0) > 0) return code;
  }
  throw new Error('invite code space busy');
}

// ---------------------------------------------------------------------------
// registration hook
// ---------------------------------------------------------------------------

export type Referrer = { playerId: string | null; code: string; requestId?: string; via?: 'invite' | 'challenge' | 'approved' };
export type ChallengeRef = { code: string; ownerPlayerId: string };
export type GateResult =
  | { allow: true; referrer: Referrer | null; grantBeta: true }
  | { allow: false; error: 'login-required' | 'invite-required' | 'waiting' | 'rejected'; status: RequestStatus | 'none' };

type RequestRow = {
  id: string; player_id: string; nickname: string; code: string; referrer_player_id: string | null; status: RequestStatus;
  ticket_hash: string; created_at: number; decided_at: number | null; decided_by: string | null; decision_note: string; registered_at: number | null;
};

/** Decide whether a NEW player id may register. Never called for ids that already have a token. */
/** Decide whether a NEW player id may register. Never called for ids that already have a token. */
export async function registerGate(env: InviteEnv, b: { playerId: string; invite?: unknown; ticket?: unknown; challenge?: ChallengeRef | null }, now: number): Promise<GateResult> {
  await healBetaPlayers(env.DB, now);
  const { waitingList } = await waitingListFlag(env);
  const inviteCode = normalizeCode(b.invite);
  let inviteRef: Referrer | null = null;
  if (inviteCode) {
    const row = await loadCode(env.DB, inviteCode);
    if (row && !codeProblem(row, now) && row.owner_player_id !== b.playerId && (await takeUse(env.DB, inviteCode, now))) {
      inviteRef = { playerId: row.owner_player_id, code: inviteCode, via: 'invite' };
    }
  }
  const challengeRef: Referrer | null = b.challenge && b.challenge.ownerPlayerId !== b.playerId
    ? { playerId: b.challenge.ownerPlayerId, code: b.challenge.code, via: 'challenge' }
    : null;
  if (!waitingList) return { allow: true, referrer: inviteRef ?? challengeRef, grantBeta: true };
  if (inviteRef) return { allow: true, referrer: inviteRef, grantBeta: true };
  if (challengeRef) return { allow: true, referrer: challengeRef, grantBeta: true };
  const ticket = typeof b.ticket === 'string' ? b.ticket : '';
  const req = ticket ? await env.DB.prepare('SELECT * FROM invite_requests WHERE player_id=?').bind(b.playerId).first<RequestRow>() : null;
  if (req && ticket && req.ticket_hash === (await sha256Hex(ticket))) {
    if (req.status === 'approved') return { allow: true, referrer: { playerId: req.referrer_player_id, code: req.code, requestId: req.id, via: 'approved' }, grantBeta: true };
    return { allow: false, error: req.status === 'rejected' ? 'rejected' : 'waiting', status: req.status };
  }
  return { allow: false, error: 'login-required', status: 'none' };
}

/** After the player row exists: keep the referrer on it (first writer wins) and close the waiting-list request. */
export async function applyReferrer(env: InviteEnv, playerId: string, ref: Referrer | null, now: number): Promise<void> {
  if (!ref) return;
  await ensureInviteTables(env.DB);
  if (ref.via === 'challenge') {
    if (ref.playerId && ref.playerId !== playerId) {
      await env.DB.prepare('UPDATE players SET referred_by_player_id=?, referred_at=? WHERE playerId=? AND referred_at IS NULL')
        .bind(ref.playerId, now, playerId).run();
    }
    return; // share code is written by setReferredByOnRegister
  }
  if (ref.playerId && ref.playerId !== playerId) {
    await env.DB.prepare('UPDATE players SET referred_by_player_id=?, referred_by_invite_code=?, referred_at=? WHERE playerId=? AND referred_at IS NULL')
      .bind(ref.playerId, ref.code, now, playerId).run();
  } else if (ref.via === 'invite' || normalizeCode(ref.code)) {
    await env.DB.prepare('UPDATE players SET referred_by_invite_code=?, referred_at=? WHERE playerId=? AND referred_at IS NULL').bind(ref.code, now, playerId).run();
  }
  if (ref.requestId) await env.DB.prepare('UPDATE invite_requests SET registered_at=? WHERE id=? AND registered_at IS NULL').bind(now, ref.requestId).run();
}

// ---------------------------------------------------------------------------
// public + player API
// ---------------------------------------------------------------------------

const statusView = (r: RequestRow) => ({ status: r.status, decidedAt: r.decided_at, requestedAt: r.created_at });

async function join(req: Request, env: InviteEnv, now: number): Promise<Response> {
  const db = env.DB;
  const b = await body(req);
  const ip = await ipKey(req);
  if ((await recent(db, ip, 'join-fail', now - THROTTLE.windowMs)) >= THROTTLE.joinFails || (await recent(db, ip, 'join', now - 3600_000)) >= THROTTLE.joinPerHour) {
    return err(429, 'too-many-attempts');
  }
  await note(db, ip, 'join', now);
  const playerId = String(b.playerId ?? '');
  if (!ID_RE.test(playerId)) return err(400, 'bad playerId');
  const flag = await waitingListFlag(env);
  const code = normalizeCode(b.code);
  if (!flag.waitingList) return json({ ok: true, ...flagView(flag), status: 'open' });
  const fail = async (error: CodeProblem) => { await note(db, ip, 'join-fail', now); return err(error === 'invalid-code' ? 400 : 409, error); };
  if (!code) return fail('invalid-code');
  const owned = await db.prepare('SELECT token_hash FROM players WHERE playerId=?').bind(playerId).first<{ token_hash: string | null }>();
  if (owned?.token_hash) return err(409, 'already-registered');
  const existing = await db.prepare('SELECT * FROM invite_requests WHERE player_id=?').bind(playerId).first<RequestRow>();
  if (existing) {
    const ticket = typeof b.ticket === 'string' ? b.ticket : '';
    if (ticket && existing.ticket_hash === (await sha256Hex(ticket))) return json({ ok: true, ...flagView(flag), ...statusView(existing) });
    return err(409, 'already-requested');
  }
  const row = await loadCode(db, code);
  const problem = codeProblem(row, now);
  if (problem || !row) return fail(problem ?? 'invalid-code');
  if (row.owner_player_id === playerId) return fail('invalid-code');
  // Do not consume a use here: registerGate takes it when the player actually registers.
  return json({ ok: true, ...flagView(flag), status: 'open', referrer: row.owner_player_id });
}

async function status(req: Request, env: InviteEnv, now: number): Promise<Response> {
  const db = env.DB;
  const b = await body(req);
  const playerId = String(b.playerId ?? '');
  const ticket = typeof b.ticket === 'string' ? b.ticket : '';
  const keys = [await ipKey(req), 'pid:' + playerId.slice(0, 64)];
  for (const k of keys) if ((await recent(db, k, 'status', now - THROTTLE.windowMs)) >= THROTTLE.statusPerWindow) return err(429, 'too-many-attempts');
  for (const k of keys) await note(db, k, 'status', now);
  if (!ID_RE.test(playerId) || !ticket) return err(404, 'unknown');
  const row = await db.prepare('SELECT * FROM invite_requests WHERE player_id=?').bind(playerId).first<RequestRow>();
  if (!row || row.ticket_hash !== (await sha256Hex(ticket))) return err(404, 'unknown');
  return json({ ok: true, ...statusView(row), registered: row.registered_at != null });
}

async function me(env: InviteEnv, playerId: string, now: number): Promise<Response> {
  const db = env.DB;
  const code = await personalCode(db, playerId, now);
  const { results } = await db.prepare(
    "SELECT status, COUNT(*) AS n FROM invite_requests WHERE code IN (SELECT code FROM invite_codes WHERE owner_player_id=? AND kind='player') GROUP BY status",
  ).bind(playerId).all<{ status: RequestStatus; n: number }>();
  const by = Object.fromEntries((results ?? []).map((r) => [r.status, Number(r.n)]));
  const joined = await db.prepare('SELECT COUNT(*) AS n FROM players WHERE referred_by_player_id=?').bind(playerId).first<{ n: number }>();
  const used = await db.prepare("SELECT COALESCE(SUM(uses),0) AS n FROM invite_codes WHERE owner_player_id=? AND kind='player'").bind(playerId).first<{ n: number }>();
  const flag = await waitingListFlag(env);
  return json({ ok: true, ...flagView(flag), code, display: formatCode(code), stats: { used: Number(used?.n ?? 0), pending: by.pending ?? 0, approved: by.approved ?? 0, rejected: by.rejected ?? 0, joined: Number(joined?.n ?? 0) } });
}

/** Routes under /invite/*. `playerId` is the caller's player (from the bearer token) or null. */
export async function inviteApi(req: Request, env: InviteEnv, path: string, playerId: string | null): Promise<Response | null> {
  if (!path.startsWith('/invite/')) return null;
  const now = Date.now();
  await ensureInviteTables(env.DB);
  if (path === '/invite/gate' && req.method === 'GET') {
    await healBetaPlayers(env.DB, now);
    const flag = await waitingListFlag(env);
    if (!flag.waitingList) return json({ ok: true, ...flagView(flag), canPlay: true });
    if (playerId) {
      const row = await env.DB.prepare('SELECT role FROM players WHERE playerId=?').bind(playerId).first<{ role: string }>();
      const role = resolveRole(row?.role, playerId, parseAGodIds(env.NES_A_GOD_IDS));
      return json({ ok: true, ...flagView(flag), role, canPlay: hasBetaAccess(role) });
    }
    return json({ ok: true, ...flagView(flag), canPlay: false, status: 'login-required' });
  }
  if (path === '/invite/join' && req.method === 'POST') return join(req, env, now);
  if (path === '/invite/status' && req.method === 'POST') return status(req, env, now);
  if (path === '/invite/me' && req.method === 'GET') return playerId ? me(env, playerId, now) : err(401, 'unauthorized');
  return err(404, 'no such endpoint');
}

export { bearer as inviteBearer };

// ---------------------------------------------------------------------------
// God admin API (/api/god/invites/*)
// ---------------------------------------------------------------------------

export type InviteActor = { playerId: string | null; label: string };
type Deny = (action: 'invites:read' | 'invites:moderate' | 'invites:manage') => Promise<Response | null>;

const asInt = (v: unknown, lo: number, hi: number, d: number) => { const n = Math.floor(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };

/** How this waiting-list or signup row arrived: LINE login, a challenge (share) link, or an invite code. */
export function requestSource(code: string | null | undefined, referrerPlayerId?: string | null): 'line' | 'challenge' | 'invite' {
  const c = (code ?? '').trim();
  if (c === 'LINE' || c.toLowerCase() === 'line') return 'line';
  const compact = c.replace(/-/g, '');
  if (compact.length === 6 || compact.length === 10) return 'challenge';
  if (c) return 'invite';
  return referrerPlayerId ? 'invite' : 'line';
}


async function listRequests(env: InviteEnv, url: URL): Promise<Response> {
  const db = env.DB;
  const where: string[] = [];
  const args: unknown[] = [];
  const st = url.searchParams.get('status');
  if (isRequestStatus(st)) { where.push('r.status=?'); args.push(st); }
  const ref = url.searchParams.get('referrer');
  if (ref === 'none') where.push('r.referrer_player_id IS NULL');
  else if (ref && ID_RE.test(ref)) { where.push('r.referrer_player_id=?'); args.push(ref); }
  const q = (url.searchParams.get('q') ?? '').trim().slice(0, 40);
  if (q) { where.push("(r.nickname LIKE ? ESCAPE '\\' OR r.player_id LIKE ? ESCAPE '\\')"); const like = '%' + q.replace(/[\\%_]/g, (c) => '\\' + c) + '%'; args.push(like, like); }
  const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const limit = asInt(url.searchParams.get('limit'), 1, 100, 50);
  const offset = asInt(url.searchParams.get('offset'), 0, 100000, 0);
  const total = await db.prepare(`SELECT COUNT(*) AS n FROM invite_requests r ${w}`).bind(...args).first<{ n: number }>();
  const { results } = await db.prepare(
    `SELECT r.id, r.player_id, r.nickname, r.code, r.referrer_player_id, r.status, r.created_at, r.decided_at, r.decided_by, r.decision_note, r.registered_at,
            p.nickname AS referrer_nickname
       FROM invite_requests r LEFT JOIN players p ON p.playerId = r.referrer_player_id ${w}
      ORDER BY CASE r.status WHEN 'pending' THEN 0 ELSE 1 END, r.created_at DESC LIMIT ? OFFSET ?`,
  ).bind(...args, limit, offset).all<RequestRow & { referrer_nickname: string | null }>();
  const counts = await db.prepare('SELECT status, COUNT(*) AS n FROM invite_requests GROUP BY status').all<{ status: string; n: number }>();
  const c = Object.fromEntries((counts.results ?? []).map((r) => [r.status, Number(r.n)]));
  return json({
    ok: true,
    total: Number(total?.n ?? 0),
    counts: { pending: c.pending ?? 0, approved: c.approved ?? 0, rejected: c.rejected ?? 0 },
    requests: (results ?? []).map((r) => ({
      id: r.id, playerId: r.player_id, nickname: r.nickname, code: r.code, status: r.status, createdAt: r.created_at, decidedAt: r.decided_at,
      decidedBy: r.decided_by, note: r.decision_note, registered: r.registered_at != null,
      referrer: r.referrer_player_id ? { playerId: r.referrer_player_id, nickname: r.referrer_nickname ?? '' } : null,
      source: requestSource(r.code, r.referrer_player_id),
    })),
  });
}

async function referrers(env: InviteEnv): Promise<Response> {
  const { results } = await env.DB.prepare(
    `SELECT r.referrer_player_id AS player_id, p.nickname AS nickname, COUNT(*) AS total, SUM(CASE WHEN r.status='pending' THEN 1 ELSE 0 END) AS pending
       FROM invite_requests r LEFT JOIN players p ON p.playerId = r.referrer_player_id
      WHERE r.referrer_player_id IS NOT NULL GROUP BY r.referrer_player_id ORDER BY pending DESC, total DESC LIMIT 100`,
  ).all<{ player_id: string; nickname: string | null; total: number; pending: number }>();
  return json({ ok: true, referrers: (results ?? []).map((r) => ({ playerId: r.player_id, nickname: r.nickname ?? '', total: Number(r.total), pending: Number(r.pending) })) });
}

async function decide(env: InviteEnv, id: string, action: 'approve' | 'reject', b: Record<string, unknown>, who: InviteActor, now: number): Promise<Response> {
  const row = await env.DB.prepare('SELECT * FROM invite_requests WHERE id=?').bind(id).first<RequestRow>();
  if (!row) return err(404, 'not-found');
  if (row.registered_at != null) return err(409, 'already-registered');
  const next: RequestStatus = action === 'approve' ? 'approved' : 'rejected';
  if (row.status === next) return json({ ok: true, status: next, changed: false });
  const noteText = String(b.note ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 200);
  await env.DB.prepare('UPDATE invite_requests SET status=?, decided_at=?, decided_by=?, decision_note=? WHERE id=? AND registered_at IS NULL')
    .bind(next, now, who.playerId ?? who.label, noteText, id).run();
  if (next === 'approved') {
    await grantBetaPlayer(env.DB, row.player_id, now, who.playerId ?? who.label ?? 'god');
    const has = await env.DB.prepare('SELECT token_hash FROM players WHERE playerId=?').bind(row.player_id).first<{ token_hash: string | null }>();
    if (has?.token_hash) await env.DB.prepare('UPDATE invite_requests SET registered_at=? WHERE id=? AND registered_at IS NULL').bind(now, id).run();
  }
  return json({ ok: true, status: next, changed: true });
}

async function listCodes(env: InviteEnv, url: URL): Promise<Response> {
  const kind = url.searchParams.get('kind') === 'player' ? 'player' : 'special';
  const { results } = await env.DB.prepare(
    `SELECT c.*, p.nickname AS owner_nickname FROM invite_codes c LEFT JOIN players p ON p.playerId = c.owner_player_id
      WHERE c.kind=? ORDER BY c.created_at DESC LIMIT 200`,
  ).bind(kind).all<CodeRecord & { owner_nickname: string | null }>();
  return json({
    ok: true,
    codes: (results ?? []).map((c) => ({
      code: c.code, display: formatCode(c.code), kind: c.kind, ownerPlayerId: c.owner_player_id, ownerNickname: c.owner_nickname ?? '', maxUses: c.max_uses, uses: c.uses,
      expiresAt: c.expires_at, revokedAt: c.revoked_at, autoApprove: !!c.auto_approve, note: c.note, createdBy: c.created_by, createdAt: c.created_at,
    })),
  });
}

async function createCode(env: InviteEnv, b: Record<string, unknown>, who: InviteActor, now: number): Promise<Response> {
  let maxUses: number | null = null;
  if (b.maxUses != null && b.maxUses !== '') {
    maxUses = Math.floor(Number(b.maxUses));
    if (!Number.isFinite(maxUses) || maxUses < 1 || maxUses > 100000) return err(400, 'bad-max-uses');
  }
  let expiresAt: number | null = null;
  if (b.expiresAt != null && b.expiresAt !== '') {
    expiresAt = Math.floor(Number(b.expiresAt));
    if (!Number.isFinite(expiresAt) || expiresAt <= now) return err(400, 'bad-expiry');
  }
  const noteText = String(b.note ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 120);
  for (let i = 0; i < 8; i++) {
    const code = newInviteCode();
    const r = await env.DB.prepare(
      "INSERT INTO invite_codes (code, kind, owner_player_id, max_uses, expires_at, auto_approve, note, created_by, created_at) VALUES (?, 'special', ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(code) DO NOTHING",
    ).bind(code, who.playerId, maxUses, expiresAt, b.autoApprove === true ? 1 : 0, noteText, who.playerId ?? who.label, now).run();
    if ((r.meta?.changes ?? 0) > 0) return json({ ok: true, code, display: formatCode(code) });
  }
  return err(503, 'code-space-busy');
}

/** God routes. Each route asks `deny(action)` first; a non-null Response is the 403 to return. */
export async function inviteGodApi(req: Request, env: InviteEnv, path: string, who: InviteActor, deny: Deny): Promise<Response | null> {
  if (!path.startsWith('/invites')) return null;
  await ensureInviteTables(env.DB);
  const url = new URL(req.url);
  const now = Date.now();
  let blocked: Response | null;
  if (path === '/invites/requests' && req.method === 'GET') return (blocked = await deny('invites:read')) ?? listRequests(env, url);
  if (path === '/invites/referrers' && req.method === 'GET') return (blocked = await deny('invites:read')) ?? referrers(env);
  if (path === '/invites/codes' && req.method === 'GET') return (blocked = await deny('invites:read')) ?? listCodes(env, url);
  if (path === '/invites/settings' && req.method === 'GET') {
    return (blocked = await deny('invites:read')) ?? json({ ok: true, ...flagView(await waitingListFlag(env)) });
  }
  const m = /^\/invites\/requests\/([^/]+)\/(approve|reject)$/.exec(path);
  if (m && req.method === 'POST') return (blocked = await deny('invites:moderate')) ?? decide(env, decodeURIComponent(m[1]), m[2] as 'approve' | 'reject', await body(req), who, now);
  if (path === '/invites/codes' && req.method === 'POST') return (blocked = await deny('invites:manage')) ?? createCode(env, await body(req), who, now);
  const rv = /^\/invites\/codes\/([^/]+)\/revoke$/.exec(path);
  if (rv && req.method === 'POST') {
    if ((blocked = await deny('invites:manage'))) return blocked;
    const code = normalizeCode(decodeURIComponent(rv[1]));
    if (!code) return err(400, 'bad-code');
    const r = await env.DB.prepare('UPDATE invite_codes SET revoked_at=? WHERE code=? AND revoked_at IS NULL').bind(now, code).run();
    return (r.meta?.changes ?? 0) > 0 ? json({ ok: true }) : err(404, 'not-found');
  }
  if (path === '/invites/settings' && req.method === 'PUT') {
    if ((blocked = await deny('invites:manage'))) return blocked;
    const b = await body(req);
    const waitingList = parseWaitingList(b.waitingList ?? b.enabled ?? b.mode);
    if (waitingList === null) return err(400, 'bad-flag');
    await env.DB.prepare('INSERT INTO god_meta (key, value, updated_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at').bind(FLAG_KEY, waitingList ? 'on' : 'off', now).run();
    return json({ ok: true, ...flagView({ waitingList, source: 'god' }) });
  }
  return err(404, 'no such endpoint');
}
