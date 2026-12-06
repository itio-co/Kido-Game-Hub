// ui-controls 0.1.0: pure logic of the standard settings control (master-detail).
import {
  ICONS,
  WIDE_AT,
  backAction,
  iconPath,
  menuKeyTarget,
  resolveSelected,
  settingsMode,
  visibleCategories,
  type SettingsCategory,
} from '../src/modules/ui-controls/settingsNav.ts';
import { BUILTIN_ACTIONS, FEATURE_ACTIONS } from '../src/lib/policies.ts';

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
function eq(a: unknown, b: unknown, msg: string): void {
  if (a !== b) throw new Error(`${msg}: ${String(a)} !== ${String(b)}`);
}

const cats: SettingsCategory[] = [
  { id: 'look', title: 'Look' },
  { id: 'god', title: 'God', hidden: true },
  { id: 'lang', title: 'Language' },
];

test('mode: the rail starts at the wide breakpoint, bad widths stay narrow', () => {
  eq(settingsMode(WIDE_AT - 1), 'narrow', 'just under');
  eq(settingsMode(WIDE_AT), 'wide', 'at');
  eq(settingsMode(412), 'narrow', 'phone');
  eq(settingsMode(1100), 'wide', 'desktop');
  eq(settingsMode(Number.NaN), 'narrow', 'NaN');
  eq(settingsMode(0), 'narrow', 'unmeasured');
  eq(settingsMode(500, 480), 'wide', 'custom breakpoint');
});

test('hidden categories are not listed', () => {
  eq(visibleCategories(cats).map((c) => c.id).join(), 'look,lang', 'visible');
});

test('selected: narrow shows the list until one is picked, wide always shows one', () => {
  eq(resolveSelected(cats, null, 'narrow'), null, 'narrow none');
  eq(resolveSelected(cats, 'lang', 'narrow'), 'lang', 'narrow picked');
  eq(resolveSelected(cats, null, 'wide'), 'look', 'wide falls back to the first');
  eq(resolveSelected(cats, 'lang', 'wide'), 'lang', 'wide picked');
  eq(resolveSelected(cats, 'god', 'wide'), 'look', 'hidden id counts as none');
  eq(resolveSelected(cats, 'nope', 'narrow'), null, 'unknown id');
  eq(resolveSelected([], null, 'wide'), null, 'no categories');
});

test('keys: arrows wrap, Home/End jump, other keys are left alone', () => {
  eq(menuKeyTarget('ArrowDown', 0, 3), 1, 'down');
  eq(menuKeyTarget('ArrowDown', 2, 3), 0, 'down wraps');
  eq(menuKeyTarget('ArrowUp', 0, 3), 2, 'up wraps');
  eq(menuKeyTarget('ArrowUp', 2, 3), 1, 'up');
  eq(menuKeyTarget('Home', 2, 3), 0, 'home');
  eq(menuKeyTarget('End', 0, 3), 2, 'end');
  eq(menuKeyTarget('Enter', 0, 3), null, 'enter is the button own');
  eq(menuKeyTarget('ArrowDown', 0, 0), null, 'empty');
});

test('back: sub-page, then list (narrow), then close', () => {
  eq(backAction('narrow', 'look', 2), 'pop', 'sub-page first');
  eq(backAction('wide', 'look', 1), 'pop', 'sub-page on wide too');
  eq(backAction('narrow', 'look', 0), 'list', 'narrow detail -> list');
  eq(backAction('narrow', null, 0), 'close', 'narrow list closes');
  eq(backAction('wide', 'look', 0), 'close', 'wide closes');
});

test('icons: known keys, raw path data, and a safe fallback', () => {
  eq(iconPath('palette'), ICONS.palette, 'known');
  eq(iconPath(undefined), ICONS.generic, 'missing');
  eq(iconPath('no-such-icon'), ICONS.generic, 'unknown');
  eq(iconPath('M4 4h16'), 'M4 4h16', 'raw path');
  eq(iconPath('M4 4"><script>'), ICONS.generic, 'markup is never passed through');
  for (const key of ['generic', 'palette', 'globe', 'user', 'info', 'volume', 'shield', 'bell']) eq(/^M/.test(ICONS[key]), true, `${key} path`);
});

test('flag feature:settings-menu: registered, on for god, off for players', () => {
  eq((FEATURE_ACTIONS as readonly string[]).includes('feature:settings-menu'), true, 'registered');
  eq((BUILTIN_ACTIONS.god as readonly string[]).includes('feature:settings-menu'), true, 'god');
  eq((BUILTIN_ACTIONS.player as readonly string[]).includes('feature:settings-menu'), false, 'player');
});

test('flag feature:first-run-login: registered, on for god, off for players', () => {
  eq((FEATURE_ACTIONS as readonly string[]).includes('feature:first-run-login'), true, 'registered');
  eq((BUILTIN_ACTIONS.god as readonly string[]).includes('feature:first-run-login'), true, 'god');
  eq((BUILTIN_ACTIONS.player as readonly string[]).includes('feature:first-run-login'), false, 'player');
});

process.exitCode = failed ? 1 : 0;
