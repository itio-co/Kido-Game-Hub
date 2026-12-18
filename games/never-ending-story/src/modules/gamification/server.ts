/**
 * Worker side of gamification (authoritative). Evidence model: SCHEMA.md / GDD §10.
 * Every award links back through gam_events to the row that caused it; evidence is append-only (DB triggers).
 * Callers wrap these in try/catch: a database without migration 015 keeps the game working, nothing is awarded.
 */
import { bangkokDay, dayLabel, parseDayLabel } from '../../lib/streak';
import { definitionsText, grantKey, reached, rewardCurrency, rulesFor, runChain, seedRules, type AchievementRule, type DayKind, type RunRecord } from './rules';
import { LEGACY_KIND_METRIC, OPERATORS, STREAK_METRIC, metricOf, type Operator } from './metrics';
import { GAM_VERSION } from './version';

export type Stmt = {
  bind(...a: unknown[]): Stmt;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta?: { changes?: number } }>;
};
export type GamDb = { prepare(sql: string): Stmt; batch(list: Stmt[]): Promise<unknown[]> };

/** `coins` is null for an achievement with no reward yet; `threshold` is the tier's condition (days for a streak tier). */
export type Unlock = { achievementId: string; metricKey: string; periodKey: string; badge: boolean; threshold: number; coins: { currency: string; amount: number } | null };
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
  // Tiers count over the clean run (won days since the last battery use or reset), not the whole streak run.
  // 1.2.0: the streak code only updates the metric `streak_in_a_row`; setMetric evaluates its tiers.
  const clean = Math.min(Math.max(0, Math.floor(rec.clean ?? 0)), today - start + 1);
  return streakMetric(db, pid, today - clean + 1, clean, now);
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

/**
 * The streak feature's metric update: `streak_in_a_row` = clean days, run_key = the first clean day. Proof of a tier = the
 * streak.day events of its first N clean days (all real wins). A new run (battery use or break) has a new run_key, so
 * every tier can be earned again.
 */
async function streakMetric(db: GamDb, pid: string, cleanStart: number, clean: number, now: number): Promise<Unlock[]> {
  if (clean <= 0) return (await setMetric(db, pid, STREAK_METRIC, 0, { now })).unlocks;
  const { results } = await db.prepare(
    `SELECT s.day_bkk, s.kind, e.id AS event_id FROM streak_days s JOIN gam_events e ON e.streak_day_id = s.id
     WHERE s.player_id=? AND s.day_bkk BETWEEN ? AND ?`,
  ).bind(pid, dayLabel(cleanStart), dayLabel(cleanStart + clean - 1)).all<KnownRow>();
  const byLabel = new Map(results.map((r) => [r.day_bkk, r]));
  const out = await setMetric(db, pid, STREAK_METRIC, clean, {
    runKey: dayLabel(cleanStart),
    now,
    proofFor: (rule) => {
      const ids: number[] = [];
      for (let day = cleanStart; day < cleanStart + rule.threshold; day++) {
        const row = byLabel.get(dayLabel(day));
        if (!row || row.kind !== 'win') return null; // a day without evidence leaves the tier unpaid
        ids.push(row.event_id);
      }
      return { ids, start: dayLabel(cleanStart), end: dayLabel(cleanStart + rule.threshold - 1) };
    },
  });
  return out.unlocks;
}

/** What a feature reports to `evaluate`: the metric's current value and how to prove a given tier. */
export type Progress = {
  value: number;
  /** Identifies the run for a repeatable rule without a period (a streak: its first day). A new run_key lets every tier be earned again. */
  runKey?: string;
  /** e.g. a game id, for rules with scope_key or per-key uniqueness. */
  scopeKey?: string;
  now: number;
  /** gam_events ids proving the rule (the last one triggers it), with the covered days; null = cannot prove, leave unpaid. */
  proofFor: (rule: AchievementRule) => { ids: number[]; start?: string; end?: string } | null;
};

export type RuleRow = {
  key: string; kind: string; metric_key?: string | null; operator?: string | null; tier?: number | null;
  threshold: number; scope: string; scope_key: string | null; period: string; repeatable: number;
  unique_winner: number; reward_type: string | null; reward_amount: number | null; active: number; sort: number;
};

