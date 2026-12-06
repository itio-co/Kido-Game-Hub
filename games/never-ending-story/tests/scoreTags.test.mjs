// 0.7.0 score tags: client detection, Worker clamping, migration 007 on the pre-0.7.0 schema, and the submit
// paths (POST /runs, POST /players/me/streak/win) storing tags with the User-Agent from the request header.
// Also god admin reading them, and a database without migration 007 still accepting scores.
// Run by `npm test`. Test-only password and tokens; never real secrets.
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
const tags = await load('src/lib/scoreTags.ts');
const { default: worker } = await load('worker/index.ts');
const { packRun } = await load('src/modules/minigame-core/runProto.ts');

// ---------- detectTags ----------
const UA = {
  androidPhone: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36',
  androidTab: 'Mozilla/5.0 (Linux; Android 13; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  ipadOld: 'Mozilla/5.0 (iPad; CPU OS 12_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/12.1 Mobile/15E148 Safari/604.1',
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  win: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
  linux: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
  cros: 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
};
const d = (userAgent, maxTouchPoints = 0, standalone = false, uaData = null) => tags.detectTags({ userAgent, maxTouchPoints, standalone, uaData });
assert.deepEqual(d(UA.androidPhone, 5), { device_type: 'mobile', platform: 'android', display_mode: 'browser' });
assert.deepEqual(d(UA.androidTab, 5), { device_type: 'tablet', platform: 'android', display_mode: 'browser' });
assert.deepEqual(d(UA.iphone, 5, true), { device_type: 'mobile', platform: 'ios', display_mode: 'standalone' });
assert.deepEqual(d(UA.ipadOld, 5), { device_type: 'tablet', platform: 'ipados', display_mode: 'browser' });
assert.deepEqual(d(UA.mac, 5), { device_type: 'tablet', platform: 'ipados', display_mode: 'browser' }, 'iPadOS 13+ reports a Mac with touch');
assert.deepEqual(d(UA.mac, 0), { device_type: 'web', platform: 'macos', display_mode: 'browser' }, 'a real Mac');
assert.deepEqual(d(UA.win), { device_type: 'web', platform: 'windows', display_mode: 'browser' });
assert.deepEqual(d(UA.linux), { device_type: 'web', platform: 'linux', display_mode: 'browser' });
assert.equal(d(UA.cros).platform, 'chromeos');
assert.deepEqual(d('', 0, false, { mobile: true, platform: 'Android' }), { device_type: 'mobile', platform: 'android', display_mode: 'browser' }, 'userAgentData hints win over a reduced UA');
assert.equal(d('curl/8').platform, 'other');

// ---------- clampTags / isAssistedInput ----------
assert.deepEqual(tags.clampTags({ device_type: 'phone', platform: 'ios', display_mode: 'kiosk', autocomplete_used: 'yes', assisted_inputs: -4 }, 'X'.repeat(900)), {
  device_type: null, platform: 'ios', display_mode: null, user_agent: 'X'.repeat(512), autocomplete_used: null, assisted_inputs: 0,
});
assert.deepEqual(tags.clampTags(null, null), { device_type: null, platform: null, display_mode: null, user_agent: null, autocomplete_used: null, assisted_inputs: null });
assert.equal(tags.clampTags({ autocomplete_used: true, assisted_inputs: 1e9 }, 'ua').assisted_inputs, 100000);
assert.equal(tags.clampTags({ autocomplete_used: false }, 'ua').autocomplete_used, 0);
assert.equal(tags.isAssistedInput('insertText', 1), false, 'one key press');
assert.equal(tags.isAssistedInput('insertCompositionText', 1), false, 'IME/Thai composition, one character');
assert.equal(tags.isAssistedInput('deleteContentBackward', -1), false);
assert.equal(tags.isAssistedInput('insertText', 2), false, 'two characters (e.g. a Thai vowel pair) is not a burst');
assert.equal(tags.isAssistedInput('insertReplacementText', 0), true, 'keyboard suggestion or autocorrect');
assert.equal(tags.isAssistedInput('insertFromPaste', 1), true);
assert.equal(tags.isAssistedInput('insertFromDrop', 1), true);
assert.equal(tags.isAssistedInput(undefined, 5), true, 'a burst of characters in one event');

// ---------- D1 over node:sqlite ----------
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
// The schema before 0.7.0: the parent of the commit that added 007, or HEAD while 007 is not committed yet.
function preTagsSchema() {
  try {
    const added = execFileSync('git', ['log', '--diff-filter=A', '--format=%H', '-1', '--', 'worker/migrations/007_score_tags.sql'], { encoding: 'utf8' }).trim();
    const rev = added ? `${added}^` : 'HEAD';
    const sql = execFileSync('git', ['show', `${rev}:games/never-ending-story/worker/schema.sql`], { encoding: 'utf8' });
    return sql.includes('win_reports') ? null : sql;
  } catch {
    return null;
  }
}
const pre = preTagsSchema();
const MIG = readFileSync('worker/migrations/007_score_tags.sql', 'utf8');
const MIG14 = readFileSync('worker/migrations/014_win_client_id.sql', 'utf8');
// 0.8.7: later migrations that touch runs (gamification void columns) so the migrated chain matches schema.sql.
const MIG15 = ['015a_gam_evidence.sql', '015b_gam_runs_void.sql'].map((f) => readFileSync(`worker/migrations/${f}`, 'utf8'));
const cols = (db, t) => db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name);
const TAG_COLS = ['device_type', 'platform', 'display_mode', 'user_agent', 'autocomplete_used', 'assisted_inputs'];

