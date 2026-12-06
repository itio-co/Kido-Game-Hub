// Module tags (tags.isLab) and the lab precache rule.
import { isLab, moduleVisible, normalizeTags, visibleModules } from '../src/lib/moduleTags.ts';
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

if (failed) process.exitCode = 1;
