// Board / Challenge leaderboard (Durable Object, SQLite): packed 50-bucket histogram with auto-doubling width,
// 1 person = 1 voice, Top-100 trimming and ties, percentile + approximate rank at 1, 3, 5 and 1,000,000 players,
// includeTop=false percentile-only mode, challengeId validation (board keys, shared challenges, 6-char room codes),
// and the percentile copy rule. Run by npm test.
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { rolldown } from 'rolldown';
import {
  MAX_BUCKETS, bucketIndex, challengeIdFromSegments, histogramBuckets, percentileCopy, percentileCopyKind, standingFor,
  unpackHistogram, validChallengeId, widthForScore,
} from '../src/lib/boardLeaderboard.ts';

import { meawdokuChallengeId } from '../src/modules/meawdoku/challengeLink.ts';
import { BoardLeaderboardDO } from '../worker/boardLeaderboardDO.ts';

assert.equal(MAX_BUCKETS, 50, 'MAX_BUCKETS is 50');

function doSql(db) {
  return {
    exec(sql, ...args) {
      const stmt = db.prepare(sql);
      let rows = [];
      try { rows = stmt.all(...args); } catch (e) {
        if (!/does not return data|no result/i.test(String(e))) throw e;
        stmt.run(...args);
      }
      return { toArray: () => rows };
    },
  };
}
function newDO() {
  const db = new DatabaseSync(':memory:');
  return { db, dobj: new BoardLeaderboardDO({ storage: { sql: doSql(db) } }) };
}
const sub = (playerId, score, prevBest, extra = {}) => ({
  playerId, displayName: 'P-' + playerId, score, prevBest, tieBreaker: extra.tieBreaker ?? 0, meta: extra.meta ?? {}, includeTop: extra.includeTop ?? true,
});

// --- bucketing
assert.equal(bucketIndex(0, 50), 0);
assert.equal(bucketIndex(49, 50), 0);
assert.equal(bucketIndex(50, 50), 1);
assert.equal(bucketIndex(2549, 50), 49);
assert.equal(widthForScore(2499, 50), 50);
assert.equal(widthForScore(2500, 50), 100, 'score >= width * 50 doubles the width');
assert.equal(widthForScore(9999, 50), 200);

// --- first clear, improvement, lower replay ignored
{
  const { dobj } = newDO();
  let v = dobj.recordBest(sub('a', 1200, null), 1000);
  assert.equal(v.totalPlayers, 1);
  assert.equal(v.me.rank, 1);
  assert.equal(v.me.percentile, 100);
  v = dobj.recordBest(sub('b', 800, null), 1001);
  assert.equal(v.totalPlayers, 2);
  assert.equal(v.me.rank, 2);
  v = dobj.recordBest(sub('b', 1500, 800), 1002);
  assert.equal(v.totalPlayers, 2, 'improvement does not add a player');
  assert.equal(v.me.rank, 1, 'b now leads');
  let h = dobj.histogram();
  assert.equal(h.histogramRows, 1, 'histogram is a single packed row');
  assert.equal(h.counts.length, 50);
  assert.equal(h.counts.reduce((a, b) => a + b, 0), 2, 'counts sum to total players');
  assert.deepEqual(h.buckets, [{ bucket: 1200, count: 1 }, { bucket: 1500, count: 1 }], 'old bucket of b decremented, new incremented');
  assert.equal(h.topCount, 2);
}

// --- improvement inside the same bucket keeps the count
{
  const { dobj } = newDO();
  dobj.recordBest(sub('a', 1200, null));
  dobj.recordBest(sub('a', 1230, 1200));
  const h = dobj.histogram();
  assert.deepEqual(h.buckets, [{ bucket: 1200, count: 1 }]);
  assert.equal(dobj.snapshot('a', 1230).top[0].score, 1230, 'top row updated to the new best');
}

