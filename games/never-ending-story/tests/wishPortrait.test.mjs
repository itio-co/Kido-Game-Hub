// Source regression: Wish Request is a fullscreen markup sheet in portrait and landscape.
// The photo fits the remaining space; the Back/Next bar stays at the bottom. No orientation lock.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const sheet = readFileSync(join(root, 'src/modules/god-mode/WishSheet.svelte'), 'utf8');

assert.equal(/aspect-ratio:\s*390\s*\/\s*844/.test(sheet), false, 'thumb must not force a 390/844 portrait box');
assert.match(sheet, /object-fit:\s*contain/, 'shots are shown as a contain preview');
assert.match(sheet, /visualViewport|readVisibleFrame/, 'sheet follows the visual viewport');
assert.equal(sheet.includes('holdPortraitOrientation'), false, 'no temporary portrait lock');
assert.equal(sheet.includes('grid-template-areas:'), false, 'landscape is not a two-column form grid');
assert.match(sheet, /class="wz-foot"/, 'Back, Next and Send sit in a bottom bar');
assert.equal(/\.(?:wz-)?[a-z-]+\s*\{[^}]*#[0-9a-fA-F]{3,8}\b/.test(sheet.slice(sheet.indexOf('<style>'))), false, 'styles use theme tokens, no hex colors');
assert.equal(/\bclass="(?:top|round|postit|composer|pin|dots|dot|hint|stage|carousel|send|err)\b/.test(sheet), false, 'wizard CSS classes carry the wz- prefix');
assert.match(sheet, /@media \(orientation: landscape\)/, 'landscape keeps the same markup pattern');
assert.equal(/color:\s*white/.test(sheet), false, 'buttons must not use a raw white text color');
assert.match(sheet, /color:\s*var\(--text\)/, 'send control uses the theme text token');

console.log('ok wishPortrait source regression');
