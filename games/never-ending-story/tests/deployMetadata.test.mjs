import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

function stripJsonc(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

const wranglerPath = 'wrangler.jsonc';
const wrangler = JSON.parse(stripJsonc(fs.readFileSync(wranglerPath, 'utf8')));
assert.equal(wrangler.name, 'nes-game');
assert.ok(!('vars' in wrangler) || !wrangler.vars?.APP_BASE, 'production wrangler omits APP_BASE');
assert.match(String(wrangler.vars?.NES_A_GOD_IDS ?? ''), /^[A-Za-z0-9-]{32,64}(,[A-Za-z0-9-]{32,64})*$/, 'NES_A_GOD_IDS is full player ids (plain text)');
const dumped = JSON.stringify(wrangler);
assert.ok(!/\/dev\/never/i.test(dumped), 'no dev APP_BASE in wrangler.jsonc');
assert.ok(!/nes-game-dev/.test(dumped), 'wrangler.jsonc must not target the dev Worker');
assert.equal(wrangler.kv_namespaces?.[0]?.binding, 'ASSETS_KV');
assert.equal(wrangler.d1_databases?.[0]?.binding, 'DB');
assert.equal(wrangler.assets?.binding, 'ASSETS');
assert.equal(wrangler.observability?.enabled, true);
assert.equal(wrangler.observability?.logs?.enabled, true);
assert.equal(wrangler.observability?.logs?.invocation_logs, true);
assert.equal(wrangler.observability?.logs?.persist, true);
assert.equal(wrangler.observability?.logs?.head_sampling_rate, 1);
assert.equal(wrangler.observability?.traces?.enabled, true);
assert.equal(wrangler.observability?.traces?.persist, true);
assert.equal(wrangler.observability?.traces?.head_sampling_rate, 1);
assert.equal(wrangler.observability?.issues?.enabled, true);
assert.ok(!('issue_detection' in (wrangler.observability || {})), 'API/Wrangler field is issues, not issue_detection');
assert.ok(!wrangler.d1_databases?.[0]?.migrations, 'do not auto-run D1 migrations');
const booksStore = wrangler.secrets_store_secrets?.[0];
assert.equal(booksStore?.binding, 'GOOGLE_BOOKS_API_KEY_STORE');
assert.equal(booksStore?.store_id, '5e94d4ab1ff74803935ef2e185373da1');
assert.equal(booksStore?.secret_name, 'NES_GOOGLE_BOOKS_API_KEY');
assert.equal(wrangler.secrets_store_secrets.length, 1);
// Secret values must never appear; names may appear only in comments (already stripped),
// except the Books Secrets Store binding (name + store id, never the key value).
for (const key of ['GOD_ADMIN_PASSWORD', 'STREAK_TOKEN_KEY', 'GOD_ADMIN_PASSWORD_STORE', 'STREAK_TOKEN_KEY_STORE']) {
  assert.ok(!dumped.includes(key), `wrangler.jsonc parsed config must not embed ${key}`);
}

const pyFiles = [
  '.agents/tools/lib/deploy_prepare.py',
  '.agents/tools/lib/deploy_assets.py',
];
for (const file of pyFiles) {
  const src = fs.readFileSync(file, 'utf8');
  assert.match(src, /keep_bindings:\s*\[/, file);
  assert.ok(src.includes('"secret_text"'), file);
  assert.ok(src.includes('"secret_key"'), file);
  assert.ok(src.includes('"secrets_store_secret"'), `${file} must keep Secrets Store bindings`);
  assert.ok(!/keep_bindings: \[[^\]]*APP_BASE/.test(src), file);
  assert.match(src, /observability:\s*\{/, `${file} must set observability on upload metadata`);
  assert.ok(src.includes('"issues"') || src.includes("observability: {obs}"), `${file} must include issues (not issue_detection)`);
  assert.ok(!src.includes('issue_detection'), `${file} must not send dashboard issue_detection key`);
}

// Generate put-worker metadata (no network) and check keep_bindings / no dev APP_BASE.
const py = `
import sys
from pathlib import Path
sys.path.insert(0, str(Path('.agents/tools/lib').resolve()))
from deploy_prepare import put_worker_js
src = put_worker_js('// test-only worker source')
# Extract the metadata object literals from the generated JS.
assert 'keep_bindings: ["secret_text", "secret_key", "secrets_store_secret"]' in src
assert 'nes-game-dev' not in src
assert 'if (/dev/i.test' in src or "looks like dev" in src
assert 'issue_detection' not in src
assert '"issues": {"enabled": true}' in src
assert '"invocation_logs": true' in src
assert '"traces"' in src
assert '"type": "secrets_store_secret"' in src
assert '"name": "GOOGLE_BOOKS_API_KEY_STORE"' in src
assert '"store_id": "5e94d4ab1ff74803935ef2e185373da1"' in src
assert '"secret_name": "NES_GOOGLE_BOOKS_API_KEY"' in src
print('ok')
`;
const run = spawnSync('python3', ['-c', py], { encoding: 'utf8', cwd: process.cwd() });
assert.equal(run.status, 0, run.stderr || run.stdout);
assert.match(run.stdout, /ok/);
console.log('deployMetadata: wrangler.jsonc + keep_bindings + observability ok');
