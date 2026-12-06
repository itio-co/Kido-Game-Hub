// Achievement admin (gamification 1.2.0), unit level: checkRule validation (every error code), the metrics registry,
// setMetric / incrementMetric, the rules cache with admin-write invalidation, and the 503 path before migration 021.
// node:sqlite stands in for D1. Run by `npm test`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { resolve } from 'node:path';
import { rolldown } from 'rolldown';

const abs = (p) => resolve(p).replace(/\\/g, '/');
// One bundle for the engine and the admin API so they share the rules cache (as they do in the Worker).
const bundle = await rolldown({
  input: 'virtual:entry', platform: 'neutral',
  plugins: [{
    name: 'virtual-entry',
    resolveId(id) { return id === 'virtual:entry' ? '\0entry' : null; },
    load(id) {
      return id === '\0entry'
        ? `export * from '${abs('src/modules/gamification/server.ts')}'; export * from '${abs('src/modules/gamification/adminApi.ts')}'; export * from '${abs('src/modules/gamification/admin.ts')}'; export * from '${abs('src/modules/gamification/metrics.ts')}';`
        : null;
    },
  }],
});
const { output } = await bundle.generate({ format: 'esm' });
await bundle.close();
const m = await import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));

function d1(db) {
  const prepare = (sql) => {
    let args = [];
    const s = {
      bind(...a) { args = a.map((v) => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v)); return s; },
      async first() { return db.prepare(sql).get(...args) ?? null; },
      async all() { return { results: db.prepare(sql).all(...args) }; },
      async run() { const r = db.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; },
    };
    return s;
  };
  return {
    prepare,
    async batch(list) {
      db.exec('SAVEPOINT b');
      try { const out = []; for (const s of list) out.push(await s.run()); db.exec('RELEASE b'); return out; }
      catch (e) { db.exec('ROLLBACK TO b'); db.exec('RELEASE b'); throw e; }
    },
  };
}

