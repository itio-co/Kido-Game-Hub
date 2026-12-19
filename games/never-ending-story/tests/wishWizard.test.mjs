// Make-a-wish wizard: step flow, indicator, review pins, photo removal and the frame helper.
import assert from 'node:assert/strict';
import { rolldown } from 'rolldown';

async function load(input) {
  const bundle = await rolldown({ input });
  const { output } = await bundle.generate({ format: 'esm' });
  await bundle.close();
  return import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));
}

const d = await load('src/modules/god-mode/wishDraft.ts');
const w = await load('src/modules/god-mode/wishWizard.ts');
const states = (draft) => w.stepPips(draft).map((p) => p.state);

// Step 1: the short title gates Next. A description alone does not, and a photo is optional.
let draft = d.emptyDraft();
assert.equal(w.stepOf(draft), 'write');
assert.equal(w.canGoNext(draft), false, 'empty wish cannot move on');
assert.equal(w.canGoBack(draft), false);
assert.equal(w.nextStep(draft), draft, 'Next is a no-op without a title');
draft = d.setDraftTitle(draft, '   ');
assert.equal(w.canGoNext(draft), false, 'blank title does not count');
draft = d.setDraftText(draft, 'bigger button');
assert.equal(w.canGoNext(draft), false, 'a description alone does not move on');
draft = d.setDraftTitle(draft, 'x'.repeat(80));
assert.equal(draft.title.length, 60, 'the title is capped at 60 characters');
assert.equal(w.canGoNext(draft), true);
assert.equal(w.canGoNext({ ...draft, title: 'y'.repeat(61) }), false, 'a title past the cap cannot move on');
draft = d.setDraftTitle(draft, 'Bigger button');
assert.deepEqual(states(draft), ['current', 'skipped', 'todo'], 'no photo: step 2 is skipped');

// No photo: write -> review -> back to write.
let noPhoto = w.nextStep(draft);
assert.equal(w.stepOf(noPhoto), 'review');
assert.deepEqual(states(noPhoto), ['done', 'skipped', 'current']);
assert.equal(w.canGoNext(noPhoto), false, 'review sends instead of moving on');
assert.equal(w.stepOf(w.prevStep(noPhoto)), 'write');
assert.equal(w.stepOf(w.goToStep(noPhoto, 'tag')), 'write', 'the tag step needs a photo');
assert.equal(w.stepOf({ ...draft, step: 'tag' }), 'write', 'a stale tag step falls back to write');

// With a photo: write -> tag -> review.
draft = d.appendShot(draft, 'data:image/jpeg;base64,AAA');
assert.equal(w.stepOf(draft), 'write', 'attaching a photo keeps the step (capture round trip)');
assert.deepEqual(states(draft), ['current', 'todo', 'todo']);
let tag = w.nextStep(draft);
assert.equal(w.stepOf(tag), 'tag');
assert.equal(w.canGoNext(tag), true, 'pins are optional');
assert.equal(w.canGoBack(tag), true);
assert.deepEqual(states(tag), ['done', 'current', 'todo']);
assert.equal(tag.text, 'bigger button', 'text survives');

// Pins: numbered, notes kept, an empty pin is dropped when leaving the step.
tag = d.addPin(tag, 0.2, 0.3);
tag = d.setPinComment(tag, tag.selectedPinId, 'make it larger');
tag = d.confirmPin(tag, tag.selectedPinId, 'make it larger');
tag = d.addPin(tag, 0.7, 0.6);
assert.equal(tag.shots[0].pins.length, 2);
assert.equal(d.pinNumber(tag, tag.selectedPinId), 2, 'pins are numbered in order');
tag = d.addPin(tag, 0.5, 0.5);
assert.equal(tag.shots[0].pins.length, 2, 'placing another pin drops the empty one that was open');
const openId = tag.selectedPinId;
tag = d.removePin(tag, openId);
assert.equal(tag.shots[0].pins.length, 1, 'a pin can be removed');
tag = d.addPin(tag, 0.4, 0.4);
let review = w.nextStep(tag);
assert.equal(w.stepOf(review), 'review');
assert.equal(review.selectedPinId, null, 'leaving the tag step settles the open pin');
assert.equal(review.shots[0].pins.length, 1, 'the empty pins are gone');
assert.deepEqual(w.reviewPins(review), [{ shot: 0, n: 1, comment: 'make it larger' }]);
assert.deepEqual(states(review), ['done', 'done', 'current']);
assert.equal(w.stepOf(w.prevStep(review)), 'tag', 'Back from review returns to the tag step when a photo exists');
assert.equal(w.stepOf(w.prevStep(w.prevStep(review))), 'write');
assert.equal(w.stepOf(w.goToStep(review, 'write')), 'write', 'edit shortcuts jump to a step');

