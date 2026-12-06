// 0.8.7 gamification (module 1.0.0, definitions 1.1.0 since the first-clear achievement): "Collect streak 7 days in a row" pays Streak Coins with full evidence.
// Covers: migration 015a/015b on main's schema (re-run), award after 7 days, idempotent retries, >=5 win days,
// second block, wallet API, append-only triggers, God void (reversal), God erase, LINE merge. node:sqlite, `npm test`.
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
      .replace(/assisted_inputs(\s+)INTEGER,\n\s*-- 0\.8\.8 \(migration 015b\)[^\n]*\n\s*voided_at\s+INTEGER,\n\s*voided_audit_id[^\n]*\n/, 'assisted_inputs$1INTEGER\n');
  }
  assert.ok(!base.includes('voided_at'), 'pre-015 schema');
  const old = new DatabaseSync(':memory:');
  old.exec(base);
  assert.equal(old.prepare("SELECT count(*) n FROM sqlite_master WHERE name='gam_audit'").get().n, 0);
  old.exec(MIG_A);
  old.exec(MIG_A); // idempotent
  old.exec(MIG_B);
  assert.throws(() => old.exec(MIG_B), /duplicate column/, '015b is not re-runnable (like 014)');
  const tables = old.prepare("SELECT name FROM sqlite_master WHERE type='table' AND (name LIKE 'gam_%' OR name IN ('streak_days','coin_ledger','player_wallet','player_achievements','achievement_evidence'))").all().map((r) => r.name);
  for (const t of ['gam_definitions', 'gam_audit', 'gam_events', 'streak_days', 'coin_ledger', 'player_wallet', 'player_achievements', 'achievement_evidence']) assert.ok(tables.includes(t), t);
  assert.ok(old.prepare("PRAGMA table_info(runs)").all().some((c) => c.name === 'voided_at'));
  assert.equal(old.prepare('PRAGMA foreign_key_check').all().length, 0);
}

// --- 2. Live worker on the full schema with a fake clock. ---
const sqlite = new DatabaseSync(':memory:');
sqlite.exec(readFileSync('worker/schema.sql', 'utf8'));
sqlite.exec(MIG_A); // schema.sql already has it: still a no-op
assert.equal(sqlite.prepare('PRAGMA foreign_keys').get().foreign_keys, 1, 'FKs on like D1');

const KV = { async getWithMetadata() { return { value: null, metadata: null }; }, async get() { return null; }, async put() {}, async delete() {} };
const env = { APP_BASE: '/never', INVITE_MODE: 'public', ASSETS_KV: KV, DB: d1(sqlite), GOD_ADMIN_PASSWORD: 'test-only-not-a-secret' };
const call = (path, init = {}) => worker.fetch(new Request('https://games.itio.space/never/api' + path, init), env);
const JSON_H = { 'content-type': 'application/json' };
const realNow = Date.now;
const DAY0 = Date.UTC(2026, 11, 1, 5, 0, 0); // 1 Dec 2026 12:00 Bangkok
const atDay = (n) => { Date.now = () => DAY0 + n * 86_400_000; };

