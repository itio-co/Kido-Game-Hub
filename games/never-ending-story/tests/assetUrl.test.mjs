// Versioned public-asset URLs: `node tests/assetUrl.test.mjs`.
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, mkdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import {
  assetCacheControl,
  assetManifestPlugin,
  buildAssetManifest,
  contentHash,
  normalizeAssetPath,
  shouldVersionPrecache,
} from '../scripts/assetManifest.mjs';
import { generatePrecache, renderServiceWorker } from '../scripts/precache.mjs';

const base = new URL('../', import.meta.url);
const src = await readFile(new URL('src/lib/assetUrl.ts', base), 'utf8');
const js = ts.transpileModule(
  src.replace('import.meta.env.BASE_URL', JSON.stringify('/never/')),
  { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } },
).outputText;
const href = `data:text/javascript;base64,${Buffer.from(js).toString('base64')}`;
const { withVersion, normalizeAssetPath: normTs } = await import(href);

assert.equal(normalizeAssetPath('/img/player-room-wide.jpg'), 'img/player-room-wide.jpg');
assert.equal(normalizeAssetPath('./data/player-room.json'), 'data/player-room.json');
assert.equal(normTs('/img/foo.jpg'), 'img/foo.jpg');

assert.equal(withVersion('/never/', 'img/player-room-wide.jpg'), '/never/img/player-room-wide.jpg');
assert.equal(
  withVersion('/never/', '/img/player-room-wide.jpg', { 'img/player-room-wide.jpg': 'abc12345' }),
  '/never/img/player-room-wide.jpg?v=abc12345',
);
assert.equal(
  withVersion('./', 'data/player-room.json', { 'data/player-room.json': 'deadbeef' }),
  './data/player-room.json?v=deadbeef',
);
// A different file keeps its own hash; a change to one path must not reuse another.
const hashes = { 'img/a.jpg': 'aaaaaaaa', 'img/b.jpg': 'bbbbbbbb' };
assert.equal(withVersion('./', 'img/a.jpg', hashes), './img/a.jpg?v=aaaaaaaa');
assert.equal(withVersion('./', 'img/b.jpg', hashes), './img/b.jpg?v=bbbbbbbb');
const hashes2 = { ...hashes, 'img/a.jpg': 'cccccccc' };
assert.equal(withVersion('./', 'img/a.jpg', hashes2), './img/a.jpg?v=cccccccc');
assert.equal(withVersion('./', 'img/b.jpg', hashes2), './img/b.jpg?v=bbbbbbbb');

const publicDir = fileURLToPath(new URL('public/', base));
const manifest = await buildAssetManifest(publicDir);
assert.ok(manifest['img/player-room-wide.jpg']);
assert.equal(manifest['img/player-room-wide.jpg'].length, 8);
const roomBuf = await readFile(new URL('public/img/player-room-wide.jpg', base));
assert.equal(manifest['img/player-room-wide.jpg'], contentHash(roomBuf));
assert.ok(manifest['data/player-room.json']);
assert.ok(Object.keys(manifest).some((k) => k.startsWith('img/typist/stock/')));

assert.equal(assetCacheControl('/img/player-room-wide.jpg', true), 'public, max-age=31536000, immutable');
assert.equal(assetCacheControl('/img/player-room-wide.jpg', false), 'public, max-age=3600');
assert.equal(assetCacheControl('/assets/main.js', false), 'public, max-age=31536000, immutable');
assert.equal(assetCacheControl('/index.html', true), 'no-cache');
assert.equal(assetCacheControl('/sw.js', true), 'no-cache');
assert.equal(shouldVersionPrecache('img/player-room-wide.jpg'), true);
assert.equal(shouldVersionPrecache('index.html'), false);

const dir = await mkdtemp(path.join(tmpdir(), 'nes-precache-'));
try {
  const imgDir = path.join(dir, 'img');
  await mkdir(imgDir);
  const payload = Buffer.from('fake-room-bytes');
  await writeFile(path.join(imgDir, 'player-room-wide.jpg'), payload);
  await writeFile(path.join(dir, 'index.html'), '<!doctype html>');
  const { urls } = await generatePrecache(dir);
  const hashed = `./img/player-room-wide.jpg?v=${contentHash(payload)}`;
  assert.ok(urls.includes(hashed), urls.join(','));
  assert.ok(urls.includes('./index.html'), 'index.html stays unversioned');
  const sw = await readFile(path.join(dir, 'sw.js'), 'utf8');
  assert.ok(sw.includes(hashed));
  assert.match(sw, /async function fromCacheOrNetwork\(request\) \{\s*const cached = await caches\.match\(request\);/);
  assert.doesNotMatch(sw, /fromCacheOrNetwork\(request\) \{\s*const cached = await caches\.match\(request, \{ ignoreSearch: true \}\)/);
} finally {
  await rm(dir, { recursive: true, force: true });
}

const swSrc = renderServiceWorker('test', ['./img/x.jpg?v=1']);
assert.ok(swSrc.includes("!url.searchParams.has('v')"));
assert.ok(swSrc.includes(".webmanifest"), 'SW bypasses the web manifest so WebAPK updates see live orientation');
assert.match(swSrc, /file\.endsWith\('\.webmanifest'\)/);
assert.doesNotMatch(swSrc, /file === 'manifest\.webmanifest' \|\| file\.endsWith\('\.webmanifest'\)\) \{[^}]*respondWith/, 'manifest is not intercepted');



{
  const dir = await mkdtemp(path.join(tmpdir(), 'nes-precache-manifest-'));
  try {
    await writeFile(path.join(dir, 'index.html'), '<!doctype html>');
    await writeFile(path.join(dir, 'manifest.webmanifest'), '{"orientation":"any"}');
    const { urls, cacheId } = await generatePrecache(dir);
    assert.ok(!urls.some((u) => u.includes('manifest.webmanifest')), `manifest must not be precached: ${urls.join(',')}`);
    const sw = await readFile(path.join(dir, 'sw.js'), 'utf8');
    assert.ok(sw.includes('.webmanifest'), 'bypass present in generated SW');
    assert.ok(cacheId, 'cache id');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const plugin = assetManifestPlugin();

plugin.configResolved({ publicDir: publicDir });
const pluginSrc = 'const manifest: Record<string, string> = {}; // nes-asset-manifest\nexport const x = manifest;';
const baked = await plugin.transform(pluginSrc, '/abs/src/lib/assetUrl.ts?t=123');
assert.ok(baked.code.includes('d3441702') || baked.code.includes('"img/player-room-wide.jpg"'), baked.code.slice(0, 200));
assert.ok(!baked.code.includes('= {}; // nes-asset-manifest'));
console.log('ok - asset URL helper, manifest, precache and cache-control');
