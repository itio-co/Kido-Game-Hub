/**
 * LINE account links, multi-device tokens, merge into the first bound player, tombstones (NEG-40).
 * Merge rules are pure in src/lib/lineMerge.ts. Every merge writes a durable backup first and a log row.
 * Never store, return or log kido/LINE tokens; NES device tokens are stored as SHA-256 hashes only.
 */
import { bangkokDay, readRecord, tokenClaim } from './streak';
import { invalidatePlayers } from '../../worker/redisCache';
import { mergeGamification, mergeGamificationStatements, type Actor, type GamDb } from '../modules/gamification/server';
import { booksMergeStatements } from '../modules/books/server';
import { MERGE_RULESET, hasProgress, highestRole, itemCount, mergeEvent, mergeHome, mergeStateDoc, mergeStreak, type EventRow } from './lineMerge';
import { acceptedNickname } from './nickname';
import { allowedLinePictureUrl } from './linePicture';
import { applyReferrer, grantBetaPlayer, healBetaPlayers, openWaitingRequest, registerGate, waitingListFlag, type InviteEnv } from '../modules/invite/server';
import { findShareReferrer, setReferredByOnRegister, type ShareEnv } from '../modules/share/server';


/** Structural D1 shapes (the app tsconfig has no Workers types). */
export interface LineStatement {
  bind(...args: unknown[]): LineStatement;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  first<T = any>(): Promise<T | null>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  all<T = any>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta?: { changes?: number } }>;
}
export interface LineDb {
  prepare(query: string): LineStatement;
  batch(statements: LineStatement[]): Promise<unknown[]>;
}
export interface LineEnv { DB: LineDb }

/** Same statements as worker/migrations/006_line_login.sql (the Worker also runs them on first use). */
export const LINE_TABLES_SQL = [
  `CREATE TABLE IF NOT EXISTS player_tokens (
    token_hash  TEXT PRIMARY KEY,
    playerId    TEXT NOT NULL,
    kind        TEXT NOT NULL DEFAULT 'device',
    from_player TEXT,
    created_at  INTEGER NOT NULL,
    last_seen   INTEGER
  )`,
  'CREATE INDEX IF NOT EXISTS player_tokens_player ON player_tokens (playerId)',
  `CREATE TABLE IF NOT EXISTS player_line_links (
    line_subject  TEXT PRIMARY KEY,
    playerId      TEXT NOT NULL,
    kido_sub      TEXT,
    bound_at      INTEGER NOT NULL,
    last_login_at INTEGER,
    picture_url   TEXT
  )`,
  'CREATE INDEX IF NOT EXISTS player_line_links_player ON player_line_links (playerId)',
  `CREATE TABLE IF NOT EXISTS player_line_pending (
    ticket_hash  TEXT PRIMARY KEY,
    line_subject TEXT NOT NULL,
    kido_sub     TEXT,
    playerId     TEXT NOT NULL,
    created_at   INTEGER NOT NULL,
    expires_at   INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS player_merge_backups (
    id         TEXT PRIMARY KEY,
    merge_id   TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    data_json  TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS player_merges (
    id           TEXT PRIMARY KEY,
    line_subject TEXT NOT NULL,
    primary_id   TEXT NOT NULL,
    source_id    TEXT NOT NULL,
    kind         TEXT NOT NULL DEFAULT 'merge',
    ruleset      TEXT NOT NULL,
    backup_id    TEXT,
    summary_json TEXT,
    started_at   INTEGER NOT NULL,
    finished_at  INTEGER
  )`,
  'CREATE INDEX IF NOT EXISTS player_merges_primary ON player_merges (primary_id)',
  'CREATE INDEX IF NOT EXISTS player_merges_source ON player_merges (source_id)',
  'CREATE INDEX IF NOT EXISTS player_line_pending_player ON player_line_pending (playerId)',
  'CREATE INDEX IF NOT EXISTS player_line_links_kido ON player_line_links (kido_sub)',
  `CREATE TABLE IF NOT EXISTS line_signup_pending (
    ticket_hash     TEXT PRIMARY KEY,
    line_subject    TEXT NOT NULL,
    kido_sub        TEXT NOT NULL,
    suggested_name  TEXT NOT NULL DEFAULT '',
    created_at      INTEGER NOT NULL,
    expires_at      INTEGER NOT NULL
  )`,
];
/** 023_player_merge_admin.sql adds the last two (who ran an admin merge, and why); the Worker tolerates the migration not being applied yet. */
export const LINE_COLUMNS_SQL = [
  'ALTER TABLE players ADD COLUMN merged_into TEXT',
  'ALTER TABLE players ADD COLUMN merged_at INTEGER',
  'ALTER TABLE player_merges ADD COLUMN actor_player_id TEXT',
  'ALTER TABLE player_merges ADD COLUMN reason TEXT',
  'ALTER TABLE player_line_links ADD COLUMN picture_url TEXT',
];

