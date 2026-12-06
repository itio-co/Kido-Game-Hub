// Achievement admin API through the real Worker over SQLite (node:sqlite standing in for D1): God-only routes, RBAC,
// create / update / deactivate, validation errors, stats, metric values, audit rows, and that the player API sees edits.
// Test-only password and tokens; never a real secret. Run by `npm test`.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { rolldown } from 'rolldown';

async function load(input) {
  const bundle = await rolldown({ input });
  const { output } = await bundle.generate({ format: 'esm' });
  await bundle.close();
  return import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));
}
const { default: worker } = await load('worker/index.ts');

const sha = (s) => createHash('sha256').update(s).digest('hex');
const sqlite = new DatabaseSync(':memory:');
sqlite.exec(readFileSync('worker/schema.sql', 'utf8'));
const TOKENS = { player: 'test-only-ach-player', god: 'test-only-ach-god', super_god: 'test-only-ach-super' };
const IDS = { player: 'ach-player-0000001', god: 'ach-god-000000001', super_god: 'ach-super-00000001' };
for (const k of Object.keys(TOKENS)) {
  sqlite.prepare('INSERT INTO players (playerId, nickname, token_hash, created_at, last_seen, role) VALUES (?,?,?,?,?,?)')
    .run(IDS[k], `nick-${k}`, sha(TOKENS[k]), 1, 1, k);
}
const norm = (a) => a.map((v) => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v));
const db = {
  prepare(sql) {
    let args = [];
    const s = {
      bind(...a) { args = norm(a); return s; },
      async first() { return sqlite.prepare(sql).get(...args) ?? null; },
      async all() { return { results: sqlite.prepare(sql).all(...args) }; },
      async run() { const r = sqlite.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; },
    };
    return s;
  },
  async batch(list) {
    sqlite.exec('SAVEPOINT b');
    try { const out = []; for (const s of list) out.push(await s.run()); sqlite.exec('RELEASE b'); return out; }
    catch (e) { sqlite.exec('ROLLBACK TO b'); sqlite.exec('RELEASE b'); throw e; }
  },
};
const kvValues = new Map();
const kv = {
  async getWithMetadata() { return { value: null, metadata: null }; },
  async get(key, type) { const raw = kvValues.get(key); return raw == null ? null : type === 'json' ? JSON.parse(raw) : raw; },
  async put(key, value) { kvValues.set(key, value); },
  async delete(key) { kvValues.delete(key); },
};
const env = { APP_BASE: '/never', ASSETS_KV: kv, DB: db, GOD_ADMIN_PASSWORD: 'test-only-password' };
const url = (path) => 'https://games.itio.space/never/api' + path;
let cookie = '';
const as = (who, init = {}) => ({ ...init, headers: { 'content-type': 'application/json', ...(who === 'cookie' ? { cookie } : who ? { authorization: `Bearer ${TOKENS[who]}` } : {}), ...(init.headers ?? {}) } });
const call = async (path, who, init) => {
  const r = await worker.fetch(new Request(url('/god' + path), as(who, init)), env);
  return { status: r.status, body: await r.json() };
};
const send = (path, who, body, method = 'POST') => call(path, who, { method, body: JSON.stringify(body) });

const login = await worker.fetch(new Request(url('/god/login'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'test-only-password' }) }), env);
assert.equal(login.status, 200);
cookie = login.headers.get('set-cookie').split(';')[0];

