// Gamification (module 1.3.0): streak tiers 7/14/30/60/90 clean days (no battery) from the D1 table achievement_defs; only 7 pays 1 Streak Coin.
// Covers: migrations 015a/015b/020 on main's schema, award after 7 clean days, idempotent retries, a battery resets progress,
// a broken streak earns again, tier 14 with no reward, table-driven edits, unique-winner grants (race-safe), list API,
// wallet API, append-only triggers, God void (reversal), God erase, LINE merge, pre-020 fallback. node:sqlite, `npm test`.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { rolldown } from 'rolldown';

async function load(input) {
  const bundle = await rolldown({ input, platform: 'neutral' });
  const { output } = await bundle.generate({ format: 'esm' });
  await bundle.close();
  return import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));
}
const { default: worker } = await load('worker/index.ts');
const gam = await load('src/modules/gamification/server.ts');
const rules = await load('src/modules/gamification/rules.ts');
const streakLib = await load('src/lib/streak.ts');
const GAM_VERSION = JSON.parse(readFileSync('src/modules/gamification/module.json', 'utf8')).version;

// 1.3.0: streak coins are no longer paid by default; the ledger / wallet / void / merge paths below are the dormant ones, so they run with the switch on.
// The default (off) is asserted in section 9 at the end.
gam.setCoinsPaid(true);

function d1(db) {
  const norm = (a) => a.map((v) => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v));
  const prepare = (sql) => {
    let args = [];
    const s = {
      bind(...a) { args = norm(a); return s; },
      async first() { return db.prepare(sql).get(...args) ?? null; },
      async all() { return { results: db.prepare(sql).all(...args) }; },
      async run() { const r = db.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; },
    };
    return s;
  };
  // D1 batches are one transaction: emulate that so a failing statement leaves nothing behind.
  return {
    prepare,
    async batch(list) {
      db.exec('SAVEPOINT b');
      try { const out = []; for (const s of list) out.push(await s.run()); db.exec('RELEASE b'); return out; }
      catch (e) { db.exec('ROLLBACK TO b'); db.exec('RELEASE b'); throw e; }
    },
  };
}

const MIG_A = readFileSync('worker/migrations/015a_gam_evidence.sql', 'utf8');
const MIG_B = readFileSync('worker/migrations/015b_gam_runs_void.sql', 'utf8');
const MIG_C = readFileSync('worker/migrations/020_achievements.sql', 'utf8');
const MIG_D = readFileSync('worker/migrations/021_achievement_admin.sql', 'utf8');

// --- 1. Migrations on the schema as it was before 015 (main 0.8.6), applied twice. ---
{
  // Schema before 015: the parent of the commit that added 015a; without git history, strip it from schema.sql.
  let base = null;
  try {
    const opts = { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] };
    const added = execFileSync('git', ['log', '--diff-filter=A', '--format=%H', '-1', '--', 'worker/migrations/015a_gam_evidence.sql'], opts).trim();
    if (added) base = execFileSync('git', ['show', `${added}^:games/never-ending-story/worker/schema.sql`], opts);
  } catch { base = null; }
  if (!base) {
    const full = readFileSync('worker/schema.sql', 'utf8');
    base = full.slice(0, full.indexOf('-- 0.8.7 gamification evidence'))
      .replace(/assisted_inputs(\s+)INTEGER,\n\s*-- 0\.8\.7 \(migration 015b\)[^\n]*\n\s*voided_at\s+INTEGER,\n\s*voided_audit_id[^\n]*\n/, 'assisted_inputs$1INTEGER\n');
  }
  assert.ok(!base.includes('voided_at'), 'pre-015 schema');
  const old = new DatabaseSync(':memory:');
  old.exec(base);
  assert.equal(old.prepare("SELECT count(*) n FROM sqlite_master WHERE name='gam_audit'").get().n, 0);
  old.exec(MIG_A);
  old.exec(MIG_A); // idempotent
  old.exec(MIG_B);
  assert.throws(() => old.exec(MIG_B), /duplicate column/, '015b is not re-runnable (like 014)');
  old.exec(MIG_C);
  assert.throws(() => old.exec(MIG_C), /duplicate column/, '020 is not re-runnable (ALTER TABLE)');
  assert.equal(old.prepare('SELECT count(*) n FROM achievement_defs').get().n, 5, '020 seeds the five streak tiers');
  assert.deepEqual(old.prepare("SELECT \"key\", kind, threshold, reward_type, reward_amount, active FROM achievement_defs ORDER BY sort").all().map((r) => ({ ...r })), [
    { key: 'streak-7-row', kind: 'streak_days', threshold: 7, reward_type: 'streak_coin', reward_amount: 1, active: 1 },
    ...[14, 30, 60, 90].map((d) => ({ key: `streak-${d}-row`, kind: 'streak_days', threshold: d, reward_type: null, reward_amount: null, active: 1 })),
  ]);
  assert.throws(() => old.prepare("INSERT INTO achievement_defs (\"key\", kind, threshold, reward_type, created_at, updated_at) VALUES ('bad','x',1,'streak_coin',1,1)").run(), /CHECK/, 'reward type needs an amount');
  assert.throws(() => old.prepare("INSERT INTO achievement_defs (\"key\", kind, threshold, unique_winner, created_at, updated_at) VALUES ('bad','x',1,1,1,1)").run(), /CHECK/, 'unique winner needs the global scope');
  assert.ok(old.prepare("PRAGMA table_info(player_achievements)").all().some((c) => c.name === 'exclusive'));
  // 021: metrics layer. 020's seed rows (kind 'streak_days') become metric 'streak_in_a_row' tiers 1..5; player_metrics exists.
  old.exec(MIG_D);
  assert.throws(() => old.exec(MIG_D), /duplicate column/, '021 is not re-runnable (ALTER TABLE)');
  assert.deepEqual(old.prepare('SELECT "key", metric_key, operator, tier, threshold, reward_type, reward_amount FROM achievement_defs ORDER BY tier').all().map((r) => ({ ...r })), [
    { key: 'streak-7-row', metric_key: 'streak_in_a_row', operator: '>=', tier: 1, threshold: 7, reward_type: 'streak_coin', reward_amount: 1 },
    ...[14, 30, 60, 90].map((d, i) => ({ key: `streak-${d}-row`, metric_key: 'streak_in_a_row', operator: '>=', tier: i + 2, threshold: d, reward_type: null, reward_amount: null })),
  ], '021 migrates the seed rows');
  assert.throws(() => old.prepare("INSERT INTO achievement_defs (\"key\", kind, metric_key, tier, threshold, created_at, updated_at) VALUES ('dup','streak_in_a_row','streak_in_a_row',1,3,1,1)").run(), /UNIQUE/, 'one tier number per metric');
  assert.throws(() => old.prepare("INSERT INTO achievement_defs (\"key\", kind, metric_key, tier, threshold, operator, created_at, updated_at) VALUES ('op','x','x',1,3,'<',1,1)").run(), /CHECK/, 'only >=');
  old.prepare("INSERT INTO player_metrics (player_id, metric_key, value, run_key, updated_at) VALUES ('p','streak_in_a_row',3,'2026-12-01',1)").run();
  assert.throws(() => old.prepare("INSERT INTO player_metrics (player_id, metric_key, value, updated_at) VALUES ('p','streak_in_a_row',4,1)").run(), /UNIQUE|PRIMARY/, 'one row per player and metric');
  assert.throws(() => old.prepare("INSERT INTO player_metrics (player_id, metric_key, value, updated_at) VALUES ('q','m',-1,1)").run(), /CHECK/, 'no negative value');
  const tables = old.prepare("SELECT name FROM sqlite_master WHERE type='table' AND (name LIKE 'gam_%' OR name IN ('streak_days','coin_ledger','player_wallet','player_achievements','achievement_evidence'))").all().map((r) => r.name);
  for (const t of ['gam_definitions', 'gam_audit', 'gam_events', 'streak_days', 'coin_ledger', 'player_wallet', 'player_achievements', 'achievement_evidence']) assert.ok(tables.includes(t), t);
  assert.ok(old.prepare("PRAGMA table_info(runs)").all().some((c) => c.name === 'voided_at'));
  assert.equal(old.prepare('PRAGMA foreign_key_check').all().length, 0);
}

