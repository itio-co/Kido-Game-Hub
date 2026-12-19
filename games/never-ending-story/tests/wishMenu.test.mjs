// Source regression: one Make a wish menu item captures the screen and opens the request page; the list is behind the close button; no auto-submit.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const float = readFileSync(join(root, 'src/modules/god-mode/GodFloat.svelte'), 'utf8');
const sheetSvelte = readFileSync(join(root, 'src/modules/god-mode/WishSheet.svelte'), 'utf8');
const listSvelte = readFileSync(join(root, 'src/modules/god-mode/WishList.svelte'), 'utf8');
const composerYaml = readFileSync(join(root, 'src/modules/god-mode/screens/wish-composer.ui.yaml'), 'utf8');
const listYaml = readFileSync(join(root, 'src/modules/god-mode/screens/wish-list.ui.yaml'), 'utf8');
const detailYaml = readFileSync(join(root, 'src/modules/god-mode/screens/wish-detail.ui.yaml'), 'utf8');
const annotatorSvelte = readFileSync(join(root, 'src/modules/kido-ui-bridge/components/NesImageAnnotator.svelte'), 'utf8');
const textareaSvelte = readFileSync(join(root, 'src/modules/kido-ui-bridge/components/NesTextarea.svelte'), 'utf8');
const cardListSvelte = readFileSync(join(root, 'src/modules/kido-ui-bridge/components/NesWishCardList.svelte'), 'utf8');
const sheet = sheetSvelte + '\n' + composerYaml + '\n' + annotatorSvelte + '\n' + textareaSvelte;
const list = listSvelte + '\n' + listYaml + '\n' + detailYaml + '\n' + cardListSvelte;
const th = JSON.parse(readFileSync(join(root, 'src/modules/god/locales/th.json'), 'utf8'));
const en = JSON.parse(readFileSync(join(root, 'src/modules/god/locales/en.json'), 'utf8'));

assert.equal(float.includes('god-float-wishes'), false, 'the wish list is not a separate menu item');
assert.match(float, /data-testid="god-float-wish"/);
assert.match(float, /data-testid="god-float-capture"/);
assert.match(float, /captureMode/);
assert.match(float, /appendShot/);
assert.match(float, /onclick=\{choose\(may\('wishes:create'\) \? startWish : openList\)\}/, 'the menu captures the screen and opens the request; read-only roles open the list');
const startSrc = float.match(/async function startWish[\s\S]*?\n  \}\n/);
assert.ok(startSrc, 'startWish exists');
assert.equal(startSrc[0].includes('takeShot'), true, 'Make a wish captures the screen first');
assert.equal(startSrc[0].includes("step: 'write'"), true, 'and lands on the create-wish step');
assert.equal(startSrc[0].includes('listOpen = false'), true, 'without the list in between');
assert.match(float, /onMakeWish=\{may\('wishes:create'\) \? openWish : undefined\}/, 'the list button starts a new request only when the player can create');
assert.match(float, /draft = loadWishDraft\(\) \?\? emptyDraft\(\)/, 'the list button opens the saved draft or a blank request, with no capture yet');
const openWishSrc = float.match(/function openWish[\s\S]*?\n  \}\n/);
assert.ok(openWishSrc, 'openWish is a short function');
assert.equal(openWishSrc[0].includes('takeShot'), false, 'the first page does not capture the screen');
assert.equal(openWishSrc[0].includes('emptyDraft'), true);

// Draft autosave and pen are wired into the sheet.
assert.match(sheet, /saveWishDraft/, 'the sheet saves the draft while writing');
assert.match(sheet, /clearWishDraft\(\)/, 'a sent wish clears the draft');
assert.match(sheet, /data-testid="wish-tool-pen"/, 'the tag step has a pen');
assert.match(sheet, /data-testid="wish-clear"/, 'the tag step has a Clear button');
assert.equal(sheet.includes('wish-sent-link'), false, 'no inspect link on the sent page');
assert.match(float, /onClose=\{closeWish\}/);
assert.match(float, /listOpen = true/, 'cancel and submit return to the list');

assert.match(sheet, /(?:data-testid="wish-add-image"|testid:\s*wish-add-image)/);
assert.match(sheet, /data-testid="wish-pin"/);
assert.equal(sheet.includes('wish-pin-bubble'), false, 'no per-pin comment bubble');
assert.equal(sheet.includes('pin-label'), false, 'no per-pin comment label');
assert.match(sheet, /data-testid="wish-title"/);
assert.match(sheet, /(?:data-testid="wish-note"|wrapperTestid:\s*wish-note)/);
assert.match(sheet, /(?:class="wz-paper"|wrapperClass:\s*wz-paper)/, 'the wish text is a paper card');
assert.match(sheet, /(?:rows="4"|rows:\s*4)/, 'the wish text box is about four lines');
assert.match(sheet, /god\.wish\.tapToPin/);
assert.match(sheet, /god\.wish\.pinPlaceholder/);
assert.match(sheet, /class="wz-pin"/);
assert.match(sheet, /pinOffset\(draft, i\) \+ j \+ 1/, 'pins are numbered, continuing across photos');
assert.match(sheet, /(?:data-testid="wish-attach-capture"|testid:\s*wish-attach-capture)/, 'a photo can be a capture of the game screen');
assert.match(sheet, /(?:data-testid="wish-attach-file"|testid:\s*wish-attach-file)/, 'a photo can be picked from the device');