// ---- auth: anonymous 401, player 403, god 403 until a policy grants it (no seed has achievements:*)
for (const [p, init] of [['/achievements'], ['/achievements/stats'], ['/achievements/metrics'], ['/achievements/metrics/values?metric=streak_in_a_row'], ['/achievements/reward-types'], ['/achievements', { method: 'POST', body: '{}' }], ['/achievements/streak-7-row', { method: 'PUT', body: '{}' }], ['/achievements/streak-7-row', { method: 'DELETE' }]]) {
  assert.equal((await call(p, null, init)).status, 401, `anonymous ${init?.method ?? 'GET'} ${p}`);
  assert.equal((await call(p, 'player', init)).status, 403, `player ${init?.method ?? 'GET'} ${p}`);
  assert.equal((await call(p, 'god', init)).status, 403, `god without a policy ${init?.method ?? 'GET'} ${p}`);
}
assert.ok(!(await call('/me', 'god')).body.actions.some((a) => a.startsWith('achievements:')), 'not in the god seed');
for (const who of ['super_god', 'cookie']) {
  const me = await call('/me', who);
  assert.ok(me.body.actions.includes('achievements:read') && me.body.actions.includes('achievements:write'), `${who} has both`);
}
assert.equal(sqlite.prepare('SELECT count(*) n FROM gam_audit').get().n, 0, 'denied calls wrote nothing');

// ---- policy: read alone does not allow writes; write is separate
const grant = (actions, name) => send('/policies', 'super_god', { name, effect: 'allow', subjects: [{ type: 'role', id: 'god' }], actions });
assert.equal((await grant(['achievements:read'], 'God reads achievements')).status, 201);
assert.equal((await call('/achievements', 'god')).status, 200, 'god can read after the read policy');
assert.equal((await send('/achievements', 'god', { key: 'try-1-row', metricKey: 'streak_in_a_row', threshold: 1 })).status, 403, 'read does not imply write');
assert.equal((await grant(['achievements:write'], 'God writes achievements')).status, 201);

// ---- list / metrics / reward types / stats
let r = await call('/achievements', 'super_god');
assert.equal(r.status, 200);
assert.equal(r.body.ready, true);
assert.deepEqual(r.body.rows.map((x) => [x.key, x.tier, x.threshold, x.reward]), [
  ['streak-7-row', 1, 7, { type: 'streak_coin', amount: 1 }],
  ['streak-14-row', 2, 14, null], ['streak-30-row', 3, 30, null], ['streak-60-row', 4, 60, null], ['streak-90-row', 5, 90, null],
]);
assert.deepEqual(r.body.metrics.map((m) => m.key), ['streak_in_a_row']);
assert.deepEqual(r.body.operators, ['>=']);
assert.deepEqual((await call('/achievements/reward-types', 'super_god')).body.rewardTypes, [{ type: 'streak_coin', currency: 'streak-coin' }]);
assert.equal((await call('/achievements/metrics', 'super_god')).body.metrics[0].key, 'streak_in_a_row');
assert.deepEqual((await call('/achievements/stats', 'super_god')).body.stats.map((s) => [s.key, s.grants, s.players]), [['streak-7-row', 0, 0], ['streak-14-row', 0, 0], ['streak-30-row', 0, 0], ['streak-60-row', 0, 0], ['streak-90-row', 0, 0]]);

