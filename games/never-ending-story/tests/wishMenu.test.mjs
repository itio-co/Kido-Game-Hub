// Source regression: one Make a wish menu item opens the list; request is a separate page; no Next, no auto-submit.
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
assert.match(float, /onclick=\{choose\(openList\)\}/, 'the menu opens the wish list');
assert.match(float, /onMakeWish=\{openWish\}/, 'the list button starts a new request');
assert.match(float, /onClose=\{closeWish\}/);
assert.match(float, /listOpen = true/, 'cancel and submit return to the list');

assert.match(sheet, /data-testid="wish-add-image"/);
assert.match(sheet, /data-testid="wish-pin"/);
assert.match(sheet, /data-testid="wish-pin-bubble"/);
assert.match(sheet, /class="composer"/);
assert.match(sheet, /god\.wish\.tapToPin/);
assert.match(sheet, /class="pin"/);
assert.match(sheet, /\{i \+ 1\}/, 'pins are numbered');

assert.match(sheet, /data-testid="wish-send"/);
assert.match(sheet, /onclick=\{send\}/, 'submit is a button click');
assert.equal(sheet.includes('data-testid="wish-next"'), false, 'no Next button');
assert.equal(/\bonsubmit=/.test(sheet), false, 'the form does not auto-submit');
assert.equal(sheet.includes('WishList'), false, 'the request page does not include the wish list');
assert.equal(sheet.includes('wish-groups'), false, 'the request page does not include the wish groups');
assert.match(sheet, /data-testid="wish-pin-remove"/);
assert.match(sheet, />×</, 'pin delete is a compact × in the bubble');

assert.match(list, /wish-group-yours/);
assert.match(list, /wish-group-come-true/);
assert.match(list, /partitionWishes/);
assert.match(list, /data-testid="wish-list-make"/);
assert.match(list, /god\.wish\.makeAWish/);
assert.equal(th['god.float.wish'], 'Make a wish');
assert.equal(en['god.float.wish'], 'Make a wish');
assert.equal(th['god.wish.makeAWish'], 'Make a Wish');
assert.equal(en['god.wish.makeAWish'], 'Make a Wish');
assert.equal(th['god.wish.yourWish'], 'Your Whish');
assert.equal(en['god.wish.yourWish'], 'Your Whish');
assert.equal(th['god.wish.comeTrue'], 'the wish come true!!');
assert.equal(en['god.wish.comeTrue'], 'the wish come true!!');
assert.equal(th['god.wish.addImage'], 'เพิ่มภาพ');
assert.equal(th['god.wish.send'], 'ส่งคำขอ');
assert.equal(th['god.float.capture'], 'Capture');
assert.equal(th['god.wish.tapToPin'], 'แตะที่ภาพเพื่อปักหมุดเพิ่ม');
assert.equal(en['god.wish.tapToPin'], 'Tap the photo to add another pin');
assert.equal(th['god.wish.placeholder'], 'บันทึกสำหรับทั้งภาพ');
assert.equal(en['god.wish.placeholder'], 'Note for the whole photo');

console.log('ok wishMenu source regression');
