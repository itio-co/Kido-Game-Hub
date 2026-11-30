/** Public entry of the `bookmark` module. Other code imports from here only. */
import { defineMinigame } from '../minigame-core/framework';

export const bookmarkGame = defineMinigame({
  id: 'bookmark',
  kind: 'minigame',
  modes: ['practice'],
  compatibility: { orientation: 'any' },
});

export { default as BookmarkGame } from './BookmarkGame.svelte';
export {
  BOOK_STATUSES,
  PRESET_CATEGORIES,
  autoPercent,
  bookmarkCounts,
  emptyBookmark,
  newBookId,
  parseBook,
  parseBookmark,
  usedCategories,
  withProgress,
  type BookEntry,
  type BookStatus,
  type BookmarkState,
  type PresetCategory,
} from './store.ts';

export { SHELF_BAY, SHELF_LABEL, SHELF_SPINE_MAX, SHELF_SPINE_WIDTH, shelfSpines, type ShelfSpine } from './shelf.ts';
export { installBookmarkKeyboard } from './formKeyboard.ts';