/**
 * Achievement rules: rows of D1 `achievement_defs` (migration 020), so an admin can change tiers and rewards without
 * a deploy. Before the migration the built-in seed of this module version is used. Includes inactive rows (callers filter).
 */
export async function loadRules(db: GamDb, now: number = Date.now()): Promise<AchievementRule[]> {
  const hit = rulesCache.get(db);
  if (hit && now - hit.at >= 0 && now - hit.at < RULES_TTL_MS) return hit.rules;
  const base = '"key", kind, threshold, scope, scope_key, period, repeatable, unique_winner, reward_type, reward_amount, active, sort';
  // After migration 021 the metric columns exist; with only 020 the legacy `kind` names the metric (ruleOf maps it).
  for (const cols of [`${base}, metric_key, operator, tier`, base]) {
    try {
      const { results } = await db.prepare(`SELECT ${cols} FROM achievement_defs ORDER BY sort, ${cols.includes('tier') ? 'tier, ' : ''}threshold`).all<RuleRow>();
      const seen = new Map<string, number>();
      // Without the tier column (only 020): the ordinal within the metric, in threshold order.
      const rules = results.map((r) => { const n = (seen.get(r.metric_key || r.kind) ?? 0) + 1; seen.set(r.metric_key || r.kind, n); return ruleOf(r, n); });
      rulesCache.set(db, { at: now, rules });
      return rules;
    } catch { /* try the older column set */ }
  }
  return seedRules(GAM_VERSION); // before migration 020: not cached, so applying it takes effect at once
}

/** The rules read for this long (ms) are reused. An admin edit clears the cache of the isolate that handled it; the others catch up within this time. */
export const RULES_TTL_MS = 10_000;
const rulesCache = new WeakMap<object, { at: number; rules: AchievementRule[] }>();

/** Drop the cached rules of this database handle (the admin API calls this after every write). */
export function invalidateRules(db: GamDb): void {
  rulesCache.delete(db);
}

export function ruleOf(r: RuleRow, ordinal = 1): AchievementRule {
  return {
    key: r.key, metricKey: r.metric_key || LEGACY_KIND_METRIC[r.kind] || r.kind,
    operator: (OPERATORS as readonly string[]).includes(String(r.operator)) ? (r.operator as Operator) : '>=',
    threshold: Number(r.threshold), tier: r.tier ? Number(r.tier) : ordinal,
    scope: r.scope === 'global' ? 'global' : 'player', scopeKey: r.scope_key ?? null,
    period: (['day', 'week', 'month'].includes(r.period) ? r.period : 'none') as AchievementRule['period'],
    repeatable: !!r.repeatable, uniqueWinner: !!r.unique_winner,
    reward: r.reward_type && r.reward_amount ? { type: r.reward_type, amount: Number(r.reward_amount) } : null,
    active: !!r.active, sort: Number(r.sort),
  };
}

const grantColumns = new WeakMap<object, boolean>();
/** True once migration 020 added player_achievements.scope_key / exclusive. Only a positive answer is cached (per database handle). */
async function hasGrantColumns(db: GamDb): Promise<boolean> {
  if (grantColumns.get(db)) return true;
  try {
    const r = await db.prepare("SELECT 1 AS ok FROM pragma_table_info('player_achievements') WHERE name='exclusive'").first<{ ok: number }>();
    if (r?.ok) grantColumns.set(db, true);
    return !!r?.ok;
  } catch { return false; }
}

/**
 * Evaluate the tiers of one metric (setMetric calls this): every active achievement on `metricKey` whose condition the value
 * meets (and not yet granted for this run / window) is granted, with evidence, badge and reward. Idempotent: the same
 * progress again grants nothing. Never throws for "nothing to do"; callers wrap it so a failure cannot break the game.
 */