// --- 2. Live worker on the full schema with a fake clock. ---
const sqlite = new DatabaseSync(':memory:');
sqlite.exec(readFileSync('worker/schema.sql', 'utf8'));
sqlite.exec(MIG_A); // schema.sql already has it: still a no-op
assert.deepEqual(sqlite.prepare('SELECT "key", threshold, reward_type, reward_amount FROM achievement_defs ORDER BY sort').all().map((r) => ({ ...r })), rules.seedRules().map((r) => ({ key: r.key, threshold: r.threshold, reward_type: r.reward?.type ?? null, reward_amount: r.reward?.amount ?? null })), 'schema.sql, migration 020 and the JSON seed agree');
assert.equal(sqlite.prepare('PRAGMA foreign_keys').get().foreign_keys, 1, 'FKs on like D1');

const KV = { async getWithMetadata() { return { value: null, metadata: null }; }, async get() { return null; }, async put() {}, async delete() {} };
const env = { APP_BASE: '/never', INVITE_MODE: 'public', ASSETS_KV: KV, DB: d1(sqlite), GOD_ADMIN_PASSWORD: 'test-only-not-a-secret' };
const call = (path, init = {}) => worker.fetch(new Request('https://games.itio.space/never/api' + path, init), env);
const JSON_H = { 'content-type': 'application/json' };
const realNow = Date.now;
const DAY0 = Date.UTC(2026, 11, 1, 5, 0, 0); // 1 Dec 2026 12:00 Bangkok
const atDay = (n) => { Date.now = () => DAY0 + n * 86_400_000; };
// Direct SQL edits (no admin API, so no cache invalidation) reach the rules cache only after its 10 s TTL.
const afterRulesTtl = () => { const t = Date.now(); Date.now = () => t + gam.RULES_TTL_MS + 1000; };

async function register(id) {
  const res = await call('/players/register', { method: 'POST', headers: JSON_H, body: JSON.stringify({ playerId: id, nickname: id.slice(0, 6) }) });
  assert.equal(res.status, 200, await res.clone().text());
  return (await res.json()).token;
}
let seq = 0;
// nes-streak-daily-checkin: streak days come from the daily check-in, not from wins.
async function win(token, clientId = `win-${String(++seq).padStart(8, '0')}-bbbb-cccc-dddd-eeeeeeeeeeee`) {
  const res = await call('/players/me/streak/checkin', { method: 'POST', headers: { ...JSON_H, authorization: `Bearer ${token}` }, body: '{}' });
  assert.equal(res.status, 200, await res.clone().text());
  return { ...(await res.json()), clientId };
}
async function wallet(token) {
  const res = await call('/players/me/wallet', { headers: { authorization: `Bearer ${token}` } });
  assert.equal(res.status, 200);
  return (await res.json()).wallet;
}
const n = (sql, ...a) => Number(sqlite.prepare(sql).get(...a).n);

