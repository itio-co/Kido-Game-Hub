// Player roles over HTTP against the real Worker and an in-memory D1 stand-in: default role, GET /players/me,
// promote/demote through God admin, and every way a player or god could try to escalate. Run by `npm test`.
// Uses test-only passwords and tokens; nothing real is read or printed.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { rolldown } from 'rolldown';
import { makePolicyState, withPolicySql } from './fixtures/policyDb.mjs';

const bundle = await rolldown({ input: 'worker/index.ts' });
const { output } = await bundle.generate({ format: 'esm' });
await bundle.close();
const { default: worker } = await import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));

const sha = (s) => createHash('sha256').update(s).digest('hex');
const PASSWORD = 'test-only-god-password';

/** players: id -> row. `legacy` starts without the role columns, like a database from before this feature. */
function makeDb({ legacy = false } = {}) {
  const players = new Map();
  const audit = [];
  const meta = new Map();
  const state = { columns: !legacy, alters: 0, prepares: 0 };
  const needCols = () => { if (!state.columns) throw new Error('D1_ERROR: no such column: role'); };
  const roleOf = (p) => (state.columns ? p.role ?? 'player' : undefined);
  const policy = makePolicyState();
  function rawStmt(sql) {
    const s = sql.replace(/\s+/g, ' ').trim();
    let args = [];
    return {
      bind(...a) { args = a; return this; },
      async first() {
                if (s.startsWith('SELECT playerId FROM players WHERE token_hash=?')) {
          for (const [id, p] of players) if (p.token_hash === args[0]) return { playerId: id };
          return null;
        }

        if (s.startsWith('SELECT playerId, role FROM players WHERE token_hash=?')) {
          needCols();
          for (const [id, p] of players) if (p.token_hash === args[0]) return { playerId: id, role: p.role ?? 'player' };
          return null;
        }
        
        if (s.startsWith('SELECT role FROM players WHERE playerId=?')) {
          needCols();
          const p = players.get(args[0]);
          return p ? { role: p.role ?? 'player' } : null;
        }

        if (s.startsWith('SELECT token_hash FROM players WHERE playerId=?')) return players.get(args[0]) ? { token_hash: players.get(args[0]).token_hash } : null;
        if (s.startsWith('SELECT role, (token_hash IS NOT NULL) AS registered FROM players WHERE playerId=?')) {
          needCols();
          const p = players.get(args[0]);
          return p ? { role: p.role ?? 'player', registered: p.token_hash ? 1 : 0 } : null;
        }
        if (s.startsWith('SELECT playerId, nickname, created_at, last_seen, (token_hash IS NOT NULL) AS registered, role,')
          || (s.startsWith('SELECT p.playerId, p.nickname, p.created_at, p.last_seen, (p.token_hash IS NOT NULL) AS registered, p.role') && s.includes('WHERE p.playerId=?'))) {
          needCols();
          const p = players.get(args[0]);
          return p ? { playerId: args[0], nickname: p.nickname, created_at: 1, last_seen: 1, registered: p.token_hash ? 1 : 0, role: p.role ?? 'player', role_updated_at: p.role_updated_at ?? null, role_updated_by: p.role_updated_by ?? null, referred_by_player_id: null, referred_by_invite_code: null, referred_by_share_code: null, referred_at: null, invited_by_nickname: null, line_linked: 0 } : null;
        }
        if (s.includes("FROM players WHERE role='super_god'") && /count\(\*\)/.test(s)) {
          needCols();
          let n = 0;
          for (const p of players.values()) if ((p.role ?? 'player') === 'super_god') n += 1;
          return { n };
        }
        if (s.startsWith('SELECT count(*) AS n FROM players p')) { needCols(); return { n: players.size }; }
        if (/^SELECT count\(\*\) (AS )?n FROM players\b/.test(s)) return { n: players.size };
        if (/^SELECT count\(\*\) (AS )?n FROM runs\b/.test(s)) return { n: 0 };
        if (s.startsWith('SELECT fails, locked_until FROM god_login')) return null;
        if (s.startsWith('SELECT schema_version, state_json') || s.startsWith('SELECT schema_version, room_json')) return null;
        if (s.startsWith("SELECT 1 AS n FROM players WHERE role='super_god'")) {
          needCols();
          for (const p of players.values()) if ((p.role ?? 'player') === 'super_god') return { n: 1 };
          return null;
        }
        if (s.startsWith('SELECT value FROM god_meta WHERE key=?')) {
          const v = meta.get(args[0]);
          return v == null ? null : { value: v };
        }
        if (s.startsWith('SELECT count(*) AS n FROM god_role_audit')) return { n: audit.length };
        // This stand-in has no Wish table, like a database before the Wish inbox.
        if (s.startsWith('SELECT count(*) n FROM god_wishes')) throw new Error('D1_ERROR: no such table: god_wishes');
        throw new Error('unexpected first: ' + s);
      },
      async all() {
        if (s.startsWith('SELECT p.playerId, p.nickname, p.created_at, p.last_seen, (p.token_hash IS NOT NULL) AS registered, p.role')) {
          needCols();
          return { results: [...players].map(([id, p]) => ({ playerId: id, nickname: p.nickname, registered: p.token_hash ? 1 : 0, role: p.role ?? 'player', role_updated_at: p.role_updated_at ?? null, runs: 0, line_linked: 0 })) };
        }
        if (s.startsWith('SELECT playerId, role FROM players WHERE playerId LIKE ?')) {
          needCols();
          const prefix = String(args[0]).replace(/%/g, '');
          return { results: [...players].filter(([id]) => id.startsWith(prefix)).map(([id, p]) => ({ playerId: id, role: p.role ?? 'player' })) };
        }
        if (s.startsWith('SELECT id, at, player_id, from_role, to_role, actor_id, via, reason FROM god_role_audit')) {
          const limit = Number(args[0] ?? 100);
          const offset = Number(args[1] ?? 0);
          return { results: audit.slice().sort((a, b) => b.at - a.at || b.id - a.id).slice(offset, offset + limit) };
        }
        if (s.startsWith('SELECT sessionId, game, difficulty') || s.startsWith('SELECT eventId, status') || s.includes('FROM win_reports') || s.includes('FROM runs') || s.startsWith('SELECT playerId, nickname, created_at, last_seen FROM players') || s.startsWith('SELECT game, difficulty, count(*)')) return { results: [] };
        throw new Error('unexpected all: ' + s);
      },
      async run() {
        if (s.startsWith('CREATE TABLE IF NOT EXISTS god_login') || s.startsWith('DELETE FROM god_login')) return { meta: { changes: 0 } };
        // Open Beta invites (module invite): tables are created on first use; this fake has no use for them.
        if (/^CREATE (TABLE|INDEX) IF NOT EXISTS/.test(s) || /^ALTER TABLE players ADD COLUMN referred_/.test(s)) return { meta: { changes: 0 } };
        if (s.startsWith('CREATE TABLE IF NOT EXISTS god_meta') || s.startsWith('CREATE TABLE IF NOT EXISTS god_role_audit') || s.startsWith('CREATE INDEX IF NOT EXISTS god_role_audit_at')) return { meta: { changes: 0 } };
        if (s.startsWith('INSERT INTO god_meta')) {
          meta.set(args[0], args[1]);
          return { meta: { changes: 1 } };
        }
        if (s.startsWith('INSERT INTO god_role_audit')) {
          const [at, player_id, from_role, to_role, actor_id, via, reason] = args;
          audit.push({ id: audit.length + 1, at, player_id, from_role, to_role, actor_id, via, reason });
          return { meta: { changes: 1 } };
        }
        if (/^ALTER TABLE \w+ ADD COLUMN/.test(s) && !s.startsWith('ALTER TABLE players ADD COLUMN')) return { meta: { changes: 0 } };
        if (s.startsWith('ALTER TABLE players ADD COLUMN')) {
          state.alters++;
          if (s.includes('ADD COLUMN role TEXT')) {
            if (state.columns) throw new Error('D1_ERROR: duplicate column name: role');
            state.columns = true;
          } else if (!state.columns) throw new Error('order');
          return { meta: { changes: 0 } };
        }
        if (s.startsWith('INSERT INTO players')) {
          const [id, nickname, token_hash] = args;
          const cur = players.get(id);
          if (!cur) players.set(id, { nickname, token_hash });
          else if (cur.token_hash == null) cur.token_hash = token_hash;
          return { meta: { changes: 1 } };
        }
        if (s.startsWith('UPDATE players SET role=?')) {
          needCols();
          const [role, at, by, id, was] = args;
          const p = players.get(id);
          if (!p || (p.role ?? 'player') !== was) return { meta: { changes: 0 } };
          if (s.includes('NOT EXISTS') && [...players.values()].some((row) => (row.role ?? 'player') === 'super_god')) return { meta: { changes: 0 } };
          Object.assign(p, { role, role_updated_at: at, role_updated_by: by });
          return { meta: { changes: 1 } };
        }
        if (s.startsWith('UPDATE players SET nickname=?')) {
          const p = players.get(args.at(-1));
          if (p) p.nickname = args[0];
          return { meta: { changes: p ? 1 : 0 } };
        }

        if (s.startsWith("UPDATE players SET role='beta_player'")) {
          // One-shot heal (all registered players) or grantBetaPlayer (one id).
          const now = args[0];
          if (s.includes('WHERE playerId=?')) {
            const id = args[2];
            const p = players.get(id);
            if (!p || (p.role ?? 'player') !== 'player') return { meta: { changes: 0 } };
            Object.assign(p, { role: 'beta_player', role_updated_at: now, role_updated_by: args[1] });
            return { meta: { changes: 1 } };
          }
          let n = 0;
          for (const p of players.values()) {
            if ((p.role ?? 'player') === 'player' && p.token_hash) {
              Object.assign(p, { role: 'beta_player', role_updated_at: now, role_updated_by: 'heal:beta_player' });
              n += 1;
            }
          }
          return { meta: { changes: n } };
        }

        throw new Error('unexpected run: ' + s);
      },
    };
  }
  const stmt = withPolicySql(policy, rawStmt);
  return { players, audit, meta, state, policy, db: { prepare(sql) { state.prepares += 1; return stmt(sql); }, async batch() { return []; } }, roleOf };
}

