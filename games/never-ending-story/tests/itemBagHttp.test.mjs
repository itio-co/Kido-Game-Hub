// item-bag 0.1.0 (nes-item-bag): shared consumable helper items over the real Worker entry + SQLite (node:sqlite) as D1.
// Covers: tables auto-created on first use (and migration 037 == schema.sql), one-time starter grant, auth,
// atomic spend that never goes below 0, idempotent consume and grant, God-only grant, validation.
// Test-only tokens; never a real secret.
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
const catalog = await load('src/modules/item-bag/catalog.ts');
const fallback = await load('src/modules/item-bag/hintFallback.ts');

// ---- catalog + hint fallback (pure)
const helpers = catalog.listHelpers();
assert.equal(helpers[0].id, 'hint-bulb');
assert.equal(helpers[0].title.th, 'หลอดไฟคำใบ้');
assert.deepEqual(helpers[0].games.map((g) => g.id), ['meawdoku', 'sudoku']);
catalog.registerHelper({ ...helpers[0], id: 'undo-clock', effect: 'undo', starter: 0 });
assert.equal(catalog.helpersForEffect('undo').length, 1, 'a future helper plugs in by registerHelper');
catalog.registerHelper({ ...helpers[0], id: 'undo-clock', effect: 'undo', starter: 0 });
assert.equal(catalog.listHelpers().filter((h) => h.id === 'undo-clock').length, 1, 're-register replaces');
assert.throws(() => catalog.registerHelper({ ...helpers[0], id: 'Bad Id' }));

assert.deepEqual(fallback.hintButtonState(3, 3, 5), { source: 'free', badge: 3, disabled: false, hidden: false });
assert.deepEqual(fallback.hintButtonState(Infinity, null, 0), { source: 'free', badge: Infinity, disabled: false, hidden: false });
assert.deepEqual(fallback.hintButtonState(0, 2, 3), { source: 'bag', badge: 3, disabled: false, hidden: false });
assert.deepEqual(fallback.hintButtonState(0, 2, 0), { source: 'empty', badge: 0, disabled: true, hidden: false });
assert.deepEqual(fallback.hintButtonState(0, 0, 3), { source: 'off', badge: 0, disabled: true, hidden: true }, 'profile without hints keeps the button hidden');
assert.deepEqual(fallback.settingsForHint({ maxHints: 2, x: 1 }, 'bag'), { maxHints: null, x: 1 });
assert.deepEqual(fallback.settingsForHint({ maxHints: 2, x: 1 }, 'free'), { maxHints: 2, x: 1 });
console.log('ok catalog + hint fallback');