// ---- 1. checkRule: one assertion per error code
const good = { key: 'play-10-games', metricKey: 'streak_in_a_row', threshold: 10, reward: { type: 'streak_coin', amount: 2 } };
const codes = (input, base = null) => {
  const r = m.checkRule(input, base);
  return r.ok ? [] : r.errors.map((e) => `${e.field}:${e.code}`);
};
{
  const ok = m.checkRule(good, null);
  assert.ok(ok.ok, 'a minimal valid body passes');
  assert.deepEqual({ op: ok.rule.operator, tier: ok.rule.tier, scope: ok.rule.scope, period: ok.rule.period, active: ok.rule.active }, { op: '>=', tier: 1, scope: 'player', period: 'none', active: true }, 'defaults');
  assert.ok(m.checkRule({ ...good, reward: null }, null).ok, 'no reward is fine');
  assert.ok(m.checkRule({ ...good, reward: { type: null, amount: null } }, null).ok, 'both empty is no reward');
  assert.deepEqual(codes(null), ['body:bad-body']);
  assert.deepEqual(codes([]), ['body:bad-body']);
  assert.ok(codes({ ...good, nope: 1 }).includes('nope:unknown-field'));
  const { key: _k, ...noKey } = good;
  assert.ok(codes(noKey).includes('key:required'));
  const { metricKey: _m, ...noMetric } = good;
  assert.ok(codes(noMetric).includes('metricKey:required'));
  for (const bad of ['A', 'a', 'Has Space', '-lead', 'x'.repeat(49), 'stats', 'reward-types', 'metrics', 5]) assert.ok(codes({ ...good, key: bad }).includes('key:bad-key'), `bad key ${bad}`);
  assert.ok(codes({ ...good, metricKey: 'finish_games' }).includes('metricKey:unknown-metric'));
  assert.ok(codes({ ...good, operator: '<' }).includes('operator:bad-operator'));
  for (const bad of [0, -1, 1.5, '7', 1_000_001, null]) assert.ok(codes({ ...good, threshold: bad }).includes('threshold:bad-threshold'), `threshold ${bad}`);
  assert.ok(m.checkRule({ ...good, threshold: 1 }, null).ok && m.checkRule({ ...good, threshold: 1_000_000 }, null).ok, 'threshold bounds are inclusive');
  for (const bad of [0, 1000, 'x']) assert.ok(codes({ ...good, tier: bad }).includes('tier:bad-tier'), `tier ${bad}`);
  assert.ok(codes({ ...good, scope: 'team' }).includes('scope:bad-scope'));
  assert.ok(codes({ ...good, scopeKey: 'has space' }).includes('scopeKey:bad-scope-key'));
  assert.ok(codes({ ...good, period: 'year' }).includes('period:bad-period'));
  assert.ok(codes({ ...good, repeatable: 'yes' }).includes('repeatable:bad-flag'));
  assert.ok(codes({ ...good, active: 1 }).includes('active:bad-flag'));
  assert.ok(codes({ ...good, uniqueWinner: true }).includes('uniqueWinner:unique-needs-global'), 'unique winner needs global');
  assert.ok(m.checkRule({ ...good, uniqueWinner: true, scope: 'global' }, null).ok);
  for (const bad of [-1, 10_000, 1.5]) assert.ok(codes({ ...good, sort: bad }).includes('sort:bad-sort'), `sort ${bad}`);
  assert.ok(codes({ ...good, reward: 'coin' }).includes('reward:bad-reward'));
  assert.ok(codes({ ...good, reward: { type: 'streak_coin' } }).includes('reward:reward-incomplete'), 'type without amount');
  assert.ok(codes({ ...good, reward: { amount: 3 } }).includes('reward:reward-incomplete'), 'amount without type');
  assert.ok(codes({ ...good, reward: { type: 'gold', amount: 3 } }).includes('reward.type:unknown-reward-type'));
  for (const bad of [0, -2, 10_001, 1.5, '3']) assert.ok(codes({ ...good, reward: { type: 'streak_coin', amount: bad } }).includes('reward.amount:bad-reward-amount'), `amount ${bad}`);
  // several problems are all reported at once
  assert.ok(codes({ ...good, threshold: 0, tier: 0, period: 'x' }).length >= 3);
  // update: key and metricKey cannot change, other fields merge onto the base
  const base = m.checkRule(good, null).rule;
  assert.ok(codes({ key: 'other' }, base).includes('key:immutable'));
  assert.ok(codes({ metricKey: 'x' }, base).includes('metricKey:immutable'));
  const merged = m.checkRule({ threshold: 20 }, base);
  assert.ok(merged.ok && merged.rule.threshold === 20 && merged.rule.reward.amount === 2, 'a patch keeps the other fields');
  assert.equal(m.checkRule({ reward: null }, base).rule.reward, null, 'reward:null clears it');
  assert.ok(m.checkRule({ key: base.key, metricKey: base.metricKey }, base).ok, 'same key / metric is not a change');
  assert.deepEqual(m.reasonOf('ab'), { ok: false });
  assert.deepEqual(m.reasonOf('x'.repeat(501)), { ok: false });
  assert.deepEqual(m.reasonOf(undefined, 'fallback text'), { ok: true, reason: 'fallback text' });
  assert.deepEqual(m.reasonOf('  because  '), { ok: true, reason: 'because' });
  assert.deepEqual(m.rewardTypes(), [{ type: 'streak_coin', currency: 'streak-coin' }]);
}

