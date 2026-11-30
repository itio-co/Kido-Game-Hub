import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { extractAssetNames, merge } from '../scripts/cloudflare/merge-old-chunks.mjs';

assert.deepEqual(
  [...extractAssetNames('src="/never/assets/app-AAA.js" and url(/never/assets/font-BBB.ttf)', '/never')].sort(),
  ['app-AAA.js', 'font-BBB.ttf'],
);
assert.ok(!extractAssetNames('/never/assets/../secret', '/never').size);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nes-chunks-'));
const stage = path.join(tmp, 'stage');
const oldName = 'old-chunk-HHHH.js';
const newName = 'new-chunk-NNNN.js';
fs.mkdirSync(path.join(stage, 'never', 'assets'), { recursive: true });
fs.writeFileSync(path.join(stage, 'never', 'assets', newName), 'NEW');
fs.writeFileSync(path.join(stage, 'never', 'index.html'), '<script src="/never/assets/new-chunk-NNNN.js"></script>');

const originFiles = {
  '/never/': `<script src="/never/assets/${oldName}"></script><script src="/never/assets/${newName}"></script>`,
  '/never/index.html': `<script src="/never/assets/${oldName}"></script>`,
  [`/never/assets/${oldName}`]: 'OLD-BYTES',
  [`/never/assets/${newName}`]: 'should-not-overwrite',
};
const server = http.createServer((req, res) => {
  const body = originFiles[req.url];
  if (body == null) { res.statusCode = 404; res.end(); return; }
  res.end(body);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const { port } = server.address();
try {
  const result = await merge({ stage, base: '/never', origin: `http://127.0.0.1:${port}`, prevManifest: null });
  assert.equal(result.added, 1);
  assert.equal(fs.readFileSync(path.join(stage, 'never', 'assets', oldName), 'utf8'), 'OLD-BYTES');
  assert.equal(fs.readFileSync(path.join(stage, 'never', 'assets', newName), 'utf8'), 'NEW', 'do not overwrite staged files');
  // prev-manifest path
  const man = path.join(tmp, 'prev.json');
  const extra = 'prev-only-ZZZZ.js';
  fs.writeFileSync(man, JSON.stringify({ [`/never/assets/${extra}`]: { hash: 'z', size: 4 } }));
  originFiles[`/never/assets/${extra}`] = 'PREV';
  const second = await merge({ stage, base: '/never', origin: `http://127.0.0.1:${port}`, prevManifest: man });
  assert.equal(second.added, 1);
  assert.equal(fs.readFileSync(path.join(stage, 'never', 'assets', extra), 'utf8'), 'PREV');
} finally {
  server.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log('mergeOldChunks: ok');