const A = 'gam-test-player-aaaa01';
const tokA = await register(A);
assert.deepEqual((await wallet(tokA)).balances, {}, 'no coins yet');
for (let d = 0; d < 6; d++) {
  atDay(d);
  const r = await win(tokA);
  assert.equal(r.streak.counted, true);
  assert.deepEqual(r.streak.unlocks, [], `day ${d + 1}: nothing yet`);
}
assert.equal(n('SELECT count(*) n FROM streak_days WHERE player_id=?', A), 6);
assert.deepEqual({ ...sqlite.prepare("SELECT value, run_key FROM player_metrics WHERE player_id=? AND metric_key='streak_in_a_row'").get(A) }, { value: 6, run_key: '2026-12-01' }, 'the streak only updates its metric: 6 clean days, run = first clean day');
assert.equal(n("SELECT count(*) n FROM streak_days WHERE player_id=? AND source='backfill' AND win_report_id IS NULL AND run_session_id IS NULL", A), 6, 'check-in days have no win or run, stored as backfill (no migration)');
atDay(6);
const day7 = await win(tokA);
assert.equal(day7.streak.unlocks.length, 1, 'day 7 completes the block');
assert.deepEqual(day7.streak.unlocks[0], { achievementId: 'streak-7-row', metricKey: 'streak_in_a_row', periodKey: '2026-12-01', badge: true, threshold: 7, coins: { currency: 'streak-coin', amount: 1 } });
assert.equal((await wallet(tokA)).balances['streak-coin'], 1);
const comp = sqlite.prepare('SELECT * FROM player_achievements WHERE player_id=?').get(A);
assert.equal(comp.period_start, '2026-12-01');
assert.equal(comp.period_end, '2026-12-07');
assert.equal(comp.def_version, GAM_VERSION, 'new awards pin the current definitions version');
assert.equal(comp.scope_key, '');
assert.equal(comp.exclusive, 0);
const ev = sqlite.prepare('SELECT ordinal, role, e.payload_json FROM achievement_evidence ae JOIN gam_events e ON e.id=ae.event_id WHERE completion_id=? ORDER BY ordinal').all(comp.id);
assert.equal(ev.length, 7);
assert.equal(ev[6].role, 'trigger');
assert.equal(JSON.parse(ev[6].payload_json).day, '2026-12-07', 'trigger evidence is the 7th check-in day');
assert.equal(n('SELECT count(*) n FROM gam_definitions'), 1);
// Linkable end to end: coin -> completion -> evidence -> streak day (a check-in day, no win report).
assert.equal(n(`SELECT count(*) n FROM coin_ledger l JOIN player_achievements pa ON pa.id=l.completion_id
  JOIN achievement_evidence ae ON ae.completion_id=pa.id JOIN gam_events e ON e.id=ae.event_id
  JOIN streak_days s ON s.id=e.streak_day_id WHERE l.player_id=? AND s.kind='win'`, A), 7);

// Idempotency: another check-in the same day, and a win the same day, pay nothing and count nothing.
const retry = await win(tokA, day7.clientId);
const winSameDay = await call('/players/me/streak/win', { method: 'POST', headers: { ...JSON_H, authorization: `Bearer ${tokA}` }, body: JSON.stringify({ game: 'jig', score: 10 }) });
assert.equal((await winSameDay.json()).streak.counted, false, 'a win does not count a streak day');
assert.equal(retry.streak.counted, false);
const again = await win(tokA);
assert.equal(again.streak.counted, false);
assert.equal(again.streak.unlocks.length, 0);
// Re-running the evidence sync for the same record is a no-op too.
const rec = JSON.parse(sqlite.prepare('SELECT record_json FROM player_streak WHERE playerId=?').get(A).record_json);
assert.deepEqual(await gam.recordStreakEvidence(env.DB, A, rec, rec.lastDay - 1, {}, '0.8.6'), []);
assert.equal(n('SELECT count(*) n FROM coin_ledger WHERE player_id=?', A), 1);
assert.equal(n('SELECT count(*) n FROM player_achievements WHERE player_id=?', A), 1);
assert.equal(n('SELECT count(*) n FROM streak_days WHERE player_id=?', A), 7);
assert.equal(n('SELECT count(*) n FROM gam_events WHERE player_id=?', A), 7);

// Days 8-14, no battery: day 14 reaches the 14-day tier, which has no reward yet. No second coin, a badge of its own.
for (let d = 7; d < 14; d++) {
  atDay(d);
  const r = await win(tokA);
  if (d < 13) assert.equal(r.streak.unlocks.length, 0);
  else assert.deepEqual(r.streak.unlocks, [{ achievementId: 'streak-14-row', metricKey: 'streak_in_a_row', periodKey: '2026-12-01', badge: true, threshold: 14, coins: null }]);
}
assert.equal((await wallet(tokA)).balances['streak-coin'], 1, '14 clean days still pay one coin (only the 7-day tier has a reward)');
assert.equal(n("SELECT count(*) n FROM player_badges WHERE player_id=? AND action='grant'", A), 2);
assert.deepEqual(sqlite.prepare('SELECT balance_after b FROM coin_ledger WHERE player_id=? ORDER BY id').all(A).map((r) => r.b), [1]);
assert.equal(n('SELECT count(*) n FROM achievement_evidence ae JOIN player_achievements pa ON pa.id=ae.completion_id WHERE pa.player_id=? AND pa.achievement_id=?', A, 'streak-14-row'), 14, 'tier 14 is proven by 14 clean days');

