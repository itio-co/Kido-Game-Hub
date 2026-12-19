import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { contentHash, shouldVersionPrecache } from './assetManifest.mjs';

async function walk(dir) {
  const out = [];
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(full)));
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

function toRelativeUrl(outDir, file) {
  const rel = path.relative(outDir, file).split(path.sep).join('/');
  return './' + rel.split('/').map(encodeURIComponent).join('/');
}

export function renderServiceWorker(cacheId, urls) {
  return `/* Never Ending Story Game — generated at build time. Do not edit. */
const CACHE = ${JSON.stringify(`nesg-${cacheId}`)};
const PRECACHE = ${JSON.stringify(urls)};

const OFFLINE_ADMIN_HTML = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline</title><body style="font-family:sans-serif;padding:24px"><h1>ออฟไลน์</h1><p>หน้าแอดมินต้องออนไลน์ก่อนจึงจะใช้ได้ กลับไปเล่นเกมต่อได้ที่ <a href="./">หน้าเกม</a></p></body>';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('/sw.js')) return;
  if (url.pathname.includes('/api/')) return; // live API, never cached
  const file = url.pathname.split('/').pop() || '';
  // Web app manifest: never intercept. Chrome's WebAPK updater fetches this URL
  // and must see live trigger fields (including orientation), not a stale cache.
  if (file === 'manifest.webmanifest' || file.endsWith('.webmanifest')) return;
  // Admin page + module registry: always network, never cached.
  if (file === 'god' || file === 'god.html' || file === 'editor' || file === 'editor.html' || file === 'modules.json' || url.pathname.includes('/god/')) {
    // Admin needs the server: say so instead of a bare browser error page when offline.
    if (request.mode === 'navigate') event.respondWith(fetch(request).catch(() => new Response(OFFLINE_ADMIN_HTML, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } })));
    return;
  }
  // LINE login return carries a one-time ?code=: network only, never stored in the cache.
  if (file === 'callback') return;
  // Share landing and OG image: always network, never cached (referral + preview).
  if (url.pathname.includes('/s/') || url.pathname.includes('/r/')) return;
  // HTML / navigations: network-first so a new deploy shows immediately; cache is the offline fallback.
  if (request.mode === 'navigate' || file === '' || file.endsWith('.html')) {
    event.respondWith(networkFirst(request));
    return;
  }
  // Story JSON shares a stable URL. Cache-first kept the previous case-flow.json
  // (no unlocksHouseMap) after the new script loaded, which opened the house-map button.
  if (url.pathname.includes('/data/') && file.endsWith('.json') && !url.searchParams.has('v')) {
    event.respondWith(networkFirst(request));
    return;
  }
  event.respondWith(fromCacheOrNetwork(request));
});

// A stalled connection must not hold the page hostage when a cached copy exists.
const NETWORK_FIRST_TIMEOUT_MS = 4000;

async function networkFirst(request) {
  const cachedCopy = () => caches.match(request, { ignoreSearch: true }).then((hit) => hit || caches.match('./index.html'));
  const known = await cachedCopy();
  try {
    const init = { cache: 'no-store' };
    if (known && typeof AbortSignal !== 'undefined' && AbortSignal.timeout) init.signal = AbortSignal.timeout(NETWORK_FIRST_TIMEOUT_MS);
    const response = await fetch(request, init);
    if (response && response.ok && response.type === 'basic') {
      const copy = response.clone();
      caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
    }
    return response;
  } catch {
    const cached = known || (await cachedCopy());
    if (cached) return cached;
    return new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
}

async function fromCacheOrNetwork(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response && response.ok && response.type === 'basic') {
      const copy = response.clone();
      caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
    }
    return response;
  } catch {
    return new Response('Offline', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
}
`;
}

/** Lab chunks (`lab-*.js` from src/modules/<id>/lab.ts) and `.wasm` files are not precached. */
export function precacheIncludes(base) {
  return !/^lab-[A-Za-z0-9_-]+\.(js|css)$/.test(base) && !base.endsWith('.wasm');
}

export async function generatePrecache(outDir) {
  const files = (await walk(outDir)).filter((file) => {
    const base = path.basename(file);
    // Exclude the web manifest so Chrome's WebAPK update is never served from the SW cache.
    // The admin app (god.html and its entry chunk/css) is online-only and never served from the cache.
    if (/^god-[A-Za-z0-9_-]+\.(js|css)$/.test(base)) return false;
    // The flow editor (editor.html, its entry chunk/css) is God-only and online-only too.
    if (/^editor-[A-Za-z0-9_-]+\.(js|css)$/.test(base) || base === 'editor.html') return false;
    // GOD-only lab games (module tags.isLab): their lab chunk and wasm load on demand, never for players.
    if (!precacheIncludes(base)) return false;
    // God-only Playgrounds (dist/playgrounds/**, e.g. the Kido UI demo with Monaco) load on demand, never for players.
    const relPosix = path.relative(outDir, file).split(path.sep).join('/');
    // Lazy game chunks stay out of the precache. The shared Svelte runtime does not:
    // the host bundle imports it through the import map, so offline play needs those files.
    if (relPosix.startsWith('playgrounds/')) return false;
    if (relPosix.startsWith('modules/') && !relPosix.startsWith('modules/runtime/')) return false;
    return base !== 'sw.js' && base !== 'god.html' && base !== 'modules.json' && !base.endsWith('.webmanifest');
  }).sort();
  const hash = createHash('sha256');
  const urls = [];
  for (const file of files) {
    const rel = path.relative(outDir, file).split(path.sep).join('/');
    const url = toRelativeUrl(outDir, file);
    const buf = await readFile(file);
    const versioned = shouldVersionPrecache(rel) ? `${url}?v=${contentHash(buf)}` : url;
    urls.push(versioned);
    hash.update(versioned);
    hash.update(buf);
  }
  const cacheId = hash.digest('hex').slice(0, 12);
  const swPath = path.join(outDir, 'sw.js');
  await writeFile(swPath, renderServiceWorker(cacheId, urls));
  // Guard: a syntax error in sw.js silently pins every client to the old worker. Fail the build instead.
  try {
    execFileSync(process.execPath, ['--check', swPath], { stdio: 'pipe' });
  } catch (error) {
    throw new Error(`generated sw.js does not parse: ${String(error.stderr ?? error)}`);
  }
  return { cacheId, urls };
}
