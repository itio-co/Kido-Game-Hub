#!/usr/bin/env node
// Copy hashed chunks from the previous release into a Workers Static Assets
// stage folder so old tabs and a cached service worker can still load them.
// Usage:
//   node scripts/cloudflare/merge-old-chunks.mjs [stageDir]
//     [--base /never] [--origin https://games.itio.space]
//     [--prev-manifest path.json]
// Only paths under <base>/assets/ are merged. Existing stage files are kept.
// Never prints secrets. Does not call the Cloudflare API.
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const MAX_BYTES = 25 * 1024 * 1024;
const ASSET_RE = /(?:[\w./-]*\/)?assets\/[A-Za-z0-9][A-Za-z0-9._-]+/g;

function parseArgs(argv) {
  const out = { stage: '.assets-stage', base: '/never', origin: 'https://games.itio.space', prevManifest: null };
  const rest = [...argv];
  if (rest[0] && !rest[0].startsWith('--')) out.stage = rest.shift();
  while (rest.length) {
    const k = rest.shift();
    if (k === '--base') out.base = rest.shift();
    else if (k === '--origin') out.origin = rest.shift();
    else if (k === '--prev-manifest') out.prevManifest = rest.shift();
    else throw new Error(`unknown argument: ${k}`);
  }
  if (!/^\/[a-z0-9/-]+$/i.test(out.base) || out.base.endsWith('/')) throw new Error(`bad base ${out.base}`);
  if (/dev/i.test(out.base)) throw new Error('refusing a dev APP_BASE');
  return out;
}

function assetDir(stage, base) {
  return path.join(stage, base.replace(/^\//, ''), 'assets');
}

function relUrl(base, file) {
  return `${base}/assets/${file}`;
}

function listStageAssets(stage, base) {
  const dir = assetDir(stage, base);
  if (!fs.existsSync(dir)) return new Set();
  return new Set(fs.readdirSync(dir).filter((n) => !n.startsWith('.') && fs.statSync(path.join(dir, n)).isFile()));
}

function pathsFromManifest(file, base) {
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const keys = Array.isArray(raw) ? raw : Object.keys(raw);
  const names = [];
  const prefix = `${base}/assets/`;
  for (const key of keys) {
    const p = String(key);
    if (p.startsWith(prefix)) names.push(p.slice(prefix.length));
    else if (p.startsWith('assets/')) names.push(p.slice('assets/'.length));
  }
  return names;
}

function isAssetFileName(name) {
  return Boolean(name) && !name.includes('..') && !name.includes('/') && !name.includes('\\') && /^[A-Za-z0-9][A-Za-z0-9._-]*[A-Za-z0-9]$/.test(name);
}

function extractAssetNames(text, base) {
  const names = new Set();
  const prefix = `${base}/assets/`;
  const body = String(text);
  for (const m of body.matchAll(ASSET_RE)) {
    const raw = m[0].replace(/^\.\//, '');
    const idx = raw.lastIndexOf('assets/');
    if (idx < 0) continue;
    const name = raw.slice(idx + 'assets/'.length).split(/[?#]/)[0];
    if (isAssetFileName(name)) names.add(name);
  }
  // also catch already-prefixed absolute paths the regex might miss with quotes
  const abs = new RegExp(`${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([A-Za-z0-9._-]+)`, 'g');
  for (const m of body.matchAll(abs)) {
    if (isAssetFileName(m[1])) names.add(m[1]);
  }
  return names;
}

function fetchText(url, limit = MAX_BYTES) {
  return new Promise((resolve, reject) => {
    const lib = url.startsWith('https:') ? https : http;
    const req = lib.get(url, { headers: { accept: '*/*' } }, (res) => {
      const status = res.statusCode || 0;
      const loc = res.headers.location;
      if (status >= 300 && status < 400 && loc) {
        const next = new URL(loc, url);
        if (next.origin !== new URL(url).origin) {
          res.resume();
          reject(new Error(`redirect off origin: ${url}`));
          return;
        }
        res.resume();
        fetchText(next.href, limit).then(resolve, reject);
        return;
      }
      if (status !== 200) {
        res.resume();
        resolve({ ok: false, status, buf: null });
        return;
      }
      const chunks = [];
      let n = 0;
      res.on('data', (c) => {
        n += c.length;
        if (n > limit) {
          req.destroy();
          reject(new Error(`response too large: ${url}`));
          return;
        }
        chunks.push(c);
      });
      res.on('end', () => resolve({ ok: true, status, buf: Buffer.concat(chunks) }));
      res.on('error', reject);
    });
    req.on('error', reject);
    req.setTimeout(20000, () => req.destroy(new Error(`timeout: ${url}`)));
  });
}

async function crawlLive(origin, base) {
  const seeds = [`${base}/`, `${base}/index.html`, `${base}/god.html`, `${base}/modules.json`];
  const seen = new Set();
  const found = new Set();
  const queue = [...seeds];
  while (queue.length) {
    const rel = queue.shift();
    if (seen.has(rel)) continue;
    seen.add(rel);
    const url = origin.replace(/\/$/, '') + rel;
    const res = await fetchText(url);
    if (!res.ok) continue;
    const text = res.buf.toString('utf8');
    for (const name of extractAssetNames(text, base)) {
      if (found.has(name)) continue;
      found.add(name);
      queue.push(`${base}/assets/${name}`);
    }
  }
  return [...found];
}

async function merge(opts) {
  const stage = path.resolve(opts.stage);
  if (!fs.existsSync(stage)) throw new Error(`stage not found: ${stage}`);
  const already = listStageAssets(stage, opts.base);
  let wanted = [];
  if (opts.prevManifest) wanted = pathsFromManifest(opts.prevManifest, opts.base);
  else wanted = await crawlLive(opts.origin, opts.base);
  const missing = wanted.filter((n) => n && !already.has(n));
  const added = [];
  const skipped = [];
  const dir = assetDir(stage, opts.base);
  fs.mkdirSync(dir, { recursive: true });
  const root = path.resolve(dir);
  for (const name of missing) {
    if (name.includes('..') || name.includes('/') || name.includes('\\')) {
      skipped.push(name);
      continue;
    }
    const dest = path.resolve(dir, name);
    if (!dest.startsWith(root + path.sep) && dest !== root) {
      skipped.push(name);
      continue;
    }
    const url = `${opts.origin.replace(/\/$/, '')}${relUrl(opts.base, name)}`;
    const res = await fetchText(url);
    if (!res.ok) {
      skipped.push(name);
      continue;
    }
    fs.writeFileSync(dest, res.buf);
    added.push(name);
  }
  const result = { stage, base: opts.base, origin: opts.origin, already: already.size, wanted: wanted.length, added: added.length, skipped: skipped.length, files: added };
  console.log(JSON.stringify(result));
  return result;
}

const isMain = Boolean(process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href);
if (isMain) {
  merge(parseArgs(process.argv.slice(2))).catch((err) => {
    console.error(String(err && err.message ? err.message : err));
    process.exit(1);
  });
}

export { parseArgs, extractAssetNames, merge };