// ---- create: valid, defaults, audit, and every kind of rejection
r = await send('/achievements', 'super_god', { key: 'streak-120-row', metricKey: 'streak_in_a_row', threshold: 120, reward: { type: 'streak_coin', amount: 3 }, reason: 'new top tier' });
assert.equal(r.status, 201, JSON.stringify(r.body));
assert.equal(r.body.row.tier, 6, 'no tier given: the next free one of the metric');
assert.deepEqual(r.body.row.reward, { type: 'streak_coin', amount: 3 });
assert.equal(r.body.row.createdBy, 'super_god:ach-supe');
assert.equal(sqlite.prepare('SELECT kind FROM achievement_defs WHERE "key"=?').get('streak-120-row').kind, 'streak_in_a_row', 'kind mirrors the metric');
const bad = async (body, field, code, status = 400) => {
  const x = await send('/achievements', 'super_god', body);
  assert.equal(x.status, status, JSON.stringify(body));
  if (code) assert.ok(x.body.errors?.some((e) => e.field === field && e.code === code) || x.body.error === code, `${field}:${code} in ${JSON.stringify(x.body)}`);
};
const ok = { key: 'x-1-row', metricKey: 'streak_in_a_row', threshold: 5 };
await bad({ ...ok, reward: { type: 'streak_coin' } }, 'reward', 'reward-incomplete');
await bad({ ...ok, reward: { amount: 2 } }, 'reward', 'reward-incomplete');
await bad({ ...ok, uniqueWinner: true }, 'uniqueWinner', 'unique-needs-global');
await bad({ ...ok, threshold: 0 }, 'threshold', 'bad-threshold');
await bad({ ...ok, metricKey: 'finish_games' }, 'metricKey', 'unknown-metric');
await bad({ ...ok, extra: 1 }, 'extra', 'unknown-field');
await bad({ ...ok, key: 'stats' }, 'key', 'bad-key');
await bad({ ...ok, reason: 'x' }, 'reason', 'bad-reason');
await bad({ ...ok, key: 'streak-7-row' }, null, 'key-exists', 409);
await bad({ ...ok, tier: 1 }, null, 'tier-exists', 409);
assert.equal((await call('/achievements', 'super_god', { method: 'POST', body: '{nope' })).body.error, 'bad-json');
assert.equal(sqlite.prepare("SELECT count(*) n FROM achievement_defs WHERE \"key\"='x-1-row'").get().n, 0, 'rejected requests insert nothing');
// the DB constraint is the second line of defence: the same bad input straight into SQL is refused too
assert.throws(() => sqlite.prepare("INSERT INTO achievement_defs (\"key\", kind, metric_key, tier, threshold, reward_type, created_at, updated_at) VALUES ('raw-1','m','m',9,1,'streak_coin',1,1)").run(), /CHECK/);

// ---- update: owner sets the 14 tier reward (the stated use), tier swap conflicts, immutables, 404
r = await send('/achievements/streak-14-row', 'god', { reward: { type: 'streak_coin', amount: 2 }, reason: 'owner decided 14-day reward' }, 'PUT');
assert.equal(r.status, 200, JSON.stringify(r.body));
assert.deepEqual(r.body.row.reward, { type: 'streak_coin', amount: 2 });
assert.equal(r.body.row.updatedBy, 'god:ach-god-');
assert.equal((await send('/achievements/streak-14-row', 'super_god', { metricKey: 'other' }, 'PUT')).body.errors[0].code, 'immutable');
assert.equal((await send('/achievements/streak-14-row', 'super_god', { tier: 1 }, 'PUT')).status, 409, 'tier taken');
assert.equal((await send('/achievements/streak-14-row', 'super_god', { reward: { type: 'streak_coin', amount: 0 } }, 'PUT')).status, 400);
assert.equal((await send('/achievements/nope-1-row', 'super_god', { threshold: 3 }, 'PUT')).status, 404);
assert.equal((await send('/achievements/streak-14-row', 'cookie', { threshold: 15 }, 'PUT')).status, 200, 'password session may write');
r = await send('/achievements/streak-14-row', 'super_god', { reward: null, threshold: 14 }, 'PUT');
assert.equal(r.body.row.reward, null, 'reward can be cleared');

// ---- the player-facing list (cache cleared by the admin write on this isolate) reflects the edit
await send('/achievements/streak-30-row', 'super_god', { reward: { type: 'streak_coin', amount: 4 } }, 'PUT');
const mine = await worker.fetch(new Request(url('/players/me/achievements'), { headers: { authorization: `Bearer ${TOKENS.player}` } }), env);
assert.equal(mine.status, 200);
const mineBody = await mine.json();
assert.deepEqual(mineBody.rows.find((a) => a.key === 'streak-30-row').reward, { type: 'streak_coin', amount: 4 });
assert.equal(mineBody.rows.find((a) => a.key === 'streak-30-row').metricKey, 'streak_in_a_row');

