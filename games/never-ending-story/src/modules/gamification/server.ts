/**
 * Worker side of gamification (authoritative). Evidence model: SCHEMA.md / GDD §10.
 * Every award links back through gam_events to the row that caused it; evidence is append-only (DB triggers).
 * Callers wrap these in try/catch: a database without migration 015 keeps the game working, nothing is awarded.
 */
import { dayLabel } from '../../lib/streak';
import { parseDayLabel } from '../../lib/streak';
import { blockPeriodKey, definitionsText, provenBlocks, runChain, streakBlockDef, type DayKind, type RunRecord } from './rules';
import { GAM_VERSION } from './version';

type Stmt = {
  bind(...a: unknown[]): Stmt;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta?: { changes?: number } }>;
};
export type GamDb = { prepare(sql: string): Stmt; batch(list: Stmt[]): Promise<unknown[]> };

export type Unlock = { achievementId: string; periodKey: string; badge: boolean; coins: { currency: string; amount: number } };
export type Actor = { role: string; via: 'password' | 'token' | 'system-account' | 'server'; playerId: string | null };

async function sha256Hex(s: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  return [...d].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** True once migration 015a ran on this database. */
export async function gamReady(db: GamDb): Promise<boolean> {
  try {
    const r = await db.prepare("SELECT 1 AS ok FROM sqlite_master WHERE type='table' AND name='gam_audit'").first<{ ok: number }>();
    return !!r?.ok;
  } catch { return false; }
}

let voidColumn = false;
/**
 * ' AND <alias>.voided_at IS NULL' once migration 015b added the column, else ''. Boards hide voided runs.
 * Only a positive answer is cached, so applying 015b on a live database takes effect without a redeploy.
 */
export async function liveRunFilter(db: GamDb, alias = 'r'): Promise<string> {
  if (!voidColumn) {
    try {
      const r = await db.prepare("SELECT 1 AS ok FROM pragma_table_info('runs') WHERE name='voided_at'").first<{ ok: number }>();
      voidColumn = !!r?.ok;
    } catch { voidColumn = false; }
  }
  return voidColumn ? ` AND ${alias}.voided_at IS NULL` : '';
}

/** Store this build's definitions once (immutable, keyed by module version). */
async function ensureDefinitions(db: GamDb, now: number): Promise<void> {
  const text = definitionsText(GAM_VERSION);
  await db.prepare('INSERT INTO gam_definitions (def_version, sha256, json_text, published_at) VALUES (?,?,?,?) ON CONFLICT(def_version) DO NOTHING')
    .bind(GAM_VERSION, await sha256Hex(text), text, now).run();
}

export type DaySource = { runSessionId?: string | null; winReportId?: number | null };

async function sourceSnapshot(db: GamDb, src: DaySource): Promise<Record<string, unknown> | null> {
  if (src.runSessionId) {
    return db.prepare('SELECT sessionId, playerId, game, difficulty, score, timeMs, ruleset, verified, ts, created_at FROM runs WHERE sessionId=?')
      .bind(src.runSessionId).first();
  }
  if (src.winReportId) {
    return db.prepare('SELECT id, playerId, game, difficulty, score, client_id, created_at FROM win_reports WHERE id=?').bind(src.winReportId).first();
  }
  return null;
}

/**
 * After a counted streak win: write one streak_days row per day of the current run the record remembers
 * (the new day and battery-saved days it settled are 'live'; older remembered days are 'backfill'), one gam_events
 * row per streak day, then award every fully proven 7-day block that is not paid yet. Idempotent.
 * `prevLastDay` is the record's lastDay before this win; `appVersion` goes into the evidence.
 */
export async function recordStreakEvidence(
  db: GamDb, pid: string, rec: RunRecord, prevLastDay: number | null, src: DaySource, appVersion: string, now = Date.now(),
): Promise<Unlock[]> {
  const chain = runChain(rec);
  if (rec.lastDay === null || !chain.days.length) return [];
  const start = await runStart(db, pid, chain);
  const days = chain.days.map((d) => ({ ...d, position: d.day - start + 1 }));
  await ensureDefinitions(db, now);
  const today = rec.lastDay;
  const todayLabel = dayLabel(today);
  const startLabel = dayLabel(start);
  const live = (day: number) => prevLastDay === null || day > prevLastDay;
  const snap = await sourceSnapshot(db, src);
  const linked = !!snap && (src.runSessionId || src.winReportId);
  const recordSummary = { count: rec.count, lastDay: dayLabel(today), runStart: startLabel };
  // Today first: saved days settled by this win point at today's row.
  const ordered = [...days].sort((a, b) => (a.day === today ? -1 : b.day === today ? 1 : a.day - b.day));
  for (const d of ordered) {
    const label = dayLabel(d.day);
    const isToday = d.day === today;
    const isLive = live(d.day) && (isToday ? d.kind === 'win' && linked : d.kind === 'saved');
    const source = isLive ? 'live' : 'backfill';
    const runSession = isLive && isToday && src.runSessionId ? src.runSessionId : null;
    const winReport = isLive && isToday && !runSession && src.winReportId ? src.winReportId : null;
    await db.prepare(
      `INSERT INTO streak_days (player_id, origin_player_id, day_bkk, kind, run_start_day, position, run_session_id, win_report_id, settled_by_day_id, source, created_at)
       SELECT ?,?,?,?,?,?,?,?, ${isLive && d.kind === 'saved' ? '(SELECT id FROM streak_days WHERE player_id=? AND day_bkk=?)' : 'NULL'}, ?, ?
       WHERE NOT EXISTS (SELECT 1 FROM streak_days WHERE player_id=? AND day_bkk=?) ON CONFLICT DO NOTHING`,
    ).bind(...[pid, pid, label, d.kind, startLabel, d.position, runSession, winReport,
      ...(isLive && d.kind === 'saved' ? [pid, todayLabel] : []), source, now, pid, label]).run();
    const payload = JSON.stringify({
      day: label, kind: d.kind, position: d.position, runStart: startLabel, source,
      win: isLive && isToday ? snap : null, record: recordSummary,
    });
    await db.prepare(
      `INSERT INTO gam_events (player_id, origin_player_id, type, idem_key, streak_day_id, payload_json, payload_sha256, def_version, app_version, actor, created_at)
       SELECT s.player_id, s.origin_player_id, 'streak.day', 'streak.day:' || s.id, s.id, ?, ?, ?, ?, ?, ?
       FROM streak_days s WHERE s.player_id=? AND s.day_bkk=? AND NOT EXISTS (SELECT 1 FROM gam_events e WHERE e.streak_day_id = s.id) ON CONFLICT DO NOTHING`,
    ).bind(payload, await sha256Hex(payload), GAM_VERSION, appVersion, source === 'live' ? 'server' : 'backfill', now, pid, label).run();
  }
  return awardStreakBlocks(db, pid, start, today - start + 1, now);
}

/**
 * First calendar day of the live run. Whole run in the 14-day history: its first day. Otherwise the run_start_day
 * this server stored for the oldest remembered day; a run older than the evidence starts at its first evidenced day.
 */
async function runStart(db: GamDb, pid: string, chain: ReturnType<typeof runChain>): Promise<number> {
  const first = chain.days[0]!.day;
  if (chain.complete) return first;
  const row = await db.prepare('SELECT run_start_day FROM streak_days WHERE player_id=? AND day_bkk=? ORDER BY id LIMIT 1')
    .bind(pid, dayLabel(first)).first<{ run_start_day: string }>();
  const known = row ? parseDayLabel(row.run_start_day) : null;
  return known !== null && known <= first ? known : first;
}

type KnownRow = { day_bkk: string; kind: DayKind; event_id: number };

async function awardStreakBlocks(db: GamDb, pid: string, start: number, position: number, now: number): Promise<Unlock[]> {
  const def = streakBlockDef(GAM_VERSION);
  const from = dayLabel(start);
  const to = dayLabel(start + position - 1);
  const { results } = await db.prepare(
    `SELECT s.day_bkk, s.kind, e.id AS event_id FROM streak_days s JOIN gam_events e ON e.streak_day_id = s.id
     WHERE s.player_id=? AND s.day_bkk BETWEEN ? AND ?`,
  ).bind(pid, from, to).all<KnownRow>();
  const byLabel = new Map(results.map((r) => [r.day_bkk, r]));
  const known = new Map<number, DayKind>();
  for (let day = start; day < start + position; day++) {
    const row = byLabel.get(dayLabel(day));
    if (row) known.set(day, row.kind);
  }
  const unlocks: Unlock[] = [];
  for (const block of provenBlocks(start, position, known, def)) {
    const periodKey = blockPeriodKey(from, block.index);
    const paid = await db.prepare('SELECT 1 AS ok FROM player_achievements WHERE player_id=? AND achievement_id=? AND period_key=?')
      .bind(pid, def.id, periodKey).first<{ ok: number }>();
    if (paid) continue;
    const proof: number[] = [];
    for (let day = block.startDay; day <= block.endDay; day++) proof.push(byLabel.get(dayLabel(day))!.event_id);
    const trigger = proof[proof.length - 1]!;
    const key = 'pa.origin_player_id=? AND pa.achievement_id=? AND pa.tier=1 AND pa.period_key=?';
    const keyArgs = [pid, def.id, periodKey];
    const { currency, amount } = def.reward;
    const stmts: Stmt[] = [];
    stmts.push(db.prepare(
      `INSERT INTO player_achievements (player_id, origin_player_id, achievement_id, tier, period_key, period_start, period_end, def_version, trigger_event_id, completed_at)
       VALUES (?,?,?,1,?,?,?,?,?,?) ON CONFLICT DO NOTHING`,
    ).bind(pid, pid, def.id, periodKey, dayLabel(block.startDay), dayLabel(block.endDay), GAM_VERSION, trigger, now));
    proof.forEach((eventId, i) => stmts.push(db.prepare(
      `INSERT INTO achievement_evidence (completion_id, event_id, ordinal, role)
       SELECT pa.id, ?, ?, ? FROM player_achievements pa WHERE ${key} ON CONFLICT DO NOTHING`,
    ).bind(eventId, i + 1, eventId === trigger ? 'trigger' : 'proof', ...keyArgs)));
    stmts.push(db.prepare(
      `INSERT INTO player_badges (player_id, badge_id, action, completion_id, created_at)
       SELECT ?, ?, 'grant', pa.id, ? FROM player_achievements pa WHERE ${key}
         AND NOT EXISTS (SELECT 1 FROM player_badges b WHERE b.player_id=? AND b.badge_id=? AND b.action='grant'
                         AND NOT EXISTS (SELECT 1 FROM player_badges r WHERE r.reverses_id = b.id)) ON CONFLICT DO NOTHING`,
    ).bind(pid, def.badge, now, ...keyArgs, pid, def.badge));
    stmts.push(db.prepare(
      `INSERT INTO coin_ledger (player_id, origin_player_id, currency, delta, kind, completion_id, balance_after, idem_key, created_at)
       SELECT ?, ?, ?, ?, 'earn', pa.id, COALESCE((SELECT balance FROM player_wallet WHERE player_id=? AND currency=?), 0) + ?,
              'earn:completion:' || pa.id || ':' || ?, ?
       FROM player_achievements pa WHERE ${key} ON CONFLICT DO NOTHING`,
    ).bind(pid, pid, currency, amount, pid, currency, amount, currency, now, ...keyArgs));
    stmts.push(walletSync(db, pid, currency, now));
    await db.batch(stmts);
    const badge = await db.prepare(
      `SELECT 1 AS ok FROM player_badges b JOIN player_achievements pa ON pa.id = b.completion_id WHERE ${key} AND b.action='grant'`,
    ).bind(...keyArgs).first<{ ok: number }>();
    unlocks.push({ achievementId: def.id, periodKey, badge: !!badge, coins: { currency, amount } });
  }
  return unlocks;
}

/** Bring the wallet cache up to the newest ledger row (its balance_after). No-op when already there. */
function walletSync(db: GamDb, pid: string, currency: string, now: number): Stmt {
  return db.prepare(
    `INSERT INTO player_wallet (player_id, currency, balance, last_ledger_id, updated_at)
     SELECT l.player_id, l.currency, l.balance_after, l.id, ? FROM coin_ledger l
     WHERE l.player_id=? AND l.currency=? AND l.id > COALESCE((SELECT last_ledger_id FROM player_wallet WHERE player_id=? AND currency=?), 0)
     ORDER BY l.id DESC LIMIT 1
     ON CONFLICT(player_id, currency) DO UPDATE SET balance=excluded.balance, last_ledger_id=excluded.last_ledger_id, updated_at=excluded.updated_at`,
  ).bind(now, pid, currency, pid, currency);
}

export type WalletView = { balances: Record<string, number>; recent: { id: number; currency: string; delta: number; kind: string; achievementId: string | null; periodKey: string | null; at: number }[] };

/** GET /players/me/wallet: balances from the cache plus the last ledger rows (with their achievement). */
export async function walletOf(db: GamDb, pid: string): Promise<WalletView> {
  const { results: bal } = await db.prepare('SELECT currency, balance FROM player_wallet WHERE player_id=?').bind(pid).all<{ currency: string; balance: number }>();
  const { results: recent } = await db.prepare(
    `SELECT l.id, l.currency, l.delta, l.kind, pa.achievement_id, pa.period_key, l.created_at FROM coin_ledger l
     LEFT JOIN player_achievements pa ON pa.id = l.completion_id WHERE l.player_id=? ORDER BY l.id DESC LIMIT 10`,
  ).bind(pid).all<{ id: number; currency: string; delta: number; kind: string; achievement_id: string | null; period_key: string | null; created_at: number }>();
  const balances: Record<string, number> = {};
  for (const r of bal) balances[r.currency] = Number(r.balance);
  return {
    balances,
    recent: recent.map((r) => ({ id: r.id, currency: r.currency, delta: r.delta, kind: r.kind, achievementId: r.achievement_id, periodKey: r.period_key, at: r.created_at })),
  };
}

function actorFields(actor: Actor): { via: string; label: string } {
  const via = actor.via === 'token' ? 'role' : actor.via;
  const label = actor.playerId ? `${actor.role}:${actor.playerId.slice(0, 8)}` : `${actor.role}:${actor.via}`;
  return { via, label };
}

function auditInsert(db: GamDb, actor: Actor, action: string, target: string | null, reason: string, before: unknown, after: unknown, now: number, mergeId: string | null = null): Stmt {
  const { via, label } = actorFields(actor);
  return db.prepare(
    `INSERT INTO gam_audit (actor_player_id, actor_via, actor_label, action, target_player_id, reason, before_json, after_json, merge_id, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
  ).bind(actor.playerId, via, label, action, target, reason, before === null ? null : JSON.stringify(before), after === null ? null : JSON.stringify(after), mergeId, now);
}

const OWNED = ['streak_days', 'gam_events', 'counter_deltas', 'player_achievements', 'player_badges', 'coin_ledger', 'reward_redemptions'] as const;

/**
 * Statements that erase one player's gamification rows (God delete player). The first statement writes the
 * 'erase-player' audit row the delete triggers require; the audit row itself is kept forever. Empty before 015a.
 */
export async function eraseStatements(db: GamDb, pid: string, actor: Actor, now = Date.now()): Promise<Stmt[]> {
  if (!(await gamReady(db))) return [];
  const counts: Record<string, number> = {};
  for (const t of OWNED) {
    const r = await db.prepare(`SELECT count(*) AS n FROM ${t} WHERE player_id=?`).bind(pid).first<{ n: number }>();
    counts[t] = Number(r?.n ?? 0);
  }
  const wallet = (await db.prepare('SELECT currency, balance FROM player_wallet WHERE player_id=?').bind(pid).all()).results;
  const del = (sql: string) => db.prepare(sql).bind(pid);
  return [
    auditInsert(db, actor, 'erase-player', pid, 'God deleted player', { counts, wallet }, null, now),
    del('DELETE FROM achievement_evidence WHERE completion_id IN (SELECT id FROM player_achievements WHERE player_id=?)'),
    del('DELETE FROM achievement_reversals WHERE completion_id IN (SELECT id FROM player_achievements WHERE player_id=?)'),
    del('DELETE FROM redemption_status_log WHERE redemption_id IN (SELECT id FROM reward_redemptions WHERE player_id=?)'),
    del('DELETE FROM player_wallet WHERE player_id=?'),
    del('DELETE FROM player_counters WHERE player_id=?'),
    del('DELETE FROM player_badges WHERE player_id=?'),
    del('DELETE FROM coin_ledger WHERE player_id=?'),
    del('DELETE FROM reward_redemptions WHERE player_id=?'),
    del('DELETE FROM counter_deltas WHERE player_id=?'),
    del('DELETE FROM player_achievements WHERE player_id=?'),
    del('DELETE FROM gam_events WHERE player_id=?'),
    del('DELETE FROM streak_days WHERE player_id=?'),
  ];
}

/**
 * Merge: the statements that move every gamification row from source to primary (origin_player_id stays the earner),
 * rebuild the primary's wallet from its ledger and its counters from counter_deltas, and leave a 'merge' audit row linked
 * to player_merges. Empty before 015a. The player_merges row (source -> primary) must exist before the batch runs
 * (the append-only triggers check it). `actor`/`reason` default to the server and the LINE merge text (1.2.0: admin merge).
 */
export async function mergeGamificationStatements(
  db: GamDb, primaryId: string, sourceId: string, mergeId: string, now = Date.now(),
  actor: Actor = { role: 'server', via: 'server', playerId: null }, reason = `LINE merge of ${sourceId.slice(0, 8)}`,
): Promise<Stmt[]> {
  if (!(await gamReady(db))) return [];
  const before = (await db.prepare('SELECT player_id, currency, balance FROM player_wallet WHERE player_id IN (?,?)').bind(primaryId, sourceId).all()).results;
  const moved: Record<string, number> = {};
  for (const t of OWNED) {
    const r = await db.prepare(`SELECT count(*) AS n FROM ${t} WHERE player_id=?`).bind(sourceId).first<{ n: number }>();
    moved[t] = Number(r?.n ?? 0);
  }
  const stmts: Stmt[] = [auditInsert(db, actor, 'merge', primaryId, reason, { wallets: before }, { moved, sourceId }, now, mergeId)];
  for (const t of OWNED) stmts.push(db.prepare(`UPDATE ${t} SET player_id=? WHERE player_id=?`).bind(primaryId, sourceId));
  stmts.push(db.prepare('DELETE FROM player_wallet WHERE player_id IN (?,?)').bind(sourceId, primaryId));
  stmts.push(db.prepare('DELETE FROM player_counters WHERE player_id IN (?,?)').bind(sourceId, primaryId));
  stmts.push(db.prepare(
    `INSERT INTO player_wallet (player_id, currency, balance, last_ledger_id, updated_at)
     SELECT ?, currency, SUM(delta), MAX(id), ? FROM coin_ledger WHERE player_id=? GROUP BY currency`,
  ).bind(primaryId, now, primaryId));
  // 1.2.0: counters are rebuilt from the (moved) deltas instead of dropped.
  stmts.push(db.prepare(
    `INSERT INTO player_counters (player_id, counter, value, last_delta_id, updated_at)
     SELECT ?, counter, SUM(delta), MAX(id), ? FROM counter_deltas WHERE player_id=? GROUP BY counter`,
  ).bind(primaryId, now, primaryId));
  return stmts;
}

/** Same statements, run as their own batch (the LINE merge: a failure there is logged by the caller and never blocks the merge). */
export async function mergeGamification(db: GamDb, primaryId: string, sourceId: string, mergeId: string, now = Date.now()): Promise<void> {
  const stmts = await mergeGamificationStatements(db, primaryId, sourceId, mergeId, now);
  if (stmts.length) await db.batch(stmts);
}

/** Does any evidence point at this run? Then it must be voided, not deleted (the FK would refuse). */
export async function runIsEvidence(db: GamDb, sessionId: string): Promise<boolean> {
  if (!(await gamReady(db))) return false;
  const r = await db.prepare(
    'SELECT 1 AS ok FROM streak_days WHERE run_session_id=? UNION ALL SELECT 1 FROM gam_events WHERE run_session_id=? LIMIT 1',
  ).bind(sessionId, sessionId).first<{ ok: number }>();
  return !!r;
}

/**
 * God removes a run that is evidence: mark it void (boards skip it) and reverse every award that used it with
 * compensating rows (completion reversal, badge revoke, coin reverse clamped to the balance), all under one audit row.
 */
export async function voidRun(db: GamDb, sessionId: string, actor: Actor, reason: string, now = Date.now()): Promise<{ reversed: number }> {
  const run = await db.prepare('SELECT sessionId, playerId, game, difficulty, score, voided_at FROM runs WHERE sessionId=?').bind(sessionId).first<{ playerId: string; voided_at: number | null }>();
  if (!run) throw new Error('not-found');
  if (run.voided_at) return { reversed: 0 };
  const { results: comps } = await db.prepare(
    `SELECT DISTINCT ae.completion_id AS id FROM achievement_evidence ae JOIN gam_events e ON e.id = ae.event_id
     LEFT JOIN streak_days s ON s.id = e.streak_day_id
     WHERE (e.run_session_id=? OR s.run_session_id=?) AND NOT EXISTS (SELECT 1 FROM achievement_reversals r WHERE r.completion_id = ae.completion_id)`,
  ).bind(sessionId, sessionId).all<{ id: number }>();
  const plan: { completion: number; ledger: { id: number; player_id: string; currency: string; reverse: number; wanted: number }[]; badges: number[] }[] = [];
  for (const c of comps) {
    const { results: earns } = await db.prepare(
      `SELECT l.id, l.player_id, l.currency, l.delta, COALESCE((SELECT balance FROM player_wallet w WHERE w.player_id=l.player_id AND w.currency=l.currency), 0) AS bal
       FROM coin_ledger l WHERE l.completion_id=? AND l.kind='earn' AND NOT EXISTS (SELECT 1 FROM coin_ledger r WHERE r.reverses_id = l.id)`,
    ).bind(c.id).all<{ id: number; player_id: string; currency: string; delta: number; bal: number }>();
    const { results: grants } = await db.prepare(
      "SELECT b.id FROM player_badges b WHERE b.completion_id=? AND b.action='grant' AND NOT EXISTS (SELECT 1 FROM player_badges r WHERE r.reverses_id = b.id)",
    ).bind(c.id).all<{ id: number }>();
    plan.push({ completion: c.id, ledger: earns.map((l) => ({ id: l.id, player_id: l.player_id, currency: l.currency, wanted: l.delta, reverse: Math.min(l.delta, Number(l.bal)) })), badges: grants.map((g) => g.id) });
  }
  const audit = await db.prepare(
    `INSERT INTO gam_audit (actor_player_id, actor_via, actor_label, action, target_player_id, reason, before_json, after_json, created_at)
     VALUES (?,?,?,?,?,?,?,?,?) RETURNING id`,
  ).bind(actor.playerId, actorFields(actor).via, actorFields(actor).label, 'void-run', run.playerId, reason, JSON.stringify({ run }), JSON.stringify({ plan }), now).first<{ id: number }>();
  const auditId = audit!.id;
  const stmts: Stmt[] = [db.prepare('UPDATE runs SET voided_at=?, voided_audit_id=? WHERE sessionId=?').bind(now, auditId, sessionId)];
  const touched = new Set<string>();
  for (const p of plan) {
    stmts.push(db.prepare('INSERT INTO achievement_reversals (completion_id, audit_id, created_at) VALUES (?,?,?)').bind(p.completion, auditId, now));
    for (const b of p.badges) {
      stmts.push(db.prepare(
        "INSERT INTO player_badges (player_id, badge_id, action, audit_id, reverses_id, created_at) SELECT player_id, badge_id, 'revoke', ?, id, ? FROM player_badges WHERE id=?",
      ).bind(auditId, now, b));
    }
    for (const l of p.ledger) {
      if (l.reverse <= 0) continue;
      stmts.push(db.prepare(
        `INSERT INTO coin_ledger (player_id, origin_player_id, currency, delta, kind, audit_id, reverses_id, balance_after, idem_key, created_at)
         SELECT player_id, origin_player_id, currency, ?, 'reverse', ?, id,
                COALESCE((SELECT balance FROM player_wallet w WHERE w.player_id=coin_ledger.player_id AND w.currency=coin_ledger.currency), 0) - ?,
                'reverse:' || id, ? FROM coin_ledger WHERE id=?`,
      ).bind(-l.reverse, auditId, l.reverse, now, l.id));
      stmts.push(walletSync(db, l.player_id, l.currency, now));
      touched.add(`${l.player_id}|${l.currency}`);
    }
  }
  await db.batch(stmts);
  return { reversed: plan.length };
}
