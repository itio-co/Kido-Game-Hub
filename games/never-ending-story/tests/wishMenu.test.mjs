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
assert.match(float, /onMakeWish=\{godWishVisible\(actions\) \? openWish : undefined\}/, 'the list button starts a new request only when the player can create');
assert.match(float, /draft = emptyDraft\(\)/, 'Make a Wish opens a blank request, with no capture yet');
const openWishSrc = float.match(/function openWish[\s\S]*?\n  \}\n/);
assert.ok(openWishSrc, 'openWish is a short function');
assert.equal(openWishSrc[0].includes('takeShot'), false, 'the first page does not capture the screen');
assert.equal(openWishSrc[0].includes('emptyDraft'), true);
assert.match(float, /onClose=\{closeWish\}/);
assert.match(float, /listOpen = true/, 'cancel and submit return to the list');

assert.match(sheet, /data-testid="wish-add-image"/);
assert.match(sheet, /data-testid="wish-pin"/);
assert.equal(sheet.includes('wish-pin-bubble'), false, 'no per-pin comment bubble');
assert.equal(sheet.includes('pin-label'), false, 'no per-pin comment label');
assert.match(sheet, /data-testid="wish-title"/);
assert.match(sheet, /data-testid="wish-note"/);
assert.match(sheet, /class="postit"/, 'the overall note is a Post-It card');
assert.match(sheet, /class="composer"/);
assert.match(sheet, /god\.wish\.tapToPin/);
assert.match(sheet, /god\.wish\.pinPlaceholder/);
assert.match(sheet, /class="pin"/);
assert.match(sheet, /\{i \+ 1\}/, 'pins are numbered');
assert.match(sheet, />\+</, 'adding a capture is a + button');

assert.match(sheet, /data-testid="wish-send"/);
assert.match(sheet, /onclick=\{send\}/, 'submit is a button click');
assert.equal(sheet.includes('data-testid="wish-next"'), false, 'no Next button');
assert.equal(/\bonsubmit=/.test(sheet), false, 'the form does not auto-submit');
assert.equal(sheet.includes('WishList'), false, 'the request page does not include the wish list');
assert.equal(sheet.includes('wish-groups'), false, 'the request page does not include the wish groups');
assert.match(sheet, /data-testid="wish-pin-remove"/);
assert.match(sheet, /data-testid="wish-pin-comment"/, 'pin comments are typed in the bottom box');
assert.match(sheet, /closest\('\[data-pin\]'\)/, 'tapping a pin does not also place a new pin');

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
assert.equal(th['god.wish.pinPlaceholder'], 'คอมเมนต์หมุด {n}');
assert.equal(en['god.wish.pinPlaceholder'], 'Comment on pin {n}');
assert.equal(th['god.wish.confirmPin'], 'ยืนยันหมุด');
assert.equal(en['god.wish.confirmPin'], 'Confirm pin');

console.log('ok wishMenu source regression');
