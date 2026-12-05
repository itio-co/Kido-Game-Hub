// Module tags (tags.isLab) and the lab precache rule.
import { isLab, moduleVisible, normalizeTags, visibleModules } from '../src/lib/moduleTags.ts';
import { godLabVisible } from '../src/modules/god-mode/floatState.ts';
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

test('tags default to {} and keep only boolean / string values', () => {
  ok(JSON.stringify(normalizeTags(undefined)) === '{}', 'missing');
  ok(JSON.stringify(normalizeTags([1])) === '{}', 'array');
  ok(JSON.stringify(normalizeTags({ isLab: true, engine: 'yailang', n: 3, o: {} })) === '{"isLab":true,"engine":"yailang"}', 'filter');
});

test('isLab reads tags.isLab only', () => {
  ok(isLab({ isLab: true }), 'true');
  ok(isLab({ isLab: 'true' }), 'string true');
  ok(!isLab({ isLab: false }) && !isLab({}) && !isLab(undefined) && !isLab({ lab: true }), 'others');
});

test('players never see lab modules; GOD does', () => {
  const mods = [{ id: 'crossword', tags: {} }, { id: 'any-id', tags: { isLab: true } }, { id: 'old' }];
  ok(visibleModules(mods, false).map((m) => m.id).join() === 'crossword,old', 'player');
  ok(visibleModules(mods, true).length === 3, 'god');
  ok(!moduleVisible({ isLab: true }, false) && moduleVisible({ isLab: true }, true), 'single');
});

test('GOD float Lab entry needs god_pet:use and at least one lab game', () => {
  ok(godLabVisible(['god_pet:use'], 1), 'god');
  ok(!godLabVisible(['god_pet:use'], 0), 'no labs');
  ok(!godLabVisible(['wishes:read'], 1) && !godLabVisible(null, 1) && !godLabVisible([], 1), 'player');
});

if (failed) process.exitCode = 1;
