/**
 * Daily streak storage for the Worker. Rules live in src/lib/streak.ts; this file loads/saves
 * the per-player record in D1 and seals the client token. See docs/online-leaderboard.md.
 */
import { applyCheckin, applyWinTotal, bangkokDay, readRecord, tokenClaim, viewOf, type StreakRecord, type StreakView } from '../src/lib/streak';
import { checkStreak, sealStreak, type TokenCheck } from './streakToken';
import { readWorkerSecret } from '../src/lib/workerSecret';
import { recordStreakEvidence, type DaySource, type GamDb, type Unlock } from '../src/modules/gamification/server';
import { version as APP_VERSION } from '../package.json';

export interface StreakEnv {
  DB: D1Database;
  STREAK_TOKEN_KEY?: string;
  STREAK_TOKEN_KEY_STORE?: { get(): Promise<string | null | undefined> };
}

export type StreakReply = {
  view: StreakView; token: string | null; check: TokenCheck; counted: boolean; refilled: boolean; batteryGranted: boolean;
  /** 0.8.7 gamification: achievements this win completed (e.g. a 7-day block paying Streak Coins). */
  unlocks?: Unlock[];
};

export const STREAK_TABLE_SQL = `CREATE TABLE IF NOT EXISTS player_streak (
  playerId     TEXT PRIMARY KEY,
  record_json  TEXT NOT NULL,
  streak_count INTEGER NOT NULL DEFAULT 0,
  best         INTEGER NOT NULL DEFAULT 0,
  last_day     TEXT,
  rev          INTEGER NOT NULL DEFAULT 0,
  updated_at   INTEGER NOT NULL
)`;

let ensured = false;
/** Databases created before 0.6.39 get the table on first use (same SQL as schema.sql / migrations/003_streak.sql). */
async function ensureTable(env: StreakEnv): Promise<void> {
  if (ensured) return;
  await env.DB.prepare(STREAK_TABLE_SQL).run();
  ensured = true;
}

async function load(env: StreakEnv, pid: string): Promise<{ rec: StreakRecord; rev: number }> {
  await ensureTable(env);
  const row = await env.DB.prepare('SELECT record_json, rev FROM player_streak WHERE playerId=?').bind(pid).first<{ record_json: string; rev: number }>();
  if (!row) return { rec: readRecord(null), rev: 0 };
  let parsed: unknown = null;
  try { parsed = JSON.parse(row.record_json); } catch { parsed = null; }
  return { rec: readRecord(parsed), rev: row.rev };
}

async function seal(env: StreakEnv, pid: string, rec: StreakRecord): Promise<string | null> {
  const key = await readWorkerSecret(env, 'STREAK_TOKEN_KEY');
  if (!key) return null;
  return sealStreak(key, { pid, ...tokenClaim(rec) });
}

/** Board view plus a fresh token for the stored record. Writes nothing. */
export async function streakRead(env: StreakEnv, pid: string, clientToken: unknown, now = Date.now()): Promise<StreakReply> {
  const { rec } = await load(env, pid);
  const key = await readWorkerSecret(env, 'STREAK_TOKEN_KEY');
  const check = await checkStreak(key, clientToken, { pid, ...tokenClaim(rec) });
  return { view: viewOf(rec, bangkokDay(now)), token: await seal(env, pid, rec), check, counted: false, refilled: false, batteryGranted: false };
}

/**
 * Daily check-in for `pid` at server time `now` (nes-streak-daily-checkin): counts today's streak day when the
 * registered player enters the app, at most once per Bangkok day. The client token is checked against the stored
 * record and only reported: the server record is always the one that counts. Optimistic rev, retried twice.
 * When today is already counted and nothing settled, nothing is written.
 * A check-in has no win or run behind it, so its evidence day is stored as a backfill-style row (no source row),
 * which the streak_days CHECK allows without a migration; achievements still read it as a counted day.
 */
