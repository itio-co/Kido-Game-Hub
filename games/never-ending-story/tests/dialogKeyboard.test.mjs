// Pure geometry + viewport-frame tests for the shared dialog-keyboard helper.
import assert from 'node:assert/strict';
import { rolldown } from 'rolldown';

async function load() {
  const bundle = await rolldown({
    input: 'src/modules/minigame-core/dialogKeyboard.ts',
    platform: 'neutral',
  });
  const { output } = await bundle.generate({ format: 'esm' });
  await bundle.close();
  return import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));
}

const k = await load();

const frame = { top: 0, left: 0, width: 412, height: 465 };
const win = { innerWidth: 412, innerHeight: 915, visualViewport: { offsetTop: 0, offsetLeft: 0, width: 412, height: 465 } };

assert.deepEqual(k.readVisibleFrame(win), frame);
assert.equal(k.keyboardInset(win, frame), 450);
assert.equal(k.shouldLift(win, frame), true);

const closed = { innerWidth: 412, innerHeight: 915, visualViewport: { offsetTop: 0, offsetLeft: 0, width: 412, height: 915 } };
assert.equal(k.shouldLift(closed), false);
assert.equal(k.keyboardInset(closed), 0);

// URL bar only (~56px) must not lift.
const urlBar = { innerWidth: 412, innerHeight: 915, visualViewport: { offsetTop: 0, offsetLeft: 0, width: 412, height: 859 } };
assert.equal(k.shouldLift(urlBar), false);

// iOS-style visual viewport shift (offsetTop) should lift.
const shifted = { innerWidth: 412, innerHeight: 915, visualViewport: { offsetTop: 120, offsetLeft: 0, width: 412, height: 795 } };
assert.equal(k.shouldLift(shifted), true);

// Test hook overrides visualViewport.
const hooked = { innerWidth: 412, innerHeight: 915, visualViewport: { offsetTop: 0, offsetLeft: 0, width: 412, height: 915 } };
hooked[k.VISIBLE_FRAME_KEY] = { top: 0, left: 0, width: 412, height: 465 };
assert.deepEqual(k.readVisibleFrame(hooked), { top: 0, left: 0, width: 412, height: 465 });
assert.equal(k.shouldLift(hooked), true);

// Dialog already inside the visible frame: no movement.
const inside = k.liftMetrics({ top: 40, bottom: 360, height: 320 }, frame, 8);
assert.equal(inside.dy, 0);
assert.equal(inside.needsScroll, false);
assert.equal(inside.maxHeight, 449);

// Dialog overflowing the keyboard: shift up so the bottom sits on the frame padding.
const covered = k.liftMetrics({ top: 267, bottom: 647, height: 380 }, frame, 8);
assert.ok(covered.dy < 0, 'must move up');
assert.equal(Math.round(covered.dy), Math.round(465 - 8 - 647));
assert.equal(covered.needsScroll, false);
const afterTop = 267 + covered.dy;
const afterBottom = 647 + covered.dy;
assert.ok(afterTop >= 8 - 0.5, `top ${afterTop}`);
assert.ok(afterBottom <= 465 - 8 + 0.5, `bottom ${afterBottom}`);

// Taller than the visible frame: pin to the top and scroll.
const tall = k.liftMetrics({ top: 100, bottom: 800, height: 700 }, frame, 8);
assert.equal(tall.needsScroll, true);
assert.equal(tall.maxHeight, 449);
assert.equal(tall.dy, 8 - 100);

// Landscape visible frame still centers/fits a short dialog.
const land = { top: 0, left: 0, width: 915, height: 200 };
const landWin = { innerWidth: 915, innerHeight: 412, visualViewport: { offsetTop: 0, offsetLeft: 0, width: 915, height: 200 } };
assert.equal(k.shouldLift(landWin, land), true);
const landFit = k.liftMetrics({ top: 80, bottom: 260, height: 180 }, land, 8);
assert.equal(landFit.needsScroll, false);
assert.ok(80 + landFit.dy >= 8);
assert.ok(260 + landFit.dy <= 200 - 8 + 0.5);

console.log('dialogKeyboard ok');
