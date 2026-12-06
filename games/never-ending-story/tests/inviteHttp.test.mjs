// Invite waiting-list gate over HTTP against a real SQLite D1 stand-in (schema.sql includes 025_beta_player).
// Flag on: only beta_player / God may play; invite or challenge grants beta_player; others must log in and wait.
// Heal of existing registered players, God approve, flag off. Test-only tokens; nothing real is read or printed.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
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
const KV = { async getWithMetadata() { return { value: null, metadata: null }; }, async get() { return null; }, async put() {}, async delete() {} };
const sha = (s) => createHash('sha256').update(s).digest('hex');

function setup(extra = {}) {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync('worker/schema.sql', 'utf8'));
  const env = { DB: d1(sqlite), ASSETS_KV: KV, APP_BASE: '/never', GOD_ADMIN_PASSWORD: 'test-only-god-password', ...extra };
  return { sqlite, env };
}
let ipN = 0;
const call = (env, path, init = {}, ip = `10.0.0.${++ipN}`) =>
  worker.fetch(new Request('https://games.itio.space/never/api' + path, { ...init, headers: { 'cf-connecting-ip': ip, ...(init.headers ?? {}) } }), env);
const post = (env, path, body, token, ip) =>
  call(env, path, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body ?? {}) }, ip);
