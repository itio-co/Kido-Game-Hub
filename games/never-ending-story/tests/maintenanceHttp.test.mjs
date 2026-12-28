// Write freeze for the D1 move (NES_MAINTENANCE="1"): everything except GET/HEAD /api/health answers 503 maintenance
// without touching D1, and the cron skips. Unset or any other value leaves behaviour unchanged.
import assert from 'node:assert/strict';
import { rolldown } from 'rolldown';

const bundle = await rolldown({ input: './worker/index.ts' });
const { output } = await bundle.generate({ format: 'esm' });
await bundle.close();
const worker = (await import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'))).default;

let dbTouched = 0;
const db = { prepare() { dbTouched++; throw new Error('no D1 in this test'); }, batch() { dbTouched++; throw new Error('no D1'); }, exec() { dbTouched++; throw new Error('no D1'); } };
const assets = { fetch: async () => new Response('<html><head></head>ok</html>', { headers: { 'content-type': 'text/html' } }) };
const mk = (extra) => ({ APP_BASE: '/never', ASSETS_KV: { get: async () => null, getWithMetadata: async () => ({ value: null, metadata: null }) }, ASSETS: assets, DB: db, ...extra });
const call = (env, path, method = 'GET') => worker.fetch(new Request('https://games.itio.space/never' + path, { method }), env);

const frozen = mk({ NES_MAINTENANCE: '1' });
for (const [path, method] of [['/api/health', 'GET'], ['/api/health', 'HEAD']]) {
  const res = await call(frozen, path, method);
  assert.equal(res.status, 200, path + ' ' + method + ' stays up');
}
for (const [path, method] of [['/', 'GET'], ['/index.html', 'GET'], ['/god', 'GET'], ['/api/rules', 'GET'], ['/api/wheel/spin', 'POST'], ['/api/players/me/state', 'PUT'], ['/s/abcdefg', 'GET'], ['/r/abcdefg', 'GET'], ['/c/abcdef', 'GET'], ['/api/health', 'POST']]) {
  const res = await call(frozen, path, method);
  assert.equal(res.status, 503, path + ' ' + method + ' is frozen');
  assert.equal(res.headers.get('cache-control'), 'no-store');
  if (method !== 'HEAD') assert.deepEqual(await res.json(), { ok: false, error: 'maintenance' });
}
assert.equal(dbTouched, 0, 'frozen requests never reach D1');
await worker.scheduled({}, frozen);
assert.equal(dbTouched, 0, 'frozen cron never reaches D1');

for (const extra of [{}, { NES_MAINTENANCE: '0' }, { NES_MAINTENANCE: '' }]) {
  const env = mk(extra);
  assert.equal((await call(env, '/api/health')).status, 200);
  const page = await call(env, '/');
  assert.equal(page.status, 200, 'off by default: app shell served ' + JSON.stringify(extra));
  const rules = await call(env, '/api/rules');
  assert.notEqual(rules.status, 503, 'off by default: API not frozen ' + JSON.stringify(extra));
}
console.log('maintenanceHttp ok');