// --- 3. A battery resets the count: clean days only. ---
const B = 'gam-test-player-bbbb02';
const tokB = await register(B);
for (const d of [0, 1, 2, 3]) { atDay(100 + d); await win(tokB); } // days 1-4
// Day 5 (and 6) missed: batteries cover them, the streak goes on, the clean count starts over.
let lastB;
for (let d = 6; d <= 11; d++) { atDay(100 + d); lastB = await win(tokB); assert.deepEqual(lastB.streak.unlocks, [], `day ${d + 1}: only ${d - 5} clean days so far`); }
assert.equal(lastB.streak.view.clean, 6);
assert.equal(lastB.streak.view.count, 10, 'the streak itself continues: 10 win days');
assert.deepEqual((await wallet(tokB)).balances, {}, 'no coin after 4 + battery + 6 days');
atDay(112);
const b7 = await win(tokB);
assert.equal(b7.streak.view.clean, 7);
assert.equal(b7.streak.unlocks.length, 1, 'the seventh clean day after the battery pays');
assert.equal(b7.streak.unlocks[0].periodKey, streakLib.dayLabel(streakLib.bangkokDay(DAY0) + 106), 'period = first day of the clean run');
assert.equal((await wallet(tokB)).balances['streak-coin'], 1);
const saved = sqlite.prepare("SELECT kind, source, settled_by_day_id FROM streak_days WHERE player_id=? AND kind='saved'").all(B);
assert.equal(saved.length, 2);
assert.ok(saved.every((s) => s.source === 'live' && s.settled_by_day_id), 'saved days point at the win that settled them');
// Pure rules (definitions 1.1.0 still readable): 4 wins + 3 saved days did not pay under 1.0.0 either.
const def = rules.streakBlockDef('1.1.0');
const four = new Map([[1, 'win'], [2, 'saved'], [3, 'saved'], [4, 'saved'], [5, 'win'], [6, 'win'], [7, 'win']]);
assert.equal(rules.provenBlocks(1, 7, four, def).length, 0);
const gap = new Map([[1, 'win'], [2, 'win'], [3, 'win'], [5, 'win'], [6, 'win'], [7, 'win']]);
assert.equal(rules.provenBlocks(1, 7, gap, def).length, 0, 'a day without evidence leaves the block unpaid');
const chain = rules.runChain({ count: 3, lastDay: 10, days: [{ day: 7, kind: 'win' }, { day: 8, kind: 'saved' }, { day: 9, kind: 'win' }, { day: 10, kind: 'win' }] });
assert.equal(chain.days[0].day, 7);
assert.equal(chain.complete, true);
// Grant keys: per run, per window, scoped.
const rule = (o) => ({ key: 'k', metricKey: 'k', operator: '>=', tier: 1, threshold: 1, scope: 'player', scopeKey: null, period: 'none', repeatable: false, uniqueWinner: false, reward: null, active: true, sort: 0, ...o });
const NOW = Date.UTC(2026, 11, 6, 3, 0, 0); // Sun 6 Dec 2026 10:00 Bangkok
assert.equal(rules.grantKey(rule({ repeatable: true }), { runKey: '2026-12-01', now: NOW }), '2026-12-01');
assert.equal(rules.grantKey(rule({}), { runKey: '2026-12-01', now: NOW }), '', 'once ever');
assert.equal(rules.grantKey(rule({ period: 'month' }), { now: NOW }), '2026-12');
assert.equal(rules.grantKey(rule({ period: 'week' }), { now: NOW }), '2026-11-30', 'Monday start');
assert.equal(rules.grantKey(rule({ period: 'month' }), { scopeKey: 'cross', now: NOW }), 'cross@2026-12');
assert.equal(rules.windowKey('month', Date.UTC(2026, 11, 31, 18, 0, 0)), '2027-01', 'Bangkok month rolls at 17:00 UTC');

// A broken streak (3 missed days, 2 batteries) restarts the achievement: it can be earned again.
const F = 'gam-test-player-ffff06';
const tokF = await register(F);
for (let d = 0; d < 7; d++) { atDay(200 + d); await win(tokF); }
assert.equal((await wallet(tokF)).balances['streak-coin'], 1);
assert.equal(sqlite.prepare("SELECT value FROM player_metrics WHERE player_id=? AND metric_key='streak_in_a_row'").get(F).value, 7, 'metric = 7 after the first run');
for (let d = 10; d < 12; d++) { atDay(200 + d); const r = await win(tokF); assert.equal(r.streak.view.count, d - 9, 'streak reset after too many missed days'); assert.equal(r.streak.view.clean, d - 9); }
assert.deepEqual({ ...sqlite.prepare("SELECT value, run_key FROM player_metrics WHERE player_id=? AND metric_key='streak_in_a_row'").get(F) }, { value: 2, run_key: streakLib.dayLabel(streakLib.bangkokDay(DAY0) + 210) }, 'a break resets the metric: new run, value restarts');
for (let d = 12; d < 17; d++) { atDay(200 + d); await win(tokF); }
assert.equal((await wallet(tokF)).balances['streak-coin'], 2, 'second run: 7 clean days pay again');
assert.deepEqual(sqlite.prepare("SELECT period_key FROM player_achievements WHERE player_id=? AND achievement_id='streak-7-row' ORDER BY id").all(F).map((r) => r.period_key),
  [streakLib.dayLabel(streakLib.bangkokDay(DAY0) + 200), streakLib.dayLabel(streakLib.bangkokDay(DAY0) + 210)]);

