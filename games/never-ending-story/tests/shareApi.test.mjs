// 0.7.1 share API: create from a verified typist run, Challenge Room codes, board Top 10, name opt-out, crawler visits,
// referral parent/root/depth, and an OG PNG actually rendered by the Worker.
// Migrations 008 and 009 are also applied to earlier schemas. Test-only tokens; never real secrets.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { execFileSync } from 'node:child_process';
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
  return { prepare, async batch(list) { const out = []; for (const s of list) out.push(await s.run()); return out; } };
}

function applySql(db, sql) {
  db.exec(sql);
}

const SCHEMA = readFileSync('worker/schema.sql', 'utf8');
const MIG008 = readFileSync('worker/migrations/008_share.sql', 'utf8');
const MIG009 = readFileSync('worker/migrations/009_room_code.sql', 'utf8');
const INDEX = new TextEncoder().encode('<!doctype html><html><head></head><body></body></html>');
const KV = {
  async getWithMetadata(key) {
    if (key === '/index.html') return { value: INDEX, metadata: { ct: 'text/html; charset=utf-8', h: 'test' } };
    return { value: null, metadata: null };
  },
  async get() { return null; }, async put() {}, async delete() {},
};
const envOf = (sqlite) => ({ DB: d1(sqlite), ASSETS_KV: KV, APP_BASE: '/never', INVITE_MODE: 'public', GOD_ADMIN_PASSWORD: 'test-only-god-password' });
const call = (env, path, init = {}) => worker.fetch(new Request('https://games.itio.space/never/api' + path, init), env);
const page = (env, path, init = {}) => worker.fetch(new Request('https://games.itio.space/never' + path, init), env);
const JSON_H = { 'content-type': 'application/json' };

async function register(env, id, nick, referredBy) {
  const res = await call(env, '/players/register', { method: 'POST', headers: JSON_H, body: JSON.stringify({ playerId: id, nickname: nick, referredBy }) });
  assert.equal(res.status, 200, await res.clone().text());
  return (await res.json()).token;
}

let n = 0;
async function typistRun(env, pid, token, score, timeMs) {
  n += 1;
  const sessionId = `share-run-${String(n).padStart(4, '0')}-aaaa`;
  const runToken = await packRun({
    sessionId, playerId: pid, nickname: 'T', game: 'typist', difficulty: 'normal', seed: 42, score, timeMs,
    version: 't', timestampMs: Date.now(), challengerSessionId: '', challengerNickname: '', challengerScore: 0, challengerTimeMs: 0,
    ruleset: 'typist@1.1.0',
  });
  const res = await call(env, '/runs', { method: 'POST', headers: { ...JSON_H, authorization: `Bearer ${token}` }, body: JSON.stringify({ token: runToken }) });
  assert.equal(res.status, 200, await res.clone().text());
  const body = await res.json();
  assert.ok(body.verified);
  return sessionId;
}

const setting = { schema: 1, module: 'typist', moduleVersion: '1.1.0', variant: 'quotes', level: 'normal', contentId: 'a/b', seed: 42 };

// --- migration 008 on the post-007 schema (HEAD schema minus 008 objects, or git show)
{
  let pre;
  try {
    pre = execFileSync('git', ['show', 'HEAD:games/never-ending-story/worker/schema.sql'], { encoding: 'utf8' });
  } catch { pre = null; }
  if (pre && !pre.includes('CREATE TABLE IF NOT EXISTS shares')) {
    const sqlite = new DatabaseSync(':memory:');
    applySql(sqlite, pre);
    applySql(sqlite, MIG008);
    applySql(sqlite, MIG009);
    const cols = sqlite.prepare('PRAGMA table_info(players)').all().map((c) => c.name);
    assert.ok(cols.includes('referred_by_share_code'));
    assert.ok(cols.includes('share_hide_name'));
    assert.ok(sqlite.prepare("SELECT name FROM sqlite_master WHERE name='shares'").get());
  }
}

{
  let pre008;
  try {
    pre008 = execFileSync('git', ['show', 'HEAD:games/never-ending-story/worker/schema.sql'], { encoding: 'utf8' });
  } catch { pre008 = null; }
  if (pre008 && pre008.includes('CREATE TABLE IF NOT EXISTS shares') && !pre008.includes('room_code')) {
    const sqlite009 = new DatabaseSync(':memory:');
    applySql(sqlite009, pre008);
    applySql(sqlite009, MIG009);
    const cols = sqlite009.prepare('PRAGMA table_info(shares)').all().map((c) => c.name);
    assert.ok(cols.includes('room_code'));
    assert.ok(sqlite009.prepare("SELECT name FROM sqlite_master WHERE name='shares_room_code'").get());
  }
}