// --- Top-100 trimming and tie-break (score DESC, tieBreaker ASC, updated_at ASC)
{
  const { dobj } = newDO();
  for (let i = 0; i < 120; i++) dobj.recordBest(sub('p' + i, 1000 + i * 10, null, { tieBreaker: 100 }), 10_000 + i);
  let h = dobj.histogram();
  assert.equal(h.topCount, 100, 'top list capped at 100');
  assert.equal(h.totalPlayers, 120);
  let top = dobj.snapshot(null, null, 100).top;
  assert.equal(top[0].score, 1000 + 119 * 10);
  assert.equal(top[99].score, 1000 + 20 * 10, 'lowest 20 dropped');
  // tie on score: faster tieBreaker wins
  dobj.recordBest(sub('fast', top[99].score, null, { tieBreaker: 10 }), 99_999);
  top = dobj.snapshot('fast', top[99].score, 100).top;
  assert.equal(top.length, 100);
  assert.equal(top.findIndex((e) => e.isMe), 99, 'equal score with lower tie-breaker takes the 100th place');
  assert.ok(!top.some((e) => e.displayName === 'P-p20'), 'the slower old 100th is trimmed');
  dobj.recordBest(sub('slow', top[99].score, null, { tieBreaker: 500 }), 100_500);
  assert.ok(!dobj.snapshot(null, null, 100).top.some((e) => e.displayName === 'P-slow'), 'equal score with higher tie-breaker does not enter');
  // low score never enters a full list
  dobj.recordBest(sub('low', 5, null), 100_000);
  assert.equal(dobj.histogram().topCount, 100);
  assert.equal(dobj.snapshot('low', 5).me.inTop, false);
  assert.ok(dobj.snapshot('low', 5).me.rank > 100, 'outside top: approximate rank from histogram');
}

// --- percentile-only (includeTop=false) writes no top_scores
{
  const { dobj } = newDO();
  dobj.recordBest(sub('a', 900, null, { includeTop: false }));
  dobj.recordBest(sub('b', 300, null, { includeTop: false }));
  const h = dobj.histogram();
  assert.equal(h.topCount, 0, 'includeTop=false does not write top_scores');
  assert.equal(h.totalPlayers, 2);
  const v = dobj.snapshot('a', 900);
  assert.equal(v.me.rank, 1);
  assert.equal(v.top.length, 0);
}

// --- generic meta survives (game-agnostic columns)
{
  const { dobj } = newDO();
  dobj.recordBest(sub('a', 2550, null, { meta: { stars: 3, bestCombo: 6, timeSec: 42, mistakes: 0, hints: 0 } }));
  assert.deepEqual(dobj.snapshot(null, null).top[0].meta, { stars: 3, bestCombo: 6, timeSec: 42, mistakes: 0, hints: 0 });
}

