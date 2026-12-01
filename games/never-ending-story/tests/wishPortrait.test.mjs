// Source regression: Make-a-Wish is stacked in portrait and two-column in landscape,
// with a natural-aspect preview and theme-text buttons. No orientation lock.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const sheet = readFileSync(join(root, 'src/modules/god-mode/WishSheet.svelte'), 'utf8');

assert.equal(/aspect-ratio:\s*390\s*\/\s*844/.test(sheet), false, 'thumb must not force a 390/844 portrait box');
assert.match(sheet, /object-fit:\s*contain/, 'shots are shown as a contain preview');
assert.match(sheet, /data-keyboard-dialog/, 'sheet is a keyboard dialog');
assert.match(sheet, /installDialogKeyboard/, 'sheet installs the shared keyboard lift');
assert.equal(sheet.includes('holdPortraitOrientation'), false, 'no temporary portrait lock; landscape has its own layout');
assert.match(sheet, /grid-template-areas:/, 'landscape uses a grid');
assert.match(sheet, /"preview title"/, 'preview is on the left, title on the right');
assert.match(sheet, /@media \(orientation: landscape\)[\s\S]*width:\s*100%/, 'landscape sheet uses the full width');
assert.equal(/width:\s*min\(100%,\s*100dvh,\s*420px\)/.test(sheet), false, 'no centered 390px portrait column in landscape');
assert.match(sheet, /data-keyboard-lifted[\s\S]*\.preview\s*\{\s*display:\s*none/, 'keyboard hides the landscape preview');
assert.equal(/color:\s*white/.test(sheet), false, 'buttons must not use white text on the surface');
assert.match(sheet, /color:\s*var\(--text\)/, 'button labels use the theme text token');

console.log('ok wishPortrait source regression');