const sqlite = new DatabaseSync(':memory:');
applySql(sqlite, SCHEMA);
const env = envOf(sqlite);

const tokenA = await register(env, 'player-share-aaa', 'Lan');
const sessionA = await typistRun(env, 'player-share-aaa', tokenA, 1240, 52_000);

const created = await call(env, '/shares', {
  method: 'POST', headers: { ...JSON_H, authorization: `Bearer ${tokenA}` },
  body: JSON.stringify({ sessionId: sessionA, setting, stats: { wpm: 42 } }),
});
assert.equal(created.status, 200, await created.clone().text());
const share = await created.json();
assert.equal(share.ok, true);
assert.equal(share.depth, 0);
assert.equal(share.code.length, 10);
assert.equal(share.roomCode.length, 6);
assert.match(share.roomCode, /^[23456789ABCDEFGHJKMNPQRSTVWXYZ]{6}$/);
assert.equal(share.urlPath, `/r/${share.roomCode}`);
const code = share.code;
const room = share.roomCode;
assert.equal(share.root, code);

const got = await call(env, `/share/${code}`);
assert.equal(got.status, 200, await got.clone().text());
const pub = await got.json();
assert.equal(pub.name, 'Lan');
assert.equal(pub.stats.score, 1240);
assert.equal(pub.setting.module, 'typist');
assert.ok(pub.visitNonce);

// Crawler visit is ignored
const crawl = await call(env, `/share/${code}/visit`, {
  method: 'POST', headers: { ...JSON_H, 'user-agent': 'facebookexternalhit/1.1' },
  body: JSON.stringify({ nonce: pub.visitNonce }),
});
assert.equal(crawl.status, 200);
assert.equal((await crawl.json()).counted, false);

// Human visit with the nonce
const visit = await call(env, `/share/${code}/visit`, {
  method: 'POST', headers: { ...JSON_H, 'user-agent': 'Mozilla/5.0' },
  body: JSON.stringify({ nonce: pub.visitNonce }),
});
assert.equal(visit.status, 200, await visit.clone().text());
assert.equal((await visit.json()).counted, true);
// nonce is one-time
const visit2 = await call(env, `/share/${code}/visit`, {
  method: 'POST', headers: { ...JSON_H, 'user-agent': 'Mozilla/5.0' },
  body: JSON.stringify({ nonce: pub.visitNonce }),
});
assert.equal(visit2.status, 400);

const board1 = await call(env, `/share/${code}/board`, { headers: { authorization: `Bearer ${tokenA}` } });
assert.equal(board1.status, 200, await board1.clone().text());
const b1 = await board1.json();
assert.equal(b1.rows.length, 1);
assert.equal(b1.rows[0].score, 1240);
assert.equal(b1.rows[0].me, true);
assert.equal(b1.me, null);

// Friend plays and finishes
const tokenB = await register(env, 'player-share-bbb', 'Sam', code);
const play = await call(env, `/share/${code}/play`, { method: 'POST', headers: { ...JSON_H, authorization: `Bearer ${tokenB}` }, body: '{}' });
assert.equal(play.status, 200, await play.clone().text());
const sessionB = await typistRun(env, 'player-share-bbb', tokenB, 1310, 48_000);
const fin = await call(env, `/share/${code}/finish`, {
  method: 'POST', headers: { ...JSON_H, authorization: `Bearer ${tokenB}` }, body: JSON.stringify({ sessionId: sessionB }),
});
assert.equal(fin.status, 200, await fin.clone().text());

const board2 = await call(env, `/share/${code}/board`, { headers: { authorization: `Bearer ${tokenA}` } });
const b2 = await board2.json();
assert.equal(b2.total, 2);
assert.equal(b2.rows[0].name, 'Sam');
assert.equal(b2.rows[0].score, 1310);
assert.equal(b2.rows[1].name, 'Lan');
assert.equal(b2.rows[1].me, true);

// Reshare is depth 1 under the same root
const created2 = await call(env, '/shares', {
  method: 'POST', headers: { ...JSON_H, authorization: `Bearer ${tokenB}` },
  body: JSON.stringify({ sessionId: sessionB, setting, parentCode: code }),
});
assert.equal(created2.status, 200, await created2.clone().text());
const share2 = await created2.json();
assert.equal(share2.depth, 1);
assert.equal(share2.root, code);

