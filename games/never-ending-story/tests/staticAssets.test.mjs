// Workers Static Assets path: ASSETS binding first, KV fallback for old hashed chunks, same cache policy.
import assert from 'node:assert/strict';
import { rolldown } from 'rolldown';
const bundle = await rolldown({ input: 'worker/index.ts' });
const { output } = await bundle.generate({ format: 'esm' });
await bundle.close();
const { default: worker } = await import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));

const html = '<html><head><script src="./assets/main-NEW.js"></script></head><body>x</body></html>';
const files = {
  '/never/index.html': [html, 'text/html; charset=utf-8'],
  '/never/god.html': [html, 'text/html; charset=utf-8'],
  '/never/assets/main-NEW.js': ['new()', 'text/javascript; charset=utf-8'],
  '/never/img/a.jpg': ['jpg', 'image/jpeg'],
  '/never/modules.json': ['{"appVersion":"9.9.9","modules":[]}', 'application/json'],
};
const seen = [];
const ASSETS = {
  async fetch(r) {
    const p = new URL(r.url).pathname; seen.push(p);
    const f = files[p];
    if (!f) return new Response('nf', { status: 404 });
    return new Response(f[0], { headers: { 'content-type': f[1], etag: '"e"', 'cache-control': 'public, max-age=0, must-revalidate' } });
  },
};
const kv = {
  async getWithMetadata(key) {
    return key === '/assets/main-OLD.js' ? { value: new TextEncoder().encode('old()').buffer, metadata: { ct: 'application/javascript', h: 'old' } } : { value: null, metadata: null };
  },
  async get() { return null; },
};
const statement = { bind() { return this; }, async first() { return null; }, async run() { return { meta: { changes: 1 } }; }, async all() { return { results: [] }; } };
const env = { APP_BASE: '/never', ASSETS, ASSETS_KV: kv, DB: { prepare() { return statement; } }, GOD_ADMIN_PASSWORD: 'test-only-password' };
const get = (path, init) => worker.fetch(new Request('https://games.itio.space/never' + path, init), env);

let r = await get('/');
assert.equal(r.status, 200);
assert.equal(r.headers.get('cache-control'), 'no-cache');
assert.equal(r.headers.get('etag'), null);
assert.match(await r.text(), /<base href="\/never\/"><meta name="nes-app-base" content="\/never">/);

r = await get('/callback?code=c&state=s');
assert.equal(r.headers.get('cache-control'), 'no-store');
assert.equal(r.headers.get('referrer-policy'), 'no-referrer');

// 0.7.1 share / Challenge Room pages still go through the Worker and read the shell from ASSETS.
for (const page of ['/r/ABC234', '/s/YRXY13C5Z3']) {
  r = await get(page);
  assert.equal(r.status, 200, page);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.match(await r.text(), /nes-app-base/);
}

r = await get('/some/deep/link');
assert.equal(r.status, 200);
assert.match(await r.text(), /nes-app-base/);

r = await get('/assets/main-NEW.js');
assert.equal(await r.text(), 'new()');
assert.equal(r.headers.get('cache-control'), 'public, max-age=31536000, immutable');

r = await get('/img/a.jpg?v=12345678');
assert.equal(r.headers.get('cache-control'), 'public, max-age=31536000, immutable');
r = await get('/img/a.jpg');
assert.equal(r.headers.get('cache-control'), 'public, max-age=3600');

// An old page asks for a chunk the new asset set no longer has: KV still serves it.
r = await get('/assets/main-OLD.js');
assert.equal(r.status, 200);
assert.equal(await r.text(), 'old()');
assert.equal(r.headers.get('cache-control'), 'public, max-age=31536000, immutable');

assert.equal((await get('/missing.png')).status, 404);
assert.equal((await get('/modules.json')).status, 404);

const login = await get('/api/god/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'test-only-password' }) });
const cookie = login.headers.get('set-cookie').split(';')[0];
r = await get('/api/god/modules', { headers: { cookie } });
assert.equal(r.status, 200);
assert.equal((await r.json()).registry.appVersion, '9.9.9');

r = await get('/god/players/x');
assert.equal(r.headers.get('x-frame-options'), 'DENY');
assert.ok((await r.text()).includes('src="/never/assets/main-NEW.js"'));
assert.ok(seen.every((p) => p.startsWith('/never/')));
console.log('staticAssets ok');
