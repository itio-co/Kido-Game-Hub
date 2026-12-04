// Make-a-Wish draft helpers: shots, pins, swipe, composed text, wish groups.
import assert from 'node:assert/strict';
import { rolldown } from 'rolldown';

async function load(input) {
  const bundle = await rolldown({ input });
  const { output } = await bundle.generate({ format: 'esm' });
  await bundle.close();
  return import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));
}

const d = await load('src/modules/god-mode/wishDraft.ts');

let draft = d.emptyDraft();
assert.equal(d.primaryScreenshot(draft), null);
draft = d.appendShot(draft, null);
assert.equal(draft.shots.length, 0, 'a failed capture does not add a shot');
draft = d.appendShot(draft, 'data:image/jpeg;base64,AAA');
draft = d.setDraftText(draft, '  bigger button  ');
assert.equal(draft.shots.length, 1);
assert.equal(d.primaryScreenshot(draft), 'data:image/jpeg;base64,AAA');
draft = d.addPin(draft, 0.25, 0.5);
assert.equal(draft.shots[0].pins.length, 1);
assert.ok(draft.selectedPinId);
draft = d.setPinComment(draft, draft.selectedPinId, 'here');
draft = d.appendShot(draft, 'data:image/jpeg;base64,BBB');
assert.equal(draft.index, 1, 'the new shot becomes current');
assert.equal(draft.shots[0].pins[0].comment, 'here', 'pins on earlier shots persist');
assert.equal(draft.text, '  bigger button  ', 'details persist while adding shots');
draft = d.swipeShot(draft, 40);
assert.equal(draft.index, 0, 'swipe right goes to the previous shot');
draft = d.swipeShot(draft, -8);
assert.equal(draft.index, 0, 'a short swipe is ignored');
draft = d.swipeShot(draft, -40);
assert.equal(draft.index, 1);

assert.deepEqual(d.allScreenshots(draft), ['data:image/jpeg;base64,AAA', 'data:image/jpeg;base64,BBB'], 'every shot is sent, in order');
assert.equal(d.canAddShot(draft), true);
let full = draft;
for (let i = full.shots.length; i < 6; i++) full = d.appendShot(full, `data:image/jpeg;base64,S${i}`);
assert.equal(full.shots.length, 6);
assert.equal(d.canAddShot(full), false, 'the + button is off at six images');
assert.equal(d.appendShot(full, 'data:image/jpeg;base64,ZZZ').shots.length, 6, 'a seventh shot is ignored');

const text = d.composeWishText(draft.text, draft.shots);
assert.equal(text, 'bigger button\n\n[1.1] here');
assert.equal(d.composeWishText('  ', []), '');
assert.deepEqual(d.wishMedia(draft), {
  shotCount: 2,
  pins: [{ shot: 0, x: 0.25, y: 0.5, comment: 'here' }],
});

const box = d.containedBox({ left: 10, top: 10, width: 200, height: 100 }, { width: 100, height: 100 });
assert.equal(box.width, 100);
assert.equal(box.height, 100);
assert.equal(box.left, 60);
assert.equal(box.top, 10);
assert.deepEqual(d.pinFromPoint(box, 110, 60), { x: 0.5, y: 0.5 });
assert.equal(d.pinFromPoint(box, 10, 10), null, 'a miss outside the image is ignored');

const rows = [
  { id: 'a', playerId: 'p1', status: 'new' },
  { id: 'b', playerId: 'p1', status: 'released' },
  { id: 'c', playerId: 'p2', status: 'new' },
  { id: 'd', playerId: 'p1', status: 'in_progress' },
];
const grouped = d.partitionWishes(rows, 'p1');
assert.deepEqual(grouped.yours.map((w) => w.id), ['a', 'd']);
assert.deepEqual(grouped.comeTrue.map((w) => w.id), ['b']);
assert.equal(d.isWishFulfilled('released'), true);
assert.equal(d.isWishFulfilled('accepted'), false);
assert.equal(d.partitionWishes(rows, 'nobody').yours.length, 0);

assert.deepEqual(d.pinDock(0.2, 0.8), { side: 'right', align: 'above' });
assert.deepEqual(d.pinDock(0.9, 0.1), { side: 'left', align: 'below' });


let pinDraft = d.appendShot(d.emptyDraft(), 'data:image/jpeg;base64,CCC');
pinDraft = d.addPin(pinDraft, 0.2, 0.3);
const newId = pinDraft.selectedPinId;
assert.equal(pinDraft.shots[0].pins[0].confirmed, false, 'a new pin is unconfirmed');
assert.equal(d.pinNumber(pinDraft, newId), 1);
pinDraft = d.settlePin(pinDraft);
assert.equal(pinDraft.shots[0].pins.length, 0, 'an empty unconfirmed pin is dropped');
pinDraft = d.addPin(pinDraft, 0.2, 0.3);
pinDraft = d.setPinComment(pinDraft, pinDraft.selectedPinId, 'left side');
pinDraft = d.confirmPin(pinDraft, pinDraft.selectedPinId, 'left side');
assert.equal(pinDraft.shots[0].pins[0].confirmed, true);
assert.equal(pinDraft.selectedPinId, null);
const kept = pinDraft.shots[0].pins[0].id;
pinDraft = d.selectPin(pinDraft, kept);
assert.equal(pinDraft.selectedPinId, kept);
assert.equal(d.selectedPin(pinDraft).comment, 'left side');
pinDraft = d.addPin(pinDraft, 0.9, 0.9);
assert.equal(pinDraft.shots[0].pins.length, 2, 'selecting a new pin keeps the confirmed one');
pinDraft = d.settlePin(pinDraft);
assert.equal(pinDraft.shots[0].pins.length, 1, 'the leftover empty pin is dropped');
assert.equal(pinDraft.selectedPinId, null);

console.log('ok wishDraft helpers');