let ensured = false;
export function resetLineEnsure(): void { ensured = false; }
export async function ensureLineTables(db: LineDb): Promise<void> {
  if (ensured) return;
  for (const sql of LINE_TABLES_SQL) await db.prepare(sql).run();
  for (const sql of LINE_COLUMNS_SQL) {
    try { await db.prepare(sql).run(); } catch (e) { if (!/duplicate column/i.test(String((e as Error)?.message ?? e))) throw e; }
  }
  ensured = true;
}


const SIGNUP_MS = 10 * 60 * 1000;

export type LineSignupStart = { ticket: string; suggestedName: string };

/** After a LINE code is traded: stash the identity so the player can confirm a display name. The auth code is already used. */
export async function beginLineSignup(env: LineEnv, input: { subject: string; kidoSub: string; displayName?: string }, now = Date.now()): Promise<LineSignupStart> {
  const db = env.DB;
  await ensureLineTables(db);
  const ticket = newToken();
  const suggested = input.displayName ?? '';
  await db.prepare('INSERT INTO line_signup_pending (ticket_hash, line_subject, kido_sub, suggested_name, created_at, expires_at) VALUES (?,?,?,?,?,?)')
    .bind(await sha256Hex(ticket), input.subject, input.kidoSub, suggested, now, now + SIGNUP_MS).run();
  return { ticket, suggestedName: suggested };
}

export type LineSignupResult =
  | { status: 'adopted'; playerId: string; token: string; nickname: string; waiting?: boolean }
  | { status: 'error'; error: string; httpStatus: number };

/** Finish a pending LINE signup with a required display name. Invite or challenge origin grants beta_player. */
export async function completeLineSignup(
  env: LineEnv & InviteEnv & ShareEnv,
  ticket: string,
  nickname: string,
  opts: { invite?: unknown; referredBy?: unknown } = {},
  now = Date.now(),
): Promise<LineSignupResult> {
  const db = env.DB;
  await ensureLineTables(db);
  const nick = acceptedNickname(nickname);
  if (!nick) return { status: 'error', error: 'bad nickname', httpStatus: 400 };
  const hash = await sha256Hex(ticket);
  const row = await db.prepare('SELECT line_subject, kido_sub, expires_at FROM line_signup_pending WHERE ticket_hash=?')
    .bind(hash).first<{ line_subject: string; kido_sub: string; expires_at: number }>();
  if (!row) return { status: 'error', error: 'unknown', httpStatus: 404 };
  if (row.expires_at < now) {
    await db.prepare('DELETE FROM line_signup_pending WHERE ticket_hash=?').bind(hash).run();
    return { status: 'error', error: 'ticket-expired', httpStatus: 410 };
  }
  const existing = await linkFor(db, row.line_subject);
  if (existing) {
    // The LINE account already has a player (e.g. a ticket issued before returning players were recognised,
    // or linked from another device meanwhile): sign in as that player instead of failing.
    await db.prepare('DELETE FROM line_signup_pending WHERE ticket_hash=?').bind(hash).run();
    const p = await snapshotPlayer(db, existing.playerId);
    return { status: 'adopted', playerId: existing.playerId, token: await mintDeviceToken(db, existing.playerId, 'line', now), nickname: String(p.player?.nickname ?? '') };
  }
  await healBetaPlayers(env.DB as InviteEnv['DB'], now);
  const playerId = crypto.randomUUID();
  const token = newToken();
  const tokenHash = await sha256Hex(token);
  await db.prepare(
    "INSERT INTO players (playerId, nickname, token_hash, role, created_at, last_seen, role_updated_at, role_updated_by) VALUES (?,?,?, 'player',?,?,?,?)",
  ).bind(playerId, nick, tokenHash, now, now, now, 'line').run();
  await db.prepare('INSERT INTO player_line_links (line_subject, playerId, kido_sub, bound_at, last_login_at) VALUES (?,?,?,?,?) ON CONFLICT(line_subject) DO NOTHING')
    .bind(row.line_subject, playerId, row.kido_sub, now, now).run();
  const after = await linkFor(db, row.line_subject);
  if (after?.playerId !== playerId) {
    await db.prepare('DELETE FROM players WHERE playerId=? AND token_hash=?').bind(playerId, tokenHash).run();
    await db.prepare('DELETE FROM line_signup_pending WHERE ticket_hash=?').bind(hash).run();
    return { status: 'error', error: 'already-linked', httpStatus: 409 };
  }
  const challenge = await findShareReferrer(env, opts.referredBy);
  const gate = await registerGate(env, { playerId, invite: opts.invite, ticket: undefined, challenge }, now);
  const flag = await waitingListFlag(env);
  const waiting = flag.waitingList && !gate.allow;
  if (gate.allow && gate.grantBeta) {
    await grantBetaPlayer(env.DB, playerId, now, 'line');
    await applyReferrer(env, playerId, gate.referrer, now);
    await setReferredByOnRegister(env, playerId, opts.referredBy);
  } else if (!flag.waitingList) {
    await grantBetaPlayer(env.DB, playerId, now, 'line');
  } else {
    await db.prepare("UPDATE players SET role_updated_by='line-waiting' WHERE playerId=?").bind(playerId).run();
    await openWaitingRequest(env, playerId, nick, now);
  }
  await db.prepare('DELETE FROM line_signup_pending WHERE ticket_hash=?').bind(hash).run();
  return { status: 'adopted', playerId, token, nickname: nick, waiting: waiting || undefined };
}