assert.match(sheet, /data-testid="wish-send"/);
assert.match(sheet, /onclick=\{send\}/, 'submit is a button click');
assert.match(sheet, /data-testid="wish-next"/, 'the wizard has Next');
assert.match(sheet, /data-testid="wish-back"/, 'the wizard has Back');
assert.match(sheet, /data-testid="wish-steps"/, 'the wizard has a step indicator');
assert.ok(sheet.indexOf('data-testid="wish-title"') < sheet.indexOf('data-testid="wish-cancel"'), 'the close button comes after the title, so it sits rightmost');
assert.equal(/\bonsubmit=/.test(sheet), false, 'the form does not auto-submit');
assert.equal(sheet.includes('WishList'), false, 'the request page does not include the wish list');
assert.equal(sheet.includes('wish-groups'), false, 'the request page does not include the wish groups');
assert.match(sheet, /data-testid="wish-pin-remove"/);
assert.match(sheet, /data-testid="wish-pin-comment"/, 'pin comments are typed in the bottom box');
assert.match(sheet, /closest\('\[data-pin\]'\)/, 'tapping a pin does not also place a new pin');

assert.match(list, /key:\s*'yours'/);
assert.match(list, /key:\s*'come-true'/);
assert.match(list, /data-testid=\{'wish-group-' \+ group\.key\}/, 'each group keeps its wish-group-<key> test id');
assert.match(list, /aria-expanded=\{!group\.folded\}/, 'both groups fold away');
assert.equal(/god\.wishes\.(un)?read/.test(list), false, 'the player list has no read / unread badge');
assert.match(list, /canPullBack/, 'own undecided wishes can be pulled back');
for (const key of ['god.wish.pullBack', 'god.wish.resend', 'god.wish.delete', 'god.wish.deleteConfirm', 'god.wish.change.not-pending']) {
  assert.ok(th[key] && en[key], `${key} has th and en`);
}
assert.match(list, /partitionWishes/);
assert.match(list, /(?:data-testid="wish-list-make"|testid:\s*wish-list-make)/);
assert.match(list, /god\.wish\.makeAWish/);
assert.equal(th['god.float.wish'], 'Make a wish');
assert.equal(en['god.float.wish'], 'Make a wish');
assert.equal(th['god.wish.makeAWish'], 'Make a Wish');
assert.equal(en['god.wish.makeAWish'], 'Make a Wish');
assert.equal(th['god.wish.yourWish'], 'Your Whish');
assert.equal(en['god.wish.yourWish'], 'Your Whish');
assert.equal(th['god.wish.comeTrue'], 'The wish come true!!');
assert.equal(en['god.wish.comeTrue'], 'The wish come true!!');
assert.equal(th['god.wish.addImage'], 'เพิ่มภาพ');
assert.equal(th['god.wish.send'], 'ส่งคำขอ');
assert.equal(th['god.float.capture'], 'Capture');
assert.equal(th['god.wish.tapToPin'], 'แตะที่ภาพเพื่อปักหมุดเพิ่ม');
assert.equal(en['god.wish.tapToPin'], 'Tap the photo to add another pin');
assert.equal(th['god.wish.placeholder'], 'เขียนคำขอของคุณ');
assert.equal(en['god.wish.placeholder'], 'Write your wish');
assert.equal(JSON.stringify(th).includes('บันทึกสำหรับทั้งภาพ'), false, 'the old placeholder is gone');
assert.equal(th['god.wish.attach'], 'แนบรูป');
assert.equal(en['god.wish.attach'], 'Attach photo');
for (const key of ['steps', 'step.write', 'step.tag', 'step.review', 'stepOf', 'attachCount', 'attachCapture', 'attachFile', 'removePhoto', 'err.photo', 'back', 'next', 'tagTitle', 'tagHint', 'pinDone', 'pinsCount', 'reviewTitle', 'reviewText', 'reviewPhotos', 'reviewNoPins', 'reviewEdit', 'reviewPin']) {
  assert.ok(th[`god.wish.${key}`], `th god.wish.${key}`);
  assert.ok(en[`god.wish.${key}`], `en god.wish.${key}`);
}
assert.equal(th['god.wish.pinPlaceholder'], 'คอมเมนต์หมุด {n}');
assert.equal(en['god.wish.pinPlaceholder'], 'Comment on pin {n}');
assert.equal(th['god.wish.confirmPin'], 'ยืนยันหมุด');
assert.equal(en['god.wish.confirmPin'], 'Confirm pin');

console.log('ok wishMenu source regression');
