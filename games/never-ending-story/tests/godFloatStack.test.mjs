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

// GOD Pets on the admin pages (wish 25XFXh289BTWgeQaqlNZA0Q2): the admin shell mounts the same bubble once signed in.
const admin = readFileSync(join(root, 'src/modules/god/God.svelte'), 'utf8');
assert.match(admin, /<GodFloat/, 'the admin page mounts the GOD float');
assert.match(
  admin,
  /authed === true && !snapshotId && godFloatVisible\(hasGodPet\(session\?\.actions\), floatPrefs\.on, stayOut\(\)\)/,
  'the admin float needs a signed-in session with god_pet:use, respects the GOD toggle and stay-out, and stays off shared snapshots',
);
assert.match(admin, /adminLink=\{false\}/, 'the admin float does not offer the Admin row on the admin page itself');
assert.match(admin, /\.god-float-host \{ position: fixed; inset: 0;/, 'the admin float is positioned against the viewport');
const th = JSON.parse(readFileSync(join(root, 'src/modules/god/locales/th.json'), 'utf8'));
const en = JSON.parse(readFileSync(join(root, 'src/modules/god/locales/en.json'), 'utf8'));
assert.equal(th['god.float.actAs'], 'เปลี่ยนบทบาท', 'Thai role menu label');
assert.equal(en['god.float.actAs'], 'Switch role', 'English role menu label');
console.log('ok god float on admin pages and renamed role menu');