const kv = new Map();
const KV = {
  async getWithMetadata() { return { value: null, metadata: null }; },
  async get(key, type) { const raw = kv.get(key); return raw == null ? null : type === 'json' ? JSON.parse(raw) : raw; },
  async put(key, value) { kv.set(key, value); },
  async delete(key) { kv.delete(key); },
};
const call = (env, path, init = {}) => worker.fetch(new Request('https://games.itio.space/never/api' + path, init), env);
const JSON_H = { 'content-type': 'application/json' };

async function adminCookie(env) {
  const res = await call(env, '/god/login', { method: 'POST', headers: JSON_H, body: JSON.stringify({ password: PASSWORD }) });
  assert.equal(res.status, 200);
  return res.headers.get('set-cookie').split(';')[0];
}
async function register(env, id) {
  const res = await call(env, '/players/register', { method: 'POST', headers: JSON_H, body: JSON.stringify({ playerId: id, nickname: id.slice(0, 6), role: 'super_god' }) });
  assert.equal(res.status, 200);
  return (await res.json()).token;
}
const bearer = (token) => ({ authorization: `Bearer ${token}` });
const roleCall = (env, headers, id, body, extra = {}) => call(env, `/god/players/${id}/role`, { method: 'POST', headers: { ...JSON_H, ...headers }, body: JSON.stringify(body), ...extra });
const meRole = async (env, token) => (await (await call(env, '/players/me', { headers: bearer(token) })).json()).role;