// Name opt-out
const hide = await call(env, '/players/me/share-prefs', {
  method: 'PATCH', headers: { ...JSON_H, authorization: `Bearer ${tokenA}` }, body: JSON.stringify({ hideName: true }),
});
assert.equal(hide.status, 200, await hide.clone().text());
const board3 = await call(env, `/share/${code}/board`);
const b3 = await board3.json();
const lan = b3.rows.find((r) => r.score === 1240);
assert.equal(lan.name, 'ผู้เล่น NES');
const pub2 = await (await call(env, `/share/${code}`)).json();
assert.equal(pub2.name, 'ผู้เล่น NES');

// Pin a player outside the top 10: add 10 more finishers with higher scores than Lan, lower than Sam? Lan is 1240.
// After 10 better than Lan, Lan's rank > 10.
const extras = [];
for (let i = 0; i < 10; i++) {
  const id = `player-share-x${String(i).padStart(2, '0')}`;
  const tok = await register(env, id, `P${i}`);
  const sess = await typistRun(env, id, tok, 2000 + i, 40_000);
  await call(env, `/share/${code}/finish`, { method: 'POST', headers: { ...JSON_H, authorization: `Bearer ${tok}` }, body: JSON.stringify({ sessionId: sess }) });
  extras.push(id);
}
const board4 = await call(env, `/share/${code}/board`, { headers: { authorization: `Bearer ${tokenA}` } });
const b4 = await board4.json();
assert.equal(b4.rows.length, 10);
assert.ok(!b4.rows.some((r) => r.me));
assert.ok(b4.me);
assert.ok(b4.me.rank > 10);
assert.equal(b4.me.score, 1240);

// OG PNG
const og = await page(env, `/s/${code}/og.png`);
assert.equal(og.status, 200, await og.clone().text());
assert.equal(og.headers.get('content-type'), 'image/png');
const bytes = new Uint8Array(await og.arrayBuffer());
assert.deepEqual([...bytes.slice(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
assert.ok(bytes.length > 200);
assert.equal((bytes[16] << 24) | (bytes[17] << 16) | (bytes[18] << 8) | bytes[19], 1200);
assert.equal((bytes[20] << 24) | (bytes[21] << 16) | (bytes[22] << 8) | bytes[23], 630);

// Room code lookup: /r/ROOM, /s/ROOM, /s/10CHAR, and board via the room code
const viaRoom = await call(env, `/share/${room}`);
assert.equal(viaRoom.status, 200, await viaRoom.clone().text());
assert.equal((await viaRoom.json()).roomCode, room);
const viaSharePath = await call(env, `/share/${code}`);
assert.equal((await viaSharePath.json()).code, code);
const boardRoom = await call(env, `/share/${room}/board`, { headers: { authorization: `Bearer ${tokenA}` } });
assert.equal(boardRoom.status, 200, await boardRoom.clone().text());
assert.ok((await boardRoom.json()).me);
const apiRoom = await call(env, `/room/${room}`);
assert.equal(apiRoom.status, 200, await apiRoom.clone().text());
const landingR = await page(env, `/r/${room}`);
assert.equal(landingR.status, 200, await landingR.clone().text());
const landingHtml = await landingR.clone().text();
assert.match(landingHtml, /property="og:image:width" content="1200"/);
assert.match(landingHtml, /property="og:image:height" content="630"/);
assert.match(landingHtml, /property="og:image:type" content="image\/png"/);
assert.match(landingHtml, /name="twitter:card" content="summary_large_image"/);
assert.match(landingHtml, /property="og:image" content="https:\/\/games\.itio\.space\/never\/r\/[A-Z0-9]+\/og\.png"/);
const landingSRoom = await page(env, `/s/${room}`);
assert.equal(landingSRoom.status, 200, await landingSRoom.clone().text());
const landingSCode = await page(env, `/s/${code}`);
assert.equal(landingSCode.status, 200, await landingSCode.clone().text());
const ogRoom = await page(env, `/r/${room}/og.png`);
assert.equal(ogRoom.status, 200, await ogRoom.clone().text());
assert.equal(ogRoom.headers.get('content-type'), 'image/png');

// first-touch referred_by
const prefs = await (await call(env, '/players/me/share-prefs', { headers: { authorization: `Bearer ${tokenB}` } })).json();
assert.equal(prefs.referredBy, code);

console.log('shareApi.test.mjs ok');
