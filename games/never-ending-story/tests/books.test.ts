// Books 2.0.0: save parsing, old Book Mark migration, local ops, LINE merge of two libraries, room shelf.
import {
  autoPercent,
  booksCounts,
  emptyBooks,
  fromLegacy,
  legacyBookId,
  legacyShelfId,
  mergeBooks,
  parseBook,
  parseBooks,
  safeCover,
  withProgress,
  type BooksState,
} from '../src/modules/books/store.ts';
import { applyOps, legacyOps, putBook, putShelf, removeBook, removeShelf } from '../src/modules/books/ops.ts';
import { SHELF_SPINE_MAX, shelfSpines } from '../src/modules/books/shelf.ts';

const ID_OK = /^[A-Za-z0-9_-]{6,64}$/;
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

const OLD = {
  books: [
    { id: 'b1', title: '  The Left Hand of Darkness ', author: 'Ursula K. Le Guin', category: 'fiction', status: 'reading', page: 120, totalPages: 267 },
    { id: 'book-long-id-2', title: 'Notes', author: '', category: 'journal', status: 'want' },
    { id: 'b3', title: 'Misc', author: '', category: 'other', status: 'finished', percent: 40 },
  ],
};

test('progress auto-computes percent from page and total', () => {
  ok(autoPercent(120, 267) === 45, String(autoPercent(120, 267)));
  const done = withProgress({ status: 'finished' as const, percent: 40, page: 3, totalPages: 9 });
  ok(done.percent === undefined && done.page === undefined, 'finished drops progress');
});

test('old Book Mark list becomes books and shelves (other is not a shelf)', () => {
  const { books, shelves } = fromLegacy(OLD);
  ok(books.length === 3, String(books.length));
  ok(books[0].title === 'The Left Hand of Darkness', books[0].title);
  ok(books[0].percent === 45, String(books[0].percent));
  ok(books.every((b) => b.source === 'legacy'), 'source legacy');
  ok(shelves.length === 2, JSON.stringify(shelves));
  ok(shelves.some((s) => s.preset === 'fiction' && s.id === legacyShelfId('fiction', books[0].id)), 'preset shelf');
  ok(shelves.some((s) => s.name === 'journal' && !s.preset), 'custom shelf keeps its name');
  ok(books[2].shelves.length === 0, 'other → no shelf');
  ok(legacyBookId('b1') === legacyBookId('b1') && legacyBookId('b1') !== 'b1', 'short ids get a stable id');
  ok(legacyShelfId('Journal', 'x') === legacyShelfId('journal', 'x'), 'shelf id ignores case');
  ok(legacyShelfId('fiction', 'player-a-book') !== legacyShelfId('fiction', 'player-b-book'), 'two players never share a shelf id');
  ok(ID_OK.test(legacyShelfId('fiction', 'x')), 'valid id');
});

test('parseBooks migrates once from the legacy list, then reads player.books', () => {
  const first = parseBooks(undefined, OLD);
  ok(first.books.length === 3 && first.legacyQueued === false, 'queued for upload');
  ok(parseBooks(undefined, undefined).legacyQueued === true, 'nothing to upload');
  const stored = parseBooks(JSON.parse(JSON.stringify({ ...first, legacyQueued: true })), OLD);
  ok(stored.books.length === 3 && stored.legacyQueued, 'reads player.books, ignores legacy');
  const bad = parseBooks({ books: [{ id: 'x1234567', title: 'A', shelves: ['nope-shelf'] }, { title: 'no id' }], shelves: [{ id: 'bad' }] });
  ok(bad.books.length === 1 && bad.books[0].shelves.length === 0 && bad.shelves.length === 0, JSON.stringify(bad));
});