const KV = { async getWithMetadata() { return { value: null, metadata: null }; }, async get() { return null; }, async put() {}, async delete() {} };
const PASSWORD = 'test-only-god-password';
const call = (env, path, init = {}) => worker.fetch(new Request('https://games.itio.space/never/api' + path, init), env);
const JSON_H = { 'content-type': 'application/json' };
async function register(env, id) {
  const res = await call(env, '/players/register', { method: 'POST', headers: JSON_H, body: JSON.stringify({ playerId: id, nickname: id.slice(0, 6) }) });
  assert.equal(res.status, 200, await res.clone().text());
  return (await res.json()).token;
}
let n = 0;
async function run(env, pid, token, body, ua) {
  n += 1;
  const sessionId = `tags-session-${String(n).padStart(4, '0')}`;
  const runToken = await packRun({
    sessionId, playerId: pid, nickname: 'T', game: 'cross', difficulty: 'easy', seed: 1234, score: 900 + n, timeMs: 30_000, version: 't',
    timestampMs: Date.now(), challengerSessionId: '', challengerNickname: '', challengerScore: 0, challengerTimeMs: 0, ruleset: '',
  });
  const res = await call(env, '/runs', { method: 'POST', headers: { ...JSON_H, authorization: `Bearer ${token}`, 'user-agent': ua }, body: JSON.stringify({ token: runToken, ...body }) });
  assert.equal(res.status, 200, await res.clone().text());
  return sessionId;
}
async function win(env, token, body, ua) {
  const res = await call(env, '/players/me/streak/win', { method: 'POST', headers: { ...JSON_H, authorization: `Bearer ${token}`, 'user-agent': ua }, body: JSON.stringify(body) });
  assert.equal(res.status, 200, await res.clone().text());
}