// Table-driven: an admin edit takes effect without a deploy (give tier 14 a reward and add a 21-day tier), and inactive rows stop paying.
sqlite.prepare("UPDATE achievement_defs SET reward_type='streak_coin', reward_amount=3 WHERE \"key\"='streak-14-row'").run();
sqlite.prepare("INSERT INTO achievement_defs (\"key\", kind, threshold, repeatable, reward_type, reward_amount, created_at, updated_at) VALUES ('streak-3-row','streak_days',3,1,'streak_coin',2,1,1)").run();
sqlite.prepare("UPDATE achievement_defs SET active=0 WHERE \"key\"='streak-7-row'").run();
const H = 'gam-test-player-hhhh08';
const tokH = await register(H);
const hU = [];
for (let d = 0; d < 14; d++) { atDay(300 + d); hU.push(...(await win(tokH)).streak.unlocks.map((u) => u.achievementId)); }
assert.deepEqual(hU, ['streak-3-row', 'streak-14-row'], 'new tier pays, edited tier pays 3, inactive 7-day tier is skipped');
assert.equal((await wallet(tokH)).balances['streak-coin'], 5);
sqlite.prepare("DELETE FROM achievement_defs WHERE \"key\"='streak-3-row'").run();
sqlite.prepare("UPDATE achievement_defs SET reward_amount=1, active=1 WHERE \"key\"='streak-14-row'").run();
sqlite.prepare("UPDATE achievement_defs SET reward_type=NULL, reward_amount=NULL WHERE \"key\"='streak-14-row'").run();
sqlite.prepare("UPDATE achievement_defs SET active=1 WHERE \"key\"='streak-7-row'").run();

afterRulesTtl();
// List API: rules + this player's progress and earn counts.
const list = await (await call('/players/me/achievements', { headers: { authorization: `Bearer ${tokA}` } })).json();
assert.deepEqual(list.rows.map((r) => [r.key, r.threshold, r.reward?.amount ?? null, r.earned]), [['streak-7-row', 7, 1, 1], ['streak-14-row', 14, null, 1], ['streak-30-row', 30, null, 0], ['streak-60-row', 60, null, 0], ['streak-90-row', 90, null, 0]]);

// Unique winner (a future kind, not seeded): ONE player per (key, scope key, window); a second claim loses, a new window is open again.
sqlite.prepare("INSERT INTO achievement_defs (\"key\", kind, threshold, scope, period, unique_winner, created_at, updated_at) VALUES ('first-in-month-test','test_first',1,'global','month',1,1,1)").run();
const P1 = 'gam-test-player-pppp09', P2 = 'gam-test-player-qqqq10';
await register(P1); await register(P2);
const mkWin = (pid, id) => sqlite.prepare(`INSERT INTO win_reports (playerId, game, difficulty, score, client_id, created_at) VALUES (?,?,?,?,?,?) RETURNING id`).get(pid, 'cross', 'easy', 1, id, 1).id;
const evEvent = async (pid, wr) => {
  sqlite.prepare("INSERT INTO gam_events (player_id, origin_player_id, type, idem_key, win_report_id, payload_json, payload_sha256, def_version, app_version, actor, created_at) VALUES (?,?,'win.reported',?,?,'{}','x',?,'t','server',1)").run(pid, pid, `t:${wr}`, wr, GAM_VERSION);
  return sqlite.prepare('SELECT id FROM gam_events WHERE idem_key=?').get(`t:${wr}`).id;
};
const claim = async (pid, wr, scopeKey, now) => gam.evaluate(env.DB, pid, 'test_first', { value: 1, scopeKey, now, proofFor: () => ({ ids: [wr] }) });
const e1 = await evEvent(P1, mkWin(P1, 'w-1')), e2 = await evEvent(P2, mkWin(P2, 'w-2')), e3 = await evEvent(P2, mkWin(P2, 'w-3'));
const decNow = Date.UTC(2026, 11, 6, 3, 0, 0);
assert.equal((await claim(P1, e1, 'cross', decNow)).length, 1, 'first player of the month wins');
assert.equal((await claim(P2, e2, 'cross', decNow)).length, 0, 'second player loses');
assert.equal((await claim(P2, e2, 'cross', decNow + 86_400_000)).length, 0, 'still the same month');
assert.equal((await claim(P2, e2, 'piano', decNow)).length, 1, 'another game has its own winner');
assert.equal((await claim(P2, e3, 'cross', Date.UTC(2027, 0, 5, 3, 0, 0))).length, 1, 'next month is open again');
assert.deepEqual(sqlite.prepare("SELECT scope_key, period_key, exclusive FROM player_achievements WHERE achievement_id='first-in-month-test' ORDER BY id").all().map((r) => ({ ...r })),
  [{ scope_key: 'cross', period_key: 'cross@2026-12', exclusive: 1 }, { scope_key: 'piano', period_key: 'piano@2026-12', exclusive: 1 }, { scope_key: 'cross', period_key: 'cross@2027-01', exclusive: 1 }]);