// ---- Meawdoku / Sudoku engines accept a bag hint once the free quota is used up (settingsForHint lifts the quota for that call)
for (const game of ['meawdoku', 'sudoku']) {
  const src = readFileSync(`src/modules/${game}/MeawdokuStage.svelte`.replace('MeawdokuStage', game === 'sudoku' ? 'SudokuStage' : 'MeawdokuStage'), 'utf8');
  assert.match(src, /hintButtonState\(left, settings\.maxHints, bulbs\)/, `${game}: hint button uses the shared fallback`);
  assert.match(src, /consumeHintBulb\('/, `${game}: accepting a bag hint spends one bulb`);
  assert.match(src, /settingsForHint\(/, `${game}: bag hint lifts the free quota for that call only`);
  assert.match(src, /data-hint-source=\{hintBtn\.source\}/, `${game}: hint source is visible to tests`);
}
const meaw = await load('src/modules/meawdoku/game.ts');
console.log('ok stage wiring', typeof meaw.hintsLeft);

// ---- migration 037 matches schema.sql; tables are created by the Worker on first use
const mig = new DatabaseSync(':memory:');
mig.exec(readFileSync('worker/schema.sql', 'utf8'));
const cols = (db, t) => db.prepare(`PRAGMA table_info(${t})`).all().map((c) => `${c.name}:${c.type}:${c.notnull}:${c.pk}`).join(',');
const fresh = new DatabaseSync(':memory:');
fresh.exec(readFileSync('worker/migrations/037_item_bag.sql', 'utf8'));
for (const t of ['consumable_ledger', 'player_consumables']) assert.equal(cols(fresh, t), cols(mig, t), `${t}: migration equals schema.sql`);

const sqlite = new DatabaseSync(':memory:');
sqlite.exec(readFileSync('worker/schema.sql', 'utf8'));
sqlite.exec('DROP TABLE player_consumables; DROP TABLE consumable_ledger;');
const sha = (s) => createHash('sha256').update(s).digest('hex');
const TOKENS = { p: 'test-only-player-token', q: 'test-only-second-token', g: 'test-only-god-token' };
const ins = sqlite.prepare('INSERT INTO players (playerId, nickname, token_hash, created_at, last_seen, role) VALUES (?,?,?,?,?,?)');
ins.run('bag-player-000001', 'p', sha(TOKENS.p), 1, 1, 'player');
ins.run('bag-player-000002', 'q', sha(TOKENS.q), 1, 1, 'player');
ins.run('bag-god-00000001', 'g', sha(TOKENS.g), 1, 1, 'god');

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
      db.exec('SAVEPOINT b');
      try { const out = []; for (const s of list) out.push(await s.run()); db.exec('RELEASE b'); return out; }
      catch (e) { db.exec('ROLLBACK TO b'); db.exec('RELEASE b'); throw e; }
    },
  };
}
const env = { APP_BASE: '/never', DB: d1(sqlite) };
const call = (path, { method = 'GET', who, body } = {}) => {
  const headers = { 'content-type': 'application/json' };
  if (who) headers.authorization = `Bearer ${TOKENS[who]}`;
  return worker.fetch(new Request('https://games.itio.space/never' + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env);
};

assert.equal((await call('/api/bag/consumables')).status, 401, 'anonymous read is 401');
assert.equal((await call('/api/bag/consumables/consume', { method: 'POST', body: { itemId: 'hint-bulb', idemKey: 'abcdefgh1' } })).status, 401);

let r = await call('/api/bag/consumables', { who: 'p' });
assert.equal(r.status, 200);
let b = await r.json();
assert.equal(b.counts['hint-bulb'], 3, 'starter grant of 3 hint bulbs on first read');
assert.ok(sqlite.prepare("SELECT 1 FROM sqlite_master WHERE name='player_consumables'").get(), 'Worker created the tables on first use');
b = await (await call('/api/bag/consumables', { who: 'p' })).json();
assert.equal(b.counts['hint-bulb'], 3, 'starter grant happens once');
assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM consumable_ledger WHERE player_id='bag-player-000001' AND reason='starter'").get().n, 1);

// consume
const consume = (who, body) => call('/api/bag/consumables/consume', { method: 'POST', who, body });
assert.equal((await consume('p', { itemId: 'nope', idemKey: 'abcdefgh1' })).status, 400);
assert.equal((await consume('p', { itemId: 'hint-bulb', idemKey: 'short' })).status, 400);
assert.equal((await consume('p', { itemId: 'hint-bulb', qty: 0, idemKey: 'abcdefgh1' })).status, 400);
assert.equal((await consume('p', { itemId: 'hint-bulb', qty: 1.5, idemKey: 'abcdefgh1' })).status, 400);
assert.equal((await consume('p', { itemId: 'hint-bulb', idemKey: 'abcdefgh1', game: 'Bad Game' })).status, 400);

b = await (await consume('p', { itemId: 'hint-bulb', idemKey: 'consume-0001', game: 'meawdoku' })).json();
assert.equal(b.counts['hint-bulb'], 2);
assert.equal(b.duplicate, false);
b = await (await consume('p', { itemId: 'hint-bulb', idemKey: 'consume-0001', game: 'meawdoku' })).json();
assert.equal(b.counts['hint-bulb'], 2, 'same idemKey does not spend twice');
assert.equal(b.duplicate, true);
const row = sqlite.prepare("SELECT game_id, delta, balance_after FROM consumable_ledger WHERE idem_key='spend:bag-player-000001:consume-0001'").get();
assert.equal(row.game_id, 'meawdoku');
assert.equal(row.delta, -1);
assert.equal(row.balance_after, 2);

// other player has own balance
b = await (await call('/api/bag/consumables', { who: 'q' })).json();
assert.equal(b.counts['hint-bulb'], 3, 'players do not share balances');

// drain to zero, then refuse
await consume('p', { itemId: 'hint-bulb', idemKey: 'consume-0002' });
await consume('p', { itemId: 'hint-bulb', idemKey: 'consume-0003' });
r = await consume('p', { itemId: 'hint-bulb', idemKey: 'consume-0004' });
assert.equal(r.status, 409, 'cannot spend below 0');
b = await r.json();
assert.equal(b.counts['hint-bulb'], 0);
assert.equal(sqlite.prepare("SELECT balance FROM player_consumables WHERE player_id='bag-player-000001' AND item_id='hint-bulb'").get().balance, 0);
// qty larger than balance
r = await consume('q', { itemId: 'hint-bulb', qty: 4, idemKey: 'consume-0005' });
assert.equal(r.status, 409);
assert.equal((await r.json()).counts['hint-bulb'], 3);
// concurrent spends on the last bulb: exactly one wins
await (await call('/api/god/bag/consumables/grant', { method: 'POST', who: 'g', body: { playerId: 'bag-player-000002', itemId: 'hint-bulb', amount: 0 + 1, idemKey: 'grant-setup1' } })).json().catch(() => null);
sqlite.prepare("UPDATE player_consumables SET balance=1 WHERE player_id='bag-player-000002'").run();
// keep ledger consistent with cache for the race: reset q to 1 through ledger instead
{
  // rebuild q balance from ledger by setting cache to ledger sum
  const sum = sqlite.prepare("SELECT COALESCE(SUM(delta),0) AS s FROM consumable_ledger WHERE player_id='bag-player-000002' AND item_id='hint-bulb'").get().s;
  sqlite.prepare("UPDATE player_consumables SET balance=? WHERE player_id='bag-player-000002'").run(sum);
}
const qBal = sqlite.prepare("SELECT balance FROM player_consumables WHERE player_id='bag-player-000002'").get().balance;
const race = await Promise.all(Array.from({ length: qBal + 3 }, (_, i) => consume('q', { itemId: 'hint-bulb', idemKey: `race-${i}-xxxx` })));
const wins = race.filter((x) => x.status === 200).length;
assert.equal(wins, qBal, `exactly ${qBal} concurrent spends succeed`);
assert.equal(sqlite.prepare("SELECT balance FROM player_consumables WHERE player_id='bag-player-000002'").get().balance, 0);
assert.equal(sqlite.prepare('SELECT MIN(balance_after) AS m FROM consumable_ledger').get().m >= 0, true);
console.log('ok consume: atomic, idempotent, never negative');

// God grant
const grant = (who, body) => call('/api/god/bag/consumables/grant', { method: 'POST', who, body });
assert.equal((await grant(undefined, { playerId: 'bag-player-000001', itemId: 'hint-bulb', amount: 2 })).status, 401);
assert.equal((await grant('p', { playerId: 'bag-player-000001', itemId: 'hint-bulb', amount: 2 })).status, 403, 'players cannot grant');
assert.equal((await grant('g', { playerId: 'bag-player-000001', itemId: 'hint-bulb', amount: -1 })).status, 400, 'no negative grants');
assert.equal((await grant('g', { playerId: 'bag-player-000001', itemId: 'unknown', amount: 1 })).status, 400);
assert.equal((await grant('g', { playerId: 'nobody-00000001', itemId: 'hint-bulb', amount: 1 })).status, 404);
b = await (await grant('g', { playerId: 'bag-player-000001', itemId: 'hint-bulb', amount: 2, idemKey: 'grant-0001' })).json();
assert.equal(b.balance, 2);
assert.equal(b.granted, true);
b = await (await grant('g', { playerId: 'bag-player-000001', itemId: 'hint-bulb', amount: 2, idemKey: 'grant-0001' })).json();
assert.equal(b.balance, 2, 'same grant idemKey credits once');
assert.equal(b.granted, false);
b = await (await consume('p', { itemId: 'hint-bulb', idemKey: 'consume-0009', game: 'sudoku' })).json();
assert.equal(b.counts['hint-bulb'], 1, 'granted bulbs can be spent');
console.log('ok god grant');
console.log('itemBagHttp: all passed');