async function register(id) {
  const res = await call('/players/register', { method: 'POST', headers: JSON_H, body: JSON.stringify({ playerId: id, nickname: id.slice(0, 6) }) });
  assert.equal(res.status, 200, await res.clone().text());
  return (await res.json()).token;
}
let seq = 0;
async function win(token, clientId = `win-${String(++seq).padStart(8, '0')}-bbbb-cccc-dddd-eeeeeeeeeeee`) {
  const res = await call('/players/me/streak/win', { method: 'POST', headers: { ...JSON_H, authorization: `Bearer ${token}` }, body: JSON.stringify({ game: 'jig', score: 10, clientId }) });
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
assert.equal(n("SELECT count(*) n FROM streak_days WHERE player_id=? AND source='live' AND win_report_id IS NOT NULL", A), 6, 'each day links its win_reports row');
atDay(6);
const day7 = await win(tokA);
assert.equal(day7.streak.unlocks.length, 1, 'day 7 completes the block');
assert.deepEqual(day7.streak.unlocks[0], { achievementId: 'streak-7-row', periodKey: '2026-12-01#1', badge: true, coins: { currency: 'streak-coin', amount: 10 } });
assert.equal((await wallet(tokA)).balances['streak-coin'], 10);
const comp = sqlite.prepare('SELECT * FROM player_achievements WHERE player_id=?').get(A);
assert.equal(comp.period_start, '2026-12-01');
assert.equal(comp.period_end, '2026-12-07');
assert.equal(comp.def_version, '1.1.0', 'new awards pin the current definitions version (1.1.0 adds the client-held first-clear entry; the streak rule is identical to 1.0.0)');
const ev = sqlite.prepare('SELECT ordinal, role, e.payload_json FROM achievement_evidence ae JOIN gam_events e ON e.id=ae.event_id WHERE completion_id=? ORDER BY ordinal').all(comp.id);
assert.equal(ev.length, 7);
assert.equal(ev[6].role, 'trigger');
assert.equal(JSON.parse(ev[6].payload_json).win.game, 'jig', 'trigger evidence keeps a snapshot of the win');
assert.equal(n('SELECT count(*) n FROM gam_definitions'), 1);
// Linkable end to end: coin -> completion -> evidence -> streak day -> win report.
assert.equal(n(`SELECT count(*) n FROM coin_ledger l JOIN player_achievements pa ON pa.id=l.completion_id
  JOIN achievement_evidence ae ON ae.completion_id=pa.id JOIN gam_events e ON e.id=ae.event_id
  JOIN streak_days s ON s.id=e.streak_day_id JOIN win_reports w ON w.id=s.win_report_id WHERE l.player_id=?`, A), 7);

// Idempotency: the same clientId again, and another win the same day, pay nothing.
const retry = await win(tokA, day7.clientId);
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

// Second block (days 8-14): +10 more, no second badge.
for (let d = 7; d < 14; d++) { atDay(d); const r = await win(tokA); if (d < 13) assert.equal(r.streak.unlocks.length, 0); else { assert.equal(r.streak.unlocks.length, 1); assert.equal(r.streak.unlocks[0].periodKey, '2026-12-01#2'); assert.equal(r.streak.unlocks[0].badge, false); } }
assert.equal((await wallet(tokA)).balances['streak-coin'], 20);
assert.equal(n("SELECT count(*) n FROM player_badges WHERE player_id=? AND action='grant'", A), 1);
assert.deepEqual(sqlite.prepare('SELECT balance_after b FROM coin_ledger WHERE player_id=? ORDER BY id').all(A).map((r) => r.b), [10, 20]);

// --- 3. >=5 real wins in the 7 days. Battery-saved days bridge but do not count as wins. ---
const B = 'gam-test-player-bbbb02';
const tokB = await register(B);
// Win day 1, miss 2-3 (2 batteries), win 4..7: 5 wins + 2 saved = pays.
for (const d of [0, 3, 4, 5]) { atDay(100 + d); await win(tokB); }
atDay(106);
const b7 = await win(tokB);
assert.equal(b7.streak.view.count, 5, 'count = win days');
assert.equal(b7.streak.unlocks.length, 1, '5 wins + 2 saved days complete 7 days in a row');
const saved = sqlite.prepare("SELECT kind, source, settled_by_day_id FROM streak_days WHERE player_id=? AND kind='saved'").all(B);
assert.equal(saved.length, 2);
assert.ok(saved.every((s) => s.source === 'live' && s.settled_by_day_id), 'saved days point at the win that settled them');
// Pure rule: 4 wins + 3 saved does not pay.
const def = rules.streakBlockDef();
const four = new Map([[1, 'win'], [2, 'saved'], [3, 'saved'], [4, 'saved'], [5, 'win'], [6, 'win'], [7, 'win']]);
assert.equal(rules.provenBlocks(1, 7, four, def).length, 0);
const gap = new Map([[1, 'win'], [2, 'win'], [3, 'win'], [5, 'win'], [6, 'win'], [7, 'win']]);
assert.equal(rules.provenBlocks(1, 7, gap, def).length, 0, 'a day without evidence leaves the block unpaid');
// Run start with saved days: count (wins) is not calendar length.
const chain = rules.runChain({ count: 3, lastDay: 10, days: [{ day: 7, kind: 'win' }, { day: 8, kind: 'saved' }, { day: 9, kind: 'win' }, { day: 10, kind: 'win' }] });
assert.equal(chain.days[0].day, 7);
assert.equal(chain.complete, true);

// --- 4. Backfill: a 14-day history arriving at once pays only fully remembered blocks. ---
const C = 'gam-test-player-cccc03';
await register(C);
const today = streakLib.bangkokDay(DAY0) + 300;
const days = []; for (let d = today - 9; d <= today; d++) days.push({ day: d, kind: 'win' });
const recC = { count: 12, best: 12, batteries: 2, lastDay: today, totalWins: 12, winsDay: today, winsToday: 1, days };
const unlC = await gam.recordStreakEvidence(env.DB, C, recC, today - 1, {}, '0.8.6');
// Run started 2 days before history: the server anchors at the first evidenced day -> one full block of 7 in 10 days.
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
const unlD = await gam.recordStreakEvidence(env.DB, D, { count: 7, best: 7, batteries: 2, lastDay: dToday, totalWins: 7, winsDay: dToday, winsToday: 1, days: dDays }, dToday - 1, { runSessionId: 'sess-void-000001' }, '0.8.6');
assert.equal(unlD.length, 1);
assert.equal(sqlite.prepare('SELECT run_session_id r FROM streak_days WHERE player_id=? AND day_bkk=?').get(D, streakLib.dayLabel(dToday)).r, 'sess-void-000001');
assert.throws(() => sqlite.prepare("DELETE FROM runs WHERE sessionId='sess-void-000001'").run(), /FOREIGN KEY/, 'FK keeps evidence runs');
assert.equal(await gam.runIsEvidence(env.DB, 'sess-void-000001'), true);
const out = await gam.voidRun(env.DB, 'sess-void-000001', { role: 'super_god', via: 'password', playerId: null }, 'cheated run');
assert.equal(out.reversed, 1);
assert.ok(sqlite.prepare("SELECT voided_at FROM runs WHERE sessionId='sess-void-000001'").get().voided_at);
assert.equal(n('SELECT count(*) n FROM achievement_reversals'), 1);
assert.equal(n("SELECT count(*) n FROM player_badges WHERE player_id=? AND action='revoke'", D), 1);
assert.deepEqual(sqlite.prepare('SELECT kind, delta, balance_after FROM coin_ledger WHERE player_id=? ORDER BY id').all(D).map((r) => [r.kind, r.delta, r.balance_after]), [['earn', 10, 10], ['reverse', -10, 0]]);
assert.equal(sqlite.prepare("SELECT balance FROM player_wallet WHERE player_id=? AND currency='streak-coin'").get(D).balance, 0);
assert.equal(n("SELECT count(*) n FROM gam_audit WHERE action='void-run'"), 1);
assert.equal((await gam.voidRun(env.DB, 'sess-void-000001', { role: 'super_god', via: 'password', playerId: null }, 'again')).reversed, 0, 'void twice is a no-op');
assert.equal(await gam.liveRunFilter(env.DB), ' AND r.voided_at IS NULL');

// --- 7. LINE merge: rows follow the primary, origin stays, wallet rebuilt from the ledger. ---
sqlite.prepare("INSERT INTO player_merges (id, line_subject, primary_id, source_id, kind, ruleset, started_at) VALUES ('m-test-1','U1',?,?,'merge','merge@1',1)").run(A, B);
await gam.mergeGamification(env.DB, A, B, 'm-test-1');
assert.equal(n('SELECT count(*) n FROM streak_days WHERE player_id=?', B), 0);
assert.equal(n('SELECT count(*) n FROM streak_days WHERE player_id=? AND origin_player_id=?', A, B), 7);
assert.equal(sqlite.prepare("SELECT balance FROM player_wallet WHERE player_id=? AND currency='streak-coin'").get(A).balance, 30);
assert.equal(n('SELECT count(*) n FROM player_wallet WHERE player_id=?', B), 0);
assert.equal(n("SELECT count(*) n FROM gam_audit WHERE action='merge' AND merge_id='m-test-1'"), 1);
assert.equal((await wallet(tokA)).balances['streak-coin'], 30);

// --- 8. God erase: evidence goes only after an erase-player audit row; the audit row stays. ---
const before = n('SELECT count(*) n FROM gam_events WHERE player_id=?', A);
assert.ok(before > 0);
const erase = await gam.eraseStatements(env.DB, A, { role: 'super_god', via: 'token', playerId: 'god-player-1234567' });
await env.DB.batch(erase);
for (const t of ['streak_days', 'gam_events', 'player_achievements', 'player_badges', 'coin_ledger', 'player_wallet']) assert.equal(n(`SELECT count(*) n FROM ${t} WHERE player_id=?`, A), 0, t);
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
await gam.recordStreakEvidence(env.DB, E, { count: 7, best: 7, batteries: 2, lastDay: eToday, totalWins: 7, winsDay: eToday, winsToday: 1, days: eDays }, eToday - 1, { runSessionId: 'sess-god-0000001' }, '0.8.6');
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
const wb = await callBare('/players/me/streak/win', { method: 'POST', headers: { ...JSON_H, authorization: `Bearer ${tb}` }, body: JSON.stringify({ game: 'jig' }) });
assert.equal(wb.status, 200);
assert.deepEqual((await wb.json()).streak.unlocks, []);
const wal = await callBare('/players/me/wallet', { headers: { authorization: `Bearer ${tb}` } });
assert.deepEqual((await wal.json()).wallet.balances, {});
assert.deepEqual(await gam.eraseStatements(envBare.DB, 'x', { role: 'god', via: 'token', playerId: null }), []);

Date.now = realNow;
console.log('gamification: 7-day streak block pays 10 Streak Coins once, with linked append-only evidence; void/erase/merge ok');
