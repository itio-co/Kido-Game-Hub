// GET /api/leaderboard: per-ruleset boards stay the default; ruleset=all combines
// best verified scores across stored rulesets; optional me when a Bearer is present.
// Stored ruleset and version columns are never deleted. Run by `npm test`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { rolldown } from 'rolldown';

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

const schema = readFileSync('worker/schema.sql', 'utf8');
const sqlite = new DatabaseSync(':memory:');
sqlite.exec(schema);
const env = { APP_BASE: '/never', ASSETS_KV: { async getWithMetadata() { return { value: null, metadata: null }; }, async get() { return null; } }, DB: d1(sqlite) };
const call = (path, init = {}) => worker.fetch(new Request('https://games.itio.space/never/api' + path, init), env);
const JSON_H = { 'content-type': 'application/json' };

function putPlayer(id, nick) {
  const token = randomBytes(32).toString('base64url');
  const hash = createHash('sha256').update(token).digest('hex');
  const now = Date.now();
  sqlite.prepare('INSERT INTO players (playerId,nickname,token_hash,created_at,last_seen) VALUES (?,?,?,?,?)').run(id, nick, hash, now, now);
  return token;
}

const CURRENT = 'challenge@1.3.7+crossword@1.1.2';
const LEGACY = 'challenge@1.1.0+crossword@1.0.0';

const me = 'lb-player-me';
const ace = 'lb-player-ace';
const mid = 'lb-player-mid';
const token = putPlayer(me, 'นฤมลพรรณวรัญญาแสงทอง');
putPlayer(ace, 'สมชาย');
putPlayer(mid, 'วิชชุดา');

const insert = sqlite.prepare(`INSERT INTO runs (sessionId,playerId,nickname,game,difficulty,seed,score,timeMs,version,ruleset,ts,integrity_ok,verified,created_at)
  VALUES (?,?,?,?,?,?,?,?,?,?,?,?,1,?)`);
const now = Date.now();
// Ace leads on the current ruleset; I have a weak current score and a much better legacy score.
insert.run('run-ace-cur', ace, 'สมชาย', 'cross', 'easy', 1, 9000, 40_000, '0.10.1', CURRENT, now, 1, now);
insert.run('run-ace-old', ace, 'สมชาย', 'cross', 'easy', 2, 1000, 50_000, '0.6.10', LEGACY, now, 1, now);
insert.run('run-me-cur', me, 'นฤมล', 'cross', 'easy', 3, 1200, 58_000, '0.10.1', CURRENT, now, 1, now);
insert.run('run-me-old', me, 'นฤมล', 'cross', 'easy', 4, 8800, 41_000, '0.6.10', LEGACY, now, 1, now);
insert.run('run-mid-cur', mid, 'วิชชุดา', 'cross', 'easy', 5, 5000, 45_000, '0.10.1', CURRENT, now, 1, now);
// Unverified run must not rank.
insert.run('run-ghost', 'lb-ghost', 'ghost', 'cross', 'easy', 6, 99_000, 10_000, '0.10.1', CURRENT, now, 1, now);
sqlite.prepare('UPDATE runs SET verified=0 WHERE sessionId=?').run('run-ghost');

// Default / omitted ruleset is still the legacy v0.6.10 board (unchanged).
const legacyBoard = await (await call(`/leaderboard?game=cross&difficulty=easy`)).json();
assert.equal(legacyBoard.ok, true);
assert.equal(legacyBoard.ruleset, LEGACY);
assert.equal(legacyBoard.rows.length, 2, 'legacy board has me + ace (mid has no legacy run)');
assert.equal(legacyBoard.rows[0].playerId, me, 'my legacy 8800 leads the legacy board');
assert.equal(legacyBoard.rows[0].score, 8800);
assert.equal(legacyBoard.me, undefined, 'no me field without a Bearer');

// Explicit current ruleset still splits.
const currentBoard = await (await call(`/leaderboard?game=cross&difficulty=easy&ruleset=${encodeURIComponent(CURRENT)}`)).json();
assert.equal(currentBoard.ruleset, CURRENT);
assert.deepEqual(currentBoard.rows.map((r) => r.playerId), [ace, mid, me]);
assert.equal(currentBoard.rows.find((r) => r.playerId === me).score, 1200, 'current board keeps the weak current score');

// ruleset=all combines best-per-player (me 8800, ace 9000, mid 5000).
const allRes = await call('/leaderboard?game=cross&difficulty=easy&ruleset=all&limit=20', { headers: { authorization: `Bearer ${token}` } });
assert.equal(allRes.status, 200, await allRes.clone().text());
const all = await allRes.json();
assert.equal(all.ruleset, 'all');
assert.deepEqual(all.rows.map((r) => [r.playerId, r.score]), [[ace, 9000], [me, 8800], [mid, 5000]]);
assert.ok(!all.rows.some((r) => r.playerId === 'lb-ghost'), 'unverified runs are excluded');
assert.ok(all.me);
assert.equal(all.me.playerId, me);
assert.equal(all.me.score, 8800);
assert.equal(all.me.rank, 2);
assert.equal(all.rows[0].rank, undefined, 'list rows keep the old shape (no rank field)');

// Outside the top-N: me is omitted from rows but present in me with a global rank.
const top1 = await (await call('/leaderboard?game=cross&difficulty=easy&ruleset=all&limit=1', { headers: { authorization: `Bearer ${token}` } })).json();
assert.equal(top1.rows.length, 1);
assert.equal(top1.rows[0].playerId, ace);
assert.equal(top1.me.playerId, me);
assert.equal(top1.me.rank, 2);
assert.equal(top1.me.score, 8800);