// ---- 2. Metrics registry and engine against the real schema
const sqlite = new DatabaseSync(':memory:');
sqlite.exec(readFileSync('worker/schema.sql', 'utf8'));
const db = d1(sqlite);
{
  assert.deepEqual(m.metricKeys(), ['streak_in_a_row']);
  assert.equal(m.metricOf('streak_in_a_row').unit, 'days');
  assert.equal(m.metricOf('nope'), null);
  assert.equal(m.meets('>=', 7, 7), true);
  assert.equal(m.meets('>=', 6, 7), false);

  await assert.rejects(m.setMetric(db, 'p1', 'nope', 1), /unknown metric/);
  await assert.rejects(m.incrementMetric(db, 'p1', 'nope', 1), /unknown metric/);
  await assert.rejects(m.incrementMetric(db, 'p1', 'streak_in_a_row', 0), /at least 1/);
  assert.deepEqual(await m.getMetric(db, 'p1', 'streak_in_a_row'), { value: 0, runKey: '', updatedAt: null });

  // stored without proof: nothing is granted
  let r = await m.setMetric(db, 'p1', 'streak_in_a_row', 9, { runKey: 'run-a', now: 100 });
  assert.deepEqual(r, { value: 9, unlocks: [] });
  assert.equal(sqlite.prepare('SELECT count(*) n FROM player_achievements').get().n, 0, 'no proof, no grant');
  assert.deepEqual(await m.getMetric(db, 'p1', 'streak_in_a_row'), { value: 9, runKey: 'run-a', updatedAt: 100 });
  r = await m.setMetric(db, 'p1', 'streak_in_a_row', -4.7, { now: 101 });
  assert.equal(r.value, 0, 'never below 0');
  r = await m.setMetric(db, 'p1', 'streak_in_a_row', 3.9, { runKey: 'run-b', now: 102 });
  assert.equal(r.value, 3, 'floored');

  // increment: same run adds, a different run key restarts at `by`, no run key keeps the stored one
  r = await m.incrementMetric(db, 'p2', 'streak_in_a_row', 1, { runKey: 'r1', now: 200 });
  assert.equal(r.value, 1);
  r = await m.incrementMetric(db, 'p2', 'streak_in_a_row', 2, { runKey: 'r1', now: 201 });
  assert.equal(r.value, 3);
  r = await m.incrementMetric(db, 'p2', 'streak_in_a_row', 1, { now: 202 });
  assert.deepEqual(await m.getMetric(db, 'p2', 'streak_in_a_row'), { value: 4, runKey: 'r1', updatedAt: 202 });
  r = await m.incrementMetric(db, 'p2', 'streak_in_a_row', 1, { runKey: 'r2', now: 203 });
  assert.equal(r.value, 1, 'a new run key restarts the metric');
  assert.equal(sqlite.prepare('SELECT count(*) n FROM player_metrics').get().n, 2);
  assert.throws(() => sqlite.prepare("INSERT INTO player_metrics (player_id, metric_key, value, run_key, updated_at) VALUES ('p9','x',-1,'',1)").run(), /CHECK/);
}

// ---- 3. Admin API: cache invalidation, audit rows, 503 before migration 021
const who = { role: 'super_god', via: 'token', playerId: 'abcdef0123456789' };
const allow = async () => true;
const call = (d, path, method = 'GET', body, now = 1_000, can = allow) =>
  m.achievementAdminApi(new Request(`https://x.test/never/api/god${path}`, { method, ...(body === undefined ? {} : { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }) }), d, path.split('?')[0], who, can, now);
