import { avoidOverlappingBox, floatDragged, godAdminLinkVisible, godInspectVisible, godWishListVisible, godWishVisible, godAdminUrl, leftoverMenuClick, godButtonVisible, godFloatVisible, hasGodPet, guardFloatGesture, loadFloatPrefs, nextFloatPosition, parseFloatPrefs, placeGodMenu, saveFloatPrefs, FLOAT_TAP_SLOP_PX, GOD_FLOAT_KEY, GOD_FLOAT_SIZE_PX, GOD_FLOAT_Z_INDEX, GOD_MENU_GAP_PX, GOD_MENU_MARGIN_PX } from '../src/modules/god-mode/floatState.ts';
import { inspectDocument, inspectText, redact } from '../src/modules/god-mode/inspect.ts';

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

test('the GOD control follows god_pet:use and the local toggle', () => {
  ok(hasGodPet(['god_pet:use']) === true, 'pet granted');
  ok(hasGodPet(['admin:access']) === false, 'other action is not the pet');
  ok(hasGodPet([]) === false, 'empty');
  ok(godButtonVisible(false) === false, 'button off');
  ok(godButtonVisible(true) === true, 'button on');
  ok(godFloatVisible(false, true) === false, 'float stays hidden without GOD Pet');
  ok(godFloatVisible(true, false) === false, 'float stays hidden while the toggle is off');
  ok(godFloatVisible(true, true) === true, 'float shows when both are on');
  ok(godFloatVisible(true, true, true) === false, 'stay-out hides the bubble even when the toggle is on');
  ok(godFloatVisible(true, true, false) === true, 'no stay-out');
});

test('the Admin menu entry follows admin:access', () => {
  ok(godAdminLinkVisible(['admin:access']) === true, 'allowed');
  ok(godAdminLinkVisible(['god_pet:use']) === false, 'other action');
  ok(godAdminLinkVisible([]) === false, 'empty');
  ok(godAdminLinkVisible(null) === false, 'nobody');
});

test('Wish and inspect entries follow their actions', () => {
  ok(godWishVisible(['wishes:create']) === true, 'create');
  ok(godWishListVisible(['wishes:read']) === true, 'list');
  ok(godInspectVisible(['inspect:use']) === true, 'inspect');
  ok(godWishVisible(['wishes:read']) === false, 'read is not create');
  ok(godWishVisible(null) === false, 'nobody');
  ok(godInspectVisible([]) === false, 'empty inspect');
});

test('the float toggle and position persist locally', () => {
  const mem = new Map<string, string>();
  const read = (key: string) => mem.get(key) ?? null;
  const write = (key: string, value: string) => { mem.set(key, value); };
  ok(loadFloatPrefs(read).on === true, 'default on');
  saveFloatPrefs(write, { on: true, x: 0.2, y: 1.4 });
  const saved = loadFloatPrefs(read);
  ok(saved.on === true && saved.x === 0.2 && saved.y === 0.92, JSON.stringify(saved));
  ok(mem.has(GOD_FLOAT_KEY), 'key');
  ok(parseFloatPrefs('not-json').on === true, 'bad json uses the default');
  ok(parseFloatPrefs(JSON.stringify({ on: 'yes', x: 'no' })).on === false, 'non-boolean on');
  saveFloatPrefs(write, { on: false, x: 0.4, y: 0.5 });
  ok(loadFloatPrefs(read).on === false, 'toggle off is stored');
});

test('dragging keeps the grab point under the pointer', () => {
  const stage = { width: 390, height: 844 };
  const origin = { x: 0.5, y: 0.4 };
  const delta = { x: 39, y: -84.4 };
  const next = nextFloatPosition(origin, delta, stage);
  ok(Math.abs(next.x - 0.6) < 1e-12 && Math.abs(next.y - 0.3) < 1e-12, JSON.stringify(next));
  ok(Math.abs((next.x - origin.x) * stage.width - delta.x) < 1e-9, 'x tracks the pointer');
  ok(Math.abs((next.y - origin.y) * stage.height - delta.y) < 1e-9, 'y tracks the pointer');
  const bubble = 64;
  const raced = origin.x + delta.x / bubble;
  ok(Math.abs(next.x - raced) > 0.2, 'the bubble box is not the stage');
});

