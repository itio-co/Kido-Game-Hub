// God SSO over HTTP: GET /me for any authenticated player, token-over-cookie precedence, no secrets.
// Uses test-only passwords and tokens; nothing real is read or printed.
import assert from 'node:assert/strict';
import { rolldown } from 'rolldown';
import { makePolicyState, withPolicySql } from './fixtures/policyDb.mjs';

const bundle = await rolldown({ input: 'worker/index.ts' });
const { output } = await bundle.generate({ format: 'esm' });
await bundle.close();
const { default: worker } = await import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));

const PASSWORD = 'test-only-god-password';

function makeDb() {
  const players = new Map();
  const meta = new Map();
  const policy = makePolicyState();
  function rawStmt(sql) {
    const s = sql.replace(/\s+/g, ' ').trim();
    let args = [];
    return {
      bind(...a) { args = a; return this; },
      async first() {
        if (s.startsWith('SELECT playerId, role FROM players WHERE token_hash=?')) {
          for (const [id, p] of players) if (p.token_hash === args[0]) return { playerId: id, role: p.role ?? 'player' };
          return null;
        }
        
        if (s.startsWith('SELECT role FROM players WHERE playerId=?')) {
          const p = players.get(args[0]);
          return p ? { role: p.role ?? 'player' } : null;
        }

        if (s.startsWith('SELECT token_hash FROM players WHERE playerId=?')) return players.get(args[0]) ? { token_hash: players.get(args[0]).token_hash } : null;
        if (s.startsWith("SELECT 1 AS n FROM players WHERE role='super_god'")) {
          for (const p of players.values()) if ((p.role ?? 'player') === 'super_god') return { n: 1 };
          return null;
        }
        if (s.includes("FROM players WHERE role='super_god'") && /count\(\*\)/.test(s)) {
          let n = 0;
          for (const p of players.values()) if ((p.role ?? 'player') === 'super_god') n += 1;
          return { n };
        }
        if (s.startsWith('SELECT role, (token_hash IS NOT NULL) AS registered FROM players WHERE playerId=?')) {
          const p = players.get(args[0]);
          return p ? { role: p.role ?? 'player', registered: p.token_hash ? 1 : 0 } : null;
        }
        if (s.startsWith('SELECT value FROM god_meta WHERE key=?')) {
          const v = meta.get(args[0]);
          return v == null ? null : { value: v };
        }
        if (s.startsWith('SELECT fails, locked_until FROM god_login')) return null;
        if (s.startsWith('SELECT count(*) n FROM god_wishes')) throw new Error('D1_ERROR: no such table: god_wishes');
        throw new Error('unexpected first: ' + s);
      },
      async all() {
        if (s.startsWith('SELECT playerId, role FROM players WHERE playerId LIKE ?')) return { results: [] };
        throw new Error('unexpected all: ' + s);
      },
      async run() {
        if (s.startsWith('CREATE TABLE IF NOT EXISTS god_login') || s.startsWith('DELETE FROM god_login')) return { meta: { changes: 0 } };
        // Open Beta invites (module invite): tables are created on first use; this fake has no use for them.
        if (/^CREATE (TABLE|INDEX) IF NOT EXISTS/.test(s) || /^ALTER TABLE players ADD COLUMN referred_/.test(s)) return { meta: { changes: 0 } };
        if (s.startsWith('CREATE TABLE IF NOT EXISTS god_meta') || s.startsWith('CREATE TABLE IF NOT EXISTS god_role_audit') || s.startsWith('CREATE INDEX IF NOT EXISTS god_role_audit_at')) return { meta: { changes: 0 } };
        if (s.startsWith('INSERT INTO god_meta')) { meta.set(args[0], args[1]); return { meta: { changes: 1 } }; }
        if (s.startsWith('INSERT INTO god_role_audit')) return { meta: { changes: 1 } };
        if (s.startsWith('INSERT INTO players')) {
          const [id, nickname, token_hash] = args;
          const cur = players.get(id);
          if (!cur) players.set(id, { nickname, token_hash, role: 'player' });
          else if (cur.token_hash == null) cur.token_hash = token_hash;
          return { meta: { changes: 1 } };
        }
        if (s.startsWith('UPDATE players SET role=?')) {
          const [role, at, by, id, was] = args;
          const p = players.get(id);
          if (!p || (p.role ?? 'player') !== was) return { meta: { changes: 0 } };
          Object.assign(p, { role, role_updated_at: at, role_updated_by: by });
          return { meta: { changes: 1 } };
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
  return { players, meta, policy, db: { prepare: withPolicySql(policy, rawStmt), async batch() { return []; } } };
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
  const res = await call(env, '/players/register', { method: 'POST', headers: JSON_H, body: JSON.stringify({ playerId: id, nickname: id.slice(0, 6) }) });
  assert.equal(res.status, 200);
  return (await res.json()).token;
}
const bearer = (token) => ({ authorization: `Bearer ${token}` });

function assertNoSecrets(value, token) {
  const text = JSON.stringify(value);
  assert.equal(/nessa_[A-Za-z0-9]|token_hash|"token":\s*"/i.test(text), false, 'no token fields');
  if (token) assert.equal(text.includes(token), false, 'no live token in the body');
}

{
  const { db, players } = makeDb();
  const env = { APP_BASE: '/never', INVITE_MODE: 'public', ASSETS_KV: KV, DB: db, GOD_ADMIN_PASSWORD: PASSWORD };
  const P = 'sso-test-player-0001';
  const G = 'sso-test-god-0000002';
  const tokP = await register(env, P);
  const tokG = await register(env, G);
  const cookie = await adminCookie(env);
  const admin = { cookie };
  assert.equal((await call(env, `/god/players/${G}/role`, { method: 'POST', headers: { ...JSON_H, ...admin }, body: JSON.stringify({ role: 'god' }) })).status, 200);
  assert.equal(players.get(G).role, 'god');

  assert.equal((await call(env, '/god/me')).status, 401, 'anonymous me');

  // A signed-in player can call GET /me and receive actions, even without admin:access.
  const pMe = await call(env, '/god/me', { headers: bearer(tokP) });
  assert.equal(pMe.status, 200, 'player may call /me');
  const pBody = await pMe.json();
  assert.equal(pBody.ok, true);
  assert.equal(pBody.role, 'beta_player');
  assert.equal(pBody.via, 'token');
  assert.equal(pBody.playerId, P);
  assert.equal(pBody.actions.includes('admin:access'), false, 'player has no admin');
  assert.equal(pBody.actions.includes('god_pet:use'), false, 'player has no pet by default');
  assertNoSecrets(pBody, tokP);
  assert.equal((await call(env, '/god/dashboard', { headers: bearer(tokP) })).status, 403, 'player still cannot open admin APIs');

  // Grant GOD Pet to the player role only — /me shows the action, admin:access stays off.
  const granted = await call(env, '/god/policies', {
    method: 'POST',
    headers: { ...JSON_H, ...admin },
    body: JSON.stringify({
      name: 'Player GOD Pet',
      effect: 'allow',
      subjects: [{ type: 'role', id: 'player' }],
      actions: ['god_pet:use'],
    }),
  });
  assert.equal(granted.status, 201);
  const pPet = await (await call(env, '/god/me', { headers: bearer(tokP) })).json();
  assert.ok(pPet.actions.includes('god_pet:use'), 'player can be granted GOD Pet');
  assert.equal(pPet.actions.includes('admin:access'), false, 'pet is not admin');
  assert.equal((await call(env, '/god/dashboard', { headers: bearer(tokP) })).status, 403, 'pet is not admin access');
  assertNoSecrets(pPet, tokP);

  // Token wins over a live admin cookie: a plain player stays a player.
  const bothPlayer = await call(env, '/god/me', { headers: { ...bearer(tokP), cookie } });
  assert.equal(bothPlayer.status, 200);
  const bothPlayerBody = await bothPlayer.json();
  assert.deepEqual([bothPlayerBody.role, bothPlayerBody.via, bothPlayerBody.playerId], ['beta_player', 'token', P], 'token wins over cookie');
  assertNoSecrets(bothPlayerBody, tokP);
  assert.equal((await call(env, '/god/dashboard', { headers: { ...bearer(tokP), cookie } })).status, 403, 'leftover cookie cannot elevate a player');

  // A god token with the same leftover cookie is still the god player, not the password super_god.
  const bothGod = await (await call(env, '/god/me', { headers: { ...bearer(tokG), cookie } })).json();
  assert.deepEqual([bothGod.role, bothGod.via, bothGod.playerId], ['god', 'token', G], 'god token wins over cookie');
  assert.ok(bothGod.actions.includes('admin:access') && bothGod.actions.includes('god_pet:use'), 'seed god matrix');
  assertNoSecrets(bothGod, tokG);

  // Cookie only is still the password session (break-glass).
  const cookieOnly = await (await call(env, '/god/me', { headers: admin })).json();
  assert.deepEqual([cookieOnly.role, cookieOnly.via, cookieOnly.playerId], ['super_god', 'password', null], 'cookie only');
  assert.ok(cookieOnly.actions.includes('rbac:manage'), 'password session has every action');
  assertNoSecrets(cookieOnly);

  // An invalid bearer falls back to the cookie.
  const stale = await (await call(env, '/god/me', { headers: { authorization: 'Bearer not-a-real-token', cookie } })).json();
  assert.deepEqual([stale.role, stale.via], ['super_god', 'password'], 'invalid bearer falls back to cookie');
  assertNoSecrets(stale);

  // A deny policy hides GOD Pet even for a god, and /me still returns 200.
  const denied = await call(env, '/god/policies', {
    method: 'POST',
    headers: { ...JSON_H, ...admin },
    body: JSON.stringify({
      name: 'Deny GOD Pet for god',
      effect: 'deny',
      subjects: [{ type: 'role', id: 'god' }],
      actions: ['god_pet:use'],
    }),
  });
  assert.equal(denied.status, 201);
  const gDenied = await call(env, '/god/me', { headers: bearer(tokG) });
  assert.equal(gDenied.status, 200, '/me still answers');
  const gDeniedBody = await gDenied.json();
  assert.equal(gDeniedBody.actions.includes('god_pet:use'), false, 'deny hides the pet');
  assert.ok(gDeniedBody.actions.includes('admin:access'), 'other actions remain');
  assertNoSecrets(gDeniedBody, tokG);
}

console.log('god SSO HTTP: /me for any player, token-over-cookie, GOD Pet grant/deny, no secrets passed');
