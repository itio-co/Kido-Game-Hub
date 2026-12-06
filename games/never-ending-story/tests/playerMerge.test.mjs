// Admin "merge players" (nes-player-merge, 0.10.0): the merge rules and the God API against a real SQLite database behind a
// D1-shaped adapter, using the current schema.sql. The fixture mirrors the shape of the real pair (an empty primary that has
// only a prologue save, a source with runs/save/streak/event/LINE link/tokens/win reports/shares/coins/achievement, and two
// older tombstones pointing at the source) with FAKE ids. Run by `npm test`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { rolldown } from 'rolldown';

async function load(input) {
  const bundle = await rolldown({ input, platform: 'neutral' });
  const { output } = await bundle.generate({ format: 'esm' });
  await bundle.close();
  return import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));
}
const { default: worker } = await load('worker/index.ts');
const { packRun } = await load('src/modules/minigame-core/runProto.ts');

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
  return {
    prepare,
    async batch(list) {
      db.exec('BEGIN');
      try { const out = []; for (const s of list) out.push(await s.run()); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
  };
}
const sqlite = new DatabaseSync(':memory:');
sqlite.exec(readFileSync('worker/schema.sql', 'utf8'));
// schema.sql carries player_metrics (migration 021, achievement admin); the merge must handle it.
sqlite.exec('CREATE TABLE IF NOT EXISTS player_metrics (player_id TEXT NOT NULL, metric_key TEXT NOT NULL, value INTEGER NOT NULL DEFAULT 0, run_key TEXT NOT NULL DEFAULT \'\', updated_at INTEGER NOT NULL, PRIMARY KEY (player_id, metric_key))');
const DB = d1(sqlite);
const ENV = { DB, ASSETS_KV: { get: async () => null, put: async () => {}, delete: async () => {} }, GOD_ADMIN_PASSWORD: 'test-only-password' };
const ORIGIN = 'https://games.itio.space';
async function call(method, path, { token, body } = {}) {
  const headers = { origin: ORIGIN };
  if (token) headers.authorization = `Bearer ${token}`;
  if (body) headers['content-type'] = 'application/json';
  const res = await worker.fetch(new Request(`${ORIGIN}/never/api${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined }), ENV);
  return { status: res.status, data: await res.json() };
}
let pass = 0;
const test = async (name, fn) => { await fn(); pass++; console.log('ok -', name); };
const q = (sql, ...a) => sqlite.prepare(sql).all(...a).map((r) => ({ ...r }));
const one = (sql, ...a) => sqlite.prepare(sql).get(...a);
const sha = (t) => createHash('sha256').update(t).digest('hex');

const PRIM = '11111111-aaaa-4aaa-8aaa-000000000001'; // "Nguan": empty, no LINE link
const SRC = '97b77777-bbbb-4bbb-8bbb-000000000002';  // the real save: LINE-linked
const OLD1 = '0ld00001-cccc-4ccc-8ccc-000000000003', OLD2 = '0ld00002-cccc-4ccc-8ccc-000000000004';
const GOD = 'god00001-dddd-4ddd-8ddd-000000000005', SUPER = 'sup00001-eeee-4eee-8eee-000000000006', OTHER = 'oth00001-ffff-4fff-8fff-000000000007';
const T = { prim: 'tok-prim', src: 'tok-src', src2: 'tok-src-device-2', god: 'tok-god', sup: 'tok-super', oth: 'tok-other' };
const CREATED_SRC = 1_700_000_000_000, CREATED_PRIM = 1_731_000_000_000, now = Date.now();
const ins = (id, nick, tok, role, created) => sqlite.prepare("INSERT INTO players (playerId, nickname, token_hash, created_at, last_seen, role) VALUES (?,?,?,?,?,?)").run(id, nick, tok ? sha(tok) : null, created, now - 3_600_000, role);
ins(PRIM, 'Nguan', T.prim, 'player', CREATED_PRIM);
ins(SRC, 'Source', T.src, 'player', CREATED_SRC);
ins(OLD1, 'old1', null, 'player', CREATED_SRC); ins(OLD2, 'old2', null, 'player', CREATED_SRC);
sqlite.prepare('UPDATE players SET merged_into=?, merged_at=1 WHERE playerId IN (?,?)').run(SRC, OLD1, OLD2);
ins(GOD, 'God', T.god, 'god', 1); ins(SUPER, 'Super', T.sup, 'super_god', 1); ins(OTHER, 'Other', T.oth, 'player', 1);
const doc = (extra = {}) => JSON.stringify({ 'nesg.player.v1': { version: 1, player: { onboardingComplete: true, textSize: 'lg' }, ...extra } });
sqlite.prepare("INSERT INTO player_state (playerId, state_json, rev, updated_at) VALUES (?,?,3,0)").run(PRIM, doc({ knowledge: { evidence: [] }, flow: {} }));
sqlite.prepare("INSERT INTO player_state (playerId, state_json, rev, updated_at) VALUES (?,?,9,0)").run(SRC, doc({ knowledge: { evidence: ['e1', 'e2'] }, flow: { storage: ['pin', 'cup'] } }));
sqlite.prepare("INSERT INTO player_home (playerId, room_json, rev, updated_at) VALUES (?,?,2,0)").run(SRC, JSON.stringify({ items: ['sofa'] }));
const today = Math.floor((Date.now() + 7 * 3600e3) / 86400e3);
const rec = { count: 8, best: 8, batteries: 1, lastDay: today, totalWins: 12, winsDay: today, winsToday: 1, days: [{ day: today, kind: 'win' }] };
sqlite.prepare('INSERT INTO player_streak (playerId, record_json, streak_count, best, last_day, rev, updated_at) VALUES (?,?,8,8,NULL,1,0)').run(SRC, JSON.stringify(rec));
sqlite.prepare("INSERT INTO player_events (playerId, eventId, status, progress_json, started_at, completed_at, updated_at) VALUES (?,?,?,?,?,?,0)").run(SRC, 'case-01', 'completed', '{}', 1, 2);
for (let i = 0; i < 3; i++) sqlite.prepare("INSERT INTO runs (sessionId,playerId,nickname,game,difficulty,seed,score,timeMs,ts,verified,created_at) VALUES (?,?,?,?,?,?,?,?,0,1,0)").run(`run-src-${i}`, SRC, 's', 'piano', 'easy', 1, 100 + i, 30000);
for (let i = 0; i < 2; i++) sqlite.prepare("INSERT INTO win_reports (playerId, game, created_at, client_id) VALUES (?,?,0,?)").run(SRC, 'jig', `c-${i}`);
sqlite.prepare("INSERT INTO shares (code, player_id, session_id, root_share_code, module, module_version, setting_json, stats_json, created_at) VALUES ('sh-1',?,'run-src-0','sh-1','piano','1','{}','{}',0)").run(SRC);
sqlite.prepare("INSERT INTO player_tokens (token_hash, playerId, kind, created_at) VALUES (?,?,'line',0)").run(sha(T.src2), SRC);
sqlite.prepare("INSERT INTO player_line_links (line_subject, playerId, kido_sub, bound_at) VALUES ('Uline-fake-subject-1234567',?,'kido-fake',1)").run(SRC);
sqlite.prepare("INSERT INTO player_line_pending (ticket_hash, line_subject, kido_sub, playerId, created_at, expires_at) VALUES ('tk1','Uline-fake-subject-1234567','kido-fake',?,1,2)").run(PRIM); // an expired ticket from the duplicate
sqlite.prepare("INSERT INTO player_metrics VALUES (?,?,?,?,0)").run(SRC, 'streak_in_a_row', 8, '2026-11-29');
sqlite.prepare("INSERT INTO player_metrics VALUES (?,?,?,?,0)").run(PRIM, 'streak_in_a_row', 1, 'x');
// gamification evidence: one verified run event, one achievement, 10 coins
sqlite.prepare("INSERT INTO gam_definitions (def_version, sha256, json_text, published_at) VALUES ('1.0.0','x','{}',0)").run();
sqlite.prepare("INSERT INTO gam_events (player_id, origin_player_id, type, idem_key, run_session_id, payload_json, payload_sha256, def_version, app_version, actor, created_at) VALUES (?,?,'run.verified','run.verified:run-src-0','run-src-0','{}','x','1.0.0','t','server',0)").run(SRC, SRC);
sqlite.prepare("INSERT INTO player_achievements (player_id, origin_player_id, achievement_id, def_version, trigger_event_id, completed_at) VALUES (?,?,'streak-7-row','1.0.0',1,0)").run(SRC, SRC);
sqlite.prepare("INSERT INTO coin_ledger (player_id, origin_player_id, currency, delta, kind, completion_id, balance_after, idem_key, created_at) VALUES (?,?,'streak-coin',10,'earn',1,10,'earn:completion:1',0)").run(SRC, SRC);
sqlite.prepare("INSERT INTO player_wallet (player_id, currency, balance, last_ledger_id, updated_at) VALUES (?,'streak-coin',10,1,0)").run(SRC);
sqlite.prepare("INSERT INTO counter_deltas (player_id, counter, delta, value_after, event_id, created_at) VALUES (?,'wins.total',1,1,1,0)").run(SRC);
sqlite.prepare("INSERT INTO player_counters (player_id, counter, value, last_delta_id, updated_at) VALUES (?,'wins.total',1,1,0)").run(SRC);

const body = { primary: PRIM, source: SRC, confirm: true };
const snapshotBefore = JSON.stringify([q('SELECT * FROM players ORDER BY playerId'), q('SELECT * FROM runs ORDER BY sessionId')]);

await test('only super_god may use the merge API (player 401/403, god 403)', async () => {
  assert.equal((await call('GET', '/god/player-merge/duplicates')).status, 401);
  for (const t of [T.oth, T.god]) {
    assert.equal((await call('GET', '/god/player-merge/duplicates', { token: t })).status, 403);
    assert.equal((await call('GET', `/god/player-merge/preview?primary=${PRIM}&source=${SRC}`, { token: t })).status, 403);
    assert.equal((await call('POST', '/god/player-merge', { token: t, body })).status, 403);
  }
  assert.equal((await call('GET', '/god/me', { token: T.sup })).data.actions.includes('users:merge'), true);
  assert.equal((await call('GET', '/god/me', { token: T.god })).data.actions.includes('users:merge'), false);
});
await test('duplicates list: the expired LINE ticket from a second player shows up, masked, with the link holder suggested', async () => {
  const r = await call('GET', '/god/player-merge/duplicates', { token: T.sup });
  assert.equal(r.status, 200);
  assert.equal(r.data.groups.length, 1);
  const g = r.data.groups[0];
  assert.equal(g.kind, 'pending'); assert.equal(g.suggestedPrimary, SRC);
  assert.deepEqual(g.candidates.map((c) => c.playerId).sort(), [PRIM, SRC].sort());
  assert.ok(!JSON.stringify(r.data).includes('Uline-fake-subject-1234567'), 'subject masked');
  assert.ok(!JSON.stringify(r.data).includes('kido-fake') && !JSON.stringify(r.data).includes('token_hash'));
});
await test('preview is read-only and shows the merged result (source save is the base, LINE link comes from the source)', async () => {
  const r = await call('GET', `/god/player-merge/preview?primary=${PRIM.slice(0, 8)}&source=${SRC.slice(0, 8)}`, { token: T.sup }); // 8-char ids work
  assert.equal(r.status, 200);
  assert.deepEqual([r.data.canMerge, r.data.blockers], [true, []]);
  assert.equal(r.data.primary.playerId, PRIM); assert.equal(r.data.primary.hasProgress, false); assert.equal(r.data.source.hasProgress, true);
  assert.deepEqual([r.data.result.docBase, r.data.result.runs, r.data.result.streak, r.data.result.winReports, r.data.result.shares, r.data.result.lineLink], ['source', 3, 8, 2, 1, 'from-source']);
  assert.equal(r.data.result.wallet['streak-coin'], 10);
  assert.equal(r.data.result.createdAt, CREATED_SRC); assert.equal(r.data.result.nickname, 'Nguan');
  assert.equal(r.data.result.tombstonesRetargeted, 2);
  assert.equal(JSON.stringify([q('SELECT * FROM players ORDER BY playerId'), q('SELECT * FROM runs ORDER BY sessionId')]), snapshotBefore);
  assert.equal(one('SELECT count(*) n FROM player_merges').n, 0);
});
await test('blockers: same player, unknown id, ambiguous prefix, tombstone', async () => {
  const pv = (p, s) => call('GET', `/god/player-merge/preview?primary=${p}&source=${s}`, { token: T.sup });
  assert.deepEqual((await pv(PRIM, PRIM)).data.blockers, ['same-player']);
  assert.equal((await pv(PRIM, 'zzzzzzzz-nope')).status, 404);
  assert.equal((await pv('0ld0000', SRC)).status, 400);
  assert.equal((await pv('0ld00', SRC)).status, 400, 'too short is a bad id');
  assert.equal((await pv('0ld00001', SRC)).data.blockers.includes('primary-merged'), true);
  assert.equal((await call('POST', '/god/player-merge', { token: T.sup, body: { ...body, primary: OLD1 } })).status, 409);
});
await test('both players linked to LINE is a blocker (God must unlink first)', async () => {
  sqlite.prepare("INSERT INTO player_line_links (line_subject, playerId, bound_at) VALUES ('Uline-other',?,1)").run(PRIM);
  const r = await call('GET', `/god/player-merge/preview?primary=${PRIM}&source=${SRC}`, { token: T.sup });
  assert.deepEqual([r.data.canMerge, r.data.blockers], [false, ['both-linked']]);
  assert.equal((await call('POST', '/god/player-merge', { token: T.sup, body })).status, 409);
  sqlite.prepare("DELETE FROM player_line_links WHERE line_subject='Uline-other'").run();
});
await test('merge needs confirm:true', async () => {
  assert.equal((await call('POST', '/god/player-merge', { token: T.sup, body: { ...body, confirm: false } })).status, 400);
  assert.equal(one('SELECT count(*) n FROM player_merges').n, 0);
});
let mergeId;
await test('merge: primary id kept, source save is the base, runs/win reports/shares/tokens/LINE link/metrics move, source tombstoned, old tombstones retargeted', async () => {
  const r = await call('POST', '/god/player-merge', { token: T.sup, body });
  assert.deepEqual([r.status, r.data.ok, r.data.noop, r.data.primaryId, r.data.sourceId], [200, true, false, PRIM, SRC]);
  mergeId = r.data.mergeId;
  const st = JSON.parse(one('SELECT state_json FROM player_state WHERE playerId=?', PRIM).state_json)['nesg.player.v1'];
  assert.deepEqual(st.knowledge.evidence, ['e1', 'e2']); assert.deepEqual(st.flow.storage, ['pin', 'cup']);
  assert.deepEqual(JSON.parse(one('SELECT room_json FROM player_home WHERE playerId=?', PRIM).room_json).items, ['sofa']);
  assert.equal(one('SELECT count(*) n FROM runs WHERE playerId=?', PRIM).n, 3); assert.equal(one('SELECT count(*) n FROM runs WHERE playerId=?', SRC).n, 0);
  assert.equal(one('SELECT streak_count c FROM player_streak WHERE playerId=?', PRIM).c, 8);
  assert.equal(one("SELECT status s FROM player_events WHERE playerId=? AND eventId='case-01'", PRIM).s, 'completed');
  assert.equal(one('SELECT count(*) n FROM win_reports WHERE playerId=?', PRIM).n, 2);
  assert.equal(one('SELECT count(*) n FROM shares WHERE player_id=?', PRIM).n, 1);
  assert.equal(one('SELECT playerId p FROM player_line_links').p, PRIM);
  assert.equal(one('SELECT playerId p FROM player_line_pending').p, PRIM);
  const s = one('SELECT merged_into, token_hash FROM players WHERE playerId=?', SRC);
  assert.deepEqual([s.merged_into, s.token_hash], [PRIM, null]);
  for (const o of [OLD1, OLD2]) assert.equal(one('SELECT merged_into m FROM players WHERE playerId=?', o).m, PRIM, 'older tombstone retargeted');
  const p = one('SELECT nickname, created_at FROM players WHERE playerId=?', PRIM);
  assert.deepEqual([p.nickname, p.created_at], ['Nguan', CREATED_SRC], 'nickname default = primary; earliest created_at');
  const m = one("SELECT value, run_key FROM player_metrics WHERE player_id=? AND metric_key='streak_in_a_row'", PRIM);
  assert.deepEqual([m.value, m.run_key], [8, '2026-11-29']); assert.equal(one('SELECT count(*) n FROM player_metrics WHERE player_id=?', SRC).n, 0);
});
await test('gamification follows: events, achievement, coins; wallet and counters rebuilt; origin stays the earner', async () => {
  for (const t of ['gam_events', 'player_achievements', 'coin_ledger', 'counter_deltas']) {
    assert.equal(one(`SELECT count(*) n FROM ${t} WHERE player_id=?`, PRIM).n, 1, t);
    assert.equal(one(`SELECT count(*) n FROM ${t} WHERE player_id=?`, SRC).n, 0, t);
  }
  assert.equal(one('SELECT origin_player_id o FROM coin_ledger').o, SRC);
  assert.deepEqual(q('SELECT player_id, currency, balance FROM player_wallet'), [{ player_id: PRIM, currency: 'streak-coin', balance: 10 }]);
  assert.deepEqual(q('SELECT player_id, counter, value FROM player_counters'), [{ player_id: PRIM, counter: 'wins.total', value: 1 }]);
});
await test('log: player_merges kind admin with actor and reason columns, a backup row, and a gam_audit row linked to it', async () => {
  const m = one('SELECT * FROM player_merges WHERE id=?', mergeId);
  assert.deepEqual([m.kind, m.primary_id, m.source_id, m.actor_player_id], ['admin', PRIM, SRC, SUPER]);
  assert.equal(JSON.parse(m.summary_json).docBase, 'source');
  assert.equal(one('SELECT count(*) n FROM player_merge_backups WHERE merge_id=?', mergeId).n, 1);
  const a = one("SELECT * FROM gam_audit WHERE action='merge' AND merge_id=?", mergeId);
  assert.deepEqual([a.target_player_id, a.actor_player_id, a.actor_via], [PRIM, SUPER, 'role']);
  assert.ok(a.reason.includes('Admin merge of 97b77777'));
});
await test('the session follows: the source device tokens (old and LINE) now resolve to the primary', async () => {
  for (const t of [T.src, T.src2, T.prim]) assert.equal((await call('GET', '/players/me', { token: t })).data.playerId, PRIM);
});
await test('a verified run still carrying the merged id is stored under the primary (no 401); another player token still gets 401', async () => {
  const run = { sessionId: 'run-after-merge-1', playerId: SRC, nickname: 'x', game: 'piano', difficulty: 'easy', seed: 5, score: 500, timeMs: 30000, version: '', timestampMs: Date.now(), challengerSessionId: '', challengerNickname: '', challengerScore: 0, challengerTimeMs: 0, ruleset: '' };
  const token = await packRun(run);
  const r = await call('POST', '/runs', { token: T.src, body: { token } });
  assert.deepEqual([r.status, r.data.ok, r.data.verified, r.data.stored], [200, true, true, true]);
  assert.equal(one("SELECT playerId p FROM runs WHERE sessionId='run-after-merge-1'").p, PRIM);
  const bad = await call('POST', '/runs', { token: T.oth, body: { token: await packRun({ ...run, sessionId: 'run-after-merge-2' }) } });
  assert.equal(bad.status, 401, "another player's token cannot post for the merged id");
});
await test('idempotent: repeating the merge is a no-op; duplicates list no longer offers the pair', async () => {
  const r = await call('POST', '/god/player-merge', { token: T.sup, body });
  assert.deepEqual([r.status, r.data.noop], [200, true]);
  assert.equal(one('SELECT count(*) n FROM player_merges').n, 1);
  assert.deepEqual((await call('GET', '/god/player-merge/duplicates', { token: T.sup })).data.groups, []);
});
await test('empty primary and empty source with a chosen nickname: source nickname applies on request', async () => {
  const A = 'aaaa0001-0000-4000-8000-00000000000a', B = 'bbbb0002-0000-4000-8000-00000000000b';
  ins(A, 'Alpha', null, 'player', 5); ins(B, 'Beta', null, 'player', 4);
  const r = await call('POST', '/god/player-merge', { token: T.sup, body: { primary: A, source: B, confirm: true, nickname: 'source', reason: 'dup test' } });
  assert.equal(r.status, 200);
  assert.equal(one('SELECT nickname n FROM players WHERE playerId=?', A).n, 'Beta');
  assert.equal(one('SELECT created_at c FROM players WHERE playerId=?', A).c, 4);
  assert.equal(one("SELECT reason r FROM player_merges WHERE kind='admin' AND source_id=?", B).r, 'dup test');
});
await test('an atomic failure leaves nothing half-merged (batch rolls back)', async () => {
  const C = 'cccc0003-0000-4000-8000-00000000000c', D = 'dddd0004-0000-4000-8000-00000000000d';
  ins(C, 'C', null, 'player', 5); ins(D, 'D', null, 'player', 4);
  sqlite.prepare("INSERT INTO runs (sessionId,playerId,nickname,game,difficulty,seed,score,timeMs,ts,verified,created_at) VALUES ('run-d-1',?,'d','piano','easy',1,1,1,0,1,0)").run(D);
  sqlite.exec("CREATE TRIGGER boom BEFORE UPDATE OF merged_into ON players WHEN NEW.playerId='" + D + "' BEGIN SELECT RAISE(ABORT,'boom'); END");
  const r = await call('POST', '/god/player-merge', { token: T.sup, body: { primary: C, source: D, confirm: true } }).catch((e) => ({ status: 500, e }));
  assert.notEqual(r.status, 200);
  assert.equal(one('SELECT playerId p FROM runs WHERE sessionId=?', 'run-d-1').p, D, 'run not moved');
  assert.equal(one('SELECT merged_into m FROM players WHERE playerId=?', D).m, null);
  sqlite.exec('DROP TRIGGER boom');
});
console.log(`playerMerge.test.mjs: ${pass} tests passed`);
