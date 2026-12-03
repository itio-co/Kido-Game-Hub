/**
 * Library edits as ops (books 2.0.0). The UI applies an op to the local cache at once (works offline), then the op is
 * queued and sent to POST /api/books/ops, where it is an idempotent upsert. Pure functions: no storage, no network.
 */
import { newBookId, withProgress, type BookEntry, type BooksState, type BookStatus, type Shelf } from './store.ts';

export type BookPut = {
  id: string;
  volumeId?: string;
  title: string;
  author: string;
  status: BookStatus;
  percent?: number;
  page?: number;
  totalPages?: number;
  shelves: string[];
  source: BookEntry['source'];
  /** Display-only fields from the search card (the server reads its own copy from Google). */
  cover?: string;
  pageCount?: number;
};

export type BookOp =
  | { opId: string; kind: 'book.put'; book: BookPut }
  | { opId: string; kind: 'book.remove'; id: string }
  | { opId: string; kind: 'shelf.put'; shelf: Shelf }
  | { opId: string; kind: 'shelf.remove'; id: string };

export const newOpId = () => newBookId();

export function putBook(book: BookEntry): BookOp {
  const { addedAt: _a, ...rest } = book;
  return { opId: newOpId(), kind: 'book.put', book: { ...rest } };
}
export const removeBook = (id: string): BookOp => ({ opId: newOpId(), kind: 'book.remove', id });
export const putShelf = (shelf: Shelf): BookOp => ({ opId: newOpId(), kind: 'shelf.put', shelf: { ...shelf } });
export const removeShelf = (id: string): BookOp => ({ opId: newOpId(), kind: 'shelf.remove', id });

/** Apply ops to the cached library (same rules as the server, minus Google lookups). */
export function applyOps(state: BooksState, ops: readonly BookOp[], now = Date.now()): BooksState {
  let books = [...state.books];
  let shelves = [...state.shelves];
  for (const op of ops) {
    if (op.kind === 'shelf.put') {
      const i = shelves.findIndex((s) => s.id === op.shelf.id);
      if (i >= 0) shelves[i] = { ...op.shelf };
      else shelves = [...shelves, { ...op.shelf }];
    } else if (op.kind === 'shelf.remove') {
      shelves = shelves.filter((s) => s.id !== op.id);
      books = books.map((b) => (b.shelves.includes(op.id) ? { ...b, shelves: b.shelves.filter((s) => s !== op.id) } : b));
    } else if (op.kind === 'book.remove') {
      books = books.filter((b) => b.id !== op.id);
    } else {
      const { cover, pageCount, ...put } = op.book;
      const i = books.findIndex((b) => b.id === put.id);
      if (i < 0 && put.volumeId && books.some((b) => b.volumeId === put.volumeId)) continue;
      const prev = i >= 0 ? books[i] : null;
      const next: BookEntry = withProgress({
        ...(prev ?? {}),
        ...put,
        ...(cover ?? prev?.cover ? { cover: cover ?? prev?.cover } : {}),
        ...(pageCount ?? prev?.pageCount ? { pageCount: pageCount ?? prev?.pageCount } : {}),
        shelves: put.shelves.filter((s) => shelves.some((x) => x.id === s)),
        addedAt: prev?.addedAt || now,
      });
      if (i >= 0) books[i] = next;
      else books = [next, ...books];
    }
  }
  return { ...state, books, shelves };
}

/** Ops that upload the old Book Mark list once (shelves first so membership can refer to them). */
export function legacyOps(state: BooksState): BookOp[] {
  return [...state.shelves.map(putShelf), ...state.books.filter((b) => b.source === 'legacy').map(putBook)];
}