export async function streakWin(env: StreakEnv, pid: string, clientToken: unknown, now = Date.now(), source: DaySource = {}): Promise<StreakReply> {
  const today = bangkokDay(now);
  for (let attempt = 0; attempt < 3; attempt++) {
    const { rec, rev } = await load(env, pid);
    const key = await readWorkerSecret(env, 'STREAK_TOKEN_KEY');
    const check = await checkStreak(key, clientToken, { pid, ...tokenClaim(rec) });
    const out = applyCheckin(rec, today);
    const next = out.record;
    const claim = tokenClaim(next);
    if (JSON.stringify(next) === JSON.stringify(rec)) {
      return { view: viewOf(next, today), token: await seal(env, pid, next), check, counted: false, refilled: false, batteryGranted: false, unlocks: [] };
    }
    const res = await env.DB.prepare(
      `INSERT INTO player_streak (playerId, record_json, streak_count, best, last_day, rev, updated_at) VALUES (?,?,?,?,?,1,?)
       ON CONFLICT(playerId) DO UPDATE SET record_json=excluded.record_json, streak_count=excluded.streak_count, best=excluded.best,
         last_day=excluded.last_day, rev=player_streak.rev+1, updated_at=excluded.updated_at
       WHERE player_streak.rev=?`,
    ).bind(pid, JSON.stringify(next), next.count, next.best, claim.date || null, now, rev).run();
    if ((res.meta?.changes ?? 0) === 0) continue;
    const unlocks = out.counted ? await gamEvidence(env, pid, next, rec.lastDay, source, now) : [];
    return { view: viewOf(next, today), token: await seal(env, pid, next), check, counted: out.counted, refilled: out.batteryGranted, batteryGranted: out.batteryGranted, unlocks };
  }
  throw new Error('streak busy');
}

/** Evidence + awards after a counted day. Never breaks the streak reply (e.g. before migration 015a). */
async function gamEvidence(env: StreakEnv, pid: string, next: StreakRecord, prevLastDay: number | null, source: DaySource, now: number): Promise<Unlock[]> {
  try {
    return await recordStreakEvidence(env.DB as unknown as GamDb, pid, next, prevLastDay, source, APP_VERSION, now);
  } catch (e) {
    console.warn('gamification evidence skipped', e instanceof Error ? e.message : 'error');
    return [];
  }
}

/**
 * A reported win (story/practice win report or verified ranked run): kept as a stat for the "total wins" card only.
 * Never counts a streak day (that is the daily check-in) and never settles missed days. Writes nothing when the
 * per-day cap is reached. The reply always has counted = false, so no client celebrates from a win.
 */
export async function streakWinTotal(env: StreakEnv, pid: string, clientToken: unknown, now = Date.now()): Promise<StreakReply> {
  const today = bangkokDay(now);
  for (let attempt = 0; attempt < 3; attempt++) {
    const { rec, rev } = await load(env, pid);
    const key = await readWorkerSecret(env, 'STREAK_TOKEN_KEY');
    const check = await checkStreak(key, clientToken, { pid, ...tokenClaim(rec) });
    const next = applyWinTotal(rec, today);
    const reply = async (r: StreakRecord): Promise<StreakReply> => ({ view: viewOf(r, today), token: await seal(env, pid, r), check, counted: false, refilled: false, batteryGranted: false, unlocks: [] });
    if (next === rec) return reply(rec);
    const claim = tokenClaim(next);
    const res = await env.DB.prepare(
      `INSERT INTO player_streak (playerId, record_json, streak_count, best, last_day, rev, updated_at) VALUES (?,?,?,?,?,1,?)
       ON CONFLICT(playerId) DO UPDATE SET record_json=excluded.record_json, streak_count=excluded.streak_count, best=excluded.best,
         last_day=excluded.last_day, rev=player_streak.rev+1, updated_at=excluded.updated_at
       WHERE player_streak.rev=?`,
    ).bind(pid, JSON.stringify(next), next.count, next.best, claim.date || null, now, rev).run();
    if ((res.meta?.changes ?? 0) === 0) continue;
    return reply(next);
  }
  throw new Error('streak busy');
}