const json = async (res) => ({ status: res.status, body: await res.json() });
{
  assert.equal(await call(db, '/gdp'), null, 'not an achievements path: not handled');
  const t0 = 10_000;
  let rules = await m.loadRules(db, t0);
  assert.equal(rules.find((x) => x.key === 'streak-14-row').reward, null, 'seed: tier 14 has no reward');
  // admin edit -> visible at once on the same handle (cache cleared), well inside the TTL
  let res = await json(await call(db, '/achievements/streak-14-row', 'PUT', { reward: { type: 'streak_coin', amount: 2 }, reason: 'owner decided' }, t0 + 1));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.deepEqual(res.body.row.reward, { type: 'streak_coin', amount: 2 });
  assert.deepEqual((await m.loadRules(db, t0 + 2)).find((x) => x.key === 'streak-14-row').reward, { type: 'streak_coin', amount: 2 }, 'admin write invalidates the cache');
  // a direct SQL edit (another isolate) is stale until the TTL runs out
  sqlite.prepare("UPDATE achievement_defs SET reward_amount=5 WHERE \"key\"='streak-14-row'").run();
  assert.equal((await m.loadRules(db, t0 + 3)).find((x) => x.key === 'streak-14-row').reward.amount, 2, 'inside the TTL the cache is used');
  assert.equal((await m.loadRules(db, t0 + 3 + m.RULES_TTL_MS)).find((x) => x.key === 'streak-14-row').reward.amount, 5, 'after the TTL it is re-read');
  // deactivate removes the rule from the active set at once
  res = await json(await call(db, '/achievements/streak-14-row?reason=owner%20paused', 'DELETE', undefined, t0 + 20_000));
  assert.equal(res.status, 200);
  assert.equal(res.body.row.active, false);
  assert.equal((await m.loadRules(db, t0 + 20_001)).find((x) => x.key === 'streak-14-row').active, false);
  assert.equal(sqlite.prepare("SELECT count(*) n FROM achievement_defs WHERE \"key\"='streak-14-row'").get().n, 1, 'soft delete: the row stays');
  // audit rows: one per write, with a short actor label and no secrets
  const audit = sqlite.prepare("SELECT action, actor_label, target_player_id, reason, before_json, after_json FROM gam_audit WHERE action LIKE 'achievement-def-%' ORDER BY id").all();
  assert.deepEqual(audit.map((a) => a.action), ['achievement-def-update', 'achievement-def-deactivate']);
  assert.equal(audit[0].actor_label, 'super_god:abcdef01');
  assert.equal(audit[0].reason, 'owner decided');
  assert.equal(audit[0].target_player_id, null);
  assert.equal(JSON.parse(audit[0].before_json).reward, null);
  assert.equal(JSON.parse(audit[0].after_json).reward.amount, 2);
  assert.equal(audit[1].reason, 'owner paused');
  assert.equal(sqlite.prepare("SELECT updated_by FROM achievement_defs WHERE \"key\"='streak-14-row'").get().updated_by, 'super_god:abcdef01');
  // a reason that is too short is refused and writes nothing
  res = await json(await call(db, '/achievements/streak-30-row', 'PUT', { threshold: 31, reason: 'x' }));
  assert.equal(res.status, 400);
  assert.deepEqual(res.body.errors, [{ field: 'reason', code: 'bad-reason' }]);
  assert.equal(sqlite.prepare("SELECT threshold FROM achievement_defs WHERE \"key\"='streak-30-row'").get().threshold, 30);
  // a write that violates a table constraint rolls back with its audit row (batch is one transaction)
  const auditBefore = sqlite.prepare('SELECT count(*) n FROM gam_audit').get().n;
  const failing = d1(sqlite);
  const realPrepare = failing.prepare;
  failing.prepare = (sql) => { const s = realPrepare(sql); if (/INSERT INTO gam_audit/.test(sql)) { s.run = async () => { throw new Error('boom'); }; } return s; };
  await assert.rejects(async () => json(await call(failing, '/achievements/streak-30-row', 'PUT', { threshold: 31 })), /boom/);
  assert.equal(sqlite.prepare("SELECT threshold FROM achievement_defs WHERE \"key\"='streak-30-row'").get().threshold, 30, 'the row change rolled back with the failed audit');
  assert.equal(sqlite.prepare('SELECT count(*) n FROM gam_audit').get().n, auditBefore);
}
{
  // before migration 021: reads work from the old columns, every write is 503
  const old = new DatabaseSync(':memory:');
  old.exec(readFileSync('worker/schema.sql', 'utf8'));
  old.exec('DROP TABLE player_metrics; DROP INDEX achievement_defs_metric_tier;');
  for (const c of ['metric_key', 'operator', 'tier', 'created_by', 'updated_by']) old.exec(`ALTER TABLE achievement_defs DROP COLUMN ${c}`);
  const od = d1(old);
  const list = await json(await call(od, '/achievements'));
  assert.equal(list.status, 200);
  assert.equal(list.body.ready, false);
  assert.equal(list.body.rows.length, 5);
  assert.equal(list.body.rows[0].metricKey, 'streak_in_a_row', 'the legacy kind maps to the metric');
  assert.deepEqual(list.body.rows.map((r) => r.tier), [1, 2, 3, 4, 5]);
  assert.equal((await json(await call(od, '/achievements', 'POST', good))).status, 503);
  assert.equal((await json(await call(od, '/achievements/streak-7-row', 'PUT', { threshold: 8 }))).status, 503);
  assert.equal((await json(await call(od, '/achievements/streak-7-row', 'DELETE'))).status, 503);
  assert.deepEqual((await json(await call(od, '/achievements/metrics/values?metric=streak_in_a_row'))).body, { ok: true, ready: false, rows: [] });
  assert.equal(old.prepare("SELECT count(*) n FROM achievement_defs WHERE threshold=8").get().n, 0);
  // the engine keeps working before 021: setMetric stores nothing and does not throw
  assert.deepEqual(await m.setMetric(od, 'p1', 'streak_in_a_row', 3), { value: 3, unlocks: [] });
}

console.log('achievement admin: validation codes, metrics engine, cache invalidation, audit, 503 before 021');