export async function evaluate(db: GamDb, pid: string, metricKey: string, p: Progress): Promise<Unlock[]> {
  const rules = rulesFor(await loadRules(db), metricKey, p.scopeKey).filter((r) => reached(r, p.value));
  if (!rules.length) return [];
  const columns = await hasGrantColumns(db);
  const out: Unlock[] = [];
  for (const rule of rules) {
    if (rule.uniqueWinner && !columns) continue; // needs migration 020
    const periodKey = grantKey(rule, { runKey: p.runKey, scopeKey: p.scopeKey, now: p.now });
    const scopeKey = p.scopeKey ?? '';
    const taken = rule.uniqueWinner
      ? await db.prepare('SELECT 1 AS ok FROM player_achievements WHERE achievement_id=? AND tier=1 AND scope_key=? AND period_key=? AND exclusive=1')
        .bind(rule.key, scopeKey, periodKey).first<{ ok: number }>()
      : await db.prepare('SELECT 1 AS ok FROM player_achievements WHERE player_id=? AND achievement_id=? AND period_key=?')
        .bind(pid, rule.key, periodKey).first<{ ok: number }>();
    if (taken) continue;
    const proof = p.proofFor(rule);
    if (!proof || !proof.ids.length) continue;
    const unlock = await grant(db, pid, rule, { periodKey, scopeKey, proof, columns, now: p.now });
    if (unlock) out.push(unlock);
  }
  return out;
}

/**
 * 1.3.0: streak coins are no longer paid. Rules may still carry a reward (admin table, old rows); `grant` writes no ledger
 * row while this is false, so a tier still records its achievement and badge. Stored coins, the ledger and the wallet stay
 * as they were. The switch lives on globalThis so a test (or a future reward) flips it for every bundle of the module: `setCoinsPaid(true)`.
 */
const COINS_PAID_SLOT = '__nesCoinsPaid';
const coinsPaidNow = (): boolean => (globalThis as Record<string, unknown>)[COINS_PAID_SLOT] === true;
export function setCoinsPaid(on: boolean): void {
  (globalThis as Record<string, unknown>)[COINS_PAID_SLOT] = on;
}

async function grant(
  db: GamDb, pid: string, rule: AchievementRule,
  g: { periodKey: string; scopeKey: string; proof: { ids: number[]; start?: string; end?: string }; columns: boolean; now: number },
): Promise<Unlock | null> {
  const { periodKey, proof, now } = g;
  const trigger = proof.ids[proof.ids.length - 1]!;
  const key = 'pa.origin_player_id=? AND pa.achievement_id=? AND pa.tier=1 AND pa.period_key=?';
  const keyArgs = [pid, rule.key, periodKey];
  const day = dayLabel(bangkokDay(now));
  const stmts: Stmt[] = [];
  stmts.push(db.prepare(
    `INSERT INTO player_achievements (player_id, origin_player_id, achievement_id, tier, period_key, period_start, period_end, def_version, trigger_event_id, completed_at${g.columns ? ', scope_key, exclusive' : ''})
     VALUES (?,?,?,1,?,?,?,?,?,?${g.columns ? ',?,?' : ''}) ON CONFLICT DO NOTHING`,
  ).bind(pid, pid, rule.key, periodKey, proof.start ?? day, proof.end ?? day, GAM_VERSION, trigger, now, ...(g.columns ? [g.scopeKey, rule.uniqueWinner ? 1 : 0] : [])));
  proof.ids.forEach((eventId, i) => stmts.push(db.prepare(
    `INSERT INTO achievement_evidence (completion_id, event_id, ordinal, role)
     SELECT pa.id, ?, ?, ? FROM player_achievements pa WHERE ${key} ON CONFLICT DO NOTHING`,
  ).bind(eventId, i + 1, eventId === trigger ? 'trigger' : 'proof', ...keyArgs)));
  stmts.push(db.prepare(
    `INSERT INTO player_badges (player_id, badge_id, action, completion_id, created_at)
     SELECT ?, ?, 'grant', pa.id, ? FROM player_achievements pa WHERE ${key}
       AND NOT EXISTS (SELECT 1 FROM player_badges b WHERE b.player_id=? AND b.badge_id=? AND b.action='grant'
                       AND NOT EXISTS (SELECT 1 FROM player_badges r WHERE r.reverses_id = b.id)) ON CONFLICT DO NOTHING`,
  ).bind(pid, rule.key, now, ...keyArgs, pid, rule.key));
  const paid = coinsPaidNow();
  const currency = paid && rule.reward ? rewardCurrency(rule.reward.type) : null;
  if (paid && rule.reward && !currency) console.warn('gamification: unknown reward type', rule.reward.type);
  const coins = rule.reward && currency ? { currency, amount: rule.reward.amount } : null;
  if (coins) {
    stmts.push(db.prepare(
      `INSERT INTO coin_ledger (player_id, origin_player_id, currency, delta, kind, completion_id, balance_after, idem_key, created_at)
       SELECT ?, ?, ?, ?, 'earn', pa.id, COALESCE((SELECT balance FROM player_wallet WHERE player_id=? AND currency=?), 0) + ?,
              'earn:completion:' || pa.id || ':' || ?, ?
       FROM player_achievements pa WHERE ${key} ON CONFLICT DO NOTHING`,
    ).bind(pid, pid, coins.currency, coins.amount, pid, coins.currency, coins.amount, coins.currency, now, ...keyArgs));
    stmts.push(walletSync(db, pid, coins.currency, now));
  }
  const res = await db.batch(stmts);
  // A concurrent request (or, for a unique-winner rule, another player) may have inserted first: then nothing of ours was written.
  if (!((res[0] as { meta?: { changes?: number } } | undefined)?.meta?.changes ?? 0)) return null;
  const mine = await db.prepare(`SELECT pa.id FROM player_achievements pa WHERE ${key}`).bind(...keyArgs).first<{ id: number }>();
  if (!mine) return null;
  const badge = await db.prepare(`SELECT 1 AS ok FROM player_badges b WHERE b.completion_id=? AND b.action='grant'`).bind(mine.id).first<{ ok: number }>();
  return { achievementId: rule.key, metricKey: rule.metricKey, periodKey, badge: !!badge, threshold: rule.threshold, coins };
}