const get = (env, path, token, ip) => call(env, path, { headers: token ? { authorization: `Bearer ${token}` } : {} }, ip);
const put = (env, path, body, token) => call(env, path, { method: 'PUT', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
const json = async (res) => res.json();

function addPlayer(sqlite, id, token, role = 'player', nick = id.slice(0, 6)) {
  const now = Date.now();
  sqlite.prepare('INSERT INTO players (playerId,nickname,token_hash,created_at,last_seen,role) VALUES (?,?,?,?,?,?)').run(id, nick, sha(token), now, now, role);
}
const ID = (n) => `player-${String(n).padStart(8, '0')}`;
const SUPER = 'tok-super-test', GOD = 'tok-god-test', SPONSOR = 'tok-sponsor-test';

// ---------------------------------------------------------------- gate on (default), waiting list, approve, referrer
{
  const { sqlite, env } = setup();
  addPlayer(sqlite, ID(1), SUPER, 'super_god', 'Boss');
  addPlayer(sqlite, ID(2), GOD, 'god', 'Helper');
  addPlayer(sqlite, ID(3), SPONSOR, 'player', 'Sponsor');

  const gate0 = await json(await get(env, '/invite/gate'));
  assert.equal(gate0.waitingList, true, 'default flag is ON');
  assert.equal(gate0.mode, 'beta', 'legacy mode alias');
  assert.equal(gate0.flag, 'feature:referral-waiting-list');
  assert.equal(gate0.canPlay, false);
  assert.equal(gate0.status, 'login-required');

  // Existing registered players are healed to beta_player and stay in the game. Re-registering their id is the old 409.
  assert.equal(sqlite.prepare('SELECT role FROM players WHERE playerId=?').get(ID(3)).role, 'beta_player', 'heal');
  assert.equal(sqlite.prepare('SELECT role FROM players WHERE playerId=?').get(ID(1)).role, 'super_god', 'gods left alone');
  assert.equal(sqlite.prepare('SELECT role FROM players WHERE playerId=?').get(ID(2)).role, 'god', 'gods left alone');
  assert.equal((await get(env, '/players/me', SPONSOR)).status, 200);
  assert.equal((await json(await get(env, '/invite/gate', SPONSOR))).canPlay, true);
  assert.equal((await json(await get(env, '/invite/gate', SPONSOR))).role, 'beta_player');
  assert.equal((await json(await get(env, '/invite/gate', GOD))).canPlay, true);
  assert.equal((await json(await get(env, '/invite/gate', GOD))).role, 'god');
  assert.equal((await post(env, '/players/register', { playerId: ID(3) })).status, 409);

  // A brand-new player without an invite cannot register (must log in).
  let res = await post(env, '/players/register', { playerId: ID(10), nickname: 'New' });
  assert.equal(res.status, 403);
  assert.equal((await json(res)).error, 'login-required');
  assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM players WHERE playerId=?').get(ID(10)).n, 0, 'no players row without an origin');

  // Personal code: stable, well-formed, with zeroed stats.
  const mine = await json(await get(env, '/invite/me', SPONSOR));
  assert.match(mine.code, /^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$/);
  assert.equal(mine.display, `${mine.code.slice(0, 4)}-${mine.code.slice(4)}`);
  assert.equal((await json(await get(env, '/invite/me', SPONSOR))).code, mine.code, 'one personal code per player');
  assert.equal((await get(env, '/invite/me')).status, 401, 'invite/me needs a token');

  // Invalid code, case/format-insensitive valid code.
  res = await post(env, '/invite/join', { playerId: ID(10), code: 'ZZZZZZZZ', nickname: 'New' });
  assert.equal(res.status, 400);
  assert.equal((await json(res)).error, 'invalid-code');
  res = await post(env, '/invite/join', { playerId: ID(10), code: mine.display.toLowerCase().replace('-', ' - '), nickname: ' New\u0001 ' });
  assert.equal(res.status, 200);
  const joined = await json(res);
  assert.equal(joined.status, 'open', 'a valid invite does not wait');
  assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM invite_requests WHERE player_id=?').get(ID(10)).n, 0, 'join does not open a request');
  assert.equal(sqlite.prepare('SELECT uses FROM invite_codes WHERE code=?').get(mine.code).uses, 0, 'join does not consume a use');

  // Register with that invite is allowed immediately and grants beta_player. The use is taken then.
  res = await post(env, '/players/register', { playerId: ID(10), nickname: 'New', invite: mine.code });
  assert.equal(res.status, 200, await res.clone().text());
  const reg = await json(res);
  assert.ok(reg.token);
  assert.equal(sqlite.prepare('SELECT role FROM players WHERE playerId=?').get(ID(10)).role, 'beta_player');
  const p = sqlite.prepare('SELECT referred_by_player_id, referred_by_invite_code, referred_at FROM players WHERE playerId=?').get(ID(10));
  assert.equal(p.referred_by_player_id, ID(3));
  assert.equal(p.referred_by_invite_code, mine.code);
  assert.ok(p.referred_at > 0);
  assert.equal(sqlite.prepare('SELECT uses FROM invite_codes WHERE code=?').get(mine.code).uses, 1);
  assert.equal((await get(env, '/players/me', reg.token)).status, 200);
  assert.equal((await json(await get(env, '/invite/gate', reg.token))).canPlay, true);
  const after = await json(await get(env, '/invite/me', SPONSOR));
  assert.equal(after.stats.joined, 1);
  assert.equal(after.stats.used, 1);

  // You cannot invite yourself.
  res = await post(env, '/invite/join', { playerId: ID(3), code: mine.code });
  assert.ok([400, 409].includes(res.status));

  // LINE waiter (no invite): stays a plain player after the one-shot heal has already run, lands on the waiting list.
  const WAITER = ID(12);
  const WAIT_TOK = 'tok-line-waiter';
  addPlayer(sqlite, WAITER, WAIT_TOK, 'player', 'Waiter');
  assert.equal(sqlite.prepare('SELECT role FROM players WHERE playerId=?').get(WAITER).role, 'player', 'heal already ran; later waiters stay player');
  assert.equal((await json(await get(env, '/invite/gate', WAIT_TOK))).canPlay, false);
  const now = Date.now();
  const ticket = 'ticket-line-waiter-0000000000000001';
  sqlite.prepare("INSERT INTO invite_requests (id, player_id, nickname, code, referrer_player_id, status, ticket_hash, ip_hash, created_at, decided_at, decided_by, decision_note) VALUES (?,?,?,?,?,?,?,?,?,NULL,NULL,'')")
    .run('iv_line_1', WAITER, 'Waiter', 'LINE', '', 'pending', sha(ticket), null, now);

  // God admin: a player cannot, a god can read and moderate, only super god manages codes and the mode.
  assert.equal((await get(env, '/god/invites/requests', SPONSOR)).status, 403);
  assert.equal((await get(env, '/god/invites/requests')).status, 401);
  const list = await json(await get(env, '/god/invites/requests?status=pending', GOD));
  assert.equal(list.requests.length, 1);
  assert.equal(list.counts.pending, 1);
  assert.equal(list.requests[0].code, 'LINE');
  assert.ok(!JSON.stringify(list).includes('ticket'), 'no ticket in the admin list');
  assert.equal((await post(env, '/god/invites/codes', { maxUses: 1 }, GOD)).status, 403, 'god cannot mint codes');
  assert.equal((await put(env, '/god/invites/settings', { waitingList: false }, GOD)).status, 403, 'god cannot toggle the flag');
  assert.equal((await json(await get(env, '/god/invites/settings', GOD))).waitingList, true);

  const reqId = list.requests[0].id;
  assert.equal((await post(env, `/god/invites/requests/${reqId}/approve`, {}, SPONSOR)).status, 403);
  assert.equal((await json(await post(env, `/god/invites/requests/${reqId}/approve`, { note: 'ok' }, GOD))).status, 'approved');
  assert.equal((await post(env, '/god/invites/requests/iv_missing/approve', {}, GOD)).status, 404);
  assert.equal(sqlite.prepare('SELECT role FROM players WHERE playerId=?').get(WAITER).role, 'beta_player', 'approve grants beta');
  assert.ok(sqlite.prepare('SELECT registered_at FROM invite_requests WHERE id=?').get(reqId).registered_at > 0, 'already-registered token holder is closed');
  assert.equal((await json(await get(env, '/invite/gate', WAIT_TOK))).canPlay, true);
  assert.equal((await post(env, `/god/invites/requests/${reqId}/reject`, {}, GOD)).status, 409, 'registered requests are final');

  // Reject flow still works for a pending ticket (pre-register request).
  const RJ = ID(13);
  const rjTicket = 'ticket-reject-00000000000000000001';
  sqlite.prepare("INSERT INTO invite_requests (id, player_id, nickname, code, referrer_player_id, status, ticket_hash, ip_hash, created_at, decided_at, decided_by, decision_note) VALUES (?,?,?,?,?,?,?,?,?,NULL,NULL,'')")
    .run('iv_rej_1', RJ, 'Nope', mine.code, ID(3), 'pending', sha(rjTicket), null, Date.now());
  const l2 = await json(await get(env, '/god/invites/requests?status=pending', GOD));
  assert.equal((await json(await post(env, `/god/invites/requests/${l2.requests[0].id}/reject`, { note: 'full' }, GOD))).status, 'rejected');
  assert.equal((await json(await post(env, '/invite/status', { playerId: RJ, ticket: rjTicket }))).status, 'rejected');
  res = await post(env, '/players/register', { playerId: RJ, ticket: rjTicket, nickname: 'Nope' });
  assert.equal(res.status, 403);
  assert.equal((await json(res)).error, 'rejected');
  // A rejected request can be approved again; register then grants beta_player.
  assert.equal((await json(await post(env, `/god/invites/requests/${l2.requests[0].id}/approve`, {}, GOD))).status, 'approved');
  assert.equal((await post(env, '/players/register', { playerId: RJ, ticket: rjTicket, nickname: 'Nope' })).status, 200);
  assert.equal(sqlite.prepare('SELECT role FROM players WHERE playerId=?').get(RJ).role, 'beta_player');
  assert.equal((await json(await get(env, '/god/invites/requests?status=rejected', GOD))).total, 0);

  // God can also grant or revoke beta_player by hand in user-admin.
  const HAND = ID(14);
  addPlayer(sqlite, HAND, 'tok-hand-player', 'player', 'Handy');
  const roleUrl = `/god/players/${HAND}/role`;
  assert.equal((await post(env, roleUrl, { role: 'beta_player' }, GOD)).status, 200);
  assert.equal(sqlite.prepare('SELECT role FROM players WHERE playerId=?').get(HAND).role, 'beta_player');
  assert.equal((await post(env, roleUrl, { role: 'player' }, GOD)).status, 200);
  assert.equal(sqlite.prepare('SELECT role FROM players WHERE playerId=?').get(HAND).role, 'player');
  assert.equal((await post(env, roleUrl, { role: 'god' }, GOD)).status, 403, 'god cannot promote to god');
}

// ---------------------------------------------------------------- special codes: limits, expiry, revoke, auto-approve, mode
{
  const { sqlite, env } = setup();
  addPlayer(sqlite, ID(1), SUPER, 'super_god', 'Boss');
  addPlayer(sqlite, ID(2), GOD, 'god', 'Helper');

  assert.equal((await post(env, '/god/invites/codes', { maxUses: 0 }, SUPER)).status, 400);
  assert.equal((await post(env, '/god/invites/codes', { expiresAt: Date.now() - 1000 }, SUPER)).status, 400);
  const one = await json(await post(env, '/god/invites/codes', { maxUses: 1, note: 'press', autoApprove: false }, SUPER));
  assert.ok(one.ok && one.code);
  const codes = await json(await get(env, '/god/invites/codes', GOD));
  assert.equal(codes.codes.length, 1);
  assert.equal(codes.codes[0].note, 'press');
  assert.equal(codes.codes[0].ownerPlayerId, ID(1));

  assert.equal((await json(await post(env, '/invite/join', { playerId: ID(20), code: one.code }))).status, 'open');
  assert.equal((await json(await post(env, '/invite/join', { playerId: ID(21), code: one.code }))).status, 'open', 'join does not consume a use');
  let res = await post(env, '/players/register', { playerId: ID(20), nickname: 'OneA', invite: one.code });
  assert.equal(res.status, 200);
  assert.equal(sqlite.prepare('SELECT role FROM players WHERE playerId=?').get(ID(20)).role, 'beta_player');
  res = await post(env, '/players/register', { playerId: ID(21), nickname: 'OneB', invite: one.code });
  assert.equal(res.status, 403, 'second register finds the code exhausted');
  assert.equal((await json(res)).error, 'login-required');
  assert.equal(sqlite.prepare('SELECT uses FROM invite_codes WHERE code=?').get(one.code).uses, 1);

  // Revoked.
  const rv = await json(await post(env, '/god/invites/codes', {}, SUPER));
  assert.equal((await post(env, `/god/invites/codes/${rv.code}/revoke`, {}, SUPER)).status, 200);
  res = await post(env, '/invite/join', { playerId: ID(22), code: rv.code });
  assert.equal((await json(res)).error, 'code-revoked');
  assert.equal((await post(env, `/god/invites/codes/${rv.code}/revoke`, {}, SUPER)).status, 404, 'revoke twice');

  // Expired (set in the past directly: the API refuses past expiries).
  const ex = await json(await post(env, '/god/invites/codes', { expiresAt: Date.now() + 60_000 }, SUPER));
  sqlite.prepare('UPDATE invite_codes SET expires_at=? WHERE code=?').run(Date.now() - 1, ex.code);
  assert.equal((await json(await post(env, '/invite/join', { playerId: ID(23), code: ex.code }))).error, 'code-expired');

  // Auto-approve: straight to approved, referrer is the God who made it.
  const auto = await json(await post(env, '/god/invites/codes', { autoApprove: true, note: 'vip' }, SUPER));
  const aj = await json(await post(env, '/invite/join', { playerId: ID(24), code: auto.code, nickname: 'Vip' }));
  assert.equal(aj.status, 'open');
  res = await post(env, '/players/register', { playerId: ID(24), invite: auto.code, nickname: 'Vip' });
  assert.equal(res.status, 200);
  assert.equal(sqlite.prepare('SELECT role FROM players WHERE playerId=?').get(ID(24)).role, 'beta_player');
  assert.equal(sqlite.prepare('SELECT referred_by_player_id FROM players WHERE playerId=?').get(ID(24)).referred_by_player_id, ID(1));

  // Guess throttle: 8 failures per window per IP, then 429 even for a valid code; another IP is unaffected.
  const bad = '10.9.9.9';
  for (let i = 0; i < 8; i++) assert.equal((await post(env, '/invite/join', { playerId: ID(30), code: 'ZZZZZZZZ' }, undefined, bad)).status, 400);
  assert.equal((await post(env, '/invite/join', { playerId: ID(30), code: auto.code }, undefined, bad)).status, 429);
  assert.equal((await post(env, '/invite/join', { playerId: ID(31), code: auto.code }, undefined, '10.9.9.10')).status, 200);
  // Malformed codes count as guesses too.
  assert.equal((await post(env, '/invite/join', { playerId: ID(32), code: 'short' }, undefined, '10.9.9.11')).status, 400);

  // Flag off: no waiting list, a valid code only records the referrer, a bad or missing code still gets in.
  assert.equal((await json(await put(env, '/god/invites/settings', { waitingList: false }, SUPER))).waitingList, false);
  assert.equal((await put(env, '/god/invites/settings', { waitingList: 'nope' }, SUPER)).status, 400);
  assert.equal((await json(await get(env, '/invite/gate'))).waitingList, false);
  assert.equal((await json(await get(env, '/invite/gate'))).mode, 'public', 'legacy mode alias when off');
  const pub = await json(await post(env, '/god/invites/codes', {}, SUPER));
  res = await post(env, '/players/register', { playerId: ID(40), nickname: 'Pub', invite: pub.code });
  assert.equal(res.status, 200);
  const pr = sqlite.prepare('SELECT referred_by_player_id, referred_by_invite_code FROM players WHERE playerId=?').get(ID(40));
  assert.equal(pr.referred_by_player_id, ID(1));
  assert.equal(pr.referred_by_invite_code, pub.code);
  assert.equal(sqlite.prepare('SELECT uses FROM invite_codes WHERE code=?').get(pub.code).uses, 1);
  assert.equal((await post(env, '/players/register', { playerId: ID(41), nickname: 'PubB', invite: 'ZZZZZZZZ' })).status, 200);
  assert.equal((await post(env, '/players/register', { playerId: ID(42), nickname: 'PubC' })).status, 200);
  assert.equal(sqlite.prepare('SELECT role FROM players WHERE playerId=?').get(ID(40)).role, 'beta_player');
  assert.equal(sqlite.prepare('SELECT role FROM players WHERE playerId=?').get(ID(42)).role, 'beta_player', 'flag-off joiners still get beta so a later flag-on does not lock them out');
  assert.equal(sqlite.prepare('SELECT referred_at FROM players WHERE playerId=?').get(ID(42)).referred_at, null);
  assert.equal((await json(await post(env, '/invite/join', { playerId: ID(43), code: pub.code }))).status, 'open');
  assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM invite_requests WHERE player_id=?').get(ID(43)).n, 0);
  // Back on: the same endpoint gates again. Legacy `{ mode: 'beta' }` also still writes the new key.
  await put(env, '/god/invites/settings', { mode: 'beta' }, SUPER);
  assert.equal((await json(await get(env, '/invite/gate'))).waitingList, true);
  assert.equal((await json(await post(env, '/players/register', { playerId: ID(44), nickname: 'WaitA' }))).error, 'login-required');
}

// ---------------------------------------------------------------- INVITE_MODE var is the fallback; the God setting wins
{
  const { sqlite, env } = setup({ INVITE_MODE: 'public' });
  addPlayer(sqlite, ID(1), SUPER, 'super_god');
  const g = await json(await get(env, '/invite/gate'));
  assert.equal(g.waitingList, false);
  assert.equal(g.source, 'env');
  assert.equal((await post(env, '/players/register', { playerId: ID(50), nickname: 'EnvOff' })).status, 200);
  await put(env, '/god/invites/settings', { waitingList: true }, SUPER);
  assert.equal((await json(await get(env, '/invite/gate'))).source, 'god');
  assert.equal((await json(await post(env, '/players/register', { playerId: ID(51), nickname: 'EnvOn' }))).error, 'login-required', 'D1 flag beats the env var');
  assert.equal(sqlite.prepare('SELECT role FROM players WHERE playerId=?').get(ID(50)).role, 'beta_player');
}

// ---------------------------------------------------------------- leftover god_meta.invite_mode is honored until the new flag key is written
{
  const { sqlite, env } = setup();
  addPlayer(sqlite, ID(1), SUPER, 'super_god');
  await get(env, '/invite/gate'); // create tables
  sqlite.prepare("INSERT INTO god_meta (key, value, updated_at) VALUES ('invite_mode', 'public', 1)").run();
  const g = await json(await get(env, '/invite/gate'));
  assert.equal(g.waitingList, false, 'legacy public = flag off');
  assert.equal(g.source, 'legacy');
  assert.equal((await post(env, '/players/register', { playerId: ID(70), nickname: 'LegacyOff' })).status, 200);
  await put(env, '/god/invites/settings', { waitingList: true }, SUPER);
  assert.equal((await json(await get(env, '/invite/gate'))).waitingList, true);
  assert.equal((await json(await get(env, '/invite/gate'))).source, 'god');
  assert.equal((await json(await post(env, '/players/register', { playerId: ID(71), nickname: 'LegacyOn' }))).error, 'login-required', 'new flag key beats leftover invite_mode');
  assert.equal(sqlite.prepare('SELECT role FROM players WHERE playerId=?').get(ID(70)).role, 'beta_player');
  assert.equal(sqlite.prepare("SELECT value FROM god_meta WHERE key='invite_mode'").get().value, 'public', 'legacy row is left in place');
}

// ---------------------------------------------------------------- an older database (players without the new columns) upgrades on first use
{
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync('worker/schema.sql', 'utf8'));
  sqlite.exec('DROP TABLE invite_codes; DROP TABLE invite_requests; DROP TABLE invite_attempts;');
  sqlite.exec('ALTER TABLE players DROP COLUMN referred_by_player_id; ALTER TABLE players DROP COLUMN referred_by_invite_code; ALTER TABLE players DROP COLUMN referred_at;');
  const env = { DB: d1(sqlite), ASSETS_KV: KV, APP_BASE: '/never', GOD_ADMIN_PASSWORD: 'test-only-god-password', INVITE_MODE: 'public' };
  addPlayer(sqlite, ID(1), SPONSOR, 'player');
  const mine = await json(await get(env, '/invite/me', SPONSOR));
  assert.ok(mine.code);
  const res = await post(env, '/players/register', { playerId: ID(60), nickname: 'HealA', invite: mine.code });
  assert.equal(res.status, 200, await res.clone().text());
  assert.equal(sqlite.prepare('SELECT referred_by_player_id FROM players WHERE playerId=?').get(ID(60)).referred_by_player_id, ID(1));
}

// ---------------------------------------------------------------- challenge / share link grants beta_player; unclaimed rows are not healed
{
  const { sqlite, env } = setup();
  addPlayer(sqlite, ID(1), SUPER, 'super_god', 'Boss');
  addPlayer(sqlite, ID(3), SPONSOR, 'player', 'Sponsor');
  await get(env, '/invite/gate'); // heal runs
  const SHARE = 'ABCDEFGHJK';
  sqlite.prepare("INSERT INTO shares (code, player_id, session_id, root_share_code, module, module_version, setting_json, stats_json, created_at) VALUES (?,?,?,?,?,?,?,?,?)")
    .run(SHARE, ID(3), 'sess-chal-1', SHARE, 'piano', '1', '{}', '{}', Date.now());
  let res = await post(env, '/players/register', { playerId: ID(80), nickname: 'Challenger', referredBy: SHARE });
  assert.equal(res.status, 200, await res.clone().text());
  assert.equal(sqlite.prepare('SELECT role FROM players WHERE playerId=?').get(ID(80)).role, 'beta_player');
  const row = sqlite.prepare('SELECT referred_by_player_id, referred_by_share_code, referred_by_invite_code FROM players WHERE playerId=?').get(ID(80));
  assert.equal(row.referred_by_player_id, ID(3), 'share referrer recorded');
  // Self-challenge does not admit.
  res = await post(env, '/players/register', { playerId: ID(3), referredBy: SHARE });
  assert.equal(res.status, 409, 'already registered');
  // A fresh share of a new player cannot be used by that new id at register (they are not yet the owner). A made-up code does not admit.
  res = await post(env, '/players/register', { playerId: ID(81), nickname: 'FakeShare', referredBy: 'ZZZZZZZZZZ' });
  assert.equal(res.status, 403);
  assert.equal((await json(res)).error, 'login-required');

  // Unclaimed (no token) players are not healed.
  const UNCLAIMED = ID(82);
  sqlite.prepare("INSERT INTO players (playerId, nickname, token_hash, created_at, last_seen, role) VALUES (?,?,NULL,?,?, 'player')").run(UNCLAIMED, 'Ghost', Date.now(), Date.now());
  await get(env, '/invite/gate');
  assert.equal(sqlite.prepare('SELECT role FROM players WHERE playerId=?').get(UNCLAIMED).role, 'player');

  // t1006u: a display name is required before a new account is created, in both flag states.
  res = await post(env, '/players/register', { playerId: ID(90) });
  assert.equal(res.status, 400);
  assert.equal((await json(res)).error, 'bad nickname');
  res = await post(env, '/players/register', { playerId: ID(90), nickname: 'x' });
  assert.equal(res.status, 400, 'too short');
  res = await post(env, '/players/register', { playerId: ID(90), nickname: '  ' });
  assert.equal(res.status, 400);
  res = await post(env, '/players/register', { playerId: ID(90), nickname: 'โอเคชื่อ' });
  assert.equal(res.status, 403, 'valid name still needs an invite when the flag is on');
  assert.equal((await json(res)).error, 'login-required');

  await put(env, '/god/invites/settings', { waitingList: false }, SUPER);
  res = await post(env, '/players/register', { playerId: ID(91) });
  assert.equal(res.status, 400, 'name is required when the flag is off too');
  res = await post(env, '/players/register', { playerId: ID(91), nickname: 'ฟ้าใส' });
  assert.equal(res.status, 200, await res.clone().text());
  assert.equal(sqlite.prepare('SELECT nickname, role FROM players WHERE playerId=?').get(ID(91)).nickname, 'ฟ้าใส');

  // God waiting-list rows show the name and the LINE source.
  await put(env, '/god/invites/settings', { waitingList: true }, SUPER);
  const waiter = ID(92);
  sqlite.prepare("INSERT INTO players (playerId, nickname, token_hash, created_at, last_seen, role) VALUES (?,?,?,?,?, 'player')").run(waiter, 'ข้าวหอม', 'hash-wait-92', Date.now(), Date.now());
  const wid = 'req-wait-92';
  sqlite.prepare("INSERT INTO invite_requests (id, player_id, nickname, code, referrer_player_id, status, ticket_hash, created_at) VALUES (?,?,?,'LINE','','pending',?,?)").run(wid, waiter, 'ข้าวหอม', 'tick-92', Date.now());
  const listed = await json(await get(env, '/god/invites/requests?status=pending', SUPER));
  const row92 = (listed.requests || []).find((r) => r.playerId === waiter);
  assert.ok(row92, 'waiting row is listed');
  assert.equal(row92.nickname, 'ข้าวหอม');
  assert.equal(row92.source, 'line');

}


console.log('inviteHttp ok');
