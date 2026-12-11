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
assert.equal(text, 'bigger button\n\n[1] (photo 1) here', 'pin notes carry a continuous number and, with several photos, the photo');
assert.equal(d.composeWishText('  ', []), '');
assert.deepEqual(d.wishMedia(draft), {
  shotCount: 2,
  pins: [{ shot: 0, n: 1, x: 0.25, y: 0.5, comment: 'here' }],
  strokes: [],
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

// Pin numbers run on across every photo.
let multi = d.appendShot(d.emptyDraft(), 'data:image/jpeg;base64,P1');
multi = d.addPin(multi, 0.1, 0.1);
multi = d.confirmPin(multi, multi.selectedPinId, 'one');
multi = d.addPin(multi, 0.2, 0.2);
multi = d.confirmPin(multi, multi.selectedPinId, 'two');
multi = d.appendShot(multi, 'data:image/jpeg;base64,P2');
multi = d.addPin(multi, 0.3, 0.3);
const thirdId = multi.selectedPinId;
multi = d.confirmPin(multi, thirdId, 'three');
assert.equal(d.pinNumber(multi, thirdId), 3, 'the first pin on photo 2 is number 3');
assert.equal(d.pinOffset(multi, 0), 0);
assert.equal(d.pinOffset(multi, 1), 2);
assert.equal(d.composeWishText('', multi.shots), '[1] (photo 1) one\n\n[2] (photo 1) two\n\n[3] (photo 2) three');
assert.deepEqual(d.wishMedia(multi).pins.map((p) => [p.shot, p.n]), [[0, 1], [0, 2], [1, 3]]);
const single = d.appendShot(d.emptyDraft(), 'data:image/jpeg;base64,P1');

// Pen strokes: add, thin, cap, clear.
let ink = d.appendShot(d.emptyDraft(), 'data:image/jpeg;base64,INK');
assert.equal(d.hasMarks(ink), false);
ink = d.addStroke(ink, [[0.1, 0.1], [0.1001, 0.1001], [0.5, 0.5], [1.4, -0.2]]);
assert.equal(ink.shots[0].strokes.length, 1);
assert.deepEqual(ink.shots[0].strokes[0].points, [[0.1, 0.1], [0.5, 0.5], [1, 0]], 'near points are dropped, the rest clamped to 0..1');
ink = d.addStroke(ink, [[0.3, 0.3]]);
assert.equal(ink.shots[0].strokes[1].points.length, 2, 'a tap becomes a dot');
assert.equal(d.addStroke(ink, []), ink, 'an empty stroke changes nothing');
assert.equal(d.simplifyStroke(Array.from({ length: 900 }, (_, i) => [i / 900, (i % 2) * 0.5])).length, d.STROKE_MAX_POINTS);
for (let i = 0; i < 60; i++) ink = d.addStroke(ink, [[0.1, i / 100], [0.2, i / 100]]);
assert.equal(ink.shots[0].strokes.length, d.SHOT_MAX_STROKES, 'old strokes fall off past the cap');
ink = d.addPin(ink, 0.4, 0.4);
ink = d.setPinComment(ink, ink.selectedPinId, 'n');
assert.equal(d.hasMarks(ink), true);
assert.deepEqual(d.wishMedia(ink).strokes.map((k) => k.shot), Array(d.SHOT_MAX_STROKES).fill(0));
const cleared = d.clearMarks(ink);
assert.equal(cleared.shots[0].pins.length, 0, 'Clear removes the pins');
assert.equal(cleared.shots[0].strokes.length, 0, 'Clear removes the strokes');
assert.equal(cleared.shots.length, 1, 'Clear keeps the photo');
assert.equal(cleared.selectedPinId, null);
assert.equal(d.hasMarks(cleared), false);
let two = d.appendShot(d.appendShot(d.emptyDraft(), 'data:image/jpeg;base64,A1'), 'data:image/jpeg;base64,A2');
two = d.addStroke(d.selectShot(two, 0), [[0.1, 0.1], [0.4, 0.4]]);
two = d.addStroke(d.selectShot(two, 1), [[0.2, 0.2], [0.6, 0.6]]);
assert.equal(d.clearMarks(two).shots[1].strokes.length, 0, 'Clear only touches the current photo');
assert.equal(d.clearMarks(two).shots[0].strokes.length, 1);
assert.equal(d.draftHasContent(d.emptyDraft()), false);
assert.equal(d.draftHasContent(d.setDraftText(d.emptyDraft(), ' x ')), true);
assert.equal(d.draftHasContent(single), true, 'a photo alone is a draft');

console.log('ok wishDraft helpers');
