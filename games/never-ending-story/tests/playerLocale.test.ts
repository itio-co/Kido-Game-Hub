import { resolvePlayerLocale } from '../src/lib/playerLocale.ts';

declare const process: { exitCode?: number };
let failed = 0;
let passed = 0;
function test(name: string, fn: () => void): void {
  try {
    fn();
    passed++;
  } catch (e) {
    failed++;
    console.error(`FAIL ${name}: ${(e as Error).message}`);
  }
}
function ok(c: boolean, msg: string): void {
  if (!c) throw new Error(msg);
}
function eq<T>(actual: T, expected: T, msg: string): void {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`${msg}: ${JSON.stringify(actual)} !== ${JSON.stringify(expected)}`);
  }
}

const enNav = { language: 'en-US', languages: ['en-US', 'en'] };
const thNav = { language: 'th-TH', languages: ['th-TH'] };

test('old save with no locale stays th even on an English browser', () => {
  const r = resolvePlayerLocale({ hasSave: true }, enNav);
  eq(r, { locale: 'th', localeSource: 'legacy', persist: true, migrated: true }, 'old save + en');
  const r2 = resolvePlayerLocale({ hasSave: true, locale: undefined }, enNav);
  eq(r2.locale, 'th', 'explicit undefined');
});

test('new player on an English browser gets en with source auto and should persist', () => {
  const r = resolvePlayerLocale({ hasSave: false }, enNav);
  eq(r, { locale: 'en', localeSource: 'auto', persist: true, migrated: false }, 'new + en');
});

test('new player on a Thai browser gets th with source auto', () => {
  const r = resolvePlayerLocale({ hasSave: false }, thNav);
  eq(r, { locale: 'th', localeSource: 'auto', persist: true, migrated: false }, 'new + th');
});

test('new player with no language info falls back to th', () => {
  const r = resolvePlayerLocale({ hasSave: false }, { language: '', languages: [] });
  eq(r.locale, 'th', 'empty nav');
  eq(r.localeSource, 'auto', 'source auto');
});

test('user-chosen en stays en', () => {
  const r = resolvePlayerLocale({ hasSave: true, locale: 'en', localeSource: 'user' }, thNav);
  eq(r, { locale: 'en', localeSource: 'user', persist: false, migrated: false }, 'user en');
});

test('user-chosen th stays th', () => {
  const r = resolvePlayerLocale({ hasSave: true, locale: 'th', localeSource: 'user' }, enNav);
  eq(r, { locale: 'th', localeSource: 'user', persist: false, migrated: false }, 'user th');
});

test('0.7.6 new-player auto en stays en (source auto)', () => {
  const r = resolvePlayerLocale({ hasSave: true, locale: 'en', localeSource: 'auto' }, thNav);
  eq(r, { locale: 'en', localeSource: 'auto', persist: false, migrated: false }, 'auto en kept');
});

test('legacy th from a previous 0.7.6 read stays th', () => {
  const r = resolvePlayerLocale({ hasSave: true, locale: 'th', localeSource: 'legacy' }, enNav);
  eq(r, { locale: 'th', localeSource: 'legacy', persist: false, migrated: false }, 'legacy th');
});

test('migration case: untagged en from 0.7.5 is left as en (no reliable pre-0.7.5 signal)', () => {
  // 0.7.5 wrote locale:'en' with no localeSource both for auto-detect on an
  // existing Thai save and for a player who picked English in Settings.
  // Difficulty and other fields were normalised in the same write, so we
  // cannot tell the two apart and must not flip en → th.
  const r = resolvePlayerLocale({ hasSave: true, locale: 'en' }, thNav);
  eq(r, { locale: 'en', localeSource: undefined, persist: false, migrated: false }, 'untagged en stays');
});

test('untagged th (0.7.5 auto or default) stays th', () => {
  const r = resolvePlayerLocale({ hasSave: true, locale: 'th' }, enNav);
  eq(r, { locale: 'th', localeSource: undefined, persist: false, migrated: false }, 'untagged th stays');
});

console.log(`playerLocale: ${passed} passed, ${failed} failed`);
if (failed) process.exitCode = 1;
