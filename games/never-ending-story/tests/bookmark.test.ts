// Book Mark save parsing and reading progress.
import {
  autoPercent,
  bookmarkCounts,
  emptyBookmark,
  parseBook,
  parseBookmark,
  usedCategories,
  withProgress,
} from '../src/modules/bookmark/store.ts';
import { SHELF_SPINE_MAX, shelfSpines } from '../src/modules/bookmark/shelf.ts';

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

test('reading progress auto-computes percent from page and total', () => {
  const book = parseBook({
    id: 'b1',
    title: '  The Left Hand of Darkness ',
    author: 'Ursula K. Le Guin',
    category: 'fiction',
    status: 'reading',
    page: 120,
    totalPages: 267,
  });
  ok(!!book, 'parsed');
  ok(book!.title === 'The Left Hand of Darkness', book!.title);
  ok(book!.percent === autoPercent(120, 267), String(book!.percent));
  ok(book!.percent === 45, String(book!.percent));
});

test('manual percent is kept when total pages are absent', () => {
  const manual = withProgress({
    id: 'b2',
    title: 'Notes',
    author: '',
    category: 'journal',
    status: 'reading',
    percent: 30,
  });
  ok(manual.percent === 30, String(manual.percent));
  ok(manual.page === undefined, 'page');
});

test('finished books drop reading progress', () => {
  const done = withProgress({
    id: 'b3',
    title: 'Done',
    author: '',
    category: 'fiction',
    status: 'finished',
    percent: 80,
    page: 10,
    totalPages: 100,
  });
  ok(done.percent === undefined, 'percent');
  ok(done.page === undefined, 'page');
});

test('parseBookmark drops bad rows and duplicate ids', () => {
  const book = parseBook({ id: 'b1', title: 'A', category: 'fiction', status: 'reading', page: 120, totalPages: 267 });
  const manual = withProgress({ id: 'b2', title: 'Notes', author: '', category: 'journal', status: 'reading', percent: 30 });
  const done = withProgress({ id: 'b3', title: 'Done', author: '', category: 'fiction', status: 'finished' });
  ok(parseBook({ title: '   ' }) === null, 'empty title');
  ok(parseBook({ title: 'Hi', status: 'nope' })?.status === 'want', 'bad status');
  const state = parseBookmark({ books: [book, book, { title: '' }, manual, done, 'x'] });
  ok(state.books.length === 3, String(state.books.length));
  ok(state.books[0]!.id === 'b1', state.books[0]!.id);
  const counts = bookmarkCounts(state);
  ok(counts.total === 3 && counts.reading === 2, JSON.stringify(counts));
  const cats = usedCategories(state.books);
  ok(cats[0] === 'fiction' && cats[1] === 'journal' && cats.length === 2, cats.join(','));
  const empty = parseBookmark(null);
  ok(empty.books.length === 0, 'null');
  ok(parseBookmark({}).books.length === 0, 'object');
  ok(autoPercent(1, 0) === undefined, 'zero total');
  ok(autoPercent(300, 200) === 100, 'cap');
  ok(emptyBookmark().books.length === 0, 'empty');
});

test('shelfSpines is empty when there are no books and caps at eight', () => {
  ok(shelfSpines([]).length === 0, 'empty');
  const many = Array.from({ length: 12 }, (_, i) => ({
    id: `b${i}`,
    title: `T${i}`,
    author: '',
    category: 'fiction',
    status: (i % 3 === 0 ? 'want' : i % 3 === 1 ? 'reading' : 'finished') as 'want' | 'reading' | 'finished',
  }));
  const spines = shelfSpines(many);
  ok(spines.length === SHELF_SPINE_MAX, String(spines.length));
  ok(spines[0]!.id === 'b0' && spines[0]!.status === 'want', 'first');
  ok(spines[1]!.status === 'reading', 'second');
  ok(spines.every((s) => s.height >= 0.88 && s.height <= 1), 'height range');
});

console.log(`bookmark.test ${passed} passed, ${failed} failed`);
if (failed) process.exitCode = 1;
