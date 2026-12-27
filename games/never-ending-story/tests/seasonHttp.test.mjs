// Season APIs through the real Worker over SQLite (node:sqlite standing in for D1):
// GET /api/season/current (core season), GET /api/season/fish and POST /api/season/fish/award (season-fish).
// Tables are auto-created on first use. Test-only tokens; never a real secret. Run by `npm test`.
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
// Simulate a database that has not applied migration 037: the Worker must create the tables itself.
sqlite.exec('DROP TABLE IF EXISTS season_fish_collection; DROP TABLE IF EXISTS season_fish_ledger;');
const TOKENS = { a: 'test-only-season-a', b: 'test-only-season-b' };
const IDS = { a: 'season-player-a-0001', b: 'season-player-b-0001' };
for (const k of Object.keys(TOKENS)) {
  sqlite.prepare('INSERT INTO players (playerId, nickname, token_hash, created_at, last_seen, role) VALUES (?,?,?,?,?,?)')
    .run(IDS[k], `nick-${k}`, sha(TOKENS[k]), 1, 1, 'player');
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
const call = async (path, who, init = {}) => {
  const headers = { 'content-type': 'application/json', ...(who ? { authorization: `Bearer ${TOKENS[who]}` } : {}) };
  const r = await worker.fetch(new Request('https://games.itio.space/never/api' + path, { ...init, headers }), env);
  return { status: r.status, body: await r.json() };
};
const award = (who, body) => call('/season/fish/award', who, { method: 'POST', body: JSON.stringify(body) });
const total = (counts) => Object.values(counts).reduce((s, v) => s + v, 0);

// core season
let r = await call('/season/current', null);
assert.equal(r.status, 200);
assert.equal(r.body.ok, true);
assert.equal(typeof r.body.season.id, 'string');
assert.equal(typeof r.body.season.resetsAt, 'number');
assert.equal('species' in r.body.season, false, 'core season API has no fish catalog');
assert.ok(r.body.resetItems.some((i) => i.id === 'season-fish' && i.owner === 'season-fish'), 'season-fish registered as seasonal-reset item');
assert.equal((await call('/season/current', null, { method: 'POST', body: '{}' })).status, 405);

// fish catalog, anonymous: no collection
r = await call('/season/fish', null);
assert.equal(r.status, 200);
assert.equal(r.body.season.species.length, 8);
assert.equal(r.body.collection, null);
const speciesIds = new Set(r.body.season.species.map((s) => s.id));
const seasonId = r.body.season.id;

// tables auto-created
assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name IN ('season_fish_collection','season_fish_ledger')").get().n, 2);

// auth + validation
assert.equal((await award(null, { awardId: 'meawdoku:http0001', gameId: 'meawdoku', levelId: 'easy-1' })).status, 401);
assert.equal((await award(null, { awardId: 'meawdoku:http0001', gameId: 'meawdoku', levelId: 'easy-1' })).status, 401);
r = await award('a', { awardId: 'x', gameId: 'meawdoku', levelId: 'easy-1' });
assert.equal(r.status, 400); assert.equal(r.body.error, 'bad-award-id');
r = await award('a', { awardId: 'meawdoku:http0001', gameId: 'sudoku', levelId: 'easy-1' });
assert.equal(r.status, 400); assert.equal(r.body.error, 'game-not-eligible');
r = await award('a', { awardId: 'meawdoku:http0001', gameId: 'meawdoku', levelId: 'easy-1', seasonId: 's-other' });
assert.equal(r.status, 400); assert.equal(r.body.error, 'season-not-active');
r = await award('a', 'nope');
assert.equal(r.status, 400);

// first clear: 2 fish
r = await award('a', { awardId: 'meawdoku:http0001', gameId: 'meawdoku', levelId: 'easy-1' });
assert.equal(r.status, 200);
assert.equal(r.body.count, 2); assert.equal(r.body.firstClear, true); assert.equal(r.body.bonus, 1);
assert.equal(r.body.drops.length, 2);
for (const d of r.body.drops) assert.ok(speciesIds.has(d), 'server picks catalog species');
assert.equal(total(r.body.collection.counts), 2);
const firstDrops = r.body.drops;

// idempotent retry
r = await award('a', { awardId: 'meawdoku:http0001', gameId: 'meawdoku', levelId: 'easy-1' });
assert.equal(r.body.duplicate, true);
assert.deepEqual(r.body.drops, firstDrops);
assert.equal(total(r.body.collection.counts), 2);

// replay of same board: 1 fish, still positive
r = await award('a', { awardId: 'meawdoku:http0002', gameId: 'meawdoku', levelId: 'easy-1' });
assert.equal(r.body.count, 1); assert.equal(r.body.firstClear, false);
assert.equal(total(r.body.collection.counts), 3);

// another board: first clear again
r = await award('a', { awardId: 'meawdoku:http0003', gameId: 'meawdoku', levelId: 'normal-1' });
assert.equal(r.body.count, 2);
assert.equal(total(r.body.collection.counts), 5);
assert.deepEqual([...r.body.collection.cleared].sort(), ['meawdoku:easy-1', 'meawdoku:normal-1']);

// client cannot choose species: extra fields ignored
r = await award('a', { awardId: 'meawdoku:http0004', gameId: 'meawdoku', levelId: 'normal-1', species: 'emperor-koi', count: 50 });
assert.equal(r.body.count, 1);
assert.equal(total(r.body.collection.counts), 6);

// other player is separate
r = await call('/season/fish', 'b');
assert.equal(total(r.body.collection.counts), 0);
r = await call('/season/fish', 'a');
assert.equal(total(r.body.collection.counts), 6);
assert.equal(r.body.collection.awardIds.length, 4);

// rows are scoped by season_id; a past season row is preserved and not counted in the current season
sqlite.prepare('INSERT INTO season_fish_collection (player_id, season_id, species_id, count, updated_at) VALUES (?,?,?,?,?)').run(IDS.a, 's0-past', 'goldfish', 7, 1);
r = await call('/season/fish', 'a');
assert.equal(total(r.body.collection.counts), 6);
assert.equal(sqlite.prepare('SELECT count FROM season_fish_collection WHERE player_id=? AND season_id=?').get(IDS.a, 's0-past').count, 7);
assert.ok(sqlite.prepare('SELECT COUNT(*) AS n FROM season_fish_ledger WHERE season_id=?').get(seasonId).n >= 4);

// rate guard: 20 new awards per minute
let limited = 0;
for (let i = 0; i < 22; i++) {
  const x = await award('b', { awardId: `meawdoku:rate${String(i).padStart(4, '0')}`, gameId: 'meawdoku', levelId: `easy-${i + 1}` });
  if (x.status === 429) limited++;
  else assert.equal(x.status, 200);
}
assert.ok(limited >= 2, 'rate limited: ' + limited);
// idempotent retry still works while limited
r = await award('b', { awardId: 'meawdoku:rate0000', gameId: 'meawdoku', levelId: 'easy-1' });
assert.equal(r.status, 200); assert.equal(r.body.duplicate, true);

// counts never negative
assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM season_fish_collection WHERE count < 0').get().n, 0);

console.log('season HTTP tests passed');
