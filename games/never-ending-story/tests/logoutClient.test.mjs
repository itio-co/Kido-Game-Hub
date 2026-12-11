// Local logout helpers: eligibility, storage wipe, identity caches. No tokens printed.
import assert from 'node:assert/strict';
import { rolldown } from 'rolldown';

async function load(input) {
  const bundle = await rolldown({
    input,
    platform: 'neutral',
    // Keep this test off the app graph (cloudSync pulls Svelte). Production still dynamic-imports them.
    external: (id) => id.includes('offlineStats') || id.includes('cloudSync'),
  });
  const { output } = await bundle.generate({ format: 'esm' });
  await bundle.close();
  return import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));
}
const logout = await load('src/lib/logout.ts');

let pass = 0;
const test = async (name, fn) => { await fn(); pass++; console.log('ok -', name); };

function memoryStorage(init = {}) {
  const map = new Map(Object.entries(init));
  return {
    get length() { return map.size; },
    key(i) { return [...map.keys()][i] ?? null; },
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); },
    _map: map,
  };
}

await test('anonymous guests (no LINE link) cannot see Log out', () => {
  assert.equal(logout.isLogoutEligible({ linked: false }, false, true), false);
  assert.equal(logout.isLogoutEligible({ linked: false }, false, false), false);
  assert.equal(logout.isLogoutEligible(undefined, false, true), false);
});

await test('LINE-linked players with a session can log out', () => {
  assert.equal(logout.isLogoutEligible({ linked: true }, false, true), true);
  assert.equal(logout.isLogoutEligible(undefined, true, true), true, 'cached linked while status loads');
  assert.equal(logout.isLogoutEligible({ linked: true }, true, false), false, 'no token, hide');
  assert.equal(logout.isLogoutEligible(null, true, true), false, 'known unlinked/offline without status.linked');
});

await test('clearPlayerStorage drops identity and progress, keeps referral and god login', () => {
  const storage = memoryStorage({
    'nesg.playerToken.v1': 'secret-token-value',
    'nesg.playerId.v1': JSON.stringify({ playerId: 'p-1', nickname: 'A' }),
    'nesg.player.v1': JSON.stringify({ version: 1, player: { prologueSeen: true } }),
    'nesg.streak.v1': '{}',
    'nesg.sync.v1': '{}',
    'nesg.settings.lineLinked': '1',
    'nesg.lineAsk.v1': 'login',
    'nesg.auth.state': '{}',
    'nesg.invite.code': 'KEEP-ME',
    'nesg.share.from': 'FROM-1',
    'nesg.god.passwordSession.v1': 'god-session',
    'nesg.god.stayOut.v1': '1',
    'nesg.rules.v1': '{}',
    'nes-space:dev:never:nesg.playerToken.v1': 'partitioned-token',
    'unrelated': 'stay',
  });
  const removed = logout.clearPlayerStorage(storage);
  assert.ok(removed.includes('nesg.playerToken.v1'));
  assert.equal(storage.getItem('nesg.playerToken.v1'), null);
  assert.equal(storage.getItem('nesg.playerId.v1'), null);
  assert.equal(storage.getItem('nesg.player.v1'), null);
  assert.equal(storage.getItem('nesg.streak.v1'), null);
  assert.equal(storage.getItem('nesg.settings.lineLinked'), null);
  assert.equal(storage.getItem('nesg.invite.code'), 'KEEP-ME');
  assert.equal(storage.getItem('nesg.share.from'), 'FROM-1');
  assert.equal(storage.getItem('nesg.god.passwordSession.v1'), 'god-session');
  assert.equal(storage.getItem('nesg.god.stayOut.v1'), '1');
  assert.equal(storage.getItem('nesg.rules.v1'), '{}');
  assert.equal(storage.getItem('nes-space:dev:never:nesg.playerToken.v1'), null);
  assert.equal(storage.getItem('unrelated'), 'stay');
});

await test('clearIdentityCaches removes API/player entries and leaves static assets', async () => {
  const store = new Map();
  const cache = {
    async keys() { return [...store.keys()].map((url) => new Request(url)); },
    async delete(req) { const url = typeof req === 'string' ? req : req.url; return store.delete(url); },
  };
  store.set('https://games.itio.space/never/api/players/me', 'me');
  store.set('https://games.itio.space/never/index.html', 'html');
  store.set('https://games.itio.space/never/app.js', 'js');
  const caches = {
    async keys() { return ['nesg-test']; },
    async open() { return cache; },
  };
  const n = await logout.clearIdentityCaches(caches);
  assert.equal(n, 1);
  assert.equal(store.has('https://games.itio.space/never/api/players/me'), false);
  assert.equal(store.has('https://games.itio.space/never/index.html'), true);
});

await test('logoutSession revokes, clears local state, then reloads; errors leave state', async () => {
  const storage = memoryStorage({
    'nesg.playerToken.v1': 'secret-token-value',
    'nesg.playerId.v1': 'p-1',
    'nesg.invite.code': 'KEEP-ME',
  });
  globalThis.localStorage = storage;
  let reloads = 0;
  const calls = [];
  const ok = await logout.logoutSession({
    call: async (path, init) => {
      calls.push({ path, method: init.method });
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } });
    },
    reload: () => { reloads += 1; },
  });
  assert.equal(ok, 'ok');
  assert.deepEqual(calls, [{ path: 'players/me/logout', method: 'POST' }]);
  assert.equal(storage.getItem('nesg.playerToken.v1'), null);
  assert.equal(storage.getItem('nesg.invite.code'), 'KEEP-ME');
  assert.equal(storage.getItem('nesg.resumeLogin.v1'), '1', 'next load opens the login step');
  assert.equal(reloads, 1);

  storage.setItem('nesg.playerToken.v1', 'still-here');
  const err = await logout.logoutSession({
    call: async () => new Response(JSON.stringify({ ok: false, error: 'boom' }), { status: 500, headers: { 'content-type': 'application/json' } }),
    reload: () => { reloads += 1; },
  });
  assert.equal(err, 'error');
  assert.equal(storage.getItem('nesg.playerToken.v1'), 'still-here', 'local state kept on server error');
  assert.equal(reloads, 1);

  const gone = await logout.logoutSession({
    call: async () => new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401, headers: { 'content-type': 'application/json' } }),
    reload: () => { reloads += 1; },
  });
  assert.equal(gone, 'ok');
  assert.equal(storage.getItem('nesg.playerToken.v1'), null);
  assert.equal(reloads, 2);

  storage.setItem('nesg.playerToken.v1', 'offline-token');
  const offline = await logout.logoutSession({
    call: async () => null,
    reload: () => { reloads += 1; },
  });
  assert.equal(offline, 'ok', 'offline still signs this device out');
  assert.equal(storage.getItem('nesg.playerToken.v1'), null);
  assert.equal(reloads, 3);
});

console.log(`logoutClient: ${pass} passed`);
