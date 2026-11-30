/** Wall-shelf book spines in the player room. Coordinates are percent of the 720×1280 art. */
import type { BookEntry, BookStatus } from './store.ts';

/** Inner bay of the wall shelf (between the side posts, standing on the plank). */
export const SHELF_BAY = { left: 64.2, top: 26.85, width: 14.8, height: 3.4 };

/** Selected label sits above the side posts, centered on the bay, so it never covers the spines. */
export const SHELF_LABEL = { left: SHELF_BAY.left + SHELF_BAY.width / 2, top: 25.4 };

export const SHELF_SPINE_MAX = 8;

/** Width of one spine as a fraction of the bay width. Sized so eight books plus gaps still fit. */
export const SHELF_SPINE_WIDTH = 0.105;

export type ShelfSpine = {
  id: string;
  status: BookStatus;
  /** 0–1 of the bay height. */
  height: number;
};

function heightFor(id: string, index: number): number {
  let n = 0;
  for (let i = 0; i < id.length; i++) n = (n + id.charCodeAt(i) * (i + 1)) % 13;
  return 0.88 + ((n + index * 2) % 13) / 100;
}

/** Up to eight spines for the wall shelf, in list order. Empty list → no spines. */
export function shelfSpines(books: readonly BookEntry[], cap = SHELF_SPINE_MAX): ShelfSpine[] {
  return books.slice(0, cap).map((book, index) => ({
    id: book.id,
    status: book.status === 'want' || book.status === 'reading' || book.status === 'finished' ? book.status : 'want',
    height: heightFor(book.id, index),
  }));
}
