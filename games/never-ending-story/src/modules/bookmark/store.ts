/** Book Mark library stored on the player save. */
export const PRESET_CATEGORIES = ['fiction', 'nonfiction', 'self-help', 'comics', 'other'] as const;
export type PresetCategory = (typeof PRESET_CATEGORIES)[number];

export const BOOK_STATUSES = ['want', 'reading', 'finished'] as const;
export type BookStatus = (typeof BOOK_STATUSES)[number];

export type BookEntry = {
  id: string;
  title: string;
  author: string;
  category: string;
  status: BookStatus;
  percent?: number;
  page?: number;
  totalPages?: number;
};

export type BookmarkState = { books: BookEntry[] };

export function emptyBookmark(): BookmarkState {
  return { books: [] };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function cleanText(value: unknown, max = 200): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, max);
}

function cleanInt(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  const n = Math.round(value);
  return n >= 1 ? n : undefined;
}

function cleanPercent(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  return Math.min(100, Math.max(0, Math.round(value)));
}

export function isPresetCategory(value: string): value is PresetCategory {
  return (PRESET_CATEGORIES as readonly string[]).includes(value);
}

/** When total pages and the current page are known, percent follows them. */
export function autoPercent(page?: number, totalPages?: number): number | undefined {
  if (!page || !totalPages || totalPages < 1) return undefined;
  return Math.min(100, Math.max(0, Math.round((page / totalPages) * 100)));
}

export function withProgress(book: BookEntry): BookEntry {
  if (book.status !== 'reading') {
    const next = { ...book };
    delete next.percent;
    delete next.page;
    delete next.totalPages;
    return next;
  }
  const page = cleanInt(book.page);
  const totalPages = cleanInt(book.totalPages);
  const computed = autoPercent(page, totalPages);
  const percent = computed ?? cleanPercent(book.percent);
  return {
    ...book,
    ...(page ? { page } : { page: undefined }),
    ...(totalPages ? { totalPages } : { totalPages: undefined }),
    ...(percent !== undefined ? { percent } : { percent: undefined }),
  };
}

export function parseBook(raw: unknown): BookEntry | null {
  if (!isRecord(raw)) return null;
  const title = cleanText(raw.title);
  if (!title) return null;
  const id = cleanText(raw.id, 80) || title;
  const status = BOOK_STATUSES.includes(raw.status as BookStatus) ? (raw.status as BookStatus) : 'want';
  const category = cleanText(raw.category, 80) || 'other';
  return withProgress({
    id,
    title,
    author: cleanText(raw.author),
    category,
    status,
    percent: cleanPercent(raw.percent),
    page: cleanInt(raw.page),
    totalPages: cleanInt(raw.totalPages),
  });
}

export function parseBookmark(raw: unknown): BookmarkState {
  if (!isRecord(raw) || !Array.isArray(raw.books)) return emptyBookmark();
  const books: BookEntry[] = [];
  const seen = new Set<string>();
  for (const item of raw.books) {
    const book = parseBook(item);
    if (!book || seen.has(book.id)) continue;
    seen.add(book.id);
    books.push(book);
  }
  return { books };
}

export function bookmarkCounts(state: BookmarkState | undefined): { total: number; reading: number } {
  const books = state?.books ?? [];
  return {
    total: books.length,
    reading: books.filter((book) => book.status === 'reading').length,
  };
}

export function usedCategories(books: readonly BookEntry[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const book of books) {
    const key = book.category || 'other';
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(key);
  }
  return out;
}

export function newBookId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `book-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