// Race: both players claim at the same time; the unique index leaves exactly one winner.
const raced = await Promise.all([claim(P1, e1, 'race', decNow), claim(P2, e2, 'race', decNow)]);
assert.equal(raced.flat().length, 1, 'concurrent claims: one winner');
assert.equal(n("SELECT count(*) n FROM player_achievements WHERE achievement_id='first-in-month-test' AND scope_key='race'"), 1);
sqlite.prepare("DELETE FROM achievement_defs WHERE \"key\"='first-in-month-test'").run();

// --- 4. Backfill: a 14-day history arriving at once pays only fully remembered blocks. ---
const C = 'gam-test-player-cccc03';
await register(C);
const today = streakLib.bangkokDay(DAY0) + 300;
const days = []; for (let d = today - 9; d <= today; d++) days.push({ day: d, kind: 'win' });
const recC = { count: 12, best: 12, batteries: 2, lastDay: today, totalWins: 12, winsDay: today, winsToday: 1, days, clean: 10 };
const unlC = await gam.recordStreakEvidence(env.DB, C, recC, today - 1, {}, '0.8.6');
// 10 clean days remembered: the 7-day tier is proven by backfilled win days.
assert.equal(unlC.length, 1);
assert.equal(n("SELECT count(*) n FROM streak_days WHERE player_id=? AND source='backfill'", C), 10, 'no source row: backfill');

// --- 5. Append-only triggers. ---
const led = sqlite.prepare('SELECT id FROM coin_ledger WHERE player_id=? LIMIT 1').get(A).id;
assert.throws(() => sqlite.prepare('UPDATE coin_ledger SET delta=999 WHERE id=?').run(led), /append-only/);
assert.throws(() => sqlite.prepare('DELETE FROM coin_ledger WHERE id=?').run(led), /append-only/);
assert.throws(() => sqlite.prepare('DELETE FROM streak_days WHERE player_id=?').run(A), /append-only/);
assert.throws(() => sqlite.prepare('UPDATE streak_days SET kind=\'saved\' WHERE player_id=?').run(A), /append-only/);
assert.throws(() => sqlite.prepare('UPDATE gam_events SET player_id=? WHERE player_id=?').run(B, A), /append-only/, 'owner moves only with a merge row');
assert.throws(() => sqlite.prepare('DELETE FROM achievement_evidence').run(), /append-only/);
assert.throws(() => sqlite.prepare('DELETE FROM gam_definitions').run(), /append-only/);
assert.throws(() => sqlite.prepare('UPDATE gam_definitions SET json_text=\'{}\'').run(), /append-only/);
assert.throws(() => sqlite.prepare('INSERT INTO coin_ledger (player_id,origin_player_id,currency,delta,kind,completion_id,balance_after,idem_key,created_at) SELECT player_id,origin_player_id,currency,delta,kind,completion_id,balance_after,idem_key||\'x\',created_at FROM coin_ledger WHERE id=?').run(led), /UNIQUE/, 'one earn per completion and currency');

// --- 6. God void: a run that is evidence cannot be deleted; voiding reverses what it proved. ---
const D = 'gam-test-player-dddd04';
await register(D);
const dToday = streakLib.bangkokDay(DAY0) + 400;
sqlite.prepare(`INSERT INTO runs (sessionId,playerId,nickname,game,difficulty,seed,score,timeMs,version,ruleset,ts,integrity_ok,verified,created_at)
  VALUES ('sess-void-000001',?,'d','cross','easy',1,500,1000,'1','cross@1',1,1,1,1)`).run(D);
const dDays = []; for (let d = dToday - 6; d <= dToday; d++) dDays.push({ day: d, kind: 'win' });
const unlD = await gam.recordStreakEvidence(env.DB, D, { count: 7, best: 7, batteries: 2, lastDay: dToday, totalWins: 7, winsDay: dToday, winsToday: 1, days: dDays, clean: 7 }, dToday - 1, { runSessionId: 'sess-void-000001' }, '0.8.6');
assert.equal(unlD.length, 1);
assert.equal(sqlite.prepare('SELECT run_session_id r FROM streak_days WHERE player_id=? AND day_bkk=?').get(D, streakLib.dayLabel(dToday)).r, 'sess-void-000001');
assert.throws(() => sqlite.prepare("DELETE FROM runs WHERE sessionId='sess-void-000001'").run(), /FOREIGN KEY/, 'FK keeps evidence runs');
assert.equal(await gam.runIsEvidence(env.DB, 'sess-void-000001'), true);
const out = await gam.voidRun(env.DB, 'sess-void-000001', { role: 'super_god', via: 'password', playerId: null }, 'cheated run');
assert.equal(out.reversed, 1);
assert.ok(sqlite.prepare("SELECT voided_at FROM runs WHERE sessionId='sess-void-000001'").get().voided_at);
assert.equal(n('SELECT count(*) n FROM achievement_reversals'), 1);
assert.equal(n("SELECT count(*) n FROM player_badges WHERE player_id=? AND action='revoke'", D), 1);
assert.deepEqual(sqlite.prepare('SELECT kind, delta, balance_after FROM coin_ledger WHERE player_id=? ORDER BY id').all(D).map((r) => [r.kind, r.delta, r.balance_after]), [['earn', 1, 1], ['reverse', -1, 0]]);
assert.equal(sqlite.prepare("SELECT balance FROM player_wallet WHERE player_id=? AND currency='streak-coin'").get(D).balance, 0);
assert.equal(n("SELECT count(*) n FROM gam_audit WHERE action='void-run'"), 1);
assert.equal((await gam.voidRun(env.DB, 'sess-void-000001', { role: 'super_god', via: 'password', playerId: null }, 'again')).reversed, 0, 'void twice is a no-op');
assert.equal(await gam.liveRunFilter(env.DB), ' AND r.voided_at IS NULL');

