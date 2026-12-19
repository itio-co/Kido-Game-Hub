// nes-god-wish-auto-approve (Wish #20): a wish from a God role is stored as accepted.
// God roles are god, super_god, a_god, and the admin password session (it acts as super_god).
// A non-God who can create wishes (player, beta_player) still starts at new.
// Read state follows nes-wish-accepted-actions: read_at is set only when that flag is on.
// Run by `npm test`. Test-only tokens; never a real secret.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { rolldown } from 'rolldown';

async function load(input) {
  const bundle = await rolldown({ input });
  const { output } = await bundle.generate({ format: 'esm' });
  await bundle.close();
  return import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));
}
const { default: worker } = await load('worker/index.ts');
const wish = await load('src/modules/god/wish.ts');
const sha = (s) => createHash('sha256').update(s).digest('hex');

const god = { role: 'god', via: 'token', playerId: 'p' };
const password = { role: 'super_god', via: 'password', playerId: null };
assert.equal(wish.godWishAutoAccept(god), true);
assert.equal(wish.godWishAutoAccept({ role: 'super_god', via: 'token', playerId: 'p' }), true);
assert.equal(wish.godWishAutoAccept({ role: 'a_god', via: 'token', playerId: 'p' }), true);
assert.equal(wish.godWishAutoAccept(password), true);
assert.equal(wish.godWishAutoAccept({ role: 'player', via: 'token', playerId: 'p' }), false);
assert.equal(wish.godWishAutoAccept({ role: 'beta_player', via: 'token', playerId: 'p' }), false);
assert.equal(wish.godWishAutoAccept({ role: 'wish_grant', via: 'token', playerId: null, serviceName: 'bot' }), false, 'a permission grant is not a God role');
assert.equal(wish.wishActor(god), 'god:p');
assert.equal(wish.wishActor(password), 'password');

const sqlite = new DatabaseSync(':memory:');
sqlite.exec(`CREATE TABLE players (
  playerId TEXT PRIMARY KEY, nickname TEXT NOT NULL DEFAULT '', token_hash TEXT,
  created_at INTEGER NOT NULL, last_seen INTEGER NOT NULL,
  role TEXT NOT NULL DEFAULT 'player', role_updated_at INTEGER, role_updated_by TEXT
)`);
const A_GOD = '11111111-1111-4111-8111-111111111111';
const TOKENS = { player: 'test-only-player-token', beta: 'test-only-beta-token', god: 'test-only-god-token', super_god: 'test-only-super-token', a_god: 'test-only-a-god-token' };
const IDS = { player: 'waa-player-0000001', beta: 'waa-beta-000000001', god: 'waa-god-0000000001', super_god: 'waa-super-00000001', a_god: A_GOD };
const stored = { player: 'player', beta: 'beta_player', god: 'god', super_god: 'super_god', a_god: 'player' };
for (const role of Object.keys(TOKENS)) {
  sqlite.prepare('INSERT INTO players (playerId, nickname, token_hash, created_at, last_seen, role) VALUES (?,?,?,?,?,?)')
    .run(IDS[role], role, sha(TOKENS[role]), 1, 1, stored[role]);
}
const db = {
  prepare(sql) {
    let args = [];
    return {
      bind(...a) { args = a; return this; },
      async first() { return sqlite.prepare(sql).get(...args) ?? null; },
      async all() { return { results: sqlite.prepare(sql).all(...args) }; },
      async run() { const r = sqlite.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; },
    };
  },
  async batch() { return []; },
};
const env = { APP_BASE: '/never', DB: db, GOD_ADMIN_PASSWORD: 'test-only-password', NES_A_GOD_IDS: A_GOD };
const req = (path, init) => new Request('https://games.itio.space/never' + path, init);
const j = (headers = {}) => ({ 'content-type': 'application/json', ...headers });
const bearer = (role) => ({ authorization: 'Bearer ' + TOKENS[role] });
const call = (path, { method = 'GET', headers = bearer('super_god'), body } = {}) =>
  worker.fetch(req(path, { method, headers: j(headers), body: body === undefined ? undefined : JSON.stringify(body) }), env);
const ok = async (res, status = 200) => { assert.equal(res.status, status, res.status + ' ' + (await res.clone().text())); return res.json(); };
const events = (id) => sqlite.prepare('SELECT action, actor, detail, at FROM god_wish_events WHERE wish_id=? ORDER BY id').all(id);

const login = await worker.fetch(req('/api/god/login', { method: 'POST', headers: j(), body: JSON.stringify({ password: 'test-only-password' }) }), env);
assert.equal(login.status, 200);
const cookie = login.headers.get('set-cookie').split(';')[0];

assert.equal((await call('/api/wishes', { method: 'POST', headers: bearer('player'), body: { text: 'nope' } })).status, 403, 'a player cannot post until granted');
const grant = await call('/api/god/policies', { method: 'POST', headers: { cookie }, body: { name: 'player may wish', effect: 'allow', subjects: [{ type: 'role', id: 'player' }], actions: ['wishes:create'] } });
assert.equal(grant.status, 201, await grant.clone().text());

const at = Date.parse('2026-12-18T10:26:00Z');
const realNow = Date.now;
Date.now = () => at;
const post = async (role, text) => (await ok(await call('/api/wishes', { method: 'POST', headers: role === 'password' ? { cookie } : bearer(role), body: { text } }))).wish;
const playerWish = await post('player', 'from a player');
const betaWish = await post('beta', 'from a beta player');
const godWish = await post('god', 'from a god');
const superWish = await post('super_god', 'from a super god');
const aGodWish = await post('a_god', 'from an a god');
const passwordWish = await post('password', 'from the password session');
Date.now = realNow;

