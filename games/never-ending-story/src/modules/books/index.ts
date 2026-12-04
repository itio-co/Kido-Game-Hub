/** Public entry of the `books` module (Library, formerly `bookmark`). Other code imports from here only. */
import { defineMinigame } from '../minigame-core/framework';

export const booksGame = defineMinigame({
  id: 'books',
  kind: 'minigame',
  modes: ['practice'],
  compatibility: { orientation: 'any' },
});

export { default as BooksGame } from './BooksGame.svelte';
export {
  BOOK_STATUSES,
  PRESET_CATEGORIES,
  autoPercent,
  booksCounts,
  emptyBooks,
  fromLegacy,
  mergeBooks,
  newBookId,
  parseBook,
  parseBooks,
  withProgress,
  type BookEntry,
  type BookStatus,
  type BooksState,
  type BookmarkState,
  type PresetCategory,
  type Shelf,
} from './store.ts';

export { SHELF_BAY, SHELF_LABEL, SHELF_SPINE_MAX, SHELF_SPINE_WIDTH, shelfSpines, type ShelfSpine } from './shelf.ts';

/** Routes: `#/play/books` (the old `#/play/bookmark` still opens the library). */
export const BOOKS_ROUTES = ['#/play/books', '#/play/bookmark'] as const;
export const isBooksRoute = (hash: string): boolean => BOOKS_ROUTES.some((r) => hash.startsWith(r));
/** Room hotspot actions that open the library (`bookmark` kept for older room data). */
export const isBooksHotspot = (action: string | undefined): boolean => action === 'books' || action === 'bookmark';
