// Fail if a src module loads a public asset without assetUrl/imageUrl.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const srcRoot = fileURLToPath(new URL('../src/', import.meta.url));
const allow = new Set(['lib/assetUrl.ts', 'lib/imageUrl.ts']);

const banned = [
  /import\.meta\.env\.BASE_URL\}img\//,
  /import\.meta\.env\.BASE_URL\}data\//,
  /import\.meta\.env\.BASE_URL\}showcase\//,
  /import\.meta\.env\.BASE_URL\}models\//,
  /import\.meta\.env\.BASE_URL\}catalog\//,
  /\$\{BASE\}img\//,
  /\$\{BASE\}data\//,
  /\$\{BASE\}showcase\//,
  /\$\{BASE\}models\//,
  /\$\{BASE\}catalog\//,
  /\$\{base\}data\//,
];

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|svelte|js)$/.test(name)) out.push(full);
  }
  return out;
}

const hits = [];
for (const file of walk(srcRoot)) {
  const rel = path.relative(srcRoot, file).replaceAll('\\', '/');
  if (allow.has(rel)) continue;
  const text = readFileSync(file, 'utf8');
  for (const re of banned) {
    if (re.test(text)) hits.push(`${rel} matches ${re}`);
  }
}

assert.deepEqual(hits, [], hits.join('\n'));

const index = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
assert.ok(index.includes('viewport-fit=cover'), 'index.html keeps viewport-fit=cover');

const worker = readFileSync(new URL('../worker/index.ts', import.meta.url), 'utf8');
assert.ok(worker.includes("searchParams.has('v')"), 'Worker honors ?v= with immutable caching');

console.log('ok - asset URL guard, viewport-fit, worker ?v=');
