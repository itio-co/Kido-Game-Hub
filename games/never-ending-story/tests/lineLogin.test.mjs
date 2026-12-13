// NEG-40 LINE login: kido JWT verification (local ES256 key, mocked JWKS) and the merge rules against a real
// SQLite database behind a D1-shaped adapter. Run by `npm test`. Test-only keys and passwords; never real secrets.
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
const kido = await load('worker/kidoAuth.ts');
const merge = await load('src/lib/lineMerge.ts');
const { default: worker } = await load('worker/index.ts');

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
  return {
    prepare,
    async batch(list) {
      db.exec('BEGIN');
      try { const out = []; for (const s of list) out.push(await s.run()); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
  };
}
// Production-like database: the schema before NEG-40, then migration 006.
const sqlite = new DatabaseSync(':memory:');
// The pre-NEG-40 schema is read from the parent of the commit that added migration 006; without git history, use schema.sql as is.
let preLine = null;
try {
  const added = execFileSync('git', ['log', '--diff-filter=A', '--format=%H', '-1', '--', 'worker/migrations/006_line_login.sql'], { encoding: 'utf8' }).trim();
  if (added) preLine = execFileSync('git', ['show', `${added}^:games/never-ending-story/worker/schema.sql`], { encoding: 'utf8' });
} catch { preLine = null; }
if (preLine) {
  sqlite.exec(preLine);
  sqlite.exec(readFileSync('worker/migrations/006_line_login.sql', 'utf8'));
  for (const f of [
    '007_score_tags.sql', '008_share.sql', '009_room_code.sql', '010_wish_status.sql', '011_role_audit.sql',
    '012_books.sql', '013_policies.sql', '014_win_client_id.sql', '015a_gam_evidence.sql', '015b_gam_runs_void.sql',
    '016_wish_images.sql', '017_gdp.sql', '018_service_rbac.sql', '019_gdp_type.sql', '020_achievements.sql',
    '021_achievement_admin.sql', '022_beta_invite.sql', '023_player_merge_admin.sql', '024_pbac.sql',
    '025_beta_player.sql', '026_line_signup_pending.sql', '027_line_picture.sql',
  ]) sqlite.exec(readFileSync('worker/migrations/' + f, 'utf8'));
} else {
  sqlite.exec(readFileSync('worker/schema.sql', 'utf8'));
}
const DB = d1(sqlite);

// ---------- local ES256 key + mocked kido-auth ----------
const B64 = (buf) => Buffer.from(buf).toString('base64url');
async function keyPair(kid) {
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', kp.publicKey);
  return { kid, privateKey: kp.privateKey, jwk: { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y, kid, use: 'sig', alg: 'ES256' } };
}
const K1 = await keyPair('k1');
const K2 = await keyPair('k2'); // not published until rotation
const OTHER = await keyPair('k1'); // same kid, wrong key
const cfg = kido.authConfig({});
const nowSec = () => Math.floor(Date.now() / 1000);
async function jwt(claims, key = K1, header = {}) {
  const h = B64(JSON.stringify({ alg: 'ES256', typ: 'JWT', kid: key.kid, ...header }));
  const p = B64(JSON.stringify({ iss: cfg.issuer, aud: 'nes', exp: nowSec() + 600, iat: nowSec(), ...claims }));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key.privateKey, new TextEncoder().encode(`${h}.${p}`));
  return `${h}.${p}.${B64(sig)}`;
}

