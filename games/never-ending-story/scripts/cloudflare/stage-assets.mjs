#!/usr/bin/env node
// Stage dist/ for Workers Static Assets: files live under the app base (default /never) so the
// edge serves /never/<file> with no Worker invocation, plus a generated _headers file.
// Usage: node scripts/cloudflare/stage-assets.mjs [distDir] [outDir] [base]
import fs from 'node:fs';
import path from 'node:path';

const [dist = 'dist', out = '.assets-stage', base = '/never'] = process.argv.slice(2);
if (!/^\/[a-z0-9/-]+$/i.test(base) || base.endsWith('/')) throw new Error(`bad base ${base}`);
fs.rmSync(out, { recursive: true, force: true });
const root = path.join(out, base);
let n = 0;
let bytes = 0;
let biggest = 0;
(function copy(from, to) {
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    if (e.name.startsWith('.')) continue; // .build-meta.json etc.
    const src = path.join(from, e.name);
    const dst = path.join(to, e.name);
    if (e.isDirectory()) copy(src, dst);
    else if (e.isFile()) {
      fs.mkdirSync(to, { recursive: true });
      fs.copyFileSync(src, dst);
      const size = fs.statSync(src).size;
      n++; bytes += size; biggest = Math.max(biggest, size);
    }
  }
})(dist, root);
// Only asset-first responses use _headers; Worker responses (HTML, API, fallbacks) set their own.
fs.writeFileSync(path.join(out, '_headers'), `${base}/*
  X-Content-Type-Options: nosniff

${base}/assets/*
  ! Cache-Control
  Cache-Control: public, max-age=31536000, immutable

${base}/modules/*
  ! Cache-Control
  Cache-Control: public, max-age=31536000, immutable

${base}/modules/manifest.json
  ! Cache-Control
  Cache-Control: no-cache

${base}/modules/published-games.json
  ! Cache-Control
  Cache-Control: no-cache

${base}/sw.js
  ! Cache-Control
  Cache-Control: no-cache
`);
const MAX_FILES = 20000;
const MAX_BYTES = 25 * 1024 * 1024;
if (n + 1 > MAX_FILES) throw new Error(`${n} files > ${MAX_FILES} (Workers Free limit)`);
if (biggest > MAX_BYTES) throw new Error(`a file is ${biggest} bytes > 25 MiB`);
console.log(JSON.stringify({ out, base, files: n, bytes, biggest }));