for (const w of [playerWish, betaWish]) {
  assert.equal(w.status, 'new', w.role);
  assert.equal(w.readAt, null);
  assert.equal(w.decidedAt, null);
  assert.equal(w.decidedBy, null);
  assert.deepEqual(events(w.id), [], w.role);
}
assert.equal(betaWish.role, 'beta_player');

const iso = new Date(at).toISOString();
for (const [w, actor] of [[godWish, `god:${IDS.god}`], [superWish, `super_god:${IDS.super_god}`], [aGodWish, `a_god:${A_GOD}`], [passwordWish, 'password']]) {
  assert.equal(w.status, 'accepted', actor);
  assert.equal(w.readAt, iso, actor);
  assert.equal(w.decidedAt, iso, actor);
  assert.equal(w.decidedBy, actor);
  assert.deepEqual(events(w.id).map((e) => ({ action: e.action, actor: e.actor, detail: e.detail, at: e.at })), [{ action: 'accept', actor, detail: null, at }], actor);
}
assert.equal(aGodWish.role, 'a_god');
assert.equal(passwordWish.playerId, null);
assert.equal(passwordWish.role, 'super_god');

const row = sqlite.prepare('SELECT status, read_at, decided_at, decided_by FROM god_wishes WHERE id=?').get(godWish.id);
assert.equal(row.status, 'accepted');
assert.equal(row.read_at, at);
assert.equal(row.decided_at, at);
assert.equal(row.decided_by, `god:${IDS.god}`);

const unread = await ok(await call('/api/god/wishes?unread=1'));
assert.deepEqual(unread.wishes.map((w) => w.id).sort(), [playerWish.id, betaWish.id].sort(), 'accepted God wishes are not unread');
const accepted = await ok(await call('/api/god/wishes?status=accepted'));
assert.ok(accepted.wishes.some((w) => w.id === godWish.id));
assert.ok(!accepted.wishes.some((w) => w.id === playerWish.id));

const made = await ok(await call('/api/god/service-accounts', { method: 'POST', headers: { cookie }, body: { name: 'grant-a-wish-bot' } }));
const bot = { authorization: 'Bearer ' + made.token };
const seen = await ok(await call('/api/god/wishes', { headers: bot }));
assert.ok(seen.wishes.some((w) => w.id === godWish.id), 'the grant bot sees a God wish without a manual accept');
assert.equal((await call('/api/god/wishes/' + playerWish.id, { headers: bot })).status, 404, 'a new wish stays hidden');

assert.equal((await call('/api/god/wishes/' + godWish.id, { method: 'PUT', headers: bearer('god'), body: { text: 'too late' } })).status, 409);
assert.equal((await call('/api/god/wishes/' + godWish.id, { method: 'DELETE', headers: bearer('god') })).status, 409);
const revised = (await ok(await call('/api/god/wishes/' + playerWish.id, { method: 'PUT', headers: bearer('player'), body: { text: 'still new' } }))).wish;
assert.equal(revised.status, 'new');
assert.equal(revised.text, 'still new');

// Flag off: still auto-accepted, but not marked read (same as a manual accept with the flag off).
const deny = await call('/api/god/policies', { method: 'POST', headers: { cookie }, body: { name: 'flag off', effect: 'deny', subjects: [{ type: 'role', id: 'god' }], actions: ['feature:wish-accepted-actions'] } });
assert.equal(deny.status, 201, await deny.clone().text());
const quiet = await post('god', 'flag off');
assert.equal(quiet.status, 'accepted');
assert.equal(quiet.readAt, null, 'flag off: auto-accept does not mark read');
assert.equal(quiet.decidedBy, `god:${IDS.god}`);
assert.equal((await call('/api/god/wishes/' + quiet.id + '/accept', { method: 'POST', headers: bearer('god') })).status, 409, 'already accepted');
const stillNew = await post('player', 'flag off player');
assert.equal(stillNew.status, 'new');

// The in-game list shows the status the API returns. An accepted wish stays in "your wishes" and cannot be pulled back.
const client = await load('src/modules/god-mode/wish.ts');
const draft = await load('src/modules/god-mode/wishDraft.ts');
const page = await client.fetchWishPage(1, async () => new Response(JSON.stringify({
  ok: true, total: 2, page: 1, pageSize: 20,
  wishes: [
    { id: godWish.id, createdAt: iso, createdMs: at, dayBangkok: '2026-12-18', text: 'from a god', playerId: IDS.god, role: 'god', status: 'accepted', readAt: iso },
    { id: playerWish.id, createdAt: iso, createdMs: at, dayBangkok: '2026-12-18', text: 'from a player', playerId: IDS.player, role: 'player', status: 'new', readAt: null },
  ],
}), { status: 200 }), {}, 'https://games.itio.space', '/never');
assert.equal(page.ok, true);
assert.equal(page.page.wishes[0].status, 'accepted', 'Make a wish list keeps accepted');
assert.equal(page.page.wishes[1].status, 'new');
assert.equal(draft.canPullBack(page.page.wishes[0], IDS.god), false, 'an auto-accepted wish cannot be pulled back');
assert.equal(draft.canPullBack(page.page.wishes[1], IDS.player), true);
const groups = draft.partitionWishes(page.page.wishes, IDS.god);
assert.deepEqual(groups.yours.map((w) => w.id), [godWish.id], 'accepted is still an open wish, not come-true');
assert.deepEqual(groups.comeTrue, []);

console.log('wishAutoAccept: God roles accepted+read, non-God stays new, flag-off skips read_at, list hides pull-back passed');