async function sha256Hex(s: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  return [...d].map((b) => b.toString(16).padStart(2, '0')).join('');
}
function newToken(): string {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
const newId = (p: string) => `${p}-${Date.now().toString(36)}-${[...crypto.getRandomValues(new Uint8Array(6))].map((b) => b.toString(16).padStart(2, '0')).join('')}`;

/**
 * Extra device tokens (LINE sign-in on another device, or a merged player's old token redirected to its primary).
 * Missing table = no match: databases before the migration keep working with players.token_hash alone.
 */
export async function extraTokenPlayer(db: LineDb, tokenHash: string): Promise<{ playerId: string; kind: string } | null> {
  try {
    return await db.prepare('SELECT playerId, kind FROM player_tokens WHERE token_hash=?').bind(tokenHash).first();
  } catch { return null; }
}

/** Mint an additional device token for `pid` without evicting its other devices. Returns the plaintext once. */
export async function mintDeviceToken(db: LineDb, pid: string, kind = 'line', now = Date.now()): Promise<string> {
  const token = newToken();
  await db.prepare('INSERT INTO player_tokens (token_hash, playerId, kind, from_player, created_at, last_seen) VALUES (?,?,?,NULL,?,?)')
    .bind(await sha256Hex(token), pid, kind, now, now).run();
  return token;
}

/**
 * Revoke only this device's session token. Other devices and the LINE link stay.
 * A primary `players.token_hash` is replaced with a discarded hash (non-null, so the
 * player id cannot be re-registered); an extra `player_tokens` row is deleted.
 * Returns false when the token matches no session.
 */
export async function revokeOwnToken(db: LineDb, token: string, now = Date.now()): Promise<boolean> {
  if (!token) return false;
  const h = await sha256Hex(token);
  let changed = false;
  const row = await db.prepare('SELECT playerId FROM players WHERE token_hash=?').bind(h).first<{ playerId: string }>();
  if (row?.playerId) {
    const discarded = await sha256Hex(newToken());
    await db.prepare('UPDATE players SET token_hash=?, last_seen=? WHERE playerId=? AND token_hash=?').bind(discarded, now, row.playerId, h).run();
    changed = true;
  }
  try {
    const extra = await db.prepare('SELECT playerId FROM player_tokens WHERE token_hash=?').bind(h).first<{ playerId: string }>();
    if (extra?.playerId) {
      await db.prepare('DELETE FROM player_tokens WHERE token_hash=?').bind(h).run();
      changed = true;
    }
  } catch { /* table missing on pre-NEG-40 databases */ }
  return changed;
}

type PlayerRow = { playerId: string; nickname: string; role: string | null; merged_into: string | null; token_hash: string | null };

export async function playerRow(db: LineDb, pid: string): Promise<PlayerRow | null> {
  return db.prepare('SELECT playerId, nickname, role, merged_into, token_hash FROM players WHERE playerId=?').bind(pid).first();
}
async function linkFor(db: LineDb, subject: string): Promise<{ line_subject: string; playerId: string; bound_at: number } | null> {
  return db.prepare('SELECT line_subject, playerId, bound_at FROM player_line_links WHERE line_subject=?').bind(subject).first();
}
export async function linkOfPlayer(db: LineDb, pid: string): Promise<{ line_subject: string; playerId: string; bound_at: number; last_login_at: number | null } | null> {
  return db.prepare('SELECT line_subject, playerId, bound_at, last_login_at FROM player_line_links WHERE playerId=?').bind(pid).first();
}

/** Everything a merge reads and backs up for one player. */
export async function snapshotPlayer(db: LineDb, pid: string) {
  const player = await db.prepare('SELECT playerId, nickname, created_at, last_seen, role, merged_into, merged_at FROM players WHERE playerId=?').bind(pid).first();
  const state = await db.prepare('SELECT schema_version, state_json, rev, updated_at FROM player_state WHERE playerId=?').bind(pid).first();
  const home = await db.prepare('SELECT schema_version, room_json, rev, updated_at FROM player_home WHERE playerId=?').bind(pid).first();
  const events = (await db.prepare('SELECT eventId, status, progress_json, started_at, completed_at, updated_at FROM player_events WHERE playerId=?').bind(pid).all()).results;
  let streak: any = null;
  try { streak = await db.prepare('SELECT record_json, rev FROM player_streak WHERE playerId=?').bind(pid).first(); } catch { streak = null; }
  const runs = (await db.prepare('SELECT sessionId FROM runs WHERE playerId=?').bind(pid).all()).results.map((r: any) => r.sessionId);
  const parse = (s: unknown) => { try { return JSON.parse(String(s)); } catch { return null; } };
  return {
    player, state, home, events, streak, runs,
    stateDoc: state ? parse(state.state_json) : null,
    homeDoc: home ? parse(home.room_json) : null,
    streakRec: streak ? parse(streak.record_json) : null,
    eventRows: events.map((e: any) => ({ eventId: e.eventId, status: e.status, progress: parse(e.progress_json) ?? {}, started_at: e.started_at, completed_at: e.completed_at })) as EventRow[],
  };
}
export type Snap = Awaited<ReturnType<typeof snapshotPlayer>>;
export const progressOf = (s: Snap) => hasProgress({ state: s.stateDoc, streak: s.streakRec, runs: s.runs.length, events: s.eventRows.length });

export function summaryOf(s: Snap) {
  const rec = readRecord(s.streakRec);
  return { playerId: String(s.player?.playerId ?? ''), nickname: String(s.player?.nickname ?? ''), streak: rec.count, best: rec.best, items: itemCount(s.stateDoc), runs: s.runs.length };
}

export type SessionResult =
  | { status: 'bound' | 'same'; playerId: string }
  | { status: 'adopted'; playerId: string; token: string; nickname: string; waiting?: boolean }
  | { status: 'merge-needed'; ticket: string; preview: MergePreview }
  | { status: 'error'; error: string; httpStatus: number };

export type MergePreview = {
  primary: ReturnType<typeof summaryOf>;
  source: ReturnType<typeof summaryOf>;
  result: { streak: number; best: number; items: number };
};

const TICKET_MS = 10 * 60 * 1000;
/** Expired LINE merge tickets stay this long (they are the evidence the admin duplicates list reads). */
const TICKET_KEEP_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * After a verified LINE sign-in. `local` is the caller's NES player (already resolved through tombstones), or null.
 * - Unbound: bind `local` as the first player.
 * - Bound to `local`: nothing to do.
 * - Bound elsewhere, `local` has no progress (or there is no local player): this device adopts the primary.
 * - Bound elsewhere, the primary has no progress but `local` does: `local` becomes the primary (empty primary folded in).
 * - Both have progress: return a preview and a 10-minute merge ticket for the confirm sheet.
 */
export async function saveLinePicture(db: LineDb, subject: string, url: string | null | undefined): Promise<void> {
  const allowed = allowedLinePictureUrl(url);
  if (!allowed) return;
  try {
    await db.prepare('UPDATE player_line_links SET picture_url=? WHERE line_subject=?').bind(allowed, subject).run();
  } catch { /* picture_url column not migrated yet */ }
}

export async function lineSession(env: LineEnv, subject: string, kidoSub: string, local: string | null, now = Date.now(), pictureUrl: string | null = null): Promise<SessionResult> {
  const db = env.DB;
  await ensureLineTables(db);
  const link = await linkFor(db, subject);
  if (!link) {
    if (!local) {
      // A brand-new LINE login must pick a display name first (beginLineSignup / completeLineSignup).
      return { status: 'error', error: 'need-name', httpStatus: 400 };
    }
    const other = await linkOfPlayer(db, local);
    if (other) return { status: 'error', error: 'linked-to-other-line', httpStatus: 409 };
    await db.prepare('INSERT INTO player_line_links (line_subject, playerId, kido_sub, bound_at, last_login_at) VALUES (?,?,?,?,?) ON CONFLICT(line_subject) DO NOTHING')
      .bind(subject, local, kidoSub, now, now).run();
    const after = await linkFor(db, subject);
    if (after?.playerId === local) { await saveLinePicture(db, subject, pictureUrl); return { status: 'bound', playerId: local }; }
    return lineSession(env, subject, kidoSub, local, now, pictureUrl); // lost a race: someone bound first
  }
  const primary = link.playerId;
  await db.prepare('UPDATE player_line_links SET last_login_at=?, kido_sub=COALESCE(kido_sub, ?) WHERE line_subject=?').bind(now, kidoSub, subject).run();
  await saveLinePicture(db, subject, pictureUrl);
  if (local === primary) return { status: 'same', playerId: primary };
  const p = await snapshotPlayer(db, primary);
  if (!local) return { status: 'adopted', playerId: primary, token: await mintDeviceToken(db, primary, 'line', now), nickname: String(p.player?.nickname ?? '') };
  const l = await snapshotPlayer(db, local);
  if (!progressOf(l)) return { status: 'adopted', playerId: primary, token: await mintDeviceToken(db, primary, 'line', now), nickname: String(p.player?.nickname ?? '') };
  if (!progressOf(p)) {
    // Empty primary exception: the real save keeps its id; the empty first player folds into it.
    await mergePlayers(env, subject, local, primary, 'empty-primary', now);
    await db.prepare('UPDATE player_line_links SET playerId=? WHERE line_subject=?').bind(local, subject).run();
    return { status: 'bound', playerId: local };
  }
  const ticket = newToken();
  await db.prepare('INSERT INTO player_line_pending (ticket_hash, line_subject, kido_sub, playerId, created_at, expires_at) VALUES (?,?,?,?,?,?)')
    .bind(await sha256Hex(ticket), subject, kidoSub, local, now, now + TICKET_MS).run();
  const ps = summaryOf(p), ls = summaryOf(l);
  const rec = mergeStreak([{ rec: p.streakRec, primary: true }, { rec: l.streakRec, primary: false }], bangkokDay(now));
  const items = itemCount(mergeStateDoc(p.stateDoc, l.stateDoc));
  return { status: 'merge-needed', ticket, preview: { primary: ps, source: ls, result: { streak: rec.count, best: rec.best, items } } };
}

/** Confirm a merge from the sheet. The ticket proves the verified LINE subject for this exact source player. */
export async function confirmMerge(env: LineEnv, ticket: string, local: string, now = Date.now()): Promise<{ ok: true; playerId: string; token: string; nickname: string } | { ok: false; error: string; status: number }> {
  const db = env.DB;
  await ensureLineTables(db);
  const h = await sha256Hex(String(ticket || ''));
  const row = await db.prepare('SELECT line_subject, playerId, expires_at FROM player_line_pending WHERE ticket_hash=?').bind(h).first<{ line_subject: string; playerId: string; expires_at: number }>();
  if (!row || row.expires_at < now) return { ok: false, error: 'ticket-expired', status: 410 };
  if (row.playerId !== local) return { ok: false, error: 'ticket-player', status: 403 };
  const link = await linkFor(db, row.line_subject);
  if (!link) return { ok: false, error: 'not-linked', status: 409 };
  await mergePlayers(env, row.line_subject, link.playerId, local, 'merge', now);
  await db.prepare('DELETE FROM player_line_pending WHERE ticket_hash=? OR expires_at<?').bind(h, now - TICKET_KEEP_MS).run();
  const p = await playerRow(db, link.playerId);
  return { ok: true, playerId: link.playerId, token: await mintDeviceToken(db, link.playerId, 'line', now), nickname: String(p?.nickname ?? '') };
}

/** Admin merge options. `nickname` picks whose display name the primary keeps (default: the primary's, unless it is empty). */
export type MergeOpts = { actor?: Actor; reason?: string; nickname?: 'primary' | 'source' };

/** Player-owned tables outside the document/run/gamification set that follow a merge: [table, player column]. Only those present are moved. */
export const MOVED_TABLES: [string, string][] = [
  ['win_reports', 'playerId'], ['shares', 'player_id'], ['share_visits', 'player_id'], ['share_conversions', 'player_id'],
  ['god_wishes', 'player_id'], ['books_api_calls', 'player_id'],
];

/** The MOVED_TABLES that exist in this database with their column (an older database simply lacks some). */
export async function presentMovedTables(db: LineDb): Promise<[string, string][]> {
  const out: [string, string][] = [];
  for (const [t, c] of MOVED_TABLES) {
    const r = await db.prepare('SELECT 1 AS ok FROM pragma_table_info(?) WHERE name=?').bind(t, c).first();
    if (r) out.push([t, c]);
  }
  return out;
}
export async function hasTable(db: LineDb, name: string): Promise<boolean> {
  return !!(await db.prepare("SELECT 1 AS ok FROM sqlite_master WHERE type='table' AND name=?").bind(name).first());
}

/**
 * Merge `sourceId` into `primaryId`: backup, merged documents, runs moved, tokens redirected, source tombstoned, log row.
 * Idempotent: a source already tombstoned into this primary is a no-op.
 * kind 'admin' (God, users:merge): the primary id is whatever the admin chose; when the primary has no progress and the source has,
 * the source's save and home are the document base (so an empty primary cannot overwrite them); the LINE link and any pending
 * tickets move to the primary; created_at keeps the earliest; the other player-owned tables (MOVED_TABLES, player_metrics) move;
 * gamification statements join the same batch (one transaction) with the admin as actor.
 */
export async function mergePlayers(env: LineEnv, subject: string, primaryId: string, sourceId: string, kind = 'merge', now = Date.now(), opts: MergeOpts = {}): Promise<{ mergeId: string | null; noop: boolean }> {
  const db = env.DB;
  await ensureLineTables(db);
  if (primaryId === sourceId) return { mergeId: null, noop: true };
  const src = await playerRow(db, sourceId);
  if (!src) throw new Error('source missing');
  if (src.merged_into === primaryId) return { mergeId: null, noop: true };
  if (src.merged_into) throw new Error('source already merged elsewhere');
  const p = await snapshotPlayer(db, primaryId);
  const s = await snapshotPlayer(db, sourceId);
  const admin = kind === 'admin';
  const mergeId = newId('m');
  const backupId = newId('b');
  const strip = (x: Snap) => ({ player: x.player, state: x.state, home: x.home, events: x.events, streak: x.streak, runs: x.runs });
  // 1. Durable backup before any write.
  await db.prepare('INSERT INTO player_merge_backups (id, merge_id, created_at, data_json) VALUES (?,?,?,?)')
    .bind(backupId, mergeId, now, JSON.stringify({ ruleset: MERGE_RULESET, primary: strip(p), source: strip(s) })).run();
  await db.prepare('INSERT INTO player_merges (id, line_subject, primary_id, source_id, kind, ruleset, backup_id, summary_json, started_at, finished_at, actor_player_id, reason) VALUES (?,?,?,?,?,?,?,?,?,NULL,?,?)')
    .bind(mergeId, subject, primaryId, sourceId, kind, MERGE_RULESET, backupId, null, now, opts.actor?.playerId ?? null, opts.reason ?? null).run();

  const today = bangkokDay(now);
  // Document base: the primary, except an admin merge into an empty primary whose source has progress (the source's save must survive).
  const sourceBase = admin && !progressOf(p) && progressOf(s);
  const [base, other] = sourceBase ? [s, p] : [p, s];
  const stateDoc = mergeStateDoc(base.stateDoc, other.stateDoc);
  const homeDoc = mergeHome(base.homeDoc, other.homeDoc);
  const streakRec = mergeStreak([{ rec: base.streakRec, primary: true }, { rec: other.streakRec, primary: false }], today);
  const role = highestRole([p.player?.role, s.player?.role]);
  const stmts: LineStatement[] = [];
  stmts.push(db.prepare(
    `INSERT INTO player_state (playerId, schema_version, state_json, rev, updated_at) VALUES (?,1,?,1,?)
     ON CONFLICT(playerId) DO UPDATE SET state_json=excluded.state_json, rev=player_state.rev+1, updated_at=excluded.updated_at`,
  ).bind(primaryId, JSON.stringify(stateDoc), now));
  if (homeDoc) stmts.push(db.prepare(
    `INSERT INTO player_home (playerId, schema_version, room_json, rev, updated_at) VALUES (?,1,?,1,?)
     ON CONFLICT(playerId) DO UPDATE SET room_json=excluded.room_json, rev=player_home.rev+1, updated_at=excluded.updated_at`,
  ).bind(primaryId, JSON.stringify(homeDoc), now));
  const ids = new Set([...p.eventRows.map((e) => e.eventId), ...s.eventRows.map((e) => e.eventId)]);
  for (const id of ids) {
    const e = mergeEvent(base.eventRows.find((x) => x.eventId === id), other.eventRows.find((x) => x.eventId === id));
    if (!e) continue;
    stmts.push(db.prepare(
      `INSERT INTO player_events (playerId,eventId,status,progress_json,started_at,completed_at,updated_at) VALUES (?,?,?,?,?,?,?)
       ON CONFLICT(playerId,eventId) DO UPDATE SET status=excluded.status, progress_json=excluded.progress_json, started_at=excluded.started_at, completed_at=excluded.completed_at, updated_at=excluded.updated_at`,
    ).bind(primaryId, id, e.status, JSON.stringify(e.progress), e.started_at, e.completed_at, now));
  }
  const claim = tokenClaim(streakRec);
  stmts.push(db.prepare(
    `INSERT INTO player_streak (playerId, record_json, streak_count, best, last_day, rev, updated_at) VALUES (?,?,?,?,?,1,?)
     ON CONFLICT(playerId) DO UPDATE SET record_json=excluded.record_json, streak_count=excluded.streak_count, best=excluded.best, last_day=excluded.last_day, rev=player_streak.rev+1, updated_at=excluded.updated_at`,
  ).bind(primaryId, JSON.stringify(streakRec), streakRec.count, streakRec.best, claim.date || null, now));
  stmts.push(db.prepare('UPDATE runs SET playerId=? WHERE playerId=?').bind(primaryId, sourceId));
  // Old devices of the source keep authenticating, now as the primary (the client follows x-nes-player-id).
  if (src.token_hash) stmts.push(db.prepare("INSERT INTO player_tokens (token_hash, playerId, kind, from_player, created_at, last_seen) VALUES (?,?,'merged',?,?,NULL) ON CONFLICT(token_hash) DO UPDATE SET playerId=excluded.playerId, from_player=excluded.from_player").bind(src.token_hash, primaryId, sourceId, now));
  stmts.push(db.prepare("UPDATE player_tokens SET playerId=?, from_player=COALESCE(from_player, ?), kind=CASE WHEN kind='device' THEN 'merged' ELSE kind END WHERE playerId=?").bind(primaryId, sourceId, sourceId));
  stmts.push(db.prepare('UPDATE players SET token_hash=NULL, merged_into=?, merged_at=? WHERE playerId=? AND merged_into IS NULL').bind(primaryId, now, sourceId));
  // Tombstones that pointed at the source now point straight at the primary.
  stmts.push(db.prepare('UPDATE players SET merged_into=? WHERE merged_into=?').bind(primaryId, sourceId));
  stmts.push(db.prepare('UPDATE players SET role=?, last_seen=? WHERE playerId=?').bind(role, now, primaryId));
  // LINE merge keeps the link that triggered it where it is; an admin merge hands every link and pending ticket to the primary.
  if (admin) {
    stmts.push(db.prepare('UPDATE player_line_links SET playerId=? WHERE playerId=?').bind(primaryId, sourceId));
    stmts.push(db.prepare('UPDATE player_line_pending SET playerId=? WHERE playerId=?').bind(primaryId, sourceId));
    stmts.push(db.prepare('UPDATE players SET created_at=MIN(created_at, ?) WHERE playerId=?').bind(Number(s.player?.created_at ?? now), primaryId));
    const useSource = opts.nickname === 'source' || !String(p.player?.nickname ?? '').trim();
    if (useSource && String(s.player?.nickname ?? '').trim()) stmts.push(db.prepare('UPDATE players SET nickname=? WHERE playerId=?').bind(String(s.player?.nickname), primaryId));
  } else {
    stmts.push(db.prepare('UPDATE player_line_links SET playerId=? WHERE playerId=? AND line_subject<>?').bind(primaryId, sourceId, subject));
  }
  // Win reports, shares and their visits/conversions, wishes and Books API usage follow the player (their ids are globally unique, so nothing collides).
  const movedRows: Record<string, number> = {};
  for (const [t, c] of await presentMovedTables(db)) {
    const n = await db.prepare(`SELECT count(*) AS n FROM ${t} WHERE ${c}=?`).bind(sourceId).first<{ n: number }>();
    movedRows[t] = Number(n?.n ?? 0);
    stmts.push(db.prepare(`UPDATE ${t} SET ${c}=? WHERE ${c}=?`).bind(primaryId, sourceId));
  }
  // player_metrics (migration 021, when present): admin merge keeps the larger value per metric, with its run_key. Before the gamification statements.
  if (admin && (await hasTable(db, 'player_metrics'))) {
    stmts.push(db.prepare(
      `INSERT INTO player_metrics (player_id, metric_key, value, run_key, updated_at)
       SELECT ?, metric_key, value, run_key, ? FROM player_metrics WHERE player_id=? AND true
       ON CONFLICT(player_id, metric_key) DO UPDATE SET value=excluded.value, run_key=excluded.run_key, updated_at=excluded.updated_at WHERE excluded.value > player_metrics.value`,
    ).bind(primaryId, now, sourceId));
    stmts.push(db.prepare('DELETE FROM player_metrics WHERE player_id=?').bind(sourceId));
  }
  // Books library rows (books 2.0.0) move to the primary; the same Google volume is folded into one row.
  stmts.push(...((await booksMergeStatements(db as never, primaryId, sourceId, now)) as unknown as LineStatement[]));
  const summary = {
    before: { primary: summaryOf(p), source: summaryOf(s) },
    after: { streak: streakRec.count, best: streakRec.best, totalWins: streakRec.totalWins, items: itemCount(stateDoc), runsMoved: s.runs.length, role },
    ...(admin ? { docBase: sourceBase ? 'source' : 'primary', moved: movedRows, nickname: opts.nickname ?? 'primary' } : {}),
  };
  stmts.push(db.prepare('UPDATE player_merges SET summary_json=?, finished_at=? WHERE id=?').bind(JSON.stringify(summary), now, mergeId));
  if (admin) {
    // One transaction: documents, runs, tokens, tombstones and every gamification row move together or not at all.
    const reason = opts.reason ? `Admin merge of ${sourceId.slice(0, 8)}: ${opts.reason}` : `Admin merge of ${sourceId.slice(0, 8)}`;
    stmts.push(...((await mergeGamificationStatements(db as unknown as GamDb, primaryId, sourceId, mergeId, now, opts.actor, reason)) as unknown as LineStatement[]));
    await db.batch(stmts);
    await invalidatePlayers(primaryId, sourceId);
    return { mergeId, noop: false };
  }
  await db.batch(stmts);
  // 0.8.7 gamification: evidence, awards and coins follow the player (origin_player_id keeps the earner). Separate
  // batch after player_merges exists (the append-only triggers check it); a failure is logged, never blocks the merge.
  try {
    await mergeGamification(db as unknown as GamDb, primaryId, sourceId, mergeId, now);
  } catch (e) {
    console.warn('gamification merge skipped', e instanceof Error ? e.message : 'error');
  }
  await invalidatePlayers(primaryId, sourceId);
  return { mergeId, noop: false };
}

/** Settings view of this player's LINE link. Unlink is allowed only while nothing was ever merged into it. */
export async function lineStatus(env: LineEnv, pid: string): Promise<{ linked: boolean; boundAt: number | null; merges: number; canUnlink: boolean }> {
  await ensureLineTables(env.DB);
  const link = await linkOfPlayer(env.DB, pid);
  if (!link) return { linked: false, boundAt: null, merges: 0, canUnlink: false };
  const n = await env.DB.prepare('SELECT count(*) AS n FROM player_merges WHERE line_subject=?').bind(link.line_subject).first<{ n: number }>();
  const merges = Number(n?.n ?? 0);
  return { linked: true, boundAt: link.bound_at, merges, canUnlink: merges === 0 };
}

export async function lineUnlink(env: LineEnv, pid: string): Promise<{ ok: boolean; error?: string }> {
  const st = await lineStatus(env, pid);
  if (!st.linked) return { ok: true };
  if (!st.canUnlink) return { ok: false, error: 'merged' };
  await env.DB.prepare('DELETE FROM player_line_links WHERE playerId=? AND NOT EXISTS (SELECT 1 FROM player_merges m WHERE m.line_subject=player_line_links.line_subject)').bind(pid).run();
  return { ok: true };
}

/** Mask a LINE subject for lists: first 4 and last 3 characters. */
export const maskSubject = (s: string) => (s.length > 9 ? `${s.slice(0, 4)}…${s.slice(-3)}` : '…');

/** God admin view: links, tombstones and the merge log (no tokens, no backups' contents). */
export async function godLineOverview(env: LineEnv): Promise<Record<string, unknown>> {
  await ensureLineTables(env.DB);
  const links = (await env.DB.prepare(
    `SELECT l.line_subject, l.playerId, l.bound_at, l.last_login_at, p.nickname,
       (SELECT count(*) FROM player_tokens t WHERE t.playerId=l.playerId) AS devices,
       (SELECT count(*) FROM players x WHERE x.merged_into=l.playerId) AS tombstones
     FROM player_line_links l LEFT JOIN players p ON p.playerId=l.playerId ORDER BY l.bound_at DESC LIMIT 200`,
  ).all()).results.map((r: any) => ({ ...r, line_subject: maskSubject(String(r.line_subject)) }));
  const tombstones = (await env.DB.prepare(
    `SELECT x.playerId, x.nickname, x.merged_into, x.merged_at, p.nickname AS primary_nickname
     FROM players x LEFT JOIN players p ON p.playerId=x.merged_into WHERE x.merged_into IS NOT NULL ORDER BY x.merged_at DESC LIMIT 200`,
  ).all()).results;
  const merges = (await env.DB.prepare(
    'SELECT id, line_subject, primary_id, source_id, kind, ruleset, backup_id, summary_json, started_at, finished_at FROM player_merges ORDER BY started_at DESC LIMIT 200',
  ).all()).results.map((r: any) => ({ ...r, line_subject: maskSubject(String(r.line_subject)), summary: r.summary_json ? JSON.parse(r.summary_json) : null, summary_json: undefined }));
  return { links, tombstones, merges };
}

/** God player detail: this player's link (full subject on detail), tombstone state and merges touching it. */
export async function godLinePlayer(env: LineEnv, pid: string): Promise<Record<string, unknown> | null> {
  try {
    await ensureLineTables(env.DB);
    const link = await linkOfPlayer(env.DB, pid);
    const me = await env.DB.prepare('SELECT merged_into, merged_at FROM players WHERE playerId=?').bind(pid).first();
    const sources = (await env.DB.prepare('SELECT playerId, nickname, merged_at FROM players WHERE merged_into=? ORDER BY merged_at').bind(pid).all()).results;
    const merges = (await env.DB.prepare('SELECT id, primary_id, source_id, kind, backup_id, summary_json, started_at, finished_at FROM player_merges WHERE primary_id=? OR source_id=? ORDER BY started_at DESC LIMIT 50').bind(pid, pid).all()).results
      .map((r: any) => ({ ...r, summary: r.summary_json ? JSON.parse(r.summary_json) : null, summary_json: undefined }));
    const devices = await env.DB.prepare('SELECT count(*) AS n FROM player_tokens WHERE playerId=?').bind(pid).first<{ n: number }>();
    return { link, mergedInto: me?.merged_into ?? null, mergedAt: me?.merged_at ?? null, sources, merges, extraDevices: Number(devices?.n ?? 0) };
  } catch { return null; }
}