test('a scaled stage uses the visual box, not the layout size', () => {
  const visual = { width: 195, height: 422 };
  const layout = { width: 390, height: 844 };
  const delta = { x: 19.5, y: 42.2 };
  const tracked = nextFloatPosition({ x: 0.2, y: 0.5 }, delta, visual);
  ok(Math.abs((tracked.x - 0.2) * visual.width - delta.x) < 1e-9, 'visual x');
  ok(Math.abs((tracked.y - 0.5) * visual.height - delta.y) < 1e-9, 'visual y');
  const lagged = nextFloatPosition({ x: 0.2, y: 0.5 }, delta, layout);
  ok(Math.abs((lagged.x - 0.2) * visual.width - delta.x / 2) < 1e-9, 'layout size would lag');
});

test('the bubble stays inside the phone and a short move is still a tap', () => {
  const next = nextFloatPosition({ x: 0.9, y: 0.05 }, { x: 800, y: -800 }, { width: 390, height: 844 });
  ok(next.x === 0.92 && next.y === 0.04, JSON.stringify(next));
  const held = nextFloatPosition({ x: 0.4, y: 0.6 }, { x: 0, y: 0 }, { width: 0, height: 0 });
  ok(held.x === 0.4 && held.y === 0.6, 'empty stage does not jump');
  ok(floatDragged(FLOAT_TAP_SLOP_PX, 0) === false, 'slop is still a tap');
  ok(floatDragged(FLOAT_TAP_SLOP_PX + 0.1, 0) === true, 'past the slop is a drag');
});

test('the admin link stays on the deployment base', () => {
  ok(godAdminUrl('https://games.itio.space', '/never') === 'https://games.itio.space/never/god', 'prod');
  ok(godAdminUrl('https://games.itio.space', '/dev/never') === 'https://games.itio.space/dev/never/god', 'dev');
});

test('inspect redacts tokens and passwords and keeps game flags', () => {
  const page = {
    page: { screen: 'living-room', title: 'ห้องนั่งเล่น', route: '' },
    room: null,
    scene: { id: 'scene-1', spots: [{ title: 'ถาด' }] },
    hotspots: [{ id: 'spot-1' }],
    event: { mapUnlocked: false, evidence: ['E01', 'E02'], token: 'player-secret' },
    save: {
      flow: { mapUnlocked: true, evidence: ['E04'] },
      playerToken: 'abc',
      GOD_ADMIN_PASSWORD: 'hunter2',
      nested: { authorization: 'Bearer eyJaaa.bbb.ccc', note: 'ok' },
      pasted: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.signature',
    },
    versions: { app: '0.6.16', build: '0.6.16', modules: { god: '1.2.0' } },
  };
  const doc = inspectDocument(page);
  const text = inspectText(page);
  ok((doc.event as { mapUnlocked: boolean }).mapUnlocked === false, 'event flag');
  ok((doc.save as { flow: { mapUnlocked: boolean } }).flow.mapUnlocked === true, 'save flag');
  ok((doc.event as { token: string }).token === '[redacted]', 'event token');
  ok((doc.save as { playerToken: string }).playerToken === '[redacted]', 'player token');
  ok((doc.save as { GOD_ADMIN_PASSWORD: string }).GOD_ADMIN_PASSWORD === '[redacted]', 'password');
  ok((doc.save as { nested: { authorization: string; note: string } }).nested.authorization === '[redacted]', 'auth');
  ok((doc.save as { nested: { note: string } }).nested.note === 'ok', 'plain note');
  ok((doc.save as { pasted: string }).pasted === '[redacted]', 'jwt value');
  ok(!text.includes('hunter2') && !text.includes('player-secret') && !text.includes('eyJhbGci'), text);
  ok(text.includes('"mapUnlocked": true'), 'flag remains in the copy');
  const cookie = redact({ cookie: 'nes_god=1' }) as { cookie: string };
  ok(cookie.cookie === '[redacted]', 'cookie');
});




