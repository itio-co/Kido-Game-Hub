// The .phone frame is full height and its width follows the 720×1280 design ratio (0.9.2).
//   node tests/frameWidth.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');
const css = read('src/app.css');

const w = Number(css.match(/--frame-art-w:\s*(\d+)\s*;/)?.[1]);
const h = Number(css.match(/--frame-art-h:\s*(\d+)\s*;/)?.[1]);
assert.equal(w, Number(read('src/lib/roomFit.ts').match(/ART_W = (\d+)/)?.[1]), 'frame art width matches roomFit');
assert.equal(h, Number(read('src/lib/roomFit.ts').match(/ART_H = (\d+)/)?.[1]), 'frame art height matches roomFit');
assert.equal(w, Number(read('src/modules/dock/layout.ts').match(/PORTRAIT_ART_W = (\d+)/)?.[1]), 'frame art width matches dock');
assert.equal(h, Number(read('src/modules/dock/layout.ts').match(/PORTRAIT_ART_H = (\d+)/)?.[1]), 'frame art height matches dock');
assert.doesNotMatch(css, /--frame-min-w/, 'no minimum frame width: short screens follow the ratio');

const phone = css.match(/^\.phone\s*\{[^}]*\}/m)?.[0] ?? '';
assert.doesNotMatch(phone, /width:\s*min\(100vw,\s*480px\)/, 'no fixed 480px cap on .phone');
assert.doesNotMatch(phone, /frame-min-w/, 'no width floor on .phone');
for (const unit of ['vh', 'svh', 'dvh']) {
  assert.ok(
    phone.includes(`width: min(100vw, calc(100${unit} * var(--frame-art-w) / var(--frame-art-h)));`),
    `.phone width uses 100${unit} ratio`,
  );
}
assert.match(phone, /height:\s*100dvh/, '.phone stays full height');
console.log('frameWidth test: ok');
