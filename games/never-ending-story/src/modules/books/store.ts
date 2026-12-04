/**
 * Books library (books 2.0.0) as cached on the player save (`player.books`).
 * The server (D1, see worker/migrations/012_books.sql) is the source of truth; this cache makes the library and the
 * room shelf open instantly and offline. Local edits are applied here first and queued as ops (see api.ts).
 * The pre-2.0 Book Mark list (`player.bookmark.books`) is read once and turned into books + shelves (categories).
 */
export const PRESET_CATEGORIES = ['fiction', 'nonfiction', 'self-help', 'comics', 'other'] as const;
export type PresetCategory = (typeof PRESET_CATEGORIES)[number];

export const BOOK_STATUSES = ['want', 'reading', 'finished'] as const;
export type BookStatus = (typeof BOOK_STATUSES)[number];
export type BookSource = 'search' | 'manual' | 'legacy';

export type BookEntry = {
  id: string;
  title: string;
  author: string;
  status: BookStatus;
  percent?: number;
  page?: number;
  totalPages?: number;
  /** Google Books volume id when the book was added from search. */
  volumeId?: string;
  /** https thumbnail from Google Books (never stored as bytes). */
  cover?: string;
  /** Page count from Google Books, used to prefill total pages. */
  pageCount?: number;
  /** Shelf (collection) ids this book is on. */
  shelves: string[];
  source: BookSource;
  addedAt: number;
};

/** A shelf the child made. `preset` keeps the old Book Mark category key so its name follows the locale. */
export type Shelf = { id: string; name: string; preset?: PresetCategory };

export type BooksState = {
  books: BookEntry[];
  shelves: Shelf[];
  /** Last successful server sync (ms). 0 = never. */
  syncedAt: number;
  /** True once the old Book Mark list was queued for upload. */
  legacyQueued: boolean;
};

/** Old shape (bookmark 1.x). Kept here only to read it. */
export type LegacyBook = { id: string; title: string; author: string; category: string; status: BookStatus; percent?: number; page?: number; totalPages?: number };
export type BookmarkState = { books: LegacyBook[] };

export function emptyBooks(): BooksState {
  return { books: [], shelves: [], syncedAt: 0, legacyQueued: false };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export function cleanText(value: unknown, max = 200): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
}

function cleanInt(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  const n = Math.round(value);
  return n >= 1 && n <= 100_000 ? n : undefined;
}

function cleanPercent(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  return Math.min(100, Math.max(0, Math.round(value)));
}

export const ID_RE = /^[A-Za-z0-9_-]{6,64}$/;
export const VOLUME_RE = /^[A-Za-z0-9_-]{6,32}$/;

export function isPresetCategory(value: string): value is PresetCategory {
  return (PRESET_CATEGORIES as readonly string[]).includes(value);
}

export function isStatus(value: unknown): value is BookStatus {
  return (BOOK_STATUSES as readonly unknown[]).includes(value);
}