// --- The whole flow on a database that already has the columns.
{
  const { db, players } = makeDb();
  const env = { APP_BASE: '/never', INVITE_MODE: 'public', ASSETS_KV: KV, DB: db, GOD_ADMIN_PASSWORD: PASSWORD };
  const A = 'role-test-player-a1', B = 'role-test-player-b1', C = 'role-test-player-c1';
  const tokA = await register(env, A);
  const tokB = await register(env, B);
  const tokC = await register(env, C);
  const admin = { cookie: await adminCookie(env) };

  // Default role, and a role in the register body is ignored.
  assert.equal(await meRole(env, tokA), 'beta_player', 'new players get beta_player (the client cannot ask for super_god)');
  assert.equal((await call(env, '/players/me')).status, 401, 'me needs a token');
  assert.equal((await call(env, '/players/me', { headers: bearer('not-a-real-token') })).status, 401, 'bad token');
  const me = await (await call(env, '/players/me', { headers: bearer(tokA) })).json();
  assert.deepEqual(Object.keys(me).sort(), ['ok', 'playerId', 'role'], 'me exposes id and role only');
  assert.equal(JSON.stringify(me).includes(tokA), false, 'no token in the reply');

  // A plain player may call GET /me (to read actions) but cannot reach other god endpoints, nor escalate.
  assert.equal((await call(env, '/god/me')).status, 401, 'anonymous god/me');
  assert.equal((await call(env, '/god/players')).status, 401, 'anonymous list');
  const pMe = await call(env, '/god/me', { headers: bearer(tokA) });
  assert.equal(pMe.status, 200, 'player may call /me');
  const pMeBody = await pMe.json();
  assert.equal(pMeBody.role, 'beta_player');
  assert.equal(pMeBody.actions.includes('admin:access'), false, 'player has no admin:access');
  assert.equal(JSON.stringify(pMeBody).includes(tokA), false, 'no token in /me');
  for (const [method, path] of [['GET', '/god/players'], ['GET', '/god/dashboard'], ['GET', '/god/modules'], ['GET', '/god/snapshots'], ['GET', '/god/events']]) {
    const res = await call(env, path, { method, headers: bearer(tokA) });
    assert.equal(res.status, 403, `${method} ${path} as player`);
    assert.equal((await res.json()).error, 'forbidden');
  }
  assert.equal((await call(env, '/god/snapshots', { method: 'POST', headers: { ...JSON_H, ...bearer(tokA) }, body: JSON.stringify({ document: { a: 1 } }) })).status, 403, 'player cannot make snapshots');
  assert.equal((await roleCall(env, bearer(tokA), A, { role: 'god' })).status, 403, 'player cannot promote self');
  assert.equal((await roleCall(env, bearer(tokA), A, { role: 'super_god' })).status, 403, 'player cannot make self super god');
  assert.equal((await roleCall(env, bearer(tokA), B, { role: 'god' })).status, 403, 'player cannot promote others');
  const patch = await call(env, `/players/${A}`, { method: 'PATCH', headers: { ...JSON_H, ...bearer(tokA) }, body: JSON.stringify({ nickname: 'x-nick', role: 'super_god' }) });
  assert.equal(patch.status, 200);
  assert.equal(await meRole(env, tokA), 'beta_player', 'PATCH cannot set a role');
  for (const path of ['/players/me', '/players/me/role', `/players/${A}/role`]) {
    const res = await call(env, path, { method: 'PUT', headers: { ...JSON_H, ...bearer(tokA) }, body: JSON.stringify({ role: 'god' }) });
    assert.ok(res.status >= 400, `no self-service role endpoint ${path}`);
    assert.equal(await meRole(env, tokA), 'beta_player');
  }
  assert.equal((await call(env, '/god/players', { headers: { cookie: 'nes_god=1.forged' } })).status, 401, 'forged cookie');

  // Cross-site writes are refused before anything else.
  const xsite = await roleCall(env, admin, A, { role: 'god' }, { headers: { ...JSON_H, ...admin, origin: 'https://evil.example' } });
  assert.equal(xsite.status, 403);
  assert.equal(await meRole(env, tokA), 'beta_player');

  // The password session lists roles and promotes.
  const listed = await (await call(env, '/god/players', { headers: admin })).json();
  assert.ok(listed.players.length === 3 && listed.players.every((p) => p.role === 'beta_player'), 'list shows role');
  assert.ok(listed.players.every((p) => 'line_linked' in p), 'list shows LINE link');
  const me0 = await (await call(env, '/god/me', { headers: admin })).json();
  assert.deepEqual([me0.role, me0.via], ['super_god', 'password'], 'password session is super god');
  assert.equal((await roleCall(env, admin, A, { role: 'root' })).status, 400, 'bad role');
  assert.equal((await roleCall(env, admin, 'role-test-missing-1', { role: 'god' })).status, 404, 'unknown player');
  assert.equal((await roleCall(env, admin, 'bad id', { role: 'god' })).status, 400, 'bad id');
  assert.equal((await call(env, `/god/players/${A}/role`, { method: 'POST', headers: { ...JSON_H, ...admin }, body: '{nope' })).status, 400, 'bad json');
  const promoted = await roleCall(env, admin, A, { role: 'god' });
  assert.equal(promoted.status, 200);
  const pj = await promoted.json();
  assert.deepEqual([pj.role, pj.previous, pj.changed], ['god', 'beta_player', true]);
  assert.equal(players.get(A).role_updated_by, 'password', 'audit: who');
  assert.ok(Math.abs(players.get(A).role_updated_at - Date.now()) < 5000, 'audit: when');
  assert.equal(await meRole(env, tokA), 'god', 'player now sees role god');
  assert.equal((await (await roleCall(env, admin, A, { role: 'god' })).json()).changed, false, 'same role is a no-op');

  // A god: all admin APIs except role grant/revoke and the role audit.
  const gme = await (await call(env, '/god/me', { headers: bearer(tokA) })).json();
  assert.deepEqual([gme.role, gme.via, gme.playerId, gme.bootstrapEligible], ['god', 'token', A, true]);
  const snap = await call(env, '/god/snapshots', { method: 'POST', headers: { ...JSON_H, ...bearer(tokA) }, body: JSON.stringify({ ttl: '1h', document: { page: { title: 't' } } }) });
  assert.equal(snap.status, 200, 'god can share a snapshot');
  for (const path of ['/god/players', '/god/dashboard', '/god/snapshots']) {
    assert.equal((await call(env, path, { headers: bearer(tokA) })).status, 200, `GET ${path} as god`);
  }
  // 0.8.2: no Wish table yet -> the nav badge count is null, not an error.
  assert.equal((await (await call(env, '/god/dashboard', { headers: admin })).json()).unreadWishes, null, 'dashboard unreadWishes without a wish table');
  // 0.8.2: player filters echo back; unknown filters fall back to all.
  for (const [q, want] of [['god', 'god'], ['line', 'line'], ['unlinked', 'unlinked'], ['new', 'new'], ['evil', 'all']]) {
    const res = await call(env, `/god/players?filter=${q}`, { headers: admin });
    assert.equal(res.status, 200, `filter ${q}`);
    assert.equal((await res.json()).filter, want, `filter ${q} echo`);
  }
  const sortDefault = await (await call(env, '/god/players', { headers: admin })).json();
  assert.equal(sortDefault.sort, 'last_seen', 'default sort');
  for (const [q, want] of [['created', 'created'], ['runs', 'runs'], ['best', 'best'], ['last_seen', 'last_seen'], ['evil', 'last_seen']]) {
    const res = await call(env, `/god/players?sort=${q}`, { headers: admin });
    assert.equal(res.status, 200, `sort ${q}`);
    assert.equal((await res.json()).sort, want, `sort ${q} echo`);
  }
  assert.equal((await roleCall(env, bearer(tokA), B, { role: 'god' })).status, 403, 'god cannot promote others');
  assert.equal((await call(env, '/god/roles/audit', { headers: bearer(tokA) })).status, 403, 'god cannot read the audit');
  assert.equal(await meRole(env, tokB), 'beta_player');

  // Demote.
  const demoted = await roleCall(env, admin, A, { role: 'player' });
  assert.equal((await demoted.json()).role, 'player');
  assert.equal(await meRole(env, tokA), 'player');
  const demotedMe = await (await call(env, '/god/me', { headers: bearer(tokA) })).json();
  assert.equal(demotedMe.role, 'player', 'demoted player still reaches /me');
  assert.equal(demotedMe.actions.includes('admin:access') || demotedMe.actions.includes('god_pet:use'), false, 'demoted player loses God actions at once');
  assert.equal((await call(env, '/god/dashboard', { headers: bearer(tokA) })).status, 403, 'demoted player cannot open admin APIs');

  // Unclaimed players cannot hold a role (their id is public on the leaderboard).
  players.set('role-test-unclaimed1', { nickname: 'u', token_hash: null });
  const un = await roleCall(env, admin, 'role-test-unclaimed1', { role: 'god' });
  assert.equal(un.status, 409);
  assert.equal((await un.json()).error, 'not-registered');

  // super_god is designated only through the password session.
  assert.equal((await roleCall(env, admin, B, { role: 'super_god' })).status, 200, 'password session designates a super god');
  assert.equal(await meRole(env, tokB), 'super_god');
  const sme = await (await call(env, '/god/me', { headers: bearer(tokB) })).json();
  assert.deepEqual([sme.role, sme.via], ['super_god', 'token']);
  assert.equal((await call(env, '/god/players', { headers: bearer(tokB) })).status, 200, 'super god player reaches admin API');
  assert.equal((await roleCall(env, bearer(tokB), C, { role: 'god' })).status, 200, 'super god player promotes to god');
  assert.equal(players.get(C).role_updated_by, B, 'audit: super god player id');
  assert.equal((await roleCall(env, bearer(tokB), C, { role: 'player' })).status, 200, 'and demotes');
  const granted = await roleCall(env, bearer(tokB), C, { role: 'super_god' });
  assert.equal(granted.status, 200, 'a super god player may designate another');
  assert.equal(await meRole(env, tokC), 'super_god');
  assert.equal((await roleCall(env, bearer(tokB), C, { role: 'player', confirmSuperGod: true })).status, 200, 'and may demote them with confirmation');
  assert.equal(await meRole(env, tokC), 'player');
  const self = await roleCall(env, bearer(tokB), B, { role: 'player', confirmSuperGod: true });
  assert.equal(self.status, 403);
  assert.equal((await self.json()).error, 'self-change', 'cannot change own super god away');
  assert.equal(await meRole(env, tokB), 'super_god');
  const noConfirm = await roleCall(env, admin, B, { role: 'god' });
  assert.equal(noConfirm.status, 409);
  assert.equal((await noConfirm.json()).error, 'confirm-required');
  assert.equal(await meRole(env, tokB), 'super_god');
  assert.equal((await roleCall(env, admin, C, { role: 'super_god' })).status, 200, 'keep a second super god so B is not the last');
  assert.equal((await roleCall(env, admin, B, { role: 'god', confirmSuperGod: true })).status, 200, 'password session demotes with confirmation');
  assert.equal(await meRole(env, tokB), 'god');
  assert.equal((await call(env, '/god/players', { headers: bearer(tokB) })).status, 200, 'demoted to god still reaches admin API');
  assert.equal((await roleCall(env, bearer(tokB), C, { role: 'god' })).status, 403, 'demoted to god cannot grant roles');

  // Detail shows role + audit; a bad password session stays out.
  const detail = await (await call(env, `/god/players/${B}`, { headers: admin })).json();
  assert.equal(detail.player.role, 'god');
  assert.equal(detail.player.role_updated_by, 'password');
  assert.equal(JSON.stringify(detail).includes('token_hash'), false, 'no token hash in detail');
}