// ---- deactivate (soft delete): the row stays, the player list drops it; reactivate with PUT
r = await call('/achievements/streak-60-row?reason=paused%20for%20now', 'super_god', { method: 'DELETE' });
assert.equal(r.status, 200);
assert.equal(r.body.row.active, false);
assert.equal((await call('/achievements/streak-60-row', 'super_god', { method: 'DELETE' })).status, 200, 'deactivating twice is fine');
assert.equal(sqlite.prepare("SELECT active FROM achievement_defs WHERE \"key\"='streak-60-row'").get().active, 0);
const mine2 = await (await worker.fetch(new Request(url('/players/me/achievements'), { headers: { authorization: `Bearer ${TOKENS.player}` } }), env)).json();
assert.ok(!mine2.rows.some((a) => a.key === 'streak-60-row'), 'inactive tiers are hidden from players');
assert.equal((await send('/achievements/streak-60-row', 'super_god', { active: true }, 'PUT')).body.row.active, true);

// ---- stats and metric values
sqlite.prepare("INSERT INTO player_metrics (player_id, metric_key, value, run_key, updated_at) VALUES (?,?,?,?,?)").run(IDS.player, 'streak_in_a_row', 12, '2026-11-24', 1_000);
sqlite.prepare("INSERT INTO player_metrics (player_id, metric_key, value, run_key, updated_at) VALUES (?,?,?,?,?)").run('someone-else-0001', 'streak_in_a_row', 40, '2026-10-30', 2_000);
r = await call('/achievements/metrics/values?metric=streak_in_a_row', 'god');
assert.equal(r.status, 200);
assert.deepEqual(r.body.rows.map((x) => [x.playerId, x.nickname, x.value, x.runKey]), [['someone-else-0001', '', 40, '2026-10-30'], [IDS.player, 'nick-player', 12, '2026-11-24']], 'highest first, nickname joined');
assert.deepEqual((await call('/achievements/metrics/values?metric=streak_in_a_row&player=ach-play', 'god')).body.rows.map((x) => x.value), [12], 'player id prefix');
assert.equal((await call('/achievements/metrics/values?metric=streak_in_a_row&limit=1', 'god')).body.rows.length, 1);
assert.equal((await call('/achievements/metrics/values?metric=nope', 'god')).body.error, 'unknown-metric');
assert.equal((await call('/achievements/metrics/values', 'god')).status, 400);
assert.equal((await call('/achievements/metrics/values?metric=streak_in_a_row&player=%25', 'god')).body.error, 'bad-player', 'no LIKE wildcards');
assert.equal((await call('/achievements/metrics/values?metric=streak_in_a_row', 'player')).status, 403);
// a grant row, inserted directly (the evidence chain is covered by gamStreakCoins.test.mjs)
sqlite.exec('PRAGMA foreign_keys=OFF');
sqlite.prepare("INSERT INTO player_achievements (player_id, origin_player_id, achievement_id, tier, period_key, def_version, trigger_event_id, completed_at) VALUES (?,?,?,?,?,?,?,?)").run(IDS.player, IDS.player, 'streak-7-row', 1, '2026-11-24', '1.3.0', 1, 5);
sqlite.exec('PRAGMA foreign_keys=ON');
r = await call('/achievements/stats', 'god');
assert.deepEqual(r.body.stats.find((s) => s.key === 'streak-7-row'), { key: 'streak-7-row', grants: 1, players: 1, reversed: 0, lastAt: 5, defined: true });

// ---- audit: one row per successful write, never a token or password
const audit = sqlite.prepare("SELECT action, actor_via, actor_label, reason, before_json, after_json FROM gam_audit ORDER BY id").all();
assert.deepEqual(audit.map((a) => a.action).slice(0, 3), ['achievement-def-create', 'achievement-def-update', 'achievement-def-update']);
assert.ok(audit.filter((a) => a.action === 'achievement-def-deactivate').length === 2);
for (const a of audit) {
  const text = JSON.stringify(a);
  for (const secret of [...Object.values(TOKENS), sha(TOKENS.god), 'test-only-password']) assert.ok(!text.includes(secret), 'no secret in the audit row');
  assert.ok(a.actor_label.length <= 24);
}
assert.equal(audit[0].reason, 'new top tier');
assert.equal(JSON.parse(audit[1].after_json).reward.amount, 2);

console.log('achievement admin HTTP: RBAC (anon 401, player/god 403, policy-gated), CRUD, validation, stats, metric values, audit, player list sees edits');