// --- 7. LINE merge: rows follow the primary, origin stays, wallet rebuilt from the ledger. ---
sqlite.prepare("INSERT INTO player_merges (id, line_subject, primary_id, source_id, kind, ruleset, started_at) VALUES ('m-test-1','U1',?,?,'merge','merge@1',1)").run(A, B);
await gam.mergeGamification(env.DB, A, B, 'm-test-1');
assert.equal(n('SELECT count(*) n FROM streak_days WHERE player_id=?', B), 0);
assert.equal(n('SELECT count(*) n FROM streak_days WHERE player_id=? AND origin_player_id=?', A, B), 13);
assert.equal(sqlite.prepare("SELECT balance FROM player_wallet WHERE player_id=? AND currency='streak-coin'").get(A).balance, 2);
assert.equal(n('SELECT count(*) n FROM player_wallet WHERE player_id=?', B), 0);
assert.equal(n('SELECT count(*) n FROM player_metrics WHERE player_id=?', B), 0, 'the merged-away player keeps no metric rows');
assert.equal(n("SELECT count(*) n FROM gam_audit WHERE action='merge' AND merge_id='m-test-1'"), 1);
assert.equal((await wallet(tokA)).balances['streak-coin'], 2);

// --- 8. God erase: evidence goes only after an erase-player audit row; the audit row stays. ---
const before = n('SELECT count(*) n FROM gam_events WHERE player_id=?', A);
assert.ok(before > 0);
const erase = await gam.eraseStatements(env.DB, A, { role: 'super_god', via: 'token', playerId: 'god-player-1234567' });
await env.DB.batch(erase);
for (const t of ['streak_days', 'gam_events', 'player_achievements', 'player_badges', 'coin_ledger', 'player_wallet', 'player_metrics']) assert.equal(n(`SELECT count(*) n FROM ${t} WHERE player_id=?`, A), 0, t);
assert.equal(n("SELECT count(*) n FROM gam_audit WHERE action='erase-player' AND target_player_id=?", A), 1);
assert.equal(sqlite.prepare("SELECT actor_label FROM gam_audit WHERE action='erase-player'").get().actor_label, 'super_god:god-play', 'actor short id, never a token');
assert.equal(n('PRAGMA foreign_key_check'.replace('PRAGMA foreign_key_check', "SELECT count(*) n FROM pragma_foreign_key_check")), 0);

// --- 8b. Through the God API (super god bearer): DELETE run voids evidence runs, DELETE player erases. ---
const G = 'gam-test-god-0000005';
const tokG = await register(G);
sqlite.prepare("UPDATE players SET role='super_god' WHERE playerId=?").run(G);
const E = 'gam-test-player-eeee05';
await register(E);
const eToday = streakLib.bangkokDay(DAY0) + 500;
sqlite.prepare(`INSERT INTO runs (sessionId,playerId,nickname,game,difficulty,seed,score,timeMs,version,ruleset,ts,integrity_ok,verified,created_at)
  VALUES ('sess-god-0000001',?,'e','cross','easy',1,900,1000,'1','cross@1',1,1,1,1), ('sess-god-0000002',?,'e','cross','easy',2,100,1000,'1','cross@1',1,1,1,1)`).run(E, E);
const eDays = []; for (let d = eToday - 6; d <= eToday; d++) eDays.push({ day: d, kind: 'win' });
await gam.recordStreakEvidence(env.DB, E, { count: 7, best: 7, batteries: 2, lastDay: eToday, totalWins: 7, winsDay: eToday, winsToday: 1, days: eDays, clean: 7 }, eToday - 1, { runSessionId: 'sess-god-0000001' }, '0.8.6');
const godDel = (path) => call('/god' + path, { method: 'DELETE', headers: { authorization: `Bearer ${tokG}` } });
const v = await godDel('/runs/sess-god-0000001');
assert.equal(v.status, 200, await v.clone().text());
assert.deepEqual(await v.json(), { ok: true, voided: true, reversed: 1 });
assert.equal(n("SELECT count(*) n FROM runs WHERE sessionId='sess-god-0000001'"), 1, 'evidence run kept, voided');
const plain = await godDel('/runs/sess-god-0000002');
assert.deepEqual(await plain.json(), { ok: true }, 'a run that is not evidence is still deleted');
assert.equal(n("SELECT count(*) n FROM runs WHERE sessionId='sess-god-0000002'"), 0);
const board = await call('/god/games/cross/board?difficulty=easy', { headers: { authorization: `Bearer ${tokG}` } });
assert.ok(!(await board.json()).rows.some((r) => r.sessionId === 'sess-god-0000001'), 'God board hides voided runs');
const er = await godDel(`/players/${E}`);
assert.equal(er.status, 200, await er.clone().text());
assert.equal(n('SELECT count(*) n FROM players WHERE playerId=?', E), 0);
assert.equal(n('SELECT count(*) n FROM coin_ledger WHERE origin_player_id=?', E), 0);
assert.equal(n("SELECT count(*) n FROM gam_audit WHERE action='erase-player' AND target_player_id=?", E), 1);