// --- A database from before the feature heals itself and keeps working.
{
  const { db, state } = makeDb({ legacy: true });
  const env = { APP_BASE: '/never', INVITE_MODE: 'public', ASSETS_KV: KV, DB: db, GOD_ADMIN_PASSWORD: PASSWORD };
  const A = 'role-legacy-player-a1';
  const tok = await register(env, A);
  assert.equal(state.columns, false, 'registering does not need the columns');
  assert.equal(await meRole(env, tok), 'beta_player', 'legacy registered rows are healed to beta_player');
  assert.equal(state.columns, true, 'columns were added on first role read');
  const first = state.alters;
  assert.equal(await meRole(env, tok), 'beta_player');
  assert.equal(state.alters, first, 'no more ALTERs afterwards');
  const admin = { cookie: await adminCookie(env) };
  assert.equal((await roleCall(env, admin, A, { role: 'god' })).status, 200);
  assert.equal(await meRole(env, tok), 'god');
}

// --- No password configured: token roles still gate, and the password path stays closed.
{
  const { db } = makeDb();
  const env = { APP_BASE: '/never', INVITE_MODE: 'public', ASSETS_KV: KV, DB: db };
  assert.equal((await call(env, '/god/me')).status, 503, 'not configured');
}

// --- Bootstrap: a god may self-promote only while no super god exists.
{
  const { db, audit } = makeDb();
  const env = { APP_BASE: '/never', INVITE_MODE: 'public', ASSETS_KV: KV, DB: db, GOD_ADMIN_PASSWORD: PASSWORD };
  const G = 'role-boot-god-0001', O = 'role-boot-god-0002';
  const tokG = await register(env, G);
  const tokO = await register(env, O);
  const admin = { cookie: await adminCookie(env) };
  assert.equal((await roleCall(env, admin, G, { role: 'god' })).status, 200);
  assert.equal((await roleCall(env, admin, O, { role: 'god' })).status, 200);
  const me = await (await call(env, '/god/me', { headers: bearer(tokG) })).json();
  assert.equal(me.bootstrapEligible, true, 'bootstrap is open');
  const boot = await call(env, '/god/bootstrap-super', { method: 'POST', headers: { ...JSON_H, ...bearer(tokG) }, body: '{}' });
  assert.equal(boot.status, 200, 'god may self-promote once');
  const bj = await boot.json();
  assert.equal(bj.role, 'super_god');
  assert.equal(bj.bootstrap, true);
  assert.equal(await meRole(env, tokG), 'super_god');
  assert.equal((await call(env, '/god/players', { headers: bearer(tokG) })).status, 200, 'bootstrapped super god reaches admin');
  assert.equal((await (await call(env, '/god/me', { headers: bearer(tokO) })).json()).bootstrapEligible, false, 'path closed');
  const late = await call(env, '/god/bootstrap-super', { method: 'POST', headers: { ...JSON_H, ...bearer(tokO) }, body: '{}' });
  assert.equal(late.status, 403, 'second god cannot bootstrap');
  assert.ok(audit.some((row) => row.reason === 'bootstrap' && row.player_id === G && row.actor_id === G), 'audit records bootstrap');
  const log = await (await call(env, '/god/roles/audit', { headers: bearer(tokG) })).json();
  assert.equal(log.ok, true);
  assert.ok(log.grants.some((row) => row.reason === 'bootstrap' && row.player_id === G), 'super god can read the audit');
  assert.equal((await call(env, '/god/roles/audit', { headers: bearer(tokO) })).status, 403, 'god cannot read the audit');
  const text = JSON.stringify(log);
  assert.equal(text.includes(tokG) || text.includes(tokO), false, 'audit JSON has no player tokens');
}