// --- Migration 007 on the pre-0.7.0 schema, then the submit paths.
{
  const sqlite = new DatabaseSync(':memory:');
  if (pre) {
    sqlite.exec(pre);
    assert.ok(!cols(sqlite, 'runs').includes('device_type'), 'pre-0.7.0 schema has no tags');
    sqlite.exec(`INSERT INTO players (playerId, nickname, created_at, last_seen) VALUES ('old-player-1','old',1,1)`);
    sqlite.exec(MIG);
    assert.throws(() => sqlite.exec(MIG), /duplicate column/, 'a second run changes nothing');
    sqlite.exec(MIG14);
    for (const m of MIG15) sqlite.exec(m);
  } else {
    sqlite.exec(readFileSync('worker/schema.sql', 'utf8'));
  }
  for (const c of TAG_COLS) assert.ok(cols(sqlite, 'runs').includes(c), `runs.${c}`);
  for (const c of ['playerId', 'game', 'difficulty', 'score', ...TAG_COLS, 'created_at', 'client_id']) assert.ok(cols(sqlite, 'win_reports').includes(c), `win_reports.${c}`);
  // schema.sql (fresh databases) matches the migrated one.
  const fresh = new DatabaseSync(':memory:');
  fresh.exec(readFileSync('worker/schema.sql', 'utf8'));
  assert.deepEqual(cols(fresh, 'runs').sort(), cols(sqlite, 'runs').sort());
  assert.deepEqual(cols(fresh, 'win_reports'), cols(sqlite, 'win_reports'));

  const env = { APP_BASE: '/never', INVITE_MODE: 'public', ASSETS_KV: KV, DB: d1(sqlite), GOD_ADMIN_PASSWORD: PASSWORD };
  const PID = 'tags-test-player-01';
  const tok = await register(env, PID);

  // Ranked run: tags clamped, the UA from the header (the client copy is ignored).
  const s1 = await run(env, PID, tok, { tags: { device_type: 'mobile', platform: 'ios', display_mode: 'standalone', user_agent: 'spoofed' } }, UA.iphone);
  let row = sqlite.prepare('SELECT * FROM runs WHERE sessionId=?').get(s1);
  assert.deepEqual(TAG_COLS.map((c) => row[c]), ['mobile', 'ios', 'standalone', UA.iphone, null, null]);
  // Unknown values are dropped, not stored.
  const s2 = await run(env, PID, tok, { tags: { device_type: 'toaster', platform: 'symbian<script>', display_mode: 'browser' } }, UA.win);
  row = sqlite.prepare('SELECT * FROM runs WHERE sessionId=?').get(s2);
  assert.deepEqual(TAG_COLS.map((c) => row[c]), [null, null, 'browser', UA.win, null, null]);
  // An old client without tags: the run is stored, only the header UA.
  const s3 = await run(env, PID, tok, {}, UA.linux);
  row = sqlite.prepare('SELECT * FROM runs WHERE sessionId=?').get(s3);
  assert.equal(row.device_type, null);
  assert.equal(row.user_agent, UA.linux);

  // Typing win with the autocomplete tag.
  await win(env, tok, { game: 'typist', difficulty: 'normal', score: 1234, tags: { device_type: 'mobile', platform: 'android', display_mode: 'browser', autocomplete_used: true, assisted_inputs: 3 } }, UA.androidPhone);
  await win(env, tok, { game: 'typing', difficulty: 'easy', score: 400, tags: { device_type: 'web', platform: 'windows', display_mode: 'browser', autocomplete_used: false, assisted_inputs: 0 } }, UA.win);
  // Old client: just the game.
  await win(env, tok, { game: 'piano' }, UA.mac);
  const wins = sqlite.prepare('SELECT * FROM win_reports WHERE playerId=? ORDER BY id').all(PID);
  assert.equal(wins.length, 3);
  assert.deepEqual([wins[0].game, wins[0].difficulty, wins[0].score, ...TAG_COLS.map((c) => wins[0][c])], ['typist', 'normal', 1234, 'mobile', 'android', 'browser', UA.androidPhone, 1, 3]);
  assert.deepEqual([wins[1].autocomplete_used, wins[1].assisted_inputs], [0, 0]);
  assert.deepEqual([wins[2].game, wins[2].difficulty, wins[2].score, wins[2].device_type, wins[2].user_agent], ['piano', null, null, null, UA.mac]);
  for (const w of wins) for (const v of Object.values(w)) assert.ok(!String(v).includes(tok), 'no token stored');

  // god admin shows them.
  const login = await call(env, '/god/login', { method: 'POST', headers: JSON_H, body: JSON.stringify({ password: PASSWORD }) });
  assert.equal(login.status, 200);
  const admin = { cookie: login.headers.get('set-cookie').split(';')[0] };
  // 0.8.2 nav badge: unread Wish count.
  sqlite.exec(`INSERT INTO god_wishes (id, created_at, created_iso, day_bkk, text, read_at) VALUES
    ('w-unread-1', 1, 'x', 'x', 'a', NULL), ('w-unread-2', 2, 'x', 'x', 'b', NULL), ('w-read-1', 3, 'x', 'x', 'c', 5)`);
  const ov = await (await call(env, '/god/dashboard', { headers: admin })).json();
  assert.equal(ov.unreadWishes, 2, 'dashboard counts unread wishes');
  assert.equal(ov.recentWins[0].game, 'piano');
  assert.equal(ov.recentRuns.find((r) => r.sessionId === s1).platform, 'ios');
  const det = await (await call(env, `/god/players/${PID}`, { headers: admin })).json();
  assert.equal(det.runs.find((r) => r.sessionId === s1).user_agent, UA.iphone);
  assert.equal(det.wins.find((w) => w.game === 'typist').assisted_inputs, 3);
  assert.ok(!JSON.stringify(det).includes(tok), 'god detail has no token');
}

// --- A database without migration 007 still takes scores (tags are skipped) and god admin still opens.
if (pre) {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(pre);
  const env = { APP_BASE: '/never', INVITE_MODE: 'public', ASSETS_KV: KV, DB: d1(sqlite), GOD_ADMIN_PASSWORD: PASSWORD };
  const PID = 'tags-test-player-02';
  const tok = await register(env, PID);
  const s = await run(env, PID, tok, { tags: { device_type: 'mobile', platform: 'ios', display_mode: 'browser' } }, UA.iphone);
  assert.ok(sqlite.prepare('SELECT 1 FROM runs WHERE sessionId=?').get(s), 'run stored without tag columns');
  await win(env, tok, { game: 'typist', score: 5, tags: { autocomplete_used: true, assisted_inputs: 1 } }, UA.iphone);
  const login = await call(env, '/god/login', { method: 'POST', headers: JSON_H, body: JSON.stringify({ password: PASSWORD }) });
  const admin = { cookie: login.headers.get('set-cookie').split(';')[0] };
  const ovRes = await call(env, '/god/dashboard', { headers: admin });
  assert.equal(ovRes.status, 200);
  const ov = await ovRes.json();
  assert.equal(ov.unreadWishes, 0, 'older schema: no unread wishes');
  assert.deepEqual(ov.recentWins, []);
  assert.equal(ov.recentRuns[0].sessionId, s);
  const det = await (await call(env, `/god/players/${PID}`, { headers: admin })).json();
  assert.equal(det.runs.length, 1);
  assert.deepEqual(det.wins, []);
}
console.log('scoreTags tests passed');