const metricsTable = new WeakMap<object, boolean>();
/** True once migration 021 created player_metrics. Only a positive answer is cached (per database handle). */
export async function hasMetricsTable(db: GamDb): Promise<boolean> {
  if (metricsTable.get(db)) return true;
  try {
    const r = await db.prepare("SELECT 1 AS ok FROM sqlite_master WHERE type='table' AND name='player_metrics'").first<{ ok: number }>();
    if (r?.ok) metricsTable.set(db, true);
    return !!r?.ok;
  } catch { return false; }
}

/** What a feature may pass when it updates a metric. Without `proofFor` the value is only stored (nothing can be granted). */
export type MetricUpdate = {
  /** Identifies the current run of the metric (a streak: its first clean day). A change starts a new run: tiers can be earned again. */
  runKey?: string;
  scopeKey?: string;
  now?: number;
  /** How to prove a tier (gam_events ids). Required for a grant: an unproven tier stays unpaid. */
  proofFor?: Progress['proofFor'];
};
export type MetricResult = { value: number; unlocks: Unlock[] };

function knownMetric(key: string): void {
  if (!metricOf(key)) throw new Error(`unknown metric ${key}`);
}

/**
 * The only way a feature changes a metric: store `value` (floored, never below 0) with its run key, then evaluate the
 * tiers of that metric. Storing before migration 021 is skipped silently, so the game and the grants keep working.
 * Idempotent: the same value again grants nothing new.
 */
export async function setMetric(db: GamDb, pid: string, key: string, value: number, u: MetricUpdate = {}): Promise<MetricResult> {
  knownMetric(key);
  const now = u.now ?? Date.now();
  const v = Math.max(0, Math.floor(Number.isFinite(value) ? value : 0));
  if (await hasMetricsTable(db)) {
    await db.prepare(
      `INSERT INTO player_metrics (player_id, metric_key, value, run_key, updated_at) VALUES (?,?,?,?,?)
       ON CONFLICT(player_id, metric_key) DO UPDATE SET value=excluded.value, run_key=excluded.run_key, updated_at=excluded.updated_at`,
    ).bind(pid, key, v, u.runKey ?? '', now).run();
  }
  const unlocks = u.proofFor && v > 0 ? await evaluate(db, pid, key, { value: v, runKey: u.runKey, scopeKey: u.scopeKey, now, proofFor: u.proofFor }) : [];
  return { value: v, unlocks };
}

