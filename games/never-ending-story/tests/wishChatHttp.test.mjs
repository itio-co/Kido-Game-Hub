// Wish #16: the thread on a wish (messages + emoji reactions) against the Worker over SQLite (node:sqlite) standing in for D1.
// Access: the wish author (a player granted wishes:create), or a wishes:moderate God. A plain player has no wish access. Anyone else gets 404. Run by `npm test`. Test-only tokens.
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
const chat = await load('src/modules/god/wishChat.ts');

// pure validation
assert.equal(chat.parseChatBody({ body: '  hi  ' }).body, 'hi');
assert.equal(chat.parseChatBody({ body: '   ' }).error.body.error, 'empty-message');
assert.equal(chat.parseChatBody({ body: 5 }).error.body.error, 'bad-body');
assert.equal(chat.parseChatBody({}).error.status, 400);
assert.equal(chat.parseChatBody({ body: 'ก'.repeat(chat.WISH_CHAT_MAX_TEXT) }).body.length, chat.WISH_CHAT_MAX_TEXT, 'Thai counts characters');
assert.equal(chat.parseChatBody({ body: 'x'.repeat(chat.WISH_CHAT_MAX_TEXT + 1) }).error.status, 413);
assert.equal(chat.parseChatBody({ body: 'a\u0000b' }).body, 'ab', 'control characters are dropped');

const sha = (s) => createHash('sha256').update(s).digest('hex');
const sqlite = new DatabaseSync(':memory:');
sqlite.exec(readFileSync('worker/schema.sql', 'utf8'));
const TOKENS = { author: 'test-only-author-token', other: 'test-only-other-token', god: 'test-only-god-token' };
const IDS = { author: 'chat-author-000001', other: 'chat-other-0000001', god: 'chat-god-000000001' };
for (const [name, role] of [['author', 'player'], ['other', 'player'], ['god', 'god']]) {
  sqlite.prepare('INSERT INTO players (playerId, nickname, token_hash, created_at, last_seen, role) VALUES (?,?,?,?,?,?)')
    .run(IDS[name], name === 'author' ? 'มะลิ' : name, sha(TOKENS[name]), 1, 1, role);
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
const kv = { async getWithMetadata() { return { value: null, metadata: null }; }, async get() { return null; }, async put() {}, async delete() {} };
const env = { APP_BASE: '/never', ASSETS_KV: kv, DB: db, GOD_ADMIN_PASSWORD: 'test-only-password' };
const req = (path, init) => new Request('https://games.itio.space/never' + path, init);
const bearer = (name) => ({ authorization: `Bearer ${TOKENS[name]}` });
const call = (name, path, method = 'GET', body) => worker.fetch(req(path, {
  method,
  headers: { 'content-type': 'application/json', ...(name ? bearer(name) : {}) },
  body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
}), env);

const login = await worker.fetch(req('/api/god/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'test-only-password' }) }), env);
const cookie = login.headers.get('set-cookie').split(';')[0];
const grant = await worker.fetch(req('/api/god/policies', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ name: 'player may wish', effect: 'allow', subjects: [{ type: 'role', id: 'player' }], actions: ['wishes:create', 'wishes:read'] }) }), env);
assert.equal(grant.status, 201, await grant.clone().text());
const created2 = await call('author', '/api/wishes', 'POST', { text: 'อยากคุยกับ God ในคำขอ', wishTitle: 'ห้องพูดคุย' });
assert.equal(created2.status, 200, 'player author can create a wish: ' + (await created2.clone().text()));
const wishId = (await created2.json()).wish.id;
const base = `/api/god/wishes/${wishId}/messages`;

// auth
assert.equal((await call(null, base)).status, 401, 'no session');

// empty thread for the author
let res = await call('author', base);
assert.equal(res.status, 200, await res.clone().text());
let data = await res.json();
assert.deepEqual(data.messages, []);
assert.equal(data.side, 'author');
assert.ok(data.emojis.includes('👍'));

// another player cannot read or post
assert.equal((await call('other', base)).status, 404, 'another player cannot read the thread');
assert.equal((await call('other', base, 'POST', { body: 'sneak' })).status, 404, 'another player cannot post');

