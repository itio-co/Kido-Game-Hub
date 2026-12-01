/** Regression: the GOD float stays mounted during Settings and stacks above dialogs. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const app = readFileSync(join(root, 'src/App.svelte'), 'utf8');
const float = readFileSync(join(root, 'src/modules/god-mode/GodFloat.svelte'), 'utf8');
const css = readFileSync(join(root, 'src/modules/god-mode/floatState.ts'), 'utf8');

assert.equal(
  app.includes("overlay !== 'settings'"),
  false,
  'App.svelte must not hide the GOD float while Settings is open',
);
assert.match(
  app,
  /godFloatVisible\(godReady, floatPrefs\.on(?:, stayOut)?\) && !editing && !browsing/,
  'the float still hides while the editor or browser is open',
);
assert.match(float, /GOD_FLOAT_Z_INDEX/, 'GodFloat uses the shared z-index token');
assert.match(css, /export const GOD_FLOAT_Z_INDEX = 200/, 'the token stays above ShareSheet 80');
assert.match(float, /avoidOverlappingBox/, 'GodFloat nudges off a dialog header');
console.log('ok god float stays above Settings and other dialogs');