// --- auto-doubling width + merging adjacent pairs, 1,000,000 simulated players
{
  const { dobj, db } = newDO();
  // Seed 1,000,000 players directly in the packed row (width 50), scores spread over 0..2499.
  const counts = new Array(50).fill(0);
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const scores = [];
  for (let i = 0; i < 1_000_000; i++) {
    const s = Math.floor(rnd() * 2500);
    scores.push(s);
    counts[Math.floor(s / 50)]++;
  }
  db.prepare('UPDATE histogram SET counts = ?, total_players = ? WHERE id = 1').run(JSON.stringify(counts), 1_000_000);
  const exactBelow = (s) => scores.filter((x) => x < Math.floor(s / 50) * 50).length;
  const before = standingFor(1234, counts, 1_000_000, 50, null);
  assert.equal(before.below, exactBelow(1234));

  // A very high score forces width 50 -> 100 -> 200 (2500*2=5000, 5000*2=10000 > 6000).
  dobj.recordBest(sub('champ', 6000, null), 1);
  let h = dobj.histogram();
  assert.equal(h.bucketWidth, 200, 'width doubled until 6000 < width * 50');
  assert.equal(h.counts.length, 50);
  assert.equal(h.histogramRows, 1);
  assert.equal(h.counts.filter((c, i) => i >= 50).length, 0);
  assert.ok(h.buckets.length <= 50);
  assert.equal(h.totalPlayers, 1_000_001, 'total_players preserved exactly');
  assert.equal(h.counts.reduce((a, b) => a + b, 0), 1_000_001, 'bucket counts preserved exactly');
  // merged bucket for 1200..1399 holds old slots 1200,1250,1300,1350
  const merged = counts[24] + counts[25] + counts[26] + counts[27];
  assert.equal(h.counts[6], merged, 'adjacent pairs merged (4 old slots per new slot at width 200)');

  // percentile stays accurate after merge (bucket resolution 200 instead of 50)
  const st = dobj.snapshot('p-mid', 1234).me ?? null;
  void st;
  const after = standingFor(1234, h.counts, h.totalPlayers, h.bucketWidth, null);
  const exactBelow200 = scores.filter((x) => x < Math.floor(1234 / 200) * 200).length;
  assert.equal(after.below, exactBelow200, 'below count equals exact count below the merged bucket');
  const pctExact = (scores.filter((x) => x < 1234).length / 1_000_000) * 100;
  assert.ok(Math.abs(after.percentile - pctExact) < 6, 'percentile within bucket resolution: ' + after.percentile + ' vs ' + pctExact);

  // improvement across a resize: prevBest leaves its merged slot
  dobj.recordBest(sub('mover', 1210, null), 2);
  const slotBefore = dobj.histogram().counts[6];
  dobj.recordBest(sub('mover', 12000, 1210), 3);
  h = dobj.histogram();
  assert.equal(h.bucketWidth, 400, '12000 >= 200*50 -> width 400');
  assert.equal(h.totalPlayers, 1_000_002);
  assert.equal(h.counts.reduce((a, b) => a + b, 0), 1_000_002);
  assert.ok(h.counts.length === 50 && h.buckets.every((b) => b.bucket % 400 === 0));
  void slotBefore;
  // huge score keeps <= 50 buckets
  dobj.recordBest(sub('huge', 9_000_000, null), 4);
  h = dobj.histogram();
  assert.ok(h.buckets.length <= 50 && h.counts.length === 50);
  assert.equal(h.counts.reduce((a, b) => a + b, 0), h.totalPlayers);
  assert.equal(unpackHistogram(JSON.stringify(h.counts)).length, 50);
  assert.ok(histogramBuckets(h.counts, h.bucketWidth).length <= 50);
}

// --- standing at 1, 3, 5 players
{
  const { dobj } = newDO();
  dobj.recordBest(sub('a', 1000, null));
  assert.equal(percentileCopyKind(1), 'first');
  dobj.recordBest(sub('b', 500, null));
  dobj.recordBest(sub('c', 700, null));
  assert.equal(percentileCopyKind(3), 'rank');
  assert.equal(dobj.snapshot('b', 500).me.rank, 3);
  assert.equal(dobj.snapshot('c', 700).me.rank, 2);
  dobj.recordBest(sub('d', 2000, null));
  dobj.recordBest(sub('e', 100, null));
  assert.equal(percentileCopyKind(5), 'percentile');
  const e = dobj.snapshot('e', 100).me;
  assert.equal(e.rank, 5);
  assert.equal(e.percentile, 0.1, 'last place clamped to 0.1');
  const d = dobj.snapshot('d', 2000).me;
  assert.equal(d.rank, 1);
  assert.equal(d.percentile, 100, '#1 shows 100');
  const c = dobj.snapshot('c', 700).me;
  // order: d 2000, a 1000, c 700, b 500, e 100 -> c has 2 strictly below, same bucket only itself -> 2/4 = 50
  assert.equal(c.percentile, 50);
  assert.equal(percentileCopyKind(0), 'empty');
}

// --- copy helper
{
  const keys = { first: 'F', rank: 'R', percentile: 'P' };
  assert.equal(percentileCopy({ totalPlayers: 0, rank: null, percentile: null }, keys), null);
  assert.deepEqual(percentileCopy({ totalPlayers: 1, rank: 1, percentile: 100 }, keys), { kind: 'first', key: 'F', params: {} });
  assert.deepEqual(percentileCopy({ totalPlayers: 3, rank: 2, percentile: 50 }, keys), { kind: 'rank', key: 'R', params: { rank: 2, total: 3 } });
  assert.deepEqual(percentileCopy({ totalPlayers: 100, rank: 13, percentile: 87.5 }, keys), { kind: 'percentile', key: 'P', params: { pct: '87.5' } });
  assert.deepEqual(percentileCopy({ totalPlayers: 100, rank: 13, percentile: 90 }, keys).params, { pct: '90' });
}

