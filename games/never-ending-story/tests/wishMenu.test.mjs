// Source regression: one Make a wish menu item, capture-only mode, no Next, no auto-submit.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const float = readFileSync(join(root, 'src/modules/god-mode/GodFloat.svelte'), 'utf8');
const sheet = readFileSync(join(root, 'src/modules/god-mode/WishSheet.svelte'), 'utf8');
const list = readFileSync(join(root, 'src/modules/god-mode/WishList.svelte'), 'utf8');
const th = JSON.parse(readFileSync(join(root, 'src/modules/god/locales/th.json'), 'utf8'));
const en = JSON.parse(readFileSync(join(root, 'src/modules/god/locales/en.json'), 'utf8'));

assert.equal(float.includes('god-float-wishes'), false, 'the wish list is not a separate menu item');
assert.match(float, /data-testid="god-float-wish"/);
assert.match(float, /data-testid="god-float-capture"/);
assert.match(float, /captureMode/);
assert.match(float, /appendShot/);
assert.equal(/onclick=\{choose\(openWish\)\}[\s\S]*onclick=\{choose\(openWish\)\}/.test(float), false, 'only one Make a wish button');

assert.match(sheet, /data-testid="wish-add-image"/);
assert.match(sheet, /data-testid="wish-pin"/);
assert.match(sheet, /data-testid="wish-send"/);
assert.match(sheet, /onclick=\{send\}/, 'submit is a button click');
assert.equal(sheet.includes('data-testid="wish-next"'), false, 'no Next button');
assert.equal(/\bonsubmit=/.test(sheet), false, 'the form does not auto-submit');
assert.match(sheet, /WishList embedded/);
assert.match(sheet, /data-testid="wish-groups"/);

assert.match(list, /wish-group-yours/);
assert.match(list, /wish-group-come-true/);
assert.match(list, /partitionWishes/);
assert.equal(th['god.float.wish'], 'Make a wish');
assert.equal(en['god.float.wish'], 'Make a wish');
assert.equal(th['god.wish.yourWish'], 'Your Whish');
assert.equal(en['god.wish.yourWish'], 'Your Whish');
assert.equal(th['god.wish.comeTrue'], 'the wish come true!!');
assert.equal(en['god.wish.comeTrue'], 'the wish come true!!');
assert.equal(th['god.wish.addImage'], 'เพิ่มภาพ');
assert.equal(th['god.wish.send'], 'ส่งคำขอ');
assert.equal(th['god.float.capture'], 'Capture');

console.log('ok wishMenu source regression');
