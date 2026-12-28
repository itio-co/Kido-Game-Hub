// 0.8.6: POST /players/me/streak/win is idempotent when the same clientId is retried (lost reply).
// A request with no clientId still counts, as older clients do. Uses node:sqlite. Run by `npm test`.
import assert from 'node:assert/strict';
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
  return { prepare, async batch(list) { const out = []; for (const s of list) out.push(await s.run()); return out; } };
}

const sqlite = new DatabaseSync(':memory:');
sqlite.exec(readFileSync('worker/schema.sql', 'utf8'));
// A second run of 014 on a fresh schema (column already present) is a no-op besides the expected ALTER error.
assert.throws(() => sqlite.exec(readFileSync('worker/migrations/014_win_client_id.sql', 'utf8')), /duplicate column/);

const KV = { async getWithMetadata() { return { value: null, metadata: null }; }, async get() { return null; }, async put() {}, async delete() {} };
const env = { APP_BASE: '/never', INVITE_MODE: 'public', ASSETS_KV: KV, DB: d1(sqlite) };
const call = (path, init = {}) => worker.fetch(new Request('https://games.itio.space/never/api' + path, init), env);
const JSON_H = { 'content-type': 'application/json' };

async function register(id) {
  const res = await call('/players/register', { method: 'POST', headers: JSON_H, body: JSON.stringify({ playerId: id, nickname: id.slice(0, 6) }) });
  assert.equal(res.status, 200, await res.clone().text());
  return (await res.json()).token;
}

async function win(token, body) {
  const res = await call('/players/me/streak/win', { method: 'POST', headers: { ...JSON_H, authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
  assert.equal(res.status, 200, await res.clone().text());
  return res.json();
}

const PID = 'dedupe-test-player-01';
const tok = await register(PID);
const id = 'win-aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';

const first = await win(tok, { game: 'jig', clientId: id, score: 10 });
assert.equal(first.streak.counted, false, 'nes-streak-daily-checkin: a win no longer counts a streak day');
assert.equal(first.streak.view.totalWins, 1);
assert.equal(first.streak.view.count, 0);

const retry = await win(tok, { game: 'jig', clientId: id, score: 10 });
assert.equal(retry.streak.view.totalWins, 1, 'same clientId does not increment totalWins again');
assert.equal(retry.streak.view.count, 0);
assert.equal(retry.streak.counted, false, 'duplicate is a successful no-op, not a new counted day');
const rows = sqlite.prepare('SELECT client_id, game FROM win_reports WHERE playerId=?').all(PID);
assert.equal(rows.length, 1, 'one win_reports row');
assert.equal(rows[0].client_id, id);

const other = await win(tok, { game: 'slide', clientId: 'win-ffffffff-1111-2222-3333-444444444444', score: 20 });
assert.equal(other.streak.view.totalWins, 2, 'a new clientId still counts');
assert.equal(other.streak.counted, false, 'same Bangkok day: streak day already counted');
assert.equal(sqlite.prepare('SELECT count(*) n FROM win_reports WHERE playerId=?').get(PID).n, 2);

// Older client: no clientId, each post counts and is stored (NULL client_id is not unique).
const PID2 = 'dedupe-test-player-02';
const tok2 = await register(PID2);
const a = await win(tok2, { game: 'piano' });
const b = await win(tok2, { game: 'piano' });
assert.equal(a.streak.view.totalWins, 1);
assert.equal(b.streak.view.totalWins, 2, 'missing clientId keeps working and can count twice');
const old = sqlite.prepare('SELECT client_id FROM win_reports WHERE playerId=?').all(PID2);
assert.equal(old.length, 2);
assert.equal(old[0].client_id, null);
assert.equal(old[1].client_id, null);

// Migration 014 on a win_reports table that only has the 007 columns.
const pre = new DatabaseSync(':memory:');
pre.exec(`CREATE TABLE win_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT, playerId TEXT NOT NULL, game TEXT NOT NULL, difficulty TEXT, score INTEGER,
  device_type TEXT, platform TEXT, display_mode TEXT, user_agent TEXT, autocomplete_used INTEGER, assisted_inputs INTEGER,
  created_at INTEGER NOT NULL
)`);
assert.equal(pre.prepare(`PRAGMA table_info(win_reports)`).all().some((c) => c.name === 'client_id'), false);
pre.exec(readFileSync('worker/migrations/014_win_client_id.sql', 'utf8'));
assert.ok(pre.prepare(`PRAGMA table_info(win_reports)`).all().some((c) => c.name === 'client_id'));
pre.exec(`INSERT INTO win_reports (playerId,game,created_at,client_id) VALUES ('p','jig',1,'win-same-id-00000000000000000000')`);
assert.throws(
  () => pre.exec(`INSERT INTO win_reports (playerId,game,created_at,client_id) VALUES ('p','jig',2,'win-same-id-00000000000000000000')`),
  /UNIQUE/,
);
pre.exec(`INSERT INTO win_reports (playerId,game,created_at) VALUES ('p','jig',3)`);
pre.exec(`INSERT INTO win_reports (playerId,game,created_at) VALUES ('p','jig',4)`);
assert.equal(pre.prepare('SELECT count(*) n FROM win_reports').get().n, 3, 'NULL client_id may repeat');

console.log('streak/win dedupe: same clientId counts once, missing id still works');