/** Add `by` (>= 1) to a metric in one statement (race-safe), then evaluate. A given `runKey` that differs from the stored one starts the run at `by`. */
export async function incrementMetric(db: GamDb, pid: string, key: string, by: number, u: MetricUpdate = {}): Promise<MetricResult> {
  knownMetric(key);
  const n = Math.floor(by);
  if (!(n >= 1)) throw new Error('increment must be at least 1');
  const now = u.now ?? Date.now();
  if (!(await hasMetricsTable(db))) return { value: 0, unlocks: [] };
  const row = await db.prepare(
    `INSERT INTO player_metrics (player_id, metric_key, value, run_key, updated_at) VALUES (?,?,?,?,?)
     ON CONFLICT(player_id, metric_key) DO UPDATE SET
       value = CASE WHEN ? IS NOT NULL AND player_metrics.run_key <> ? THEN excluded.value ELSE player_metrics.value + excluded.value END,
       run_key = CASE WHEN ? IS NOT NULL THEN ? ELSE player_metrics.run_key END, updated_at = excluded.updated_at
     RETURNING value, run_key`,
  ).bind(pid, key, n, u.runKey ?? '', now, u.runKey ?? null, u.runKey ?? null, u.runKey ?? null, u.runKey ?? null).first<{ value: number; run_key: string }>();
  const v = Number(row?.value ?? 0);
  const unlocks = u.proofFor ? await evaluate(db, pid, key, { value: v, runKey: row?.run_key || undefined, scopeKey: u.scopeKey, now, proofFor: u.proofFor }) : [];
  return { value: v, unlocks };
}

/** Stored value and run key of one metric of one player (0 / '' when never set or before migration 021). */
export async function getMetric(db: GamDb, pid: string, key: string): Promise<{ value: number; runKey: string; updatedAt: number | null }> {
  try {
    const r = await db.prepare('SELECT value, run_key, updated_at FROM player_metrics WHERE player_id=? AND metric_key=?').bind(pid, key).first<{ value: number; run_key: string; updated_at: number }>();
    return r ? { value: Number(r.value), runKey: r.run_key, updatedAt: Number(r.updated_at) } : { value: 0, runKey: '', updatedAt: null };
  } catch { return { value: 0, runKey: '', updatedAt: null }; }
}

export type AchievementRow = {
  key: string; metricKey: string; operator: Operator; threshold: number; tier: number; repeatable: boolean; uniqueWinner: boolean;
  reward: { type: string; amount: number } | null;
  /** Current value of the metric (e.g. clean streak days), as the caller knows it. */
  value: number;
  /** Times this player earned it (reversed completions not counted). */
  earned: number;
};