// author posts
res = await call('author', base, 'POST', { body: '  สวัสดี God 🙏 ' });
assert.equal(res.status, 201, await res.clone().text());
data = await res.json();
assert.equal(data.messages.length, 1);
assert.equal(data.messages[0].body, 'สวัสดี God 🙏');
assert.equal(data.messages[0].authorName, 'มะลิ');
assert.equal(data.messages[0].mine, true);
assert.equal(data.messages[0].authorSide, 'author');
assert.ok(!JSON.stringify(data).includes(IDS.author), 'player ids are not returned');
const mid = data.messages[0].id;

// validation
assert.equal((await call('author', base, 'POST', { body: '   ' })).status, 400);
assert.equal((await call('author', base, 'POST', '{bad')).status, 400);
assert.equal((await call('author', base, 'POST', { body: 'x'.repeat(1001) })).status, 413);

// God replies
res = await call('god', base, 'POST', { body: 'รับทราบครับ' });
assert.equal(res.status, 201, await res.clone().text());
data = await res.json();
assert.equal(data.side, 'god');
assert.equal(data.messages.length, 2);
assert.equal(data.messages[1].authorSide, 'god');
assert.equal(data.messages[1].mine, true);
assert.equal(data.messages[0].mine, false, 'the author message is not mine for God');

// reactions toggle
const react = `${base}/${mid}/reactions`;
res = await call('god', react, 'POST', { emoji: '👍' });
assert.equal(res.status, 200, await res.clone().text());
data = await res.json();
assert.equal(data.reacted, true);
assert.deepEqual(data.messages[0].reactions, [{ emoji: '👍', count: 1, mine: true }]);
res = await call('author', react, 'POST', { emoji: '👍' });
data = await res.json();
assert.deepEqual(data.messages[0].reactions, [{ emoji: '👍', count: 2, mine: true }]);
res = await call('author', react, 'POST', { emoji: '👍' });
data = await res.json();
assert.equal(data.reacted, false, 'same emoji again removes it');
assert.deepEqual(data.messages[0].reactions, [{ emoji: '👍', count: 1, mine: false }]);
assert.equal((await call('author', react, 'POST', { emoji: '<b>' })).status, 400, 'emoji outside the set');
assert.equal((await call('author', `${base}/999999/reactions`, 'POST', { emoji: '👍' })).status, 404, 'unknown message');
assert.equal((await call('other', react, 'POST', { emoji: '👍' })).status, 404, 'another player cannot react');

// unknown wish
assert.equal((await call('god', '/api/god/wishes/zzzzzzzzzzzzzzzz/messages')).status, 404);

// wish number reference works too
const num = sqlite.prepare('SELECT wish_no FROM god_wishes WHERE id=?').get(wishId).wish_no;
if (num != null) assert.equal((await call('author', `/api/god/wishes/${num}/messages`)).status, 200, 'thread by wish number');

// rate limit
let limited = null;
for (let i = 0; i < chat.WISH_CHAT_RATE_MAX + 2; i++) {
  const r = await call('author', base, 'POST', { body: `burst ${i}` });
  if (r.status === 429) { limited = r; break; }
}
assert.ok(limited, 'burst posting is rate limited');

// withdrawing the wish removes its thread
const del = await call('author', `/api/god/wishes/${wishId}`, 'DELETE');
assert.equal(del.status, 200, await del.clone().text());
assert.equal(sqlite.prepare('SELECT count(*) n FROM god_wish_messages WHERE wish_id=?').get(wishId).n, 0);
assert.equal(sqlite.prepare('SELECT count(*) n FROM god_wish_reactions WHERE wish_id=?').get(wishId).n, 0);

// migration file matches the runtime tables
const mig = readFileSync('worker/migrations/036_wish_chat.sql', 'utf8');
assert.ok(mig.includes('CREATE TABLE IF NOT EXISTS god_wish_messages'));
assert.ok(mig.includes('CREATE TABLE IF NOT EXISTS god_wish_reactions'));

console.log('wishChatHttp: thread auth, author/God messages, validation, reactions toggle, rate limit and withdraw cleanup passed');
