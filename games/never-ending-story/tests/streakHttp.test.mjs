// Worker streak endpoints against an in-memory D1 fake: POST /players/me/streak/checkin (daily check-in),
// POST /runs, POST /players/me/streak/win, GET /players/me/streak.
// nes-streak-daily-checkin: only the check-in counts a streak day; wins and runs only raise totalWins.
// Run by `npm test`. Uses a test-only key; never a real secret.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { rolldown } from 'rolldown';

async function load(input) {
  const bundle = await rolldown({ input });
  const { output } = await bundle.generate({ format: 'esm' });
  await bundle.close();
  return import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));
}
const { default: worker } = await load('worker/index.ts');
const { packRun } = await load('src/modules/minigame-core/runProto.ts');
const { viewOf, bangkokDay } = await load('src/lib/streak.ts');
const viewOfDay = (rec) => viewOf(rec, bangkokDay(Date.now())).state;

const sha = (s) => createHash('sha256').update(s).digest('hex');
const players = new Map(); // playerId -> {token_hash}
const runs = new Map(); // sessionId -> row
const streaks = new Map(); // playerId -> {record_json, rev}
const writes = [];
function stmt(sql) {
  let args = [];
  const s = sql.replace(/\s+/g, ' ').trim();
  return {
    bind(...a) { args = a; return this; },
    async first() {
      if (s.startsWith('SELECT playerId FROM players WHERE token_hash=?')) {
        for (const [id, p] of players) if (p.token_hash === args[0]) return { playerId: id };
        return null;
      }
      if (s.startsWith('SELECT token_hash FROM players WHERE playerId=?')) return players.get(args[0]) ?? null;
      if (s.startsWith('SELECT verified FROM runs WHERE sessionId=?')) return runs.get(args[0]) ?? null;
      if (s.startsWith('SELECT record_json, rev FROM player_streak')) return streaks.get(args[0]) ?? null;
      throw new Error('unexpected first: ' + JSON.stringify(s));
    },
    async run() {
      if (s.startsWith('CREATE TABLE IF NOT EXISTS player_streak')) return { meta: { changes: 0 } };
      if (s.startsWith('INSERT INTO players')) {
        if (!players.has(args[0])) players.set(args[0], { token_hash: null });
        return { meta: { changes: 1 } };
      }
      if (s.startsWith('INSERT INTO runs')) {
        const [sessionId, playerId] = args;
        const verified = args[13];
        const cur = runs.get(sessionId);
        if (!cur) { runs.set(sessionId, { playerId, verified }); return { meta: { changes: 1 } }; }
        if (verified === 1 && cur.playerId === playerId) { cur.verified = 1; return { meta: { changes: 1 } }; }
        return { meta: { changes: 0 } };
      }
      if (s.startsWith('INSERT INTO player_streak')) {
        const [pid, json, , , , , rev] = args;
        const cur = streaks.get(pid);
        if (!cur) { streaks.set(pid, { record_json: json, rev: 1 }); writes.push(pid); return { meta: { changes: 1 } }; }
        if (cur.rev !== rev) return { meta: { changes: 0 } };
        streaks.set(pid, { record_json: json, rev: cur.rev + 1 });
        writes.push(pid);
        return { meta: { changes: 1 } };
      }
      throw new Error('unexpected run: ' + s);
    },
  };
}
const KEY = 'test-only-streak-key';
const env = { APP_BASE: '/never', ASSETS_KV: {}, DB: { prepare: stmt }, STREAK_TOKEN_KEY: KEY };
const req = (path, init = {}) => new Request('https://games.itio.space/never/api' + path, init);
const PID = 'streak-test-player-01';
const TOKEN = 'test-bearer-not-real';
players.set(PID, { token_hash: sha(TOKEN) });
const auth = { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' };

const realNow = Date.now;
const at = (iso) => { Date.now = () => Date.parse(iso); };

async function checkin(streakToken) {
  const res = await worker.fetch(req('/players/me/streak/checkin', { method: 'POST', headers: auth, body: JSON.stringify({ streakToken }) }), env);
  assert.equal(res.status, 200, await res.clone().text());
  return (await res.json()).streak;
}
async function win(streakToken) {
  const res = await worker.fetch(req('/players/me/streak/win', { method: 'POST', headers: auth, body: JSON.stringify({ game: 'jig', streakToken }) }), env);
  assert.equal(res.status, 200, await res.clone().text());
  return (await res.json()).streak;
}
let n = 0;
async function rankedRun(streakToken, score = 1000) {
  n += 1;
  const sessionId = `streak-session-${String(n).padStart(4, '0')}`;
  const token = await packRun({
    sessionId, playerId: PID, nickname: 'T', game: 'cross', difficulty: 'easy', seed: 1234, score, timeMs: 30_000, version: 't',
    timestampMs: Date.now(), challengerSessionId: '', challengerNickname: '', challengerScore: 0, challengerTimeMs: 0, ruleset: '',
  });
  const res = await worker.fetch(req('/runs', { method: 'POST', headers: auth, body: JSON.stringify({ token, streakToken }) }), env);
  assert.equal(res.status, 200, await res.clone().text());
  return { body: await res.json(), token };
}
const streakWrites = () => writes.filter((p) => p === PID).length;

try {
  // Before any check-in, a win does not start a streak.
  at('2026-11-23T10:00:00Z');
  let s = await win(null);
  assert.equal(s.view.count, 0, 'a win no longer counts a streak day');
  assert.equal(s.counted, false);
  assert.equal(s.view.totalWins, 1, 'a win still raises total wins');

  // Day 1, 23:59 Bangkok: first check-in counts the day.
  at('2026-11-23T16:59:00Z');
  s = await checkin(null);
  assert.equal(s.view.count, 1);
  assert.equal(s.view.today, '2026-11-23');
  assert.equal(s.check, 'missing');
  assert.equal(s.counted, true);
  assert.equal(s.batteryGranted, false, 'new streak starts full, no grant');
  assert.equal(s.view.totalWins, 1, 'a check-in does not raise total wins');
  assert.match(s.token, /^st1./);
  assert.ok(!s.token.includes('2026'), 'token is not plain text');

  // Same Bangkok day again: not counted twice, and no D1 write.
  let w = streakWrites();
  s = await checkin(s.token);
  assert.equal(s.check, 'ok');
  assert.equal(s.counted, false);
  assert.equal(s.batteryGranted, false);
  assert.equal(s.view.count, 1);
  assert.equal(streakWrites(), w, 'repeat check-in on a counted day writes nothing');

  // A win the same day: total wins move, the streak does not, counted stays false.
  s = await win(s.token);
  assert.equal(s.counted, false);
  assert.equal(s.view.count, 1);
  assert.equal(s.view.totalWins, 2);

  // 00:01 Bangkok next day (still 23 Nov UTC): a ranked run does not count; the check-in does.
  at('2026-11-23T17:01:00Z');
  let r = await rankedRun(s.token);
  assert.equal(r.body.verified, true);
  assert.equal(r.body.streak.counted, false);
  assert.equal(r.body.streak.view.count, 1, 'a ranked run no longer counts a streak day');
  assert.equal(r.body.streak.view.totalWins, 3);
  s = r.body.streak;

  // Resubmitting the same ranked run does not raise total wins again.
  const again = await worker.fetch(req('/runs', { method: 'POST', headers: auth, body: JSON.stringify({ token: r.token, streakToken: s.token }) }), env);
  assert.equal((await again.json()).streak, undefined);

  s = await checkin(s.token);
  assert.equal(s.view.count, 2);
  assert.equal(s.view.today, '2026-11-24');
  assert.equal(s.check, 'ok');
  assert.equal(s.counted, true);

  // A tampered token is reported, the server record still counts. Skip one day: one battery used.
  at('2026-11-26T03:00:00Z');
  const [v, iv, ct] = s.token.split('.');
  const forged = `${v}.${iv}.${(ct[0] === 'A' ? 'B' : 'A') + ct.slice(1)}`;
  s = await checkin(forged);
  assert.equal(s.check, 'invalid');
  assert.equal(s.view.count, 3);
  assert.equal(s.counted, true);
  assert.equal(s.batteryGranted, true, 'missed one day then grant +1 back to full');
  assert.equal(s.view.batteries, 2);
  assert.deepEqual(s.view.days.map((d) => d.kind), ['win', 'win', 'saved', 'win']);
  w = streakWrites();
  const replay = await checkin(s.token);
  assert.equal(replay.counted, false);
  assert.equal(replay.batteryGranted, false, 'same-day replay does not grant again');
  assert.equal(replay.view.batteries, 2);
  assert.equal(streakWrites(), w, 'replay writes nothing');
  s = replay;

  // An old (stale) token is reported as stale.
  at('2026-11-27T03:00:00Z');
  const stale = s.token;
  s = await checkin(stale);
  assert.equal(s.view.count, 4);
  const s2 = await worker.fetch(req('/players/me/streak', { headers: { ...auth, 'x-streak-token': stale } }), env);
  const read = (await s2.json()).streak;
  assert.equal(read.check, 'stale');
  assert.equal(read.view.count, 4);
  assert.equal(read.view.state, 'done');

  // Read-only GET three days later projects a reset without writing.
  at('2026-12-01T03:00:00Z');
  const before = streaks.get(PID).rev;
  const g = await (await worker.fetch(req('/players/me/streak', { headers: auth }), env)).json();
  assert.equal(g.streak.view.state, 'reset');
  assert.equal(g.streak.view.count, 0);
  assert.equal(g.streak.view.best, 4);
  assert.equal(streaks.get(PID).rev, before, 'GET writes nothing');

  // A win after missed days does not settle or restart the streak record.
  const totalBefore = g.streak.view.totalWins;
  s = await win(null);
  assert.equal(s.view.totalWins, totalBefore + 1);
  const afterWin = JSON.parse(streaks.get(PID).record_json);
  assert.equal(afterWin.count, 4, 'a win does not settle or restart the stored streak');
  assert.equal(viewOfDay(afterWin), 'reset');

  // A zero-score run is not a win.
  r = await rankedRun(s.token, 0);
  assert.equal(r.body.streak, undefined);

  // Check-in after the break starts a new streak at 1.
  s = await checkin(null);
  assert.equal(s.view.count, 1);
  assert.equal(s.counted, true);

  // No bearer: 401 (a visitor without a player token cannot check in). Bad game id: 400. GET on checkin path: not handled as check-in.
  assert.equal((await worker.fetch(req('/players/me/streak'), env)).status, 401);
  assert.equal((await worker.fetch(req('/players/me/streak/checkin', { method: 'POST', body: '{}' }), env)).status, 401);
  assert.equal((await worker.fetch(req('/players/me/streak/win', { method: 'POST', headers: auth, body: JSON.stringify({ game: '../x' }) }), env)).status, 400);

  // Without the secret the streak still counts and no token is issued.
  streaks.delete(PID);
  const noKey = await (await worker.fetch(req('/players/me/streak/checkin', { method: 'POST', headers: auth, body: '{}' }), { ...env, STREAK_TOKEN_KEY: undefined })).json();
  assert.equal(noKey.streak.token, null);
  assert.equal(noKey.streak.check, 'nokey');
  assert.equal(noKey.streak.view.count, 1);
  assert.equal(noKey.streak.view.batteries, 2);
} finally {
  Date.now = realNow;
}
console.log('streak endpoints: check-in once per day, wins and runs do not count, Bangkok midnight, battery, tamper and stale checks passed');