/** Active rules with this player's progress and earn counts, for `GET /players/me/achievements`. `values` = metric value per metric key. */
export async function playerAchievements(db: GamDb, pid: string, values: Record<string, number>): Promise<AchievementRow[]> {
  const rules = (await loadRules(db)).filter((r) => r.active);
  let earned: Record<string, number> = {};
  try {
    const { results } = await db.prepare(
      `SELECT pa.achievement_id, count(*) AS n FROM player_achievements pa
       WHERE pa.player_id=? AND NOT EXISTS (SELECT 1 FROM achievement_reversals r WHERE r.completion_id = pa.id) GROUP BY pa.achievement_id`,
    ).bind(pid).all<{ achievement_id: string; n: number }>();
    earned = Object.fromEntries(results.map((r) => [r.achievement_id, Number(r.n)]));
  } catch { /* before migration 015a: nothing earned */ }
  return rules.map((r) => ({
    key: r.key, metricKey: r.metricKey, operator: r.operator, threshold: r.threshold, tier: r.tier, repeatable: r.repeatable, uniqueWinner: r.uniqueWinner,
    reward: r.reward, value: Math.max(0, Math.floor(values[r.metricKey] ?? 0)), earned: earned[r.key] ?? 0,
  }));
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

export function auditInsert(db: GamDb, actor: Actor, action: string, target: string | null, reason: string, before: unknown, after: unknown, now: number, mergeId: string | null = null): Stmt {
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
  const metrics = (await hasMetricsTable(db)) ? [del('DELETE FROM player_metrics WHERE player_id=?')] : [];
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
    ...metrics,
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
  // A metric is derived from the player's own play (the streak record is merged elsewhere): the source's values are dropped, the primary's kept.
  if (await hasMetricsTable(db)) stmts.push(db.prepare('DELETE FROM player_metrics WHERE player_id=?').bind(sourceId));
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

/** Currencies accepted by creditCurrency (1.5.0: star is always payable, independent of streak_coin's setCoinsPaid switch). */
const CREDITABLE_CURRENCIES = new Set(['star', 'streak-coin']);

/**
 * Statements that credit a player's server wallet (append-only gam_audit + gam_events + coin_ledger + player_wallet)
 * in one atomic db.batch alongside caller writes (e.g. Star Spin). Idempotent via idemKey: duplicate calls insert nothing.
 * Call ensureDefinitions(db, now) once before the batch (or use creditCurrency() which does both).
 */
export async function creditCurrencyStatements(
  db: GamDb,
  pid: string,
  currency: string,
  amount: number,
  source: string,
  idemKey: string,
  now = Date.now(),
): Promise<Stmt[]> {
  if (!CREDITABLE_CURRENCIES.has(currency)) throw new Error(`unknown currency ${currency}`);
  if (currency === 'streak-coin' && !coinsPaidNow()) return [];
  const n = Math.floor(Number(amount));
  if (!Number.isFinite(n) || n <= 0) throw new Error('amount must be a positive integer');
  const cleanIdem = String(idemKey || '').trim().slice(0, 120);
  if (!cleanIdem) throw new Error('idemKey required');
  const reason = (String(source || 'currency-credit').trim() || 'currency-credit').slice(0, 500).padEnd(3, '.');
  const eventIdem = `currency.credit:${cleanIdem}`;
  const ledgerIdem = `earn:credit:${cleanIdem}:${currency}`;
  const payload = JSON.stringify({ currency, amount: n, source: reason, idemKey: cleanIdem });
  const payloadSha = await sha256Hex(payload);
  return [
    db.prepare(
      `INSERT INTO gam_audit (actor_player_id, actor_via, actor_label, action, target_player_id, reason, before_json, after_json, request_id, created_at)
       SELECT NULL, 'server', 'server', 'currency-credit', ?, ?, NULL, ?, ?, ?
       WHERE NOT EXISTS (SELECT 1 FROM gam_events WHERE idem_key = ?)`,
    ).bind(pid, reason, payload, cleanIdem, now, eventIdem),
    db.prepare(
      `INSERT INTO gam_events (player_id, origin_player_id, type, idem_key, audit_id, payload_json, payload_sha256, def_version, app_version, actor, created_at)
       SELECT ?, ?, 'currency.credit', ?, a.id, ?, ?, ?, ?, 'server', ?
       FROM gam_audit a WHERE a.request_id = ? AND a.action = 'currency-credit' ORDER BY a.id DESC LIMIT 1
       ON CONFLICT(idem_key) DO NOTHING`,
    ).bind(pid, pid, eventIdem, payload, payloadSha, GAM_VERSION, GAM_VERSION, now, cleanIdem),
    db.prepare(
      `INSERT INTO coin_ledger (player_id, origin_player_id, currency, delta, kind, event_id, balance_after, idem_key, created_at)
       SELECT ?, ?, ?, ?, 'earn', e.id, COALESCE((SELECT balance FROM player_wallet WHERE player_id=? AND currency=?), 0) + ?, ?, ?
       FROM gam_events e WHERE e.idem_key = ?
       ON CONFLICT(idem_key) DO NOTHING`,
    ).bind(pid, pid, currency, n, pid, currency, n, ledgerIdem, now, eventIdem),
    walletSync(db, pid, currency, now),
  ];
}

/** Ensure definitions exist and credit `amount` of `currency` to `pid` idempotently. Returns the new wallet balance. */
export async function creditCurrency(
  db: GamDb,
  pid: string,
  currency: string,
  amount: number,
  source: string,
  idemKey: string,
  now = Date.now(),
): Promise<{ credited: boolean; balance: number }> {
  await ensureDefinitions(db, now);
  const stmts = await creditCurrencyStatements(db, pid, currency, amount, source, idemKey, now);
  if (!stmts.length) {
    const row = await db.prepare('SELECT balance FROM player_wallet WHERE player_id=? AND currency=?').bind(pid, currency).first<{ balance: number }>();
    return { credited: false, balance: Number(row?.balance ?? 0) };
  }
  const res = await db.batch(stmts);
  const ledgerChanges = Number((res[2] as { meta?: { changes?: number } } | undefined)?.meta?.changes ?? 0);
  const row = await db.prepare('SELECT balance FROM player_wallet WHERE player_id=? AND currency=?').bind(pid, currency).first<{ balance: number }>();
  return { credited: ledgerChanges > 0, balance: Number(row?.balance ?? 0) };
}

/** Exported for callers that build their own atomic db.batch containing creditCurrencyStatements. */
export async function ensureGamDefinitions(db: GamDb, now = Date.now()): Promise<void> {
  await ensureDefinitions(db, now);
}