test('the GOD menu opens above a mid-screen bubble and stays inside the stage', () => {
  const bubble = { x: 163, y: 490, width: 64, height: 64 }; // x=0.78, y=0.62 on 390x844
  const menu = { width: 168, height: 132 };
  const placed = placeGodMenu({ bubble, menu, stage: { width: 390, height: 844 }, hudBottom: 48 });
  ok(placed.side === 'above', placed.side);
  ok(placed.fits === true, 'fits');
  const expectedY = bubble.y - GOD_MENU_GAP_PX - menu.height;
  ok(Math.abs(placed.y - expectedY) < 1e-9, JSON.stringify(placed));
  ok(placed.x >= GOD_MENU_MARGIN_PX, 'left margin');
  ok(placed.x + menu.width <= 390 - GOD_MENU_MARGIN_PX, 'right margin');
  ok(placed.y >= 48 + GOD_MENU_MARGIN_PX, 'below the HUD');
});

test('a top-right bubble opens the menu below and shifts left of the right edge', () => {
  const stage = { width: 473, height: 1024 };
  const cx = 0.92 * stage.width;
  const cy = 0.04 * stage.height;
  const bubble = { x: cx - 32, y: cy - 32, width: 64, height: 64 };
  const menu = { width: 168, height: 132 };
  const placed = placeGodMenu({ bubble, menu, stage, hudBottom: 48 });
  ok(placed.side === 'below', placed.side);
  ok(placed.fits === true, 'fits ' + JSON.stringify(placed));
  ok(placed.y >= bubble.y + bubble.height + GOD_MENU_GAP_PX - 1e-9, 'below the bubble');
  ok(placed.y >= 48 + GOD_MENU_MARGIN_PX, 'below the HUD');
  ok(placed.x + menu.width <= stage.width - GOD_MENU_MARGIN_PX + 1e-9, 'right edge ' + JSON.stringify(placed));
  ok(placed.x >= GOD_MENU_MARGIN_PX - 1e-9, 'left edge');
});

test('a top-left bubble opens below and stays off the left edge', () => {
  const stage = { width: 360, height: 640 };
  const bubble = { x: 0.04 * stage.width - 32, y: 0.04 * stage.height - 32, width: 64, height: 64 };
  const menu = { width: 168, height: 178 };
  const placed = placeGodMenu({ bubble, menu, stage, hudBottom: 48 });
  ok(placed.side === 'below', placed.side);
  ok(placed.fits, JSON.stringify(placed));
  ok(placed.x >= GOD_MENU_MARGIN_PX - 1e-9, 'left ' + JSON.stringify(placed));
  ok(placed.x + menu.width <= stage.width - GOD_MENU_MARGIN_PX + 1e-9, 'right');
});

test('safe-area insets and the HUD shrink the allowed box', () => {
  const stage = { width: 390, height: 844 };
  const bubble = { x: 390 - 40 - 32, y: 12, width: 64, height: 64 };
  const menu = { width: 168, height: 132 };
  const insets = { top: 44, right: 16, bottom: 34, left: 16 };
  const placed = placeGodMenu({ bubble, menu, stage, insets, hudBottom: 44 + 8 + 40 });
  ok(placed.fits, JSON.stringify(placed));
  ok(placed.x >= insets.left + GOD_MENU_MARGIN_PX - 1e-9, 'left inset');
  ok(placed.x + menu.width <= stage.width - insets.right - GOD_MENU_MARGIN_PX + 1e-9, 'right inset');
  ok(placed.y >= 44 + 8 + 40 + GOD_MENU_MARGIN_PX - 1e-9, 'HUD + top inset');
  ok(placed.y + menu.height <= stage.height - insets.bottom - GOD_MENU_MARGIN_PX + 1e-9, 'bottom inset');
});

test('a short landscape stage opens the menu to the side when it cannot fit above or below', () => {
  const stage = { width: 480, height: 390 };
  const bubble = { x: 480 - 40 - 32, y: 390 / 2 - 32, width: 64, height: 64 };
  const menu = { width: 168, height: 178 };
  const placed = placeGodMenu({ bubble, menu, stage, hudBottom: 48 });
  ok(placed.side === 'left', 'should flip left, got ' + placed.side + ' ' + JSON.stringify(placed));
  ok(placed.fits, JSON.stringify(placed));
  ok(placed.x + menu.width <= bubble.x + 1e-9, 'to the left of the bubble');
  ok(placed.y >= 48 + GOD_MENU_MARGIN_PX - 1e-9, 'below the HUD');
  ok(placed.y + menu.height <= stage.height - GOD_MENU_MARGIN_PX + 1e-9, 'above the bottom');
});