// --- challengeId validation and Meawdoku binding
assert.equal(validChallengeId('meawdoku:easy:1'), 'meawdoku:easy:1');
assert.equal(validChallengeId('meawdoku:challenge:easy-1'), 'meawdoku:challenge:easy-1');
assert.equal(validChallengeId('K7M9P2'), 'K7M9P2', '6-char room code');
assert.equal(validChallengeId('k7m9p2'), 'K7M9P2', 'room code normalized to upper case');
assert.equal(validChallengeId('L7M9P2'), 'L7M9P2', 'L is in the 32-char alphabet');
assert.equal(validChallengeId('K7M9P0'), 'K7M9P0', 'a 6-char id outside the room alphabet is still a valid generic challengeId');
assert.equal(validChallengeId(':abc'), null);
assert.equal(validChallengeId('bad id'), null);
assert.equal(validChallengeId(''), null);
assert.equal(validChallengeId('a'.repeat(121)), null);
assert.equal(challengeIdFromSegments(['meawdoku', 'easy', '1']), 'meawdoku:easy:1', 'three-segment built-in form');
assert.equal(challengeIdFromSegments(['meawdoku%3Aeasy%3A1']), 'meawdoku:easy:1', 'percent-encoded colon');
assert.equal(challengeIdFromSegments(['K7M9P2']), 'K7M9P2');
assert.equal(challengeIdFromSegments(['a', 'b']), null);
assert.equal(meawdokuChallengeId('easy', 1, false), 'meawdoku:easy:1');
assert.equal(meawdokuChallengeId('normal', 7, false), 'meawdoku:normal:7');
assert.equal(meawdokuChallengeId('hard', 3, true), 'meawdoku:challenge:hard-3');

// --- Worker HTTP routes with D1 + DO stubs
const bundle = await rolldown({ input: 'worker/index.ts', platform: 'neutral' });
const { output } = await bundle.generate({ format: 'esm' });
await bundle.close();
const { default: worker } = await import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));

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
const dos = new Map();
const ns = {
  idFromName(name) { return name; },
  get(name) {
    if (!dos.has(name)) dos.set(name, newDO().dobj);
    const dobj = dos.get(name);
    return { fetch: (input, init) => dobj.fetch(new Request(typeof input === 'string' ? input : input.url, init)) };
  },
};
const env = { APP_BASE: '/never', ASSETS_KV: { async getWithMetadata() { return { value: null, metadata: null }; }, async get() { return null; } }, DB: d1(sqlite), BOARD_LEADERBOARD: ns };
const call = (path, init = {}) => worker.fetch(new Request('https://games.itio.space/never/api' + path, init), env);
function putPlayer(id, nick) {
  const token = randomBytes(24).toString('base64url');
  sqlite.prepare('INSERT INTO players (playerId,nickname,token_hash,created_at,last_seen) VALUES (?,?,?,?,?)').run(id, nick, createHash('sha256').update(token).digest('hex'), Date.now(), Date.now());
  return token;
}
const tokens = {};
for (const [id, nick] of [['u1', 'มะลิ'], ['u2', 'ป้อง'], ['u3', 'ฝน'], ['u4', 'บีม'], ['u5', 'แนน'], ['u6', 'ก้อง']]) tokens[id] = putPlayer(id, nick);
const post = (path, who, body) => call(path, { method: 'POST', headers: { 'content-type': 'application/json', ...(who ? { authorization: 'Bearer ' + tokens[who] } : {}) }, body: JSON.stringify(body) });

// unauthenticated submit rejected
assert.equal((await post('/leaderboard/meawdoku/easy/1/score', null, { score: 100 })).status, 401);
// invalid ids / bodies
assert.equal((await call('/leaderboard/bad%20id')).status, 400);
assert.equal((await post('/leaderboard/meawdoku/easy/1/score', 'u1', { score: -1 })).status, 400);
assert.equal((await post('/leaderboard/meawdoku/easy/1/score', 'u1', { score: 1.5 })).status, 400);
assert.equal((await post('/leaderboard/meawdoku/easy/1/score', 'u1', { score: '100' })).status, 400);
assert.equal((await post('/leaderboard/meawdoku/easy/1/score', 'u1', { score: 10_000_001 })).status, 400);
assert.equal((await post('/leaderboard/meawdoku/easy/1/score', 'u1', { score: 100, meta: { nested: { a: 1 } } })).status, 400);