// --- Release seed appoints the unique 1eebd11c prefix once, and does not re-appoint later.
{
  const { db, players, audit, meta } = makeDb();
  const env = { APP_BASE: '/never', INVITE_MODE: 'public', ASSETS_KV: KV, DB: db, GOD_ADMIN_PASSWORD: PASSWORD };
  const id = '1eebd11c-seed-player-01';
  const tok = await register(env, id);
  assert.equal(await meRole(env, tok), 'beta_player');
  const me = await (await call(env, '/god/me', { headers: bearer(tok) })).json();
  assert.deepEqual([me.role, me.via], ['super_god', 'token'], 'seed appoints on first god API call');
  assert.equal(players.get(id).role_updated_by, 'seed');
  assert.ok(audit.some((row) => row.reason === 'seed' && row.player_id === id && row.actor_id === 'seed'));
  assert.ok(String(meta.get('seed_super_god_1eebd11c') || '').startsWith('appointed:'), 'seed meta recorded');
  const admin = { cookie: await adminCookie(env) };
  const spare = 'role-seed-spare-00000001';
  await register(env, spare);
  assert.equal((await roleCall(env, admin, spare, { role: 'super_god' })).status, 200, 'keep a second super god so the seed player is not the last');
  assert.equal((await roleCall(env, admin, id, { role: 'god', confirmSuperGod: true })).status, 200);
  assert.equal(await meRole(env, tok), 'god');
  await call(env, '/god/me', { headers: bearer(tok) });
  assert.equal(await meRole(env, tok), 'god', 'seed does not re-appoint after it has run');
}