test('covers are only kept from Google https hosts', () => {
  ok(safeCover('https://books.google.com/books/content?id=x') !== undefined, 'google ok');
  ok(safeCover('http://books.google.com/x') === 'https://books.google.com/x', 'http upgraded to https');
  ok(safeCover('https://evil.example/x.png') === undefined, 'other host rejected');
  const b = parseBook({ id: 'vol-book-1', title: 'T', volumeId: 't8DWEAAAQBAJ', cover: 'javascript:alert(1)' });
  ok(!!b && b.cover === undefined && b.source === 'search', JSON.stringify(b));
});

test('ops apply locally: add, dedupe by volume, edit, shelves, remove', () => {
  let s: BooksState = emptyBooks();
  const shelf = { id: 'shelf-aaaa', name: 'Bedtime' };
  s = applyOps(s, [putShelf(shelf)]);
  const book = { id: 'book-aaaa', volumeId: 't8DWEAAAQBAJ', title: 'T', author: 'A', status: 'want' as const, shelves: ['shelf-aaaa', 'missing'], source: 'search' as const, addedAt: 0 };
  s = applyOps(s, [putBook(book)], 1000);
  ok(s.books.length === 1 && s.books[0].addedAt === 1000, 'added');
  ok(s.books[0].shelves.join() === 'shelf-aaaa', 'unknown shelf dropped');
  s = applyOps(s, [putBook({ ...book, id: 'book-bbbb' })]);
  ok(s.books.length === 1, 'same volume is not added twice');
  s = applyOps(s, [putBook({ ...s.books[0], status: 'reading', page: 50, totalPages: 100 })], 2000);
  ok(s.books[0].percent === 50 && s.books[0].addedAt === 1000, 'edit keeps addedAt');
  s = applyOps(s, [removeShelf('shelf-aaaa')]);
  ok(s.shelves.length === 0 && s.books[0].shelves.length === 0, 'shelf removed from books');
  s = applyOps(s, [removeBook('book-aaaa')]);
  ok(s.books.length === 0, 'removed');
});

test('legacy upload ops put shelves before books', () => {
  const ops = legacyOps(parseBooks(undefined, OLD));
  ok(ops.length === 5, String(ops.length));
  ok(ops[0].kind === 'shelf.put' && ops[1].kind === 'shelf.put' && ops[2].kind === 'book.put', ops.map((o) => o.kind).join());
});

test('mergeBooks keeps both libraries; same volume keeps the furthest status', () => {
  const a = applyOps(emptyBooks(), [
    putShelf({ id: 'shelf-a111', name: 'A' }),
    putBook({ id: 'book-a111', volumeId: 'vol000001', title: 'Shared', author: '', status: 'want', shelves: ['shelf-a111'], source: 'search', addedAt: 0 }),
  ]);
  const b = applyOps(emptyBooks(), [
    putShelf({ id: 'shelf-b111', name: 'B' }),
    putBook({ id: 'book-b111', volumeId: 'vol000001', title: 'Shared', author: '', status: 'reading', percent: 30, shelves: ['shelf-b111'], source: 'search', addedAt: 0 }),
    putBook({ id: 'book-b222', title: 'Only B', author: '', status: 'finished', shelves: [], source: 'manual', addedAt: 0 }),
  ]);
  const m = mergeBooks(a, b);
  ok(m.books.length === 2, String(m.books.length));
  const shared = m.books.find((x) => x.volumeId === 'vol000001')!;
  ok(shared.id === 'book-a111' && shared.status === 'reading' && shared.percent === 30, JSON.stringify(shared));
  ok(shared.shelves.length === 2 && m.shelves.length === 2, 'shelves union');
});

test('room counts and spines read the new library', () => {
  const s = parseBooks(undefined, OLD);
  const c = booksCounts(s);
  ok(c.total === 3 && c.reading === 1, JSON.stringify(c));
  ok(shelfSpines([]).length === 0, 'empty');
  const many = Array.from({ length: 12 }, (_, i) => ({ ...s.books[0], id: `book-${i}xxxx` }));
  ok(shelfSpines(many).length === SHELF_SPINE_MAX, 'cap');
});

console.log(`books: ${passed} passed, ${failed} failed`);
if (failed) process.exitCode = 1;