// The payload text is unchanged by the wizard.
assert.equal(d.composeWishText(review.text, review.shots), 'bigger button\n\n[1] make it larger');
assert.deepEqual(d.submissionOf(review), { wishTitle: 'Bigger button', text: 'bigger button\n\n[1] make it larger' });
assert.deepEqual(d.submissionOf(d.setDraftTitle(d.emptyDraft(), 'Only title')), { wishTitle: 'Only title', text: 'Only title' });
assert.deepEqual(d.wishMedia(review), { shotCount: 1, pins: [{ shot: 0, n: 1, x: 0.2, y: 0.3, comment: 'make it larger' }], strokes: [] });

// Review numbers run on across photos.
let twoPhotos = d.appendShot(review, 'data:image/jpeg;base64,SECOND');
twoPhotos = d.addPin(twoPhotos, 0.5, 0.5);
twoPhotos = d.confirmPin(twoPhotos, twoPhotos.selectedPinId, 'second photo');
assert.deepEqual(w.reviewPins(twoPhotos).map((p) => [p.shot, p.n]), [[0, 1], [1, 2]], 'the first pin on photo 2 is number 2');

// dropEmptyPins leaves only pins that carry a note.
let messy = d.addPin(review, 0.9, 0.9);
messy = d.setPinComment(messy, messy.selectedPinId, '   ');
assert.equal(w.dropEmptyPins(messy).shots[0].pins.length, 1);

// Removing photos.
let two = d.appendShot(review, 'data:image/jpeg;base64,BBB');
assert.equal(two.shots.length, 2);
assert.equal(two.index, 1);
const afterFirst = d.removeShot(two, 0);
assert.deepEqual(afterFirst.shots.map((s) => s.src), ['data:image/jpeg;base64,BBB']);
assert.equal(afterFirst.index, 0);
const afterLast = d.removeShot(two, 1);
assert.deepEqual(afterLast.shots.map((s) => s.src), ['data:image/jpeg;base64,AAA']);
assert.equal(afterLast.shots[0].pins.length, 1, 'pins stay with their photo');
assert.equal(afterLast.index, 0);
assert.equal(d.removeShot(afterLast, 5).shots.length, 1);
const none = d.removeShot(afterLast, 0);
assert.equal(none.shots.length, 0);
assert.equal(none.index, 0);
assert.equal(w.stepOf({ ...none, step: 'tag' }), 'write', 'with no photo left the tag step is not offered');

// frameWithin: a phone frame inside a wide window.
assert.deepEqual(w.frameWithin({ top: 0, left: 0, width: 1280, height: 800 }, { top: 0, left: 415, width: 450, height: 800 }), { top: 0, left: 0, width: 450, height: 800 });
assert.deepEqual(w.frameWithin({ top: 0, left: 0, width: 412, height: 915 }, { top: 0, left: 0, width: 412, height: 915 }), { top: 0, left: 0, width: 412, height: 915 }, 'a phone window is unchanged');
assert.deepEqual(w.frameWithin({ top: 0, left: 0, width: 412, height: 560 }, { top: 0, left: 0, width: 412, height: 915 }), { top: 0, left: 0, width: 412, height: 560 }, 'keyboard shrinks the frame');
assert.deepEqual(w.frameWithin({ top: 20, left: 0, width: 400, height: 500 }, { top: 40, left: 10, width: 300, height: 600 }), { top: 0, left: 0, width: 300, height: 480 });

console.log('ok wishWizard');
