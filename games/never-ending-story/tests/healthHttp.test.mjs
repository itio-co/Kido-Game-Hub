// GET /api/health: the liveness probe for the client circuit breaker. No auth, no database access, never cached.
import assert from 'node:assert/strict';
import { rolldown } from 'rolldown';

const bundle = await rolldown({ input: 'worker/index.ts' });
const { output } = await bundle.generate({ format: 'esm' });
await bundle.close();
const { default: worker } = await import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));

let dbTouched = false;
const env = { APP_BASE: '/never', ASSETS_KV: {}, DB: { prepare() { dbTouched = true; throw new Error('health must not touch D1'); } } };
const call = (path, method = 'GET') => worker.fetch(new Request('https://games.itio.space/never' + path, { method }), env);

const res = await call('/api/health');
assert.equal(res.status, 200);
assert.match(res.headers.get('content-type'), /application\/json/);
assert.equal(res.headers.get('cache-control'), 'no-store');
assert.deepEqual(await res.json(), { ok: true });
assert.equal((await call('/api/health', 'HEAD')).status, 200);
assert.equal((await call('/api/health', 'POST')).status !== 200, true, 'POST is not a probe');
assert.equal(dbTouched, false);
console.log('healthHttp ok');