// --- Two prefix matches: skip and never appoint either.
{
  const { db, meta } = makeDb();
  const env = { APP_BASE: '/never', INVITE_MODE: 'public', ASSETS_KV: KV, DB: db, GOD_ADMIN_PASSWORD: PASSWORD };
  const tok1 = await register(env, '1eebd11c-one-aaaaaaa1');
  await register(env, '1eebd11c-two-bbbbbbb2');
  assert.equal((await call(env, '/god/me')).status, 401);
  assert.equal(meta.get('seed_super_god_1eebd11c'), 'skip-ambiguous', 'two prefix matches are not appointed');
  assert.equal(await meRole(env, tok1), 'beta_player');
}

// --- No prefix match: skip and do not appoint a later match.
{
  const { db, meta } = makeDb();
  const env = { APP_BASE: '/never', INVITE_MODE: 'public', ASSETS_KV: KV, DB: db, GOD_ADMIN_PASSWORD: PASSWORD };
  assert.equal((await call(env, '/god/me')).status, 401);
  assert.equal(meta.get('seed_super_god_1eebd11c'), 'skip-missing', 'no prefix match is skipped, not retried');
  const tok = await register(env, '1eebd11c-late-player-01');
  assert.equal(await meRole(env, tok), 'beta_player');
  await call(env, '/god/me', { headers: bearer(tok) });
  assert.equal(await meRole(env, tok), 'beta_player', 'a later prefix match is not appointed after skip-missing');
  assert.equal(meta.get('seed_super_god_1eebd11c'), 'skip-missing');
}

