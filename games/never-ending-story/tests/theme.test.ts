import { declaredEventTheme, isEventSurface, resolveTheme } from '../src/modules/theme/resolve.ts';
import { DEFAULT_THEME, isThemeId, parseTheme } from '../src/lib/themeIds.ts';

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

test('ids', () => {
  eq(DEFAULT_THEME, 'console', 'default');
  eq(parseTheme('house'), 'house', 'parse house');
  eq(parseTheme('nope'), 'console', 'fallback');
  eq(isThemeId('case'), true, 'case id');
  eq(isThemeId('neon'), false, 'unknown');
});

test('hub uses player theme', () => {
  eq(resolveTheme({ surface: 'hub', playerTheme: 'house', eventTheme: 'case' }), 'house', 'hub ignores event');
  eq(resolveTheme({ surface: 'hub' }), 'console', 'hub default');
  eq(resolveTheme({ surface: 'other', playerTheme: 'case' }), 'case', 'other');
});

test('event declared theme wins over player theme', () => {
  eq(resolveTheme({ surface: 'event', playerTheme: 'house', eventTheme: 'case' }), 'case', 'override');
  eq(resolveTheme({ surface: 'event', playerTheme: 'house', eventTheme: 'console' }), 'console', 'event console');
});

test('event without a declaration inherits the player theme', () => {
  eq(resolveTheme({ surface: 'event', playerTheme: 'house' }), 'house', 'inherit');
  eq(resolveTheme({ surface: 'event', playerTheme: 'mystery', eventTheme: 'unknown' }), 'console', 'bad ids');
});

test('event surfaces', () => {
  eq(isEventSurface({ context: 'event' }), true, 'context');
  eq(isEventSurface({ playMode: 'story' }), true, 'story');
  eq(isEventSurface({ showCaseUi: true }), true, 'hud');
  eq(isEventSurface({ context: 'hub' }), false, 'hub');
});

test('declaredEventTheme prefers the event record over the pack default', () => {
  const flow = {
    theme: 'console',
    events: [
      { eventId: 'case-01', theme: 'console' },
      { eventId: 'case-02', theme: 'case' },
    ],
  };
  eq(declaredEventTheme(flow, 'case-01'), 'console', 'case-01');
  eq(declaredEventTheme(flow, 'case-02'), 'case', 'case-02');
  eq(declaredEventTheme({ theme: 'house' }, null), 'house', 'pack');
  eq(declaredEventTheme({}, 'case-01'), undefined, 'none');
});

if (failed) process.exitCode = 1;
else console.log('theme: ok');
