import { boxesOverlap, isHudBlocker, placeHintClear, type Box } from '../src/modules/minigame-core/hintPlace.ts';

declare const process: { exitCode?: number };
let failed = 0;
function test(name: string, fn: () => void): void {
  try {
    fn();
    console.log(`ok ${name}`);
  } catch (e) {
    failed++;
    console.error(`FAIL ${name}: ${(e as Error).message}`);
  }
}
function ok(c: boolean, msg: string): void {
  if (!c) throw new Error(msg);
}

/** Status-bar hint slot: 40px circle, 10px from the phone's left, 8px + safe-area from the top. */
function statusHint(viewW: number, safeTop = 0, hasBack = false): Box {
  const button = 40;
  const gap = 6;
  return {
    x: 10 + (hasBack ? button + gap : 0),
    y: 8 + safeTop,
    width: button,
    height: button,
  };
}

/** Old play-header slot that sat on the living-room clock (Wish #18). */
function playHeaderHint(safeTop = 0): Box {
  return { x: 10, y: 48 + 12 + safeTop, width: 40, height: 40 };
}

/** xMidYMid slice of the 720×1280 scene art into a phone viewport. */
function slicePoint(xPct: number, yPct: number, viewW: number, viewH: number): { x: number; y: number; scale: number } {
  const artW = 720;
  const artH = 1280;
  const scale = Math.max(viewW / artW, viewH / artH);
  const cropX = (artW * scale - viewW) / 2;
  const cropY = (artH * scale - viewH) / 2;
  return {
    x: (xPct / 100) * artW * scale - cropX,
    y: (yPct / 100) * artH * scale - cropY,
    scale,
  };
}

/** Living-room clock hotspot (case-flow x:13 y:12.5), hit radius 40 viewBox units. */
function clockHit(viewW: number, viewH: number): Box {
  const at = slicePoint(13, 12.5, viewW, viewH);
  const r = 40 * at.scale;
  return { x: at.x - r, y: at.y - r, width: r * 2, height: r * 2 };
}

function barBounds(viewW: number, safeTop = 0): Box {
  return { x: 10, y: 8 + safeTop, width: viewW - 20, height: 40 };
}

test('a clear hint stays put and a blocked one slides right inside the bar', () => {
  const hint = { x: 10, y: 8, width: 40, height: 40 };
  const bounds = { x: 10, y: 8, width: 300, height: 40 };
  ok(placeHintClear(hint, [], bounds) === hint, 'already clear returns the same box');
  const blocker = { x: 0, y: 0, width: 50, height: 50 };
  const moved = placeHintClear(hint, [blocker], bounds);
  ok(moved.x > hint.x, `slides right (x=${moved.x})`);
  ok(!boxesOverlap(moved, blocker, 4), 'clears the blocker');
  ok(moved.y === hint.y && moved.x + moved.width <= bounds.x + bounds.width, 'stays inside the bar');
  const wall = { x: 10, y: 0, width: 300, height: 80 };
  const stuck = placeHintClear(hint, [wall], bounds);
  ok(stuck.x === hint.x && stuck.y === hint.y, 'gives up when the whole bar is blocked');
});

test('full-bleed miss targets are not blockers; small buttons are', () => {
  const view = { x: 0, y: 0, width: 390, height: 844 };
  ok(!isHudBlocker({ x: 0, y: 0, width: 390, height: 700 }, view), 'room miss');
  ok(isHudBlocker({ x: 10, y: 80, width: 53, height: 53 }, view), 'hotspot hit');
  ok(!isHudBlocker({ x: 0, y: 0, width: 0, height: 0 }, view), 'empty');
});

test('living-room clock no longer sits under the hint on phone viewports', () => {
  for (const [w, h] of [[390, 844], [360, 740], [412, 915]] as const) {
    const clock = clockHit(w, h);
    const oldSlot = playHeaderHint();
    ok(boxesOverlap(oldSlot, clock), `old play-header hint covered the clock at ${w}x${h}`);
    const slot = statusHint(w);
    ok(!boxesOverlap(slot, clock, 4), `status-bar hint clears the clock at ${w}x${h}`);
    const placed = placeHintClear(slot, [clock], barBounds(w));
    ok(placed.x === slot.x, `no slide needed at ${w}x${h}`);
  }
});

test('a notched phone slides the hint right until the clock is clear', () => {
  const w = 390;
  const h = 844;
  const safe = 47;
  const clock = clockHit(w, h);
  const slot = statusHint(w, safe);
  ok(boxesOverlap(slot, clock), 'notch drops the bar onto the clock hit');
  const placed = placeHintClear(slot, [clock], barBounds(w, safe));
  ok(placed.x > slot.x, `slides right (x=${placed.x})`);
  ok(!boxesOverlap(placed, clock, 4), 'clears the clock');
  ok(placed.y === slot.y, 'stays on the status-bar row');
  ok(placed.x + placed.width <= w - 10, 'stays inside the bar');
});

test('back and hint sit side by side without covering each other', () => {
  const back = statusHint(390);
  const hint = statusHint(390, 0, true);
  ok(!boxesOverlap(back, hint, 4), 'gap between back and hint');
  ok(hint.x >= back.x + back.width, 'hint is to the right of back');
});

if (failed) process.exitCode = 1;