// --- Last remaining super_god cannot be demoted (lockout guard).
{
  const { db } = makeDb();
  const env = { APP_BASE: '/never', INVITE_MODE: 'public', ASSETS_KV: KV, DB: db, GOD_ADMIN_PASSWORD: PASSWORD };
  const tok = await register(env, 'p-last-super-00000001');
  const admin = { cookie: await adminCookie(env) };
  const id = 'p-last-super-00000001';
  assert.equal((await roleCall(env, admin, id, { role: 'super_god' })).status, 200);
  assert.equal(await meRole(env, tok), 'super_god');
  const denied = await roleCall(env, admin, id, { role: 'god', confirmSuperGod: true });
  assert.equal(denied.status, 409, 'last super god is protected');
  assert.equal((await denied.json()).error, 'last-super-god');
  assert.equal(await meRole(env, tok), 'super_god', 'role unchanged');
}

// --- A player bearer is enough for GET /god/me; the admin password secret is not required.
{
  const { db } = makeDb();
  const env = { APP_BASE: '/never', INVITE_MODE: 'public', ASSETS_KV: KV, DB: db };
  const tok = await register({ APP_BASE: '/never', INVITE_MODE: 'public', ASSETS_KV: KV, DB: db, GOD_ADMIN_PASSWORD: PASSWORD }, 'role-me-token-only-01');
  const res = await call(env, '/god/me', { headers: bearer(tok) });
  assert.equal(res.status, 200, 'token /me does not need the admin password');
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.role, 'beta_player');
  assert.equal(JSON.stringify(body).includes(tok), false, 'token is not returned');
}