let published = [K1.jwk];
const calls = [];
/** code -> {sub (kido), line (LINE subject)} for the mocked POST /auth/line. */
const codes = new Map();
const accessToLine = new Map();
globalThis.fetch = async (input, init = {}) => {
  const url = String(input);
  const headers = new Headers(init.headers);
  calls.push({ url, ua: headers.get('user-agent') });
  const reply = (status, data) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
  if (url === `${cfg.publicUrl}/.well-known/jwks.json`) return reply(200, { keys: published });
  if (url === `${cfg.publicUrl}/clients/nes/line-channel`) return reply(200, { client_id: 'nes', channel_id: '2012855099' });
  if (url === `${cfg.publicUrl}/auth/line`) {
    const b = JSON.parse(init.body);
    assert.equal(b.client_id, 'nes');
    assert.match(b.redirect_uri, /^https:\/\/games\.itio\.space\/never\/callback$/);
    const who = codes.get(b.code);
    if (!who) return reply(401, { error: 'invalid_grant' });
    const access = await jwt({ sub: who.sub, ...(who.name ? { name: who.name } : {}), ...(who.picture ? { picture: who.picture } : {}) });
    accessToLine.set(access, who.line);
    return reply(200, { access_token: access, refresh_token: 'not-used', token_type: 'Bearer' });
  }
  if (url === `${cfg.publicUrl}/graphql`) {
    const tok = /^Bearer (.+)$/.exec(headers.get('authorization') ?? '')?.[1];
    const line = accessToLine.get(tok);
    return reply(200, { data: { myAuthAccount: { linkedProviders: line ? [{ provider: 'google', subject: 'g-1' }, { provider: 'LINE', subject: line }] : [] } } });
  }
  return reply(404, { error: 'unexpected ' + url });
};

let pass = 0;
const test = async (name, fn) => { await fn(); pass++; console.log('ok -', name); };

// ---------- JWT verification ----------
await test('valid ES256 token verifies (iss=localhost issuer, aud=nes) and JWKS is fetched with the custom UA', async () => {
  kido.resetJwksCache();
  const c = await kido.verifyKidoToken(await jwt({ sub: 'kido-1' }), cfg);
  assert.equal(c.sub, 'kido-1');
  const j = calls.filter((x) => x.url.endsWith('/jwks.json'));
  assert.ok(j.length >= 1 && j.every((x) => x.ua === kido.AUTH_UA));
  assert.equal(cfg.issuer, 'http://localhost/kido/api/auth');
  assert.equal(cfg.publicUrl, 'https://kookkoog-wsl-1.itio.space/kido/api/auth');
});
await test('aud as an array containing nes is accepted', async () => {
  assert.equal((await kido.verifyKidoToken(await jwt({ sub: 'kido-1', aud: ['other', 'nes'] }), cfg)).sub, 'kido-1');
});
const rejects = async (tok, code) => assert.rejects(() => kido.verifyKidoToken(tok, cfg), (e) => e instanceof kido.AuthError && e.code === code);
await test('wrong issuer (public URL instead of advertised issuer) is rejected', async () => rejects(await jwt({ sub: 'x', iss: cfg.publicUrl }), 'bad-issuer'));
await test('wrong audience is rejected', async () => rejects(await jwt({ sub: 'x', aud: 'ppms' }), 'bad-audience'));
await test('expired token is rejected', async () => rejects(await jwt({ sub: 'x', exp: nowSec() - 120 }), 'expired'));
await test('signature from another key is rejected', async () => rejects(await jwt({ sub: 'x' }, OTHER), 'bad-signature'));
await test('alg other than ES256 is rejected', async () => {
  const t = await jwt({ sub: 'x' });
  const [, p, s] = t.split('.');
  await rejects(`${B64(JSON.stringify({ alg: 'HS256', kid: 'k1' }))}.${p}.${s}`, 'bad-alg');
  await rejects(`${B64(JSON.stringify({ alg: 'none' }))}.${p}.`, 'bad-alg');
});
await test('tampered payload is rejected', async () => {
  const [h, , s] = (await jwt({ sub: 'x' })).split('.');
  await rejects(`${h}.${B64(JSON.stringify({ iss: cfg.issuer, aud: 'nes', exp: nowSec() + 600, sub: 'admin' }))}.${s}`, 'bad-signature');
});
await test('missing sub and malformed tokens are rejected', async () => {
  await rejects(await jwt({ sub: '' }), 'no-subject');
  await rejects('a.b', 'malformed');
});
await test('unknown kid triggers one JWKS refetch (key rotation)', async () => {
  kido.resetJwksCache();
  await kido.verifyKidoToken(await jwt({ sub: 'x' }), cfg); // caches [k1]
  await rejects(await jwt({ sub: 'x' }, K2), 'unknown-key');
  published = [K1.jwk, K2.jwk];
  assert.equal((await kido.verifyKidoToken(await jwt({ sub: 'r' }, K2), cfg)).sub, 'r');
});
await test('LINE subject comes from GraphQL linkedProviders, not the JWT sub', async () => {
  codes.set('code-x', { sub: 'kido-x', line: 'Uline-x' });
  const id = await kido.lineIdentity('code-x', 'https://games.itio.space/never/callback', cfg);
  assert.deepEqual(id, { subject: 'Uline-x', kidoSub: 'kido-x', displayName: '', picture: null });
});
await test('OIDC picture claim is returned when it is a LINE CDN https URL', async () => {
  codes.set('code-pic', { sub: 'kido-pic', line: 'Uline-pic', picture: 'https://profile.line-scdn.net/me.png' });
  const id = await kido.lineIdentity('code-pic', 'https://games.itio.space/never/callback', cfg);
  assert.equal(id.picture, 'https://profile.line-scdn.net/me.png');
  codes.set('code-badpic', { sub: 'kido-bad', line: 'Uline-bad', picture: 'https://evil.example/me.png' });
  const bad = await kido.lineIdentity('code-badpic', 'https://games.itio.space/never/callback', cfg);
  assert.equal(bad.picture, null);
});

