// Practice list sorted by most recently played (event-core 1.11.0).
import {
  PRACTICE_RECENT_KEY,
  cleanRecentPlays,
  readRecentPlays,
  recordPracticePlay,
  sortByRecentPlay,
  withSeenFallback,
  type RecentStorage,
} from '../src/modules/event-core/practiceRecent.ts';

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
function eq(actual: unknown, expected: unknown, msg: string): void {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a !== b) throw new Error(`${msg}: expected ${b}, got ${a}`);
}

function memoryStorage(initial: Record<string, string> = {}): RecentStorage & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => (key in data ? data[key] : null),
    setItem: (key, value) => { data[key] = value; },
  };
}

const cards = [
  { slug: 'flow/practice/stirfry', game: 'stirfry' },
  { slug: 'flow/practice/piano', game: 'piano' },
  { slug: 'flow/practice/typing', game: 'typing' },
  { slug: 'flow/practice/stirfry-grandma', game: 'stirfry-grandma' },
  { slug: 'flow/practice/meawdoku', game: 'meawdoku' },
  { slug: 'flow/practice/cross-0', game: 'cross' },
];
const slugs = (list: { slug: string }[]) => list.map((c) => c.slug.replace('flow/practice/', ''));

test('most recently played sorts to the top, descending timestamp', () => {
  const recent = { 'flow/practice/typing': 1000, 'flow/practice/meawdoku': 3000, 'flow/practice/piano': 2000 };
  eq(slugs(sortByRecentPlay(cards, recent)), ['meawdoku', 'piano', 'typing', 'stirfry', 'stirfry-grandma', 'cross-0'], 'order');
});

test('unplayed games keep their original relative order after played games', () => {
  const recent = { 'flow/practice/cross-0': 5000 };
  eq(slugs(sortByRecentPlay(cards, recent)), ['cross-0', 'stirfry', 'piano', 'typing', 'stirfry-grandma', 'meawdoku'], 'order');
  eq(slugs(sortByRecentPlay(cards, {})), slugs(cards), 'nothing played keeps default order');
  const copy = cards.slice();
  sortByRecentPlay(cards, recent);
  eq(cards, copy, 'input not mutated');
});

test('playing a game updates its timestamp and moves it to the top', () => {
  const store = memoryStorage();
  recordPracticePlay(store, 'flow/practice/piano', 1000);
  recordPracticePlay(store, 'flow/practice/meawdoku', 2000);
  eq(slugs(sortByRecentPlay(cards, readRecentPlays(store))), ['meawdoku', 'piano', 'stirfry', 'typing', 'stirfry-grandma', 'cross-0'], 'after two plays');
  recordPracticePlay(store, 'flow/practice/piano', 3000);
  eq(slugs(sortByRecentPlay(cards, readRecentPlays(store))), ['piano', 'meawdoku', 'stirfry', 'typing', 'stirfry-grandma', 'cross-0'], 'replay moves piano up');
  eq(readRecentPlays(store), { 'flow/practice/piano': 3000, 'flow/practice/meawdoku': 2000 }, 'stored map');
});

test('cards are keyed by slug, so the two stir-fry cards stay separate', () => {
  const store = memoryStorage();
  recordPracticePlay(store, 'flow/practice/stirfry-grandma', 1000);
  eq(slugs(sortByRecentPlay(cards, readRecentPlays(store)))[0], 'stirfry-grandma', 'lab card on top');
});

test('sorting applies inside a filtered category tab', () => {
  const logic = [{ slug: 'flow/practice/river-crossing' }, { slug: 'flow/practice/sudoku' }, { slug: 'flow/practice/meawdoku' }];
  eq(sortByRecentPlay(logic, { 'flow/practice/meawdoku': 10 }).map((c) => c.slug), ['flow/practice/meawdoku', 'flow/practice/river-crossing', 'flow/practice/sudoku'], 'logic tab');
});

test('safe no-op when localStorage is unavailable', () => {
  const broken: RecentStorage = {
    getItem: () => { throw new Error('SecurityError'); },
    setItem: () => { throw new Error('QuotaExceededError'); },
  };
  eq(readRecentPlays(broken), {}, 'read');
  eq(recordPracticePlay(broken, 'flow/practice/piano', 1000), { 'flow/practice/piano': 1000 }, 'record returns map without throwing');
  eq(readRecentPlays(null), {}, 'null storage');
  eq(readRecentPlays(undefined), {}, 'undefined storage');
  eq(slugs(sortByRecentPlay(cards, readRecentPlays(broken))), slugs(cards), 'default order');
});

test('corrupted stored data falls back safely', () => {
  for (const raw of ['not json', '[]', 'null', '"x"', '42']) {
    eq(readRecentPlays(memoryStorage({ [PRACTICE_RECENT_KEY]: raw })), {}, `raw ${raw}`);
  }
  const mixed = memoryStorage({ [PRACTICE_RECENT_KEY]: JSON.stringify({ a: 5, b: 'soon', c: -1, d: null, e: Number.NaN, '': 9 }) });
  eq(readRecentPlays(mixed), { a: 5 }, 'bad entries dropped');
  eq(cleanRecentPlays([1, 2]), {}, 'array');
  recordPracticePlay(memoryStorage({ [PRACTICE_RECENT_KEY]: '{bad' }), 'flow/practice/piano', 7);
});

test('seen list is a fallback for plays made before this update', () => {
  const recent = withSeenFallback({ 'flow/practice/meawdoku': 1_700_000_000_000 }, ['flow/practice/cross-0', 'flow/practice/piano']);
  eq(slugs(sortByRecentPlay(cards, recent)), ['meawdoku', 'piano', 'cross-0', 'stirfry', 'typing', 'stirfry-grandma'], 'real timestamps beat seen ranks');
  eq(withSeenFallback({}, null), {}, 'no seen');
  eq(withSeenFallback({ 'flow/practice/piano': 99 }, ['flow/practice/piano']), { 'flow/practice/piano': 99 }, 'timestamp kept');
});

if (failed) {
  process.exitCode = 1;
  console.error(`${failed} failed`);
} else {
  console.log('practiceRecent: all passed');
}
