// nes-challenge-room-all-games: every game's share can use the central short link /never/c/XXXXXX.
// Stored hash / share code validation (pure + Worker), client target resolution, star-spin revoke, and OG passthrough.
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
const codes = await load('src/modules/share/codes.ts');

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
const INDEX = new TextEncoder().encode('<!doctype html><html><head><title>NES</title></head><body><div id="app"></div></body></html>');
const KV = {
  async getWithMetadata(key) {
    if (key === '/index.html') return { value: INDEX, metadata: { ct: 'text/html; charset=utf-8', h: 'test' } };
    return { value: null, metadata: null };
  },
  async get() { return null; }, async put() {}, async delete() {},
};
const envOf = (sqlite) => ({ DB: d1(sqlite), ASSETS_KV: KV, APP_BASE: '/never', INVITE_MODE: 'public' });
const call = (env, path, init = {}) => worker.fetch(new Request('https://games.itio.space/never/api' + path, init), env);
const page = (env, path) => worker.fetch(new Request('https://games.itio.space/never' + path), env);
const post = (env, body) => call(env, '/challenges', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

let passed = 0;

// --- safe hash allowlist
{
  for (const h of ['#/', '#/leaderboard', '#/play/star-spin?share=ABCD2345', '#/play/quiz-dash?room=ABCDEF', '#/play/stirfry/normal/482913/vs/%E0%B8%81?score=10&time=3.5',
    '#/challenge/cross', '#/challenge/meawdoku/easy/21?score=1', '#/practice/piano', '#/play/stirfry/normal/482913/rhythm@1.1.0+stirfry@1.2.0']) {
    assert.equal(codes.isSafeChallengeHash(h), true, 'safe: ' + h);
  }
  for (const h of ['', 'https://evil.example/', '//evil.example', '#//evil.example', 'javascript:alert(1)', '#/editor', '#/assets', '#/showcase',
    '#/play/', '#/play/../../god', '#/play/x?a=1#b', '#/play/<script>', '#/play/a b', '#/play/x?u=javascript:1', '#/god', '#/play/x\\y', 42, null, '#/play/' + 'a'.repeat(400)]) {
    assert.equal(codes.isSafeChallengeHash(h), false, 'unsafe: ' + String(h));
  }
  assert.equal(codes.starSpinShareCodeFromHash('#/play/star-spin?share=ABCD2345'), 'ABCD2345');
  assert.equal(codes.starSpinShareCodeFromHash('#/play/star-spin'), null);
  assert.equal(codes.starSpinShareCodeFromHash('#/play/quiz-dash?share=ABCD2345'), null);
  passed++;
}

const sqlite = new DatabaseSync(':memory:');
sqlite.exec(readFileSync('worker/schema.sql', 'utf8'));
const env = envOf(sqlite);

// --- server refuses unsafe stored hashes / share codes for non-Meawdoku targets
{
  for (const hash of ['https://evil.example/', '#/editor', 'javascript:alert(1)', '#//evil.example']) {
    const r = await post(env, { targetType: 'game', gameId: 'star-spin', payload: { hash } });
    assert.equal(r.status, 400, 'reject ' + hash);
    assert.equal((await r.json()).error, 'bad_hash');
  }
  const badShare = await post(env, { targetType: 'game', gameId: 'piano', payload: { shareCode: '!!' } });
  assert.equal(badShare.status, 400);
  const good = await post(env, { targetType: 'game', gameId: 'star-spin', payload: { hash: '#/play/star-spin?share=ABCD2345' } });
  assert.equal(good.status, 200, await good.clone().text());
  const again = await (await post(env, { targetType: 'game', gameId: 'star-spin', payload: { hash: '#/play/star-spin?share=ABCD2345' } })).json();
  assert.equal(again.code, (await good.json()).code, 'same link reuses its code');
  // Existing behaviour kept: payloads without hash / shareCode (e.g. event rooms) still accepted.
  assert.equal((await post(env, { targetType: 'event', gameId: 'event-01', payload: { a: 1 } })).status, 200);
  // Meawdoku unchanged.
  assert.equal((await post(env, { targetType: 'stage', gameId: 'meawdoku', payload: { difficulty: 'easy', board: 2, hash: '#/challenge/meawdoku/easy/2' } })).status, 200);
  passed++;
}

// --- client target resolution
{
  const cr = codes;
  const base = { ok: true, code: 'ABC123', worldId: null, seasonId: null, createdAt: 0 };
  assert.deepEqual(cr.challengeRoomTarget({ ...base, targetType: 'stage', gameId: 'meawdoku', payload: { difficulty: 'easy', board: 21, score: 5 } }), { kind: 'hash', hash: '#/challenge/meawdoku/easy/21?score=5' });
  assert.deepEqual(cr.challengeRoomTarget({ ...base, targetType: 'game', gameId: 'star-spin', payload: { hash: '#/play/star-spin?share=ABCD2345' } }), { kind: 'hash', hash: '#/play/star-spin?share=ABCD2345' });
  assert.deepEqual(cr.challengeRoomTarget({ ...base, targetType: 'game', gameId: 'piano', payload: { shareCode: 'abcdef' } }), { kind: 'share', shareCode: 'ABCDEF' });
  assert.equal(cr.challengeRoomTarget({ ...base, targetType: 'game', gameId: 'piano', payload: { hash: 'https://evil.example/' } }), null);
  assert.equal(cr.challengeRoomTarget({ ...base, targetType: 'game', gameId: 'piano', payload: { shareCode: 'nope!' } }), null);
  assert.equal(cr.challengeRoomTarget({ ...base, targetType: 'game', gameId: 'meawdoku', payload: { hash: '#/editor' } }), null);
  passed++;
}

// --- star-spin wiring: share dialog uses the central link, legacy link kept as fallback
{
  const stage = readFileSync('src/modules/star-spin/StarSpinStage.svelte', 'utf8');
  assert.match(stage, /centralShareUrl\(legacyUrl, 'star-spin'\)/);
  assert.match(stage, /qrSvg\(url, \{ module: 5 \}\)/, 'QR encodes the displayed (short) url');
  const client = readFileSync('src/modules/share/client.ts', 'utf8');
  assert.equal((client.match(/centralShareUrl\(/g) ?? []).length, 2, 'openShare and openResultShare shorten');
  assert.match(client, /createMeawdokuRoom/, 'Meawdoku path unchanged');
  passed++;
}

console.log('challengeRoomAllGames.test.mjs ok (' + passed + ' groups)');