test('a menu taller than the allowed band is clamped and reports maxHeight', () => {
  const stage = { width: 360, height: 200 };
  const bubble = { x: 148, y: 80, width: 64, height: 64 };
  const menu = { width: 168, height: 300 };
  const placed = placeGodMenu({ bubble, menu, stage, hudBottom: 48 });
  const allowedTop = 48 + GOD_MENU_MARGIN_PX;
  const allowedBottom = 200 - GOD_MENU_MARGIN_PX;
  ok(placed.maxHeight === allowedBottom - allowedTop, String(placed.maxHeight));
  ok(placed.y === allowedTop, String(placed.y));
  ok(placed.y + placed.maxHeight <= allowedBottom + 1e-9, 'clamped height');
  ok(placed.fits === false, 'natural size does not fit');
});


test('a bubble gesture cancels the browser default so it cannot pull-to-refresh or swipe back', () => {
  const calls: string[] = [];
  const event = {
    cancelable: true,
    preventDefault() { calls.push('prevent'); },
    stopPropagation() { calls.push('stop'); },
  };
  guardFloatGesture(event);
  ok(calls[0] === 'stop' && calls[1] === 'prevent', calls.join(','));
  const locked = {
    cancelable: false,
    preventDefault() { calls.push('prevent-locked'); },
    stopPropagation() { calls.push('stop-locked'); },
  };
  guardFloatGesture(locked);
  ok(calls.includes('stop-locked') && !calls.includes('prevent-locked'), 'uncancelable events are not forced');
});

test('a leftover click from the same tap does not activate a menu item', () => {
  ok(leftoverMenuClick(true, false) === true, 'click with no new pointerdown is leftover');
  ok(leftoverMenuClick(true, true) === false, 'a later pointerdown on the menu may choose an item');
  ok(leftoverMenuClick(false, false) === false, 'menu was not just opened by this gesture');
  ok(leftoverMenuClick(false, true) === false, 'an already-armed menu accepts a click');
});


test('the GOD float stacks above in-game dialogs', () => {
  ok(GOD_FLOAT_Z_INDEX >= 200, 'z-index is above ShareSheet 80 and loading 50');
  ok(GOD_FLOAT_SIZE_PX === 64, 'bubble size matches the CSS');
});

test('avoidOverlappingBox leaves a free position alone', () => {
  const stage = { width: 390, height: 844 };
  const header = { left: 0.08, top: 0.18, right: 0.92, bottom: 0.28 };
  const pos = { x: 0.78, y: 0.62 };
  const next = avoidOverlappingBox(pos, header, stage);
  ok(next.x === pos.x && next.y === pos.y, 'no move when clear of the header');
  const none = avoidOverlappingBox(pos, null, stage);
  ok(none.x === pos.x && none.y === pos.y, 'no box keeps the position');
});

test('avoidOverlappingBox nudges the bubble off a overlapping header', () => {
  const stage = { width: 390, height: 844 };
  const header = { left: 0.08, top: 0.18, right: 0.92, bottom: 0.28 };
  const next = avoidOverlappingBox({ x: 0.82, y: 0.22 }, header, stage);
  ok(next.x === 0.82, `x stays ${next.x}`);
  ok(next.y > header.bottom, `moved below the header, y=${next.y}`);
  const hy = GOD_FLOAT_SIZE_PX / 2 / stage.height;
  ok(next.y - hy >= header.bottom, 'the bubble body clears the header');
});

test('avoidOverlappingBox moves above when there is no room below', () => {
  const stage = { width: 390, height: 844 };
  const header = { left: 0.05, top: 0.70, right: 0.95, bottom: 0.96 };
  const next = avoidOverlappingBox({ x: 0.5, y: 0.85 }, header, stage);
  ok(next.y < header.top, `moved above the box, y=${next.y}`);
});

if (failed) process.exitCode = 1;