// Unknown ruleset is still 400; 'all' is not unknown.
assert.equal((await call('/leaderboard?game=cross&difficulty=easy&ruleset=not-a-ruleset')).status, 400);

// Stored columns remain on every row.
const stored = sqlite.prepare('SELECT sessionId, version, ruleset FROM runs WHERE sessionId IN (?,?,?) ORDER BY sessionId').all('run-ace-cur', 'run-me-cur', 'run-me-old');
assert.equal(stored.length, 3);
assert.equal(stored[0].sessionId, 'run-ace-cur');
assert.equal(stored[0].version, '0.10.1');
assert.equal(stored[0].ruleset, CURRENT);
assert.equal(stored[1].sessionId, 'run-me-cur');
assert.equal(stored[1].version, '0.10.1');
assert.equal(stored[2].sessionId, 'run-me-old');
assert.equal(stored[2].version, '0.6.10');
assert.equal(stored[2].ruleset, LEGACY);

// all-mode exposes the representative run's detail fields (best score, then fastest time).
assert.equal(all.me.timeMs, 41_000);
assert.equal(all.me.ruleset, LEGACY);
assert.equal(all.me.version, '0.6.10');
assert.equal(all.me.seed, 4);
assert.equal(all.rows.find((r) => r.playerId === me).ruleset, LEGACY);

// ruleset=all: same score, different times share a competition rank.
const fastTok = putPlayer('lb-player-fast', 'เร็ว');
const slowTok = putPlayer('lb-player-slow', 'ช้า');
insert.run('run-fast-all', 'lb-player-fast', 'เร็ว', 'cross', 'easy', 7, 6000, 20_000, '0.10.1', CURRENT, now, 1, now);
insert.run('run-slow-all', 'lb-player-slow', 'ช้า', 'cross', 'easy', 8, 6000, 90_000, '0.10.1', CURRENT, now, 1, now);
const tied = await (await call('/leaderboard?game=cross&difficulty=easy&ruleset=all&limit=20', { headers: { authorization: `Bearer ${token}` } })).json();
const fastMe = await (await call('/leaderboard?game=cross&difficulty=easy&ruleset=all&limit=1', { headers: { authorization: `Bearer ${fastTok}` } })).json();
const slowMe = await (await call('/leaderboard?game=cross&difficulty=easy&ruleset=all&limit=1', { headers: { authorization: `Bearer ${slowTok}` } })).json();
assert.equal(fastMe.me.score, 6000);
assert.equal(slowMe.me.score, 6000);
assert.equal(fastMe.me.rank, slowMe.me.rank, 'all-mode: same score shares a rank even if times differ');
assert.equal(fastMe.me.rank, 3, 'ace 9000, me 8800, then the two 6000s at 3, mid at 5');
assert.equal(tied.me.rank, 2);
assert.ok(tied.rows.findIndex((r) => r.playerId === 'lb-player-fast') < tied.rows.findIndex((r) => r.playerId === mid));
assert.ok(tied.rows.findIndex((r) => r.playerId === 'lb-player-slow') < tied.rows.findIndex((r) => r.playerId === mid));

// Per-ruleset / omitted-ruleset boards still break ties by faster time (legacy unchanged).
const legFast = putPlayer('lb-leg-fast', 'เร็วเก่า');
const legSlow = putPlayer('lb-leg-slow', 'ช้าเก่า');
insert.run('run-leg-fast', 'lb-leg-fast', 'เร็วเก่า', 'cross', 'easy', 9, 2000, 15_000, '0.6.10', LEGACY, now, 1, now);
insert.run('run-leg-slow', 'lb-leg-slow', 'ช้าเก่า', 'cross', 'easy', 10, 2000, 80_000, '0.6.10', LEGACY, now, 1, now);
const legacyTied = await (await call('/leaderboard?game=cross&difficulty=easy')).json();
const ids = legacyTied.rows.map((r) => r.playerId);
assert.ok(ids.indexOf('lb-leg-fast') < ids.indexOf('lb-leg-slow'), 'legacy board still lists the faster 2000 ahead of the slower 2000');
const legFastMe = await (await call('/leaderboard?game=cross&difficulty=easy&limit=1', { headers: { authorization: `Bearer ${legFast}` } })).json();
const legSlowMe = await (await call('/leaderboard?game=cross&difficulty=easy&limit=1', { headers: { authorization: `Bearer ${legSlow}` } })).json();
assert.ok(legFastMe.me.rank < legSlowMe.me.rank, 'legacy rank still uses time as a tiebreak');

// LINE avatarUrl: only https LINE CDN URLs, and only for linked players.
const PIC = 'https://profile.line-scdn.net/0hace.png';
sqlite.prepare('INSERT INTO player_line_links (line_subject, playerId, kido_sub, bound_at, last_login_at, picture_url) VALUES (?,?,?,?,?,?)')
  .run('U-ace', ace, 'kido-ace', now, now, PIC);
sqlite.prepare('INSERT INTO player_line_links (line_subject, playerId, kido_sub, bound_at, last_login_at, picture_url) VALUES (?,?,?,?,?,?)')
  .run('U-mid', mid, 'kido-mid', now, now, 'https://evil.example/mid.png');
const withAv = await (await call('/leaderboard?game=cross&difficulty=easy&ruleset=all&limit=20', { headers: { authorization: `Bearer ${token}` } })).json();
assert.equal(withAv.rows.find((r) => r.playerId === ace).avatarUrl, PIC);
assert.equal(withAv.rows.find((r) => r.playerId === mid).avatarUrl, undefined, 'non-LINE URL is stripped');
assert.equal(withAv.rows.find((r) => r.playerId === me).avatarUrl, undefined, 'unlinked player has no avatarUrl');
assert.equal(withAv.me.avatarUrl, undefined);

console.log('leaderboardHttp ok');