// ---------- pure merge rules ----------
const DAY = 20000;
await test('streak: count and best are the max; base record (lastDay, batteries, days) is the count winner; totalWins summed', () => {
  const a = { count: 7, best: 7, batteries: 1, lastDay: DAY, totalWins: 10, winsDay: DAY, winsToday: 2, days: [{ day: DAY, kind: 'win' }] };
  const b = { count: 3, best: 12, batteries: 2, lastDay: DAY - 1, totalWins: 5, winsDay: DAY - 1, winsToday: 1, days: [{ day: DAY - 1, kind: 'win' }] };
  const r = merge.mergeStreak([{ rec: b, primary: true }, { rec: a, primary: false }], DAY);
  assert.equal(r.count, 7); assert.equal(r.best, 12); assert.equal(r.lastDay, DAY); assert.equal(r.batteries, 1);
  assert.equal(r.totalWins, 15); assert.equal(r.winsToday, 2); assert.deepEqual(r.days, a.days);
  const tie = merge.mergeStreak([{ rec: { ...a, lastDay: DAY - 1 }, primary: true }, { rec: a, primary: false }], DAY + 1);
  assert.equal(tie.lastDay, DAY, 'tie on count: later lastDay wins');
  assert.equal(tie.winsToday, 0, 'winner did not play today: today counter restarts');
});
await test('save: union evidence/items, OR flags, exploreHints max, level stars max, primary prefs and nav', () => {
  const p = { version: 1, player: { textSize: 'lg', onboardingComplete: false, decor: { wall: 'a' } }, knowledge: { evidence: ['e1'], exploreHints: 2 }, flow: { storage: ['fan-sticker'], tripLoot: ['x'], solved: false, levels: { jig: [1, 3] }, difficulty: 'ยาก', nav: { screen: 'hub' } } };
  const s = { version: 1, player: { textSize: 'sm', onboardingComplete: true, decor: { wall: 'b', shelf: 'c' } }, knowledge: { evidence: ['e1', 'e2'], exploreHints: 5 }, flow: { storage: ['fan-sticker', 'pin'], tripLoot: [], solved: true, levels: { jig: [2, 1, 2] }, difficulty: 'ง่าย', nav: { screen: 'case' } } };
  const m = merge.mergeSave(p, s);
  assert.deepEqual(m.knowledge.evidence, ['e1', 'e2']); assert.equal(m.knowledge.exploreHints, 5);
  assert.deepEqual(m.flow.storage, ['fan-sticker', 'pin']); assert.equal(m.flow.solved, true);
  assert.deepEqual(m.flow.levels.jig, [2, 3, 2]); assert.equal(m.flow.difficulty, 'ยาก'); assert.deepEqual(m.flow.nav, { screen: 'hub' });
  assert.equal(m.player.textSize, 'lg'); assert.equal(m.player.onboardingComplete, true); assert.deepEqual(m.player.decor, { wall: 'a', shelf: 'c' });
});
await test('bests: faster time, higher stars and score per key', () => {
  const m = merge.mergeBests({ 'jig:easy': { timeMs: 30000, stars: 2 }, 'chal-cross:easy': { timeMs: 1, stars: 1, score: 100 } }, { 'jig:easy': { timeMs: 20000, stars: 1 }, 'piano-a': { timeMs: 5, stars: 3 }, 'chal-cross:easy': { timeMs: 9, stars: 3, score: 50 } });
  assert.deepEqual(m['jig:easy'], { timeMs: 20000, stars: 2 }); assert.ok(m['piano-a']); assert.deepEqual(m['chal-cross:easy'], { timeMs: 1, stars: 3, score: 100 });
});
await test('progress check: a fresh save (even after the prologue) has none; evidence, items or a best counts', () => {
  assert.equal(merge.hasProgress({ state: { 'nesg.player.v1': { player: { onboardingComplete: false }, flow: {}, knowledge: {} } } }), false);
  assert.equal(merge.hasProgress({ state: { 'nesg.player.v1': { player: { onboardingComplete: true, prologueSeen: true }, flow: {}, knowledge: {} } } }), false);
  assert.equal(merge.hasProgress({ state: { 'nesg.player.v1': { flow: { storage: ['fan-sticker'] } } } }), true);
  assert.equal(merge.hasProgress({ state: { 'nesg.player.v1': { knowledge: { evidence: ['e1'] } } } }), true);
  assert.equal(merge.hasProgress({ state: { 'nesg.minigame-best.v1': { 'jig:easy': { timeMs: 1, stars: 1 } } } }), true);
  assert.equal(merge.hasProgress({ streak: { count: 0, best: 1 } }), true);
});