// --- Warm GET /god/me is a token lookup (and maybe a super-god exists check), not table-heal.
{
  const { db, state } = makeDb();
  const env = { APP_BASE: '/never', INVITE_MODE: 'public', ASSETS_KV: KV, DB: db, GOD_ADMIN_PASSWORD: PASSWORD };
  const tok = await register(env, 'role-me-perf-player01');
  const admin = { cookie: await adminCookie(env) };
  assert.equal((await roleCall(env, admin, 'role-me-perf-player01', { role: 'god' })).status, 200);
  await call(env, '/god/me', { headers: bearer(tok) });
  state.prepares = 0;
  const res = await call(env, '/god/me', { headers: bearer(tok) });
  assert.equal(res.status, 200);
  assert.ok(state.prepares <= 3, `warm /me issued ${state.prepares} D1 prepares, expected at most 3`);
}

// --- a_god (0.10.0): NES_A_GOD_IDS lists full player ids that resolve to a_god; never stored, never grantable.
{
  const { db, players } = makeDb();
  const A = 'agod0000-1111-2222-3333-444455556666';
  const base = { APP_BASE: '/never', INVITE_MODE: 'public', ASSETS_KV: KV, DB: db, GOD_ADMIN_PASSWORD: PASSWORD };
  const env = { ...base, NES_A_GOD_IDS: ` ${A} , agod0000 ,bad id!` };
  const tA = await register(env, A);
  const tS = await register(env, 'agod-super-player01');
  const tG = await register(env, 'agod-god-player0001');
  await register(env, 'agod-plain-player01');
  players.get('agod-super-player01').role = 'super_god';
  players.get('agod-god-player0001').role = 'god';
  assert.equal(players.get(A).role ?? 'player', 'beta_player', 'a_god is not written to D1');
  assert.equal(await meRole(env, tA), 'a_god', 'GET /players/me resolves a_god from the env');
  const me = await (await call(env, '/god/me', { headers: bearer(tA) })).json();
  assert.equal(me.role, 'a_god');
  assert.ok(me.actions.includes('rbac:manage') && me.actions.includes('users:set_role'), 'a_god holds every super_god action');
  // The prefix entry `agod0000` is ignored (full ids only).
  assert.equal(await meRole(env, await register(env, 'agod0000')), 'beta_player', 'a prefix entry never matches');
  // Without the env var nothing changes.
  assert.equal(await meRole(base, tA), 'beta_player', 'missing NES_A_GOD_IDS: no a_god');
  assert.equal(await meRole({ ...base, NES_A_GOD_IDS: '' }, tA), 'beta_player', 'empty NES_A_GOD_IDS: no a_god');
  // a_god is the only one who grants / revokes god and super_god once configured.
  let r = await roleCall(env, bearer(tS), 'agod-plain-player01', { role: 'god' });
  assert.equal(r.status, 403); assert.equal((await r.json()).error, 'a-god-only');
  r = await roleCall(env, { cookie: await adminCookie(env) }, 'agod-god-player0001', { role: 'player' });
  assert.equal(r.status, 403, 'password session (super_god) cannot demote a god while an a_god is set');
  r = await roleCall(env, bearer(tA), 'agod-plain-player01', { role: 'super_god' });
  assert.equal(r.status, 200); assert.equal(players.get('agod-plain-player01').role, 'super_god');
  r = await roleCall(env, bearer(tA), 'agod-plain-player01', { role: 'god', confirmSuperGod: true });
  assert.equal(r.status, 200); assert.equal(players.get('agod-plain-player01').role, 'god');
  r = await roleCall(env, bearer(tA), 'agod-god-player0001', { role: 'player' });
  assert.equal(r.status, 200); assert.equal(players.get('agod-god-player0001').role, 'player');
  // Nobody can grant a_god, and nobody can change an a_god's role.
  r = await roleCall(env, bearer(tA), 'agod-plain-player01', { role: 'a_god' });
  assert.equal(r.status, 400); assert.equal((await r.json()).error, 'bad-role');
  r = await roleCall(env, bearer(tS), A, { role: 'player' });
  assert.equal(r.status, 403); assert.equal((await r.json()).error, 'a-god-locked');
  r = await roleCall(env, bearer(tA), A, { role: 'god' });
  assert.equal(r.status, 403, 'an a_god cannot change itself');
  // A hand-edited players.role = 'a_god' is not honoured.
  players.get('agod-god-player0001').role = 'a_god';
  assert.equal(await meRole(env, tG), 'player', 'stored a_god reads as player');
  // Player list and detail show the resolved role.
  const detail = await (await call(env, `/god/players/${A}`, { headers: bearer(tA) })).json();
  assert.equal(detail.player.role, 'a_god');
}

console.log('roles HTTP: default role, GET /players/me, promote/demote, escalation, bootstrap, seed and heal passed');