/** Only https covers from Google's own image hosts are shown. */
export function safeCover(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value) return undefined;
  try {
    const url = new URL(value.replace(/^http:\/\//, 'https://'));
    if (url.protocol !== 'https:') return undefined;
    if (url.hostname !== 'books.google.com' && !url.hostname.endsWith('.googleusercontent.com') && url.hostname !== 'books.googleusercontent.com') return undefined;
    return url.href;
  } catch {
    return undefined;
  }
}

/** When total pages and the current page are known, percent follows them. */
export function autoPercent(page?: number, totalPages?: number): number | undefined {
  if (!page || !totalPages || totalPages < 1) return undefined;
  return Math.min(100, Math.max(0, Math.round((page / totalPages) * 100)));
}

/** Progress fields only exist while reading; percent follows page/total when both are known. */
export function withProgress<T extends { status: BookStatus; percent?: number; page?: number; totalPages?: number }>(book: T): T {
  if (book.status !== 'reading') {
    const next = { ...book };
    delete next.percent;
    delete next.page;
    delete next.totalPages;
    return next;
  }
  const page = cleanInt(book.page);
  const totalPages = cleanInt(book.totalPages);
  const percent = autoPercent(page, totalPages) ?? cleanPercent(book.percent);
  const next = { ...book };
  delete next.percent;
  delete next.page;
  delete next.totalPages;
  return { ...next, ...(page ? { page } : {}), ...(totalPages ? { totalPages } : {}), ...(percent !== undefined ? { percent } : {}) };
}

export function parseBook(raw: unknown): BookEntry | null {
  if (!isRecord(raw)) return null;
  const title = cleanText(raw.title);
  const id = cleanText(raw.id, 64);
  if (!title || !id) return null;
  const volumeId = typeof raw.volumeId === 'string' && VOLUME_RE.test(raw.volumeId) ? raw.volumeId : undefined;
  const source: BookSource = raw.source === 'search' || raw.source === 'legacy' ? raw.source : 'manual';
  const shelves = Array.isArray(raw.shelves) ? [...new Set(raw.shelves.filter((s): s is string => typeof s === 'string' && ID_RE.test(s)))] : [];
  return withProgress({
    id,
    title,
    author: cleanText(raw.author),
    status: isStatus(raw.status) ? raw.status : 'want',
    percent: cleanPercent(raw.percent),
    page: cleanInt(raw.page),
    totalPages: cleanInt(raw.totalPages),
    ...(volumeId ? { volumeId } : {}),
    ...(safeCover(raw.cover) ? { cover: safeCover(raw.cover) } : {}),
    ...(cleanInt(raw.pageCount) ? { pageCount: cleanInt(raw.pageCount) } : {}),
    shelves,
    source: volumeId ? 'search' : source,
    addedAt: typeof raw.addedAt === 'number' && Number.isFinite(raw.addedAt) ? raw.addedAt : 0,
  });
}

export function parseShelf(raw: unknown): Shelf | null {
  if (!isRecord(raw)) return null;
  const id = cleanText(raw.id, 64);
  const preset = typeof raw.preset === 'string' && isPresetCategory(raw.preset) ? raw.preset : undefined;
  const name = cleanText(raw.name, 40);
  if (!ID_RE.test(id) || (!name && !preset)) return null;
  return { id, name, ...(preset ? { preset } : {}) };
}

/**
 * Old Book Mark category → a deterministic shelf id. Shelf ids are global keys in D1, so the id is salted with the
 * list's first book id (a random UUID in Book Mark): two devices migrating the same list agree, two players never clash.
 */
export function legacyShelfId(category: string, salt: string): string {
  const key = `${salt}\u0000${category.trim().toLowerCase()}`;
  let h = 2166136261;
  let g = 5381;
  for (let i = 0; i < key.length; i++) {
    h = Math.imul(h ^ key.charCodeAt(i), 16777619) >>> 0;
    g = (Math.imul(g, 33) + key.charCodeAt(i)) >>> 0;
  }
  return `legacy-s${h.toString(36)}${g.toString(36)}`;
}

/** Old Book Mark ids could be short or the title itself; make a valid stable id from them. */
export function legacyBookId(id: string): string {
  if (ID_RE.test(id)) return id;
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619) >>> 0;
  return `legacy-b${h.toString(36)}`;
}