// --- 9. Before migration 015a the game still works and nothing is awarded. ---
const bare = new DatabaseSync(':memory:');
const full = readFileSync('worker/schema.sql', 'utf8');
bare.exec(full.slice(0, full.indexOf('-- 0.8.7 gamification evidence')).replace(/voided_audit_id\s+INTEGER REFERENCES gam_audit\(id\)/, 'voided_audit_id INTEGER'));
const envBare = { APP_BASE: '/never', INVITE_MODE: 'public', ASSETS_KV: KV, DB: d1(bare) };
const callBare = (path, init = {}) => worker.fetch(new Request('https://games.itio.space/never/api' + path, init), envBare);
const rb = await callBare('/players/register', { method: 'POST', headers: JSON_H, body: JSON.stringify({ playerId: 'gam-test-bare-000001', nickname: 'bare' }) });
const tb = (await rb.json()).token;
const wb = await callBare('/players/me/streak/checkin', { method: 'POST', headers: { ...JSON_H, authorization: `Bearer ${tb}` }, body: JSON.stringify({ game: 'jig' }) });
assert.equal(wb.status, 200);
assert.deepEqual((await wb.json()).streak.unlocks, []);
const wal = await callBare('/players/me/wallet', { headers: { authorization: `Bearer ${tb}` } });
assert.deepEqual((await wal.json()).wallet.balances, {});
assert.deepEqual(await gam.eraseStatements(envBare.DB, 'x', { role: 'god', via: 'token', playerId: null }), []);

// --- 10. Deployed before migration 020: no achievement_defs, no scope columns. The built-in seed still pays the 7-day coin. ---
{
  const pre = new DatabaseSync(':memory:');
  let sql = readFileSync('worker/schema.sql', 'utf8');
  sql = sql.slice(0, sql.indexOf('-- 0.9.3 achievements (same as'))
    .replace(/  scope_key\s+TEXT NOT NULL DEFAULT ''[^\n]*\n  exclusive[^\n]*\n/, '')
    .replace(/CREATE UNIQUE INDEX IF NOT EXISTS player_achievements_exclusive\n[^\n]*\n/, '');
  assert.ok(!sql.includes('achievement_defs') && !sql.includes('exclusive'), 'schema cut to pre-020');
  pre.exec(sql);
  const envPre = { APP_BASE: '/never', INVITE_MODE: 'public', ASSETS_KV: KV, DB: d1(pre), GOD_ADMIN_PASSWORD: 'test-only-not-a-secret' };
  const callPre = (path, init = {}) => worker.fetch(new Request('https://games.itio.space/never/api' + path, init), envPre);
  const rp = await callPre('/players/register', { method: 'POST', headers: JSON_H, body: JSON.stringify({ playerId: 'gam-test-pre020-0001', nickname: 'pre' }) });
  const tp = (await rp.json()).token;
  let last;
  for (let d = 0; d < 7; d++) {
    atDay(400 + d);
    const r = await callPre('/players/me/streak/checkin', { method: 'POST', headers: { ...JSON_H, authorization: `Bearer ${tp}` }, body: JSON.stringify({ game: 'jig', clientId: `pre-${String(d).padStart(8, '0')}-bbbb-cccc-dddd-eeeeeeeeeeee` }) });
    last = (await r.json()).streak;
  }
  assert.equal(last.unlocks.length, 1, 'seed rules pay before the table exists');
  assert.equal(last.unlocks[0].coins.amount, 1);
  const list = await (await callPre('/players/me/achievements', { headers: { authorization: `Bearer ${tp}` } })).json();
  assert.equal(list.rows.length, 5);
  assert.equal(list.rows[0].earned, 1);
  assert.equal(list.rows[0].value, 7);
}

// --- 11. 1.3.0 default: coins are not paid. A 7-day tier still records the achievement and badge, writes no ledger row, and the wallet stays empty. ---
{
  gam.setCoinsPaid(false);
  const rn = await call('/players/register', { method: 'POST', headers: JSON_H, body: JSON.stringify({ playerId: 'gam-test-nocoin-0001', nickname: 'nocoin' }) });
  const tn = (await rn.json()).token;
  let last;
  for (let d = 0; d < 7; d++) {
    atDay(700 + d);
    const r = await call('/players/me/streak/checkin', { method: 'POST', headers: { ...JSON_H, authorization: `Bearer ${tn}` }, body: JSON.stringify({ game: 'jig', clientId: `nc-${String(d).padStart(8, '0')}-bbbb-cccc-dddd-eeeeeeeeeeee` }) });
    last = (await r.json()).streak;
  }
  assert.equal(last.unlocks.length, 1, 'the tier is still earned');
  assert.equal(last.unlocks[0].achievementId, 'streak-7-row');
  assert.equal(last.unlocks[0].badge, true, 'badge still granted');
  assert.equal(last.unlocks[0].coins, null, 'no coin is paid');
  assert.equal(sqlite.prepare("SELECT count(*) n FROM coin_ledger WHERE player_id='gam-test-nocoin-0001'").get().n, 0, 'no ledger row');
  const wal = await (await call('/players/me/wallet', { headers: { authorization: `Bearer ${tn}` } })).json();
  assert.deepEqual(wal.wallet.balances, {}, 'wallet empty');
  const list = await (await call('/players/me/achievements', { headers: { authorization: `Bearer ${tn}` } })).json();
  assert.equal(list.rows[0].earned, 1, 'the list still counts it');
  // Stored coins stay: a player who earned before keeps the ledger row and balance (dormant, not deleted).
  gam.setCoinsPaid(true);
}

Date.now = realNow;
console.log('gamification: streak tiers from achievement_defs (7 clean days = 1 Streak Coin, a battery resets, table-driven, unique-winner race-safe), linked append-only evidence; void/erase/merge ok');