// five players on easy board 1 via the three-segment form
const scores = { u1: 2000, u2: 1500, u3: 1500, u4: 900, u5: 300 };
let r;
for (const [u, s] of Object.entries(scores)) {
  r = await (await post('/leaderboard/meawdoku/easy/1/score', u, { score: s, tieBreaker: 60, meta: { stars: 2, bestCombo: 3, timeSec: 60, mistakes: 1, hints: 0 } })).json();
  assert.equal(r.ok, true);
  assert.equal(r.isNewBest, true);
  assert.equal(r.challengeId, 'meawdoku:easy:1');
}
assert.equal(r.totalPlayers, 5);
// lower replay ignored
r = await (await post('/leaderboard/meawdoku/easy/1/score', 'u5', { score: 200 })).json();
assert.equal(r.isNewBest, false);
assert.equal(r.bestScore, 300);
assert.equal(r.totalPlayers, 5);
// improvement
r = await (await post('/leaderboard/meawdoku/easy/1/score', 'u5', { score: 2500 })).json();
assert.equal(r.isNewBest, true);
assert.equal(r.prevBest, 300);
assert.equal(r.rank, 1);
assert.equal(r.percentile, 100);
assert.equal(r.totalPlayers, 5);

// GET with encoded challengeId equals the three-segment form
const g1 = await (await call('/leaderboard/meawdoku%3Aeasy%3A1', { headers: { authorization: 'Bearer ' + tokens.u4 } })).json();
const g2 = await (await call('/leaderboard/meawdoku/easy/1')).json();
assert.equal(g1.totalPlayers, 5);
assert.equal(g2.totalPlayers, 5);
assert.equal(g1.top.length, 5);
assert.equal(g1.top[0].displayName, 'แนน');
assert.equal(g1.top[1].meta.stars, 2);
assert.equal(g1.me.score, 900);
assert.equal(g2.me, null, 'anonymous GET has no me');
assert.equal(g1.top.filter((e) => e.isMe).length, 1);
assert.ok(!('playerId' in g1.top[0]), 'other players ids are not exposed');
const anonRes = await call('/leaderboard/meawdoku/easy/1');
assert.match(anonRes.headers.get('cache-control'), /max-age=15/);

// Challenge link board is a separate challenge
r = await (await post('/leaderboard/meawdoku%3Achallenge%3Aeasy-1/score', 'u2', { score: 1800 })).json();
assert.equal(r.challengeId, 'meawdoku:challenge:easy-1');
assert.equal(r.totalPlayers, 1, 'challenge leaderboard separate from the normal board');
assert.equal((await (await call('/leaderboard/meawdoku/easy/1')).json()).totalPlayers, 5);

// 6-char room code challenge, case-insensitive
r = await (await post('/leaderboard/k7m9p2/score', 'u3', { score: 700 })).json();
assert.equal(r.challengeId, 'K7M9P2');
assert.equal((await (await call('/leaderboard/K7M9P2')).json()).totalPlayers, 1);

// includeTop=false
r = await (await post('/leaderboard/quiz-dash%3Adeck%3Aabc/score', 'u3', { score: 700, includeTop: false })).json();
assert.equal(r.totalPlayers, 1);
assert.deepEqual(r.top, []);
assert.equal(r.percentile, 100);

// percentile-only GET
assert.deepEqual((await (await call('/leaderboard/meawdoku/easy/1?includeTop=0')).json()).top, []);

// missing DO binding -> 503
const res503 = await worker.fetch(new Request('https://games.itio.space/never/api/leaderboard/meawdoku/easy/1'), { ...env, BOARD_LEADERBOARD: undefined });
assert.equal(res503.status, 503);

console.log('board leaderboard tests ok');