/** Turn the old Book Mark list into books + shelves. Category "other" does not become a shelf. */
export function fromLegacy(raw: unknown): { books: BookEntry[]; shelves: Shelf[] } {
  if (!isRecord(raw) || !Array.isArray(raw.books)) return { books: [], shelves: [] };
  const shelves = new Map<string, Shelf>();
  const books: BookEntry[] = [];
  const seen = new Set<string>();
  let salt = '';
  for (const item of raw.books) {
    if (!isRecord(item)) continue;
    const title = cleanText(item.title);
    if (!title) continue;
    const id = legacyBookId(cleanText(item.id, 80) || title);
    salt ||= id;
    if (seen.has(id)) continue;
    seen.add(id);
    const category = cleanText(item.category, 40) || 'other';
    const shelfIds: string[] = [];
    if (category !== 'other') {
      const sid = legacyShelfId(category, salt);
      if (!shelves.has(sid)) shelves.set(sid, isPresetCategory(category) ? { id: sid, name: '', preset: category } : { id: sid, name: category });
      shelfIds.push(sid);
    }
    books.push(withProgress({
      id,
      title,
      author: cleanText(item.author),
      status: isStatus(item.status) ? item.status : 'want',
      percent: cleanPercent(item.percent),
      page: cleanInt(item.page),
      totalPages: cleanInt(item.totalPages),
      shelves: shelfIds,
      source: 'legacy' as const,
      addedAt: 0,
    }));
  }
  return { books, shelves: [...shelves.values()] };
}

/**
 * Read `player.books`; when it is missing, build it from the old `player.bookmark` (legacyQueued=false so the
 * client uploads it once).
 */
export function parseBooks(raw: unknown, legacy?: unknown): BooksState {
  if (!isRecord(raw)) {
    const old = fromLegacy(legacy);
    return { ...emptyBooks(), ...old, legacyQueued: old.books.length === 0 && old.shelves.length === 0 };
  }
  const shelves: Shelf[] = [];
  const shelfIds = new Set<string>();
  for (const item of Array.isArray(raw.shelves) ? raw.shelves : []) {
    const shelf = parseShelf(item);
    if (!shelf || shelfIds.has(shelf.id)) continue;
    shelfIds.add(shelf.id);
    shelves.push(shelf);
  }
  const books: BookEntry[] = [];
  const seen = new Set<string>();
  for (const item of Array.isArray(raw.books) ? raw.books : []) {
    const book = parseBook(item);
    if (!book || seen.has(book.id)) continue;
    seen.add(book.id);
    books.push({ ...book, shelves: book.shelves.filter((id) => shelfIds.has(id)) });
  }
  return {
    books,
    shelves,
    syncedAt: typeof raw.syncedAt === 'number' && Number.isFinite(raw.syncedAt) ? raw.syncedAt : 0,
    legacyQueued: raw.legacyQueued !== false,
  };
}

export function booksCounts(state: BooksState | undefined): { total: number; reading: number } {
  const books = state?.books ?? [];
  return { total: books.length, reading: books.filter((book) => book.status === 'reading').length };
}

export function newBookId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `book-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

const RANK: Record<BookStatus, number> = { want: 0, reading: 1, finished: 2 };
/** The status further along (merge rule: never go backwards). */
export function furtherStatus(a: BookStatus, b: BookStatus): BookStatus {
  return RANK[b] > RANK[a] ? b : a;
}

/**
 * LINE merge of two cached libraries: union by id, and by Google volume (one copy per volume, furthest status and
 * progress win). Shelves are a union by id. The primary's order comes first.
 */
export function mergeBooks(primary: BooksState, source: BooksState): BooksState {
  const shelves = [...primary.shelves];
  for (const s of source.shelves) if (!shelves.some((x) => x.id === s.id)) shelves.push(s);
  const books = primary.books.map((b) => ({ ...b }));
  for (const s of source.books) {
    const hit = books.findIndex((b) => b.id === s.id || (!!s.volumeId && b.volumeId === s.volumeId));
    if (hit < 0) {
      books.push({ ...s });
      continue;
    }
    const p = books[hit];
    const status = furtherStatus(p.status, s.status);
    const from = RANK[s.status] > RANK[p.status] ? s : p;
    books[hit] = withProgress({
      ...p,
      status,
      percent: Math.max(p.percent ?? 0, s.percent ?? 0) || from.percent,
      page: Math.max(p.page ?? 0, s.page ?? 0) || undefined,
      totalPages: p.totalPages ?? s.totalPages,
      shelves: [...new Set([...p.shelves, ...s.shelves])],
    });
  }
  return { books, shelves, syncedAt: 0, legacyQueued: primary.legacyQueued && source.legacyQueued };
}