// ---------- Worker end to end (real SQL) ----------
const ENV = { INVITE_MODE: 'public', DB, ASSETS_KV: { get: async () => null, put: async () => {}, delete: async () => {} }, GOD_ADMIN_PASSWORD: 'test-only-password' };
const ORIGIN = 'https://games.itio.space';
async function call(method, path, { token, body } = {}) {
  const headers = { origin: ORIGIN };
  if (token) headers.authorization = `Bearer ${token}`;
  if (body) headers['content-type'] = 'application/json';
  const res = await worker.fetch(new Request(`${ORIGIN}/never/api${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined }), ENV);
  return { status: res.status, data: await res.json(), headers: res.headers };
}
async function register(id) {
  const r = await call('POST', '/players/register', { body: { playerId: id, nickname: id.slice(0, 6) } });
  assert.equal(r.status, 200);
  return r.data.token;
}
const progressState = (ev, items) => ({ 'nesg.player.v1': { version: 1, player: { onboardingComplete: true }, knowledge: { evidence: ev, exploreHints: 1 }, flow: { storage: items, tripLoot: [] } } });
const putState = async (token, data) => assert.equal((await call('PUT', '/players/me/state', { token, body: { rev: 0, data } })).status, 200);
const setStreak = (pid, rec) => sqlite.prepare('INSERT OR REPLACE INTO player_streak (playerId, record_json, streak_count, best, last_day, rev, updated_at) VALUES (?,?,?,?,NULL,1,0)').run(pid, JSON.stringify(rec), rec.count, rec.best);
const today = Math.floor((Date.now() + 7 * 3600e3) / 86400e3);
const session = (code, token) => call('POST', '/auth/line/session', { token, body: { code } });

const A = 'player-aaaa-0001', B = 'player-bbbb-0002', C = 'player-cccc-0003';
const tA = await register(A), tB = await register(B), tC = await register(C);
await putState(tA, progressState(['e1'], ['fan-sticker', 'pin']));
await putState(tB, progressState(['e2'], ['pin', 'cup']));
setStreak(A, { count: 3, best: 12, batteries: 2, lastDay: today - 1, totalWins: 20, winsDay: today - 1, winsToday: 1, days: [{ day: today - 1, kind: 'win' }] });
setStreak(B, { count: 7, best: 7, batteries: 1, lastDay: today, totalWins: 9, winsDay: today, winsToday: 3, days: [{ day: today, kind: 'win' }] });
codes.set('code-1', { sub: 'kido-u1', line: 'U-line-0001-aaaa' });

await test('config endpoint: channel from kido-auth and the redirect URI derived from the request', async () => {
  const r = await call('GET', '/auth/config');
  assert.deepEqual([r.data.channelId, r.data.clientId, r.data.redirectUri], ['2012855099', 'nes', 'https://games.itio.space/never/callback']);
});
await test('first sign-in binds the current player as the primary', async () => {
  const r = await session('code-1', tA);
  assert.deepEqual([r.status, r.data.status, r.data.playerId], [200, 'bound', A]);
  assert.equal(JSON.stringify(r.data).includes('eyJ'), false, 'no JWT in the reply');
  assert.equal((await session('code-1', tA)).data.status, 'same');
});
await test('empty device signing in adopts the primary (new device token, old device not evicted)', async () => {
  const r = await session('code-1', tC);
  assert.equal(r.data.status, 'adopted'); assert.equal(r.data.playerId, A); assert.ok(r.data.token);
  const me = await call('GET', '/players/me', { token: r.data.token });
  assert.equal(me.data.playerId, A);
  assert.equal((await call('GET', '/players/me', { token: tA })).data.playerId, A, 'first device still signed in');
  assert.equal(sqlite.prepare('SELECT merged_into FROM players WHERE playerId=?').get(C).merged_into, null, 'empty device is not merged');
  assert.equal(sqlite.prepare('SELECT count(*) n FROM player_merges').get().n, 0);
});
let ticket;
await test('device with progress gets a merge preview (streak max) and a ticket; nothing written yet', async () => {
  const r = await session('code-1', tB);
  assert.equal(r.data.status, 'merge-needed');
  ticket = r.data.ticket;
  assert.deepEqual([r.data.preview.primary.playerId, r.data.preview.source.playerId], [A, B]);
  assert.deepEqual(r.data.preview.result, { streak: 7, best: 12, items: 3 });
  assert.equal(sqlite.prepare('SELECT count(*) n FROM player_merges').get().n, 0);
  assert.equal(sqlite.prepare("SELECT count(*) n FROM player_line_pending WHERE ticket_hash=?").get(ticket).n, 0, 'ticket stored hashed only');
});
await test('confirm merges into the first player: backup first, streak max, totals summed, items union, runs moved, tombstone', async () => {
  sqlite.prepare("INSERT INTO runs (sessionId,playerId,nickname,game,difficulty,seed,score,timeMs,ts,verified,created_at) VALUES ('sess-b-1',?,'b','jig','easy',1,100,30000,0,1,0)").run(B);
  assert.equal((await call('POST', '/players/me/line/merge', { token: tA, body: { ticket } })).status, 403, 'ticket is bound to the source player');
  const r = await call('POST', '/players/me/line/merge', { token: tB, body: { ticket } });
  assert.deepEqual([r.status, r.data.status, r.data.playerId], [200, 'merged', A]);
  const st = JSON.parse(sqlite.prepare('SELECT record_json FROM player_streak WHERE playerId=?').get(A).record_json);
  assert.deepEqual([st.count, st.best, st.lastDay, st.batteries, st.totalWins, st.winsToday], [7, 12, today, 1, 29, 3]);
  const state = JSON.parse(sqlite.prepare('SELECT state_json FROM player_state WHERE playerId=?').get(A).state_json);
  assert.deepEqual(state['nesg.player.v1'].flow.storage, ['fan-sticker', 'pin', 'cup']);
  assert.deepEqual(state['nesg.player.v1'].knowledge.evidence, ['e1', 'e2']);
  assert.equal(sqlite.prepare("SELECT playerId FROM runs WHERE sessionId='sess-b-1'").get().playerId, A);
  const b = sqlite.prepare('SELECT merged_into, token_hash FROM players WHERE playerId=?').get(B);
  assert.deepEqual([b.merged_into, b.token_hash], [A, null]);
  const backup = sqlite.prepare('SELECT * FROM player_merge_backups').all();
  assert.equal(backup.length, 1);
  const data = JSON.parse(backup[0].data_json);
  assert.equal(JSON.parse(data.source.streak.record_json).count, 7, 'backup holds the pre-merge source streak');
  assert.equal(JSON.parse(data.primary.streak.record_json).count, 3, 'backup holds the pre-merge primary streak');
  assert.equal(backup[0].data_json.includes('token_hash'), false, 'backup has no token hashes');
  const log = sqlite.prepare('SELECT * FROM player_merges').get();
  assert.deepEqual([log.primary_id, log.source_id, log.kind, log.backup_id], [A, B, 'merge', backup[0].id]);
  assert.ok(log.finished_at);
});
await test("tombstone redirect: the merged player's old token authenticates as the primary with x-nes-player-id", async () => {
  const me = await call('GET', '/players/me', { token: tB });
  assert.equal(me.data.playerId, A);
  const st = await call('GET', '/players/me/state', { token: tB });
  assert.equal(st.headers.get('x-nes-player-id'), A);
  assert.deepEqual(st.data.data['nesg.player.v1'].knowledge.evidence, ['e1', 'e2']);
  assert.equal((await call('POST', '/players/register', { body: { playerId: B } })).status, 409, 'tombstone cannot be re-registered');
});
await test('merge is idempotent: the used ticket is gone and re-merging the same source is a no-op', async () => {
  assert.equal((await call('POST', '/players/me/line/merge', { token: tB, body: { ticket } })).status, 410);
  const ll = await load('src/lib/lineLink.ts');
  const again = await ll.mergePlayers({ DB }, 'U-line-0001-aaaa', A, B);
  assert.deepEqual(again, { mergeId: null, noop: true });
  assert.equal(sqlite.prepare('SELECT count(*) n FROM player_merges').get().n, 1);
  assert.equal(sqlite.prepare('SELECT count(*) n FROM player_merge_backups').get().n, 1);
});
await test('unlink is refused after a merge', async () => {
  const s = await call('GET', '/players/me/line', { token: tA });
  assert.deepEqual([s.data.linked, s.data.canUnlink, s.data.merges], [true, false, 1]);
  assert.equal((await call('DELETE', '/players/me/line', { token: tA })).status, 409);
});

// Empty-primary exception and unlink before a merge.
const E = 'player-eeee-0005', F = 'player-ffff-0006', G = 'player-gggg-0007';
const tE = await register(E), tF = await register(F), tG = await register(G);
await putState(tF, progressState(['e9'], ['cup']));
codes.set('code-2', { sub: 'kido-u2', line: 'U-line-0002-bbbb' });
codes.set('code-3', { sub: 'kido-u3', line: 'U-line-0003-cccc' });
await test('empty primary exception: an empty first player folds into the real save, which becomes the primary', async () => {
  assert.equal((await session('code-2', tE)).data.status, 'bound');
  const r = await session('code-2', tF);
  assert.deepEqual([r.data.status, r.data.playerId], ['bound', F]);
  assert.equal(sqlite.prepare('SELECT playerId FROM player_line_links WHERE line_subject=?').get('U-line-0002-bbbb').playerId, F);
  assert.equal(sqlite.prepare('SELECT merged_into FROM players WHERE playerId=?').get(E).merged_into, F);
  assert.equal((await call('GET', '/players/me', { token: tE })).data.playerId, F);
  assert.equal(sqlite.prepare("SELECT kind FROM player_merges WHERE source_id=?").get(E).kind, 'empty-primary');
});
await test('unlink works before any merge', async () => {
  assert.equal((await session('code-3', tG)).data.status, 'bound');
  assert.equal((await call('GET', '/players/me/line', { token: tG })).data.canUnlink, true);
  assert.equal((await call('DELETE', '/players/me/line', { token: tG })).status, 200);
  assert.equal((await call('GET', '/players/me/line', { token: tG })).data.linked, false);
});
await test('a bad LINE code is a 401 and changes nothing', async () => {
  const r = await session('code-bad', tG);
  assert.equal(r.status, 401);
});
await test('God /line view: links (masked subject), tombstones, merge log; no tokens', async () => {
  sqlite.prepare("UPDATE players SET role='super_god' WHERE playerId=?").run(A);
  const r = await call('GET', '/god/line', { token: tA });
  assert.equal(r.status, 200);
  assert.ok(r.data.links.length >= 2 && r.data.links.every((l) => l.line_subject.includes('…')));
  assert.deepEqual(r.data.tombstones.map((t) => t.playerId).sort(), [B, E].sort());
  assert.equal(r.data.merges.length, 2);
  const text = JSON.stringify(r.data);
  assert.equal(/token_hash|U-line-0001-aaaa/.test(text), false);
  const d = await call('GET', `/god/players/${A}`, { token: tA });
  assert.equal(d.data.line.link.line_subject, 'U-line-0001-aaaa', 'detail shows the full subject');
  assert.deepEqual(d.data.line.sources.map((s) => s.playerId), [B]);
  assert.equal((await call('GET', '/god/line', { token: tG })).status, 403, 'a plain player cannot read the LINE view');
});
await test('new sync keys (bests, prefs) are accepted in player_state', async () => {
  const cur = (await call('GET', '/players/me/state', { token: tG })).data;
  const r = await call('PUT', '/players/me/state', { token: tG, body: { rev: cur.rev, data: { ...cur.data, 'nesg.minigame-best.v1': { 'jig:easy': { timeMs: 1, stars: 3 } }, 'nesg.typist.v1': { lesson: 'x' } } } });
  assert.equal(r.status, 200);
});
await test('LINE claims name is exposed as displayName', async () => {
  codes.set('code-named', { sub: 'kido-named', line: 'U-line-named', name: 'มะลิจากไลน์' });
  const id = await kido.lineIdentity('code-named', 'https://games.itio.space/never/callback', cfg);
  assert.equal(id.displayName, 'มะลิจากไลน์');
});
await test('new LINE login without a local player asks for a name and prefills it; completing stores the name', async () => {
  codes.set('code-signup', { sub: 'kido-signup', line: 'U-line-signup', name: 'นภาไลน์' });
  const first = await call('POST', '/auth/line/session', { body: { code: 'code-signup' } });
  assert.equal(first.status, 200);
  assert.equal(first.data.status, 'need-name');
  assert.ok(first.data.ticket);
  assert.equal(first.data.suggestedName, 'นภาไลน์');
  assert.equal(sqlite.prepare('SELECT count(*) n FROM players WHERE nickname=?').get('นภาคนใหม่').n, 0);
  const bad = await call('POST', '/auth/line/session', { body: { ticket: first.data.ticket, nickname: 'x' } });
  assert.equal(bad.status, 400);
  const done = await call('POST', '/auth/line/session', { body: { ticket: first.data.ticket, nickname: 'นภาคนใหม่' } });
  assert.equal(done.status, 200, JSON.stringify(done.data));
  assert.equal(done.data.status, 'adopted');
  assert.equal(done.data.nickname, 'นภาคนใหม่');
  assert.ok(done.data.token);
  assert.equal(sqlite.prepare('SELECT nickname FROM players WHERE playerId=?').get(done.data.playerId).nickname, 'นภาคนใหม่');
});

await test('Thai display names are accepted for a new LINE signup (vowels, tone marks)', async () => {
  for (const [i, name] of ['หงวน', 'สมชาย', 'น้ำใจ', 'กิ่งแก้ว'].entries()) {
    codes.set('code-thai-' + i, { sub: 'kido-thai-' + i, line: 'U-line-thai-' + i, name });
    const start = await call('POST', '/auth/line/session', { body: { code: 'code-thai-' + i } });
    assert.equal(start.data.status, 'need-name');
    const done = await call('POST', '/auth/line/session', { body: { ticket: start.data.ticket, nickname: name } });
    assert.equal(done.status, 200, name + ': ' + JSON.stringify(done.data));
    assert.equal(done.data.nickname, name);
  }
});
await test('a zero-width space from the keyboard or LINE prefill does not reject a Thai name', async () => {
  codes.set('code-zwsp', { sub: 'kido-zwsp', line: 'U-line-zwsp', name: 'หงวน' });
  const start = await call('POST', '/auth/line/session', { body: { code: 'code-zwsp' } });
  const done = await call('POST', '/auth/line/session', { body: { ticket: start.data.ticket, nickname: '\u200bหงวน\u200b' } });
  assert.equal(done.status, 200, JSON.stringify(done.data));
  assert.equal(done.data.nickname, 'หงวน');
});
await test('returning LINE player on a device without a token is signed back in, not asked for a name', async () => {
  const linkedPid = sqlite.prepare('SELECT playerId FROM player_line_links WHERE line_subject=?').get('U-line-signup').playerId;
  codes.set('code-return', { sub: 'kido-signup', line: 'U-line-signup', name: 'หงวน' });
  const before = sqlite.prepare('SELECT count(*) n FROM players').get().n;
  const r = await call('POST', '/auth/line/session', { body: { code: 'code-return' } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.status, 'adopted');
  assert.equal(r.data.playerId, linkedPid);
  assert.equal(r.data.nickname, 'นภาคนใหม่');
  assert.equal((await call('GET', '/players/me', { token: r.data.token })).data.playerId, linkedPid);
  assert.equal(sqlite.prepare('SELECT count(*) n FROM players').get().n, before, 'no new player');
});
await test('a signup ticket issued before the fix still signs a returning LINE player in with a Thai name', async () => {
  const linkedPid = sqlite.prepare('SELECT playerId FROM player_line_links WHERE line_subject=?').get('U-line-signup').playerId;
  const ll = await load('src/lib/lineLink.ts');
  const start = await ll.beginLineSignup(ENV, { subject: 'U-line-signup', kidoSub: 'kido-signup', displayName: 'หงวน' });
  const done = await call('POST', '/auth/line/session', { body: { ticket: start.ticket, nickname: 'หงวน' } });
  assert.equal(done.status, 200, JSON.stringify(done.data));
  assert.equal(done.data.status, 'adopted');
  assert.equal(done.data.playerId, linkedPid);
  assert.ok(done.data.token);
});
await test('a used or expired signup ticket answers 404 unknown / 410 ticket-expired (the client must clear it, not call it a name error)', async () => {
  codes.set('code-stale', { sub: 'kido-stale', line: 'U-line-stale', name: 'หงวน' });
  const start = await call('POST', '/auth/line/session', { body: { code: 'code-stale' } });
  const ok = await call('POST', '/auth/line/session', { body: { ticket: start.data.ticket, nickname: 'หงวน' } });
  assert.equal(ok.status, 200);
  const again = await call('POST', '/auth/line/session', { body: { ticket: start.data.ticket, nickname: 'หงวน' } });
  assert.equal(again.status, 404, 'a ticket is single-use');
  assert.equal(again.data.error, 'unknown');
  const ll = await load('src/lib/lineLink.ts');
  const old = await ll.beginLineSignup(ENV, { subject: 'U-line-stale-2', kidoSub: 'kido-stale-2', displayName: 'ชื่อเก่า' });
  sqlite.prepare('UPDATE line_signup_pending SET expires_at=? WHERE suggested_name=?').run(Date.now() - 1000, 'ชื่อเก่า');
  const late = await call('POST', '/auth/line/session', { body: { ticket: old.ticket, nickname: 'หงวน' } });
  assert.equal(late.status, 410);
  assert.equal(late.data.error, 'ticket-expired');
});
console.log(`lineLogin: ${pass} passed`);
