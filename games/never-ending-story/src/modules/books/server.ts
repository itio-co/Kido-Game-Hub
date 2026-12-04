/**
 * Books library API (books 2.0.0), mounted by worker/index.ts under /api/books/* for a player bearer token.
 * - GET  /books/search?q=&page=  Google Books search through the Worker: the API key never reaches the device,
 *   results are kid-filtered, cached 24 h (Cache API), and rate-limited per player, per IP and per day.
 * - GET  /books/library          the player's books, shelves and shelf membership (D1 is the source of truth).
 * - POST /books/ops              idempotent upserts from the device (works offline: the client queues them).
 * Every change writes an append-only player_book_events row (evidence for later reading badges).
 * The API key is read with readWorkerSecret (secret_text GOOGLE_BOOKS_API_KEY, then Secrets Store binding
 * GOOGLE_BOOKS_API_KEY_STORE). It is never logged or returned.
 */
import rulesets from './ruleset.json';
import { readWorkerSecret, type WorkerSecretEnv } from '../../lib/workerSecret';
import { BOOK_STATUSES, ID_RE, VOLUME_RE, cleanText, furtherStatus, isPresetCategory, isStatus, safeCover, type BookStatus } from './store.ts';

export const BOOKS_RULESET = '2.0.0';
const RULES = (rulesets as Record<string, Record<string, unknown>>)[BOOKS_RULESET] as {
  searchPageSize: number; searchMaxPages: number; searchQueryMin: number; searchQueryMax: number;
  searchPerPlayer10m: number; searchPerPlayerDay: number; searchPerIp10m: number; booksDailyBudget: number;
  searchCacheSeconds: number; catalogRefreshDays: number; maxMaturity: string; opsPerRequest: number;
  shelfNameMax: number; shelvesMax: number; booksMax: number; denyWords: string[];
};
export const BOOKS_RULES = RULES;

type Stmt = {
  bind(...args: unknown[]): Stmt;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<unknown>;
};
export type BooksDb = { prepare(sql: string): Stmt; batch(list: Stmt[]): Promise<unknown> };
export type BooksEnv = WorkerSecretEnv & { DB: BooksDb };

const API = 'https://www.googleapis.com/books/v1';
const UPSTREAM_TIMEOUT_MS = 6000;
const MIN = 60_000;
const DAY = 86_400_000;
/** Words that keep a volume out of a kid's search even when Google marks it NOT_MATURE. */
const DENY = new RegExp(RULES.denyWords.join('|'), 'i');
const VOLUME_FIELDS = 'id,volumeInfo(title,subtitle,authors,publishedDate,categories,pageCount,imageLinks/thumbnail,imageLinks/smallThumbnail,language,maturityRating,industryIdentifiers,description,infoLink)';

const json = (data: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra } });
const err = (status: number, error: string) => json({ ok: false, error }, status);

async function sha256Hex(s: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  return [...d].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** IPv6 rotates inside a /64, so rate limits use the prefix. */
export function ipPrefix(req: Request): string {
  const ip = (req.headers.get('cf-connecting-ip') || '').trim();
  if (!ip) return 'unknown';
  if (ip.includes(':')) return ip.split(':').slice(0, 4).join(':') + '::/64';
  return ip;
}

/** NFC, collapse spaces, strip control chars, cap the length. An ISBN (10/13 digits) becomes isbn:<n>. */
export function normalizeQuery(raw: string): string {
  const q = raw.normalize('NFC').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, RULES.searchQueryMax);
  const digits = q.replace(/[-\s]/g, '');
  if (/^(97[89])?\d{9}[\dXx]$/.test(digits)) return `isbn:${digits.toUpperCase()}`;
  return q;
}
const hasThai = (s: string) => /[\u0E00-\u0E7F]/.test(s);

/** A volume as the client sees it (search card, library row). */
export type VolumeCard = {
  volumeId: string; title: string; authors: string[]; year?: string; cover?: string; language?: string;
  pageCount?: number; categories: string[]; description?: string; infoLink: string;
};

type RawVolume = { id?: unknown; volumeInfo?: Record<string, unknown> };

export function infoLinkFor(volumeId: string): string {
  return `https://books.google.com/books?id=${encodeURIComponent(volumeId)}`;
}

/** Strip HTML and control chars; Google descriptions can carry tags. */
function plain(text: unknown, max: number): string | undefined {
  if (typeof text !== 'string') return undefined;
  const out = text.replace(/<[^>]*>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim();
  return out ? out.slice(0, max) : undefined;
}

/** Kid filter + clean-up of one Google volume. Null = not shown to a child (or unusable). */
export function cardOf(raw: RawVolume): (VolumeCard & { maturity: string; isbn13?: string }) | null {
  const id = typeof raw?.id === 'string' ? raw.id : '';
  const v = raw?.volumeInfo ?? {};
  if (!VOLUME_RE.test(id)) return null;
  const title = cleanText(v.title, 200);
  if (!title) return null;
  if (v.maturityRating !== 'NOT_MATURE') return null;
  const categories = Array.isArray(v.categories) ? v.categories.filter((c): c is string => typeof c === 'string').map((c) => cleanText(c, 80)).slice(0, 5) : [];
  if (DENY.test(title) || categories.some((c) => DENY.test(c))) return null;
  const authors = Array.isArray(v.authors) ? v.authors.filter((a): a is string => typeof a === 'string').map((a) => cleanText(a, 80)).filter(Boolean).slice(0, 5) : [];
  const links = (v.imageLinks ?? {}) as Record<string, unknown>;
  const cover = safeCover(links.thumbnail) ?? safeCover(links.smallThumbnail);
  const pageCount = typeof v.pageCount === 'number' && v.pageCount > 0 && v.pageCount < 100_000 ? Math.round(v.pageCount) : undefined;
  const year = typeof v.publishedDate === 'string' ? v.publishedDate.slice(0, 4) : undefined;
  const ids = Array.isArray(v.industryIdentifiers) ? (v.industryIdentifiers as Array<Record<string, unknown>>) : [];
  const isbn13 = ids.find((x) => x?.type === 'ISBN_13' && typeof x.identifier === 'string')?.identifier as string | undefined;
  const subtitle = cleanText(v.subtitle, 200);
  return {
    volumeId: id,
    title: subtitle ? `${title}: ${subtitle}`.slice(0, 200) : title,
    authors,
    ...(year && /^\d{4}$/.test(year) ? { year } : {}),
    ...(cover ? { cover } : {}),
    ...(typeof v.language === 'string' ? { language: v.language.slice(0, 8) } : {}),
    ...(pageCount ? { pageCount } : {}),
    categories,
    ...(plain(v.description, 300) ? { description: plain(v.description, 300) } : {}),
    infoLink: infoLinkFor(id),
    maturity: 'NOT_MATURE',
    ...(isbn13 && /^\d{13}$/.test(isbn13) ? { isbn13 } : {}),
  };
}

async function upstream(url: string): Promise<{ status: number; data: unknown; ms: number }> {
  const t0 = Date.now();
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: ctl.signal, headers: { accept: 'application/json' } });
    const data = res.ok ? await res.json().catch(() => null) : null;
    return { status: res.status, data, ms: Date.now() - t0 };
  } catch {
    return { status: 599, data: null, ms: Date.now() - t0 };
  } finally {
    clearTimeout(timer);
  }
}

async function logCall(db: BooksDb, row: { pid: string | null; kind: 'search' | 'volume'; upstream: boolean; q?: string; ip?: string; status: number; ms: number; now: number }): Promise<number | null> {
  const qh = row.q ? await sha256Hex(row.q.toLowerCase()) : null;
  const out = await db.prepare('INSERT INTO books_api_calls (player_id, kind, upstream, q_sha256, ip_prefix, status, ms, created_at) VALUES (?,?,?,?,?,?,?,?) RETURNING id')
    .bind(row.pid, row.kind, row.upstream ? 1 : 0, qh, row.ip ?? null, row.status, row.ms, row.now).first<{ id: number }>();
  return out?.id ?? null;
}

async function count(db: BooksDb, sql: string, ...args: unknown[]): Promise<number> {
  return (await db.prepare(sql).bind(...args).first<{ n: number }>())?.n ?? 0;
}

/** Which limit (if any) blocks this search. Quota budget counts only real Google calls. */
export async function searchLimit(db: BooksDb, pid: string, ip: string, now: number): Promise<'player' | 'ip' | 'budget' | null> {
  if (await count(db, "SELECT COUNT(*) AS n FROM books_api_calls WHERE player_id=? AND kind='search' AND created_at>?", pid, now - 10 * MIN) >= RULES.searchPerPlayer10m) return 'player';
  if (await count(db, "SELECT COUNT(*) AS n FROM books_api_calls WHERE player_id=? AND kind='search' AND created_at>?", pid, now - DAY) >= RULES.searchPerPlayerDay) return 'player';
  if (ip !== 'unknown' && await count(db, "SELECT COUNT(*) AS n FROM books_api_calls WHERE ip_prefix=? AND kind='search' AND created_at>?", ip, now - 10 * MIN) >= RULES.searchPerIp10m) return 'ip';
  if (await count(db, 'SELECT COUNT(*) AS n FROM books_api_calls WHERE upstream=1 AND created_at>?', now - DAY) >= RULES.booksDailyBudget) return 'budget';
  return null;
}

type CacheLike = { match(req: Request): Promise<Response | undefined>; put(req: Request, res: Response): Promise<void> };
function edgeCache(): CacheLike | null {
  const c = (globalThis as { caches?: { default?: CacheLike } }).caches;
  return c?.default ?? null;
}

async function blocked(db: BooksDb, ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const { results } = await db.prepare(`SELECT volume_id FROM books_blocklist WHERE volume_id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all<{ volume_id: string }>();
  return new Set(results.map((r) => r.volume_id));
}

async function searchUpstream(key: string, q: string, page: number, lang: string | null): Promise<{ status: number; ms: number; items: VolumeCard[]; total: number }> {
  const u = new URL(`${API}/volumes`);
  u.searchParams.set('q', q);
  u.searchParams.set('printType', 'books');
  u.searchParams.set('maxAllowedMaturityRating', RULES.maxMaturity);
  u.searchParams.set('maxResults', String(RULES.searchPageSize));
  u.searchParams.set('startIndex', String(page * RULES.searchPageSize));
  u.searchParams.set('projection', 'full'); // lite has no pageCount; `fields` keeps the reply small
  u.searchParams.set('fields', `totalItems,items(${VOLUME_FIELDS})`);
  if (lang) u.searchParams.set('langRestrict', lang);
  u.searchParams.set('key', key);
  const r = await upstream(u.href);
  const data = (r.data ?? {}) as { items?: RawVolume[]; totalItems?: number };
  const items = (Array.isArray(data.items) ? data.items : []).map(cardOf).filter((x): x is NonNullable<ReturnType<typeof cardOf>> => !!x)
    .map(({ maturity: _m, isbn13: _i, ...card }) => card);
  return { status: r.status, ms: r.ms, items, total: typeof data.totalItems === 'number' ? data.totalItems : 0 };
}

export async function searchRoute(req: Request, env: BooksEnv, pid: string, now = Date.now()): Promise<Response> {
  const url = new URL(req.url);
  const q = normalizeQuery(url.searchParams.get('q') ?? '');
  const page = Math.max(0, Math.min(RULES.searchMaxPages - 1, Number.parseInt(url.searchParams.get('page') ?? '0', 10) || 0));
  if ([...q.replace(/^isbn:/, '')].length < RULES.searchQueryMin) return err(400, 'query_too_short');
  const ip = ipPrefix(req);
  const limit = await searchLimit(env.DB, pid, ip, now);
  if (limit) {
    await logCall(env.DB, { pid, kind: 'search', upstream: false, q, ip, status: 429, ms: 0, now });
    return err(429, limit === 'budget' ? 'search_busy' : 'rate_limited');
  }
  const cache = edgeCache();
  const cacheKey = new Request(`${url.origin}/__books-cache/search/v1/${page}/${await sha256Hex(q.toLowerCase())}`);
  let items: VolumeCard[] | null = null;
  let more = false;
  let calledUpstream = false;
  let status = 200;
  let ms = 0;
  const hit = cache ? await cache.match(cacheKey).catch(() => undefined) : undefined;
  if (hit) {
    const body = (await hit.json().catch(() => null)) as { items?: VolumeCard[]; more?: boolean } | null;
    if (body?.items) { items = body.items; more = !!body.more; }
  }
  if (!items) {
    const key = await readWorkerSecret(env, 'GOOGLE_BOOKS_API_KEY');
    if (!key) {
      await logCall(env.DB, { pid, kind: 'search', upstream: false, q, ip, status: 503, ms: 0, now });
      return err(503, 'search_unavailable');
    }
    calledUpstream = true;
    let r = await searchUpstream(key, q, page, null);
    // A Thai query that finds nothing worldwide gets one retry limited to Thai books.
    if (r.status === 200 && r.items.length === 0 && hasThai(q)) {
      await logCall(env.DB, { pid, kind: 'search', upstream: true, q, ip, status: r.status, ms: r.ms, now });
      r = await searchUpstream(key, q, page, 'th');
    }
    status = r.status;
    ms = r.ms;
    if (r.status !== 200) {
      await logCall(env.DB, { pid, kind: 'search', upstream: true, q, ip, status: r.status, ms, now });
      return err(r.status === 429 ? 429 : 503, r.status === 429 ? 'search_busy' : 'search_unavailable');
    }
    items = r.items;
    more = (page + 1) * RULES.searchPageSize < Math.min(r.total, RULES.searchMaxPages * RULES.searchPageSize) && r.items.length > 0;
    if (cache) {
      const put = new Response(JSON.stringify({ items, more }), { headers: { 'content-type': 'application/json', 'cache-control': `public, max-age=${RULES.searchCacheSeconds}` } });
      await cache.put(cacheKey, put).catch(() => {});
    }
  }
  await logCall(env.DB, { pid, kind: 'search', upstream: calledUpstream, q, ip, status, ms, now });
  const block = await blocked(env.DB, items.map((i) => i.volumeId));
  const shown = items.filter((i) => !block.has(i.volumeId));
  const ids = shown.map((i) => i.volumeId);
  const mine = ids.length
    ? new Set((await env.DB.prepare(`SELECT volume_id FROM player_books WHERE player_id=? AND removed_at IS NULL AND volume_id IN (${ids.map(() => '?').join(',')})`).bind(pid, ...ids).all<{ volume_id: string }>()).results.map((r) => r.volume_id))
    : new Set<string>();
  return json({ ok: true, q, page, more, attribution: 'Google Books', items: shown.map((i) => ({ ...i, inLibrary: mine.has(i.volumeId) })) });
}

type CatalogRow = { volume_id: string; title: string; authors_json: string; cover_url: string | null; page_count: number | null; maturity: string; info_link: string; fetched_at: number };

/** Catalog row for a volume: fresh D1 copy, else one Google lookup (kid-filtered). */
export async function ensureVolume(env: BooksEnv, volumeId: string, pid: string, now: number): Promise<{ ok: true; row: CatalogRow } | { ok: false; reason: 'retry' | 'blocked' | 'not_found' }> {
  if (!VOLUME_RE.test(volumeId)) return { ok: false, reason: 'not_found' };
  if ((await blocked(env.DB, [volumeId])).size) return { ok: false, reason: 'blocked' };
  const have = await env.DB.prepare('SELECT volume_id, title, authors_json, cover_url, page_count, maturity, info_link, fetched_at FROM books_catalog WHERE volume_id=?').bind(volumeId).first<CatalogRow>();
  if (have && now - have.fetched_at < RULES.catalogRefreshDays * DAY) return { ok: true, row: have };
  const key = await readWorkerSecret(env, 'GOOGLE_BOOKS_API_KEY');
  if (!key) return have ? { ok: true, row: have } : { ok: false, reason: 'retry' };
  const u = new URL(`${API}/volumes/${encodeURIComponent(volumeId)}`);
  u.searchParams.set('fields', VOLUME_FIELDS);
  u.searchParams.set('key', key);
  const r = await upstream(u.href);
  const callId = await logCall(env.DB, { pid, kind: 'volume', upstream: true, status: r.status, ms: r.ms, now });
  if (r.status === 404) return { ok: false, reason: 'not_found' };
  if (r.status !== 200) return have ? { ok: true, row: have } : { ok: false, reason: 'retry' };
  const card = cardOf(r.data as RawVolume);
  if (!card || card.volumeId !== volumeId) return { ok: false, reason: 'blocked' };
  const row: CatalogRow = { volume_id: volumeId, title: card.title, authors_json: JSON.stringify(card.authors), cover_url: card.cover ?? null, page_count: card.pageCount ?? null, maturity: card.maturity, info_link: card.infoLink, fetched_at: now };
  const snapshot = await sha256Hex(JSON.stringify({ ...card, description: undefined }));
  await env.DB.prepare(
    `INSERT INTO books_catalog (volume_id, title, subtitle, authors_json, published, language, page_count, categories_json, isbn13, cover_url, maturity, info_link, fetched_at, fetch_call_id, snapshot_sha256)
     VALUES (?,?,NULL,?,?,?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT(volume_id) DO UPDATE SET title=excluded.title, authors_json=excluded.authors_json, published=excluded.published, language=excluded.language,
       page_count=excluded.page_count, categories_json=excluded.categories_json, isbn13=excluded.isbn13, cover_url=excluded.cover_url, maturity=excluded.maturity,
       info_link=excluded.info_link, fetched_at=excluded.fetched_at, fetch_call_id=excluded.fetch_call_id, snapshot_sha256=excluded.snapshot_sha256`,
  ).bind(volumeId, card.title, row.authors_json, card.year ?? null, card.language ?? null, row.page_count, JSON.stringify(card.categories), card.isbn13 ?? null, row.cover_url, card.maturity, card.infoLink, now, callId, snapshot).run();
  return { ok: true, row };
}

/** The library as the client caches it. */
export async function readLibrary(db: BooksDb, pid: string): Promise<{ books: unknown[]; shelves: unknown[] }> {
  const { results: rows } = await db.prepare(
    `SELECT b.id, b.volume_id, b.manual_title, b.manual_author, b.status, b.percent, b.page, b.total_pages, b.source, b.added_at,
            c.title AS c_title, c.authors_json, c.cover_url, c.page_count, c.info_link
       FROM player_books b LEFT JOIN books_catalog c ON c.volume_id = b.volume_id
      WHERE b.player_id=? AND b.removed_at IS NULL ORDER BY b.added_at DESC, b.id`,
  ).bind(pid).all<Record<string, unknown>>();
  const { results: shelves } = await db.prepare('SELECT id, name, preset FROM book_collections WHERE player_id=? AND removed_at IS NULL ORDER BY created_at, id').bind(pid).all<{ id: string; name: string; preset: string | null }>();
  const { results: items } = await db.prepare(
    `SELECT i.collection_id, i.player_book_id FROM book_collection_items i JOIN book_collections c ON c.id = i.collection_id
      WHERE c.player_id=? AND c.removed_at IS NULL AND i.removed_at IS NULL`,
  ).bind(pid).all<{ collection_id: string; player_book_id: string }>();
  const on = new Map<string, string[]>();
  for (const i of items) on.set(i.player_book_id, [...(on.get(i.player_book_id) ?? []), i.collection_id]);
  const authors = (s: unknown) => { try { const a = JSON.parse(String(s ?? '[]')); return Array.isArray(a) ? a.join(', ') : ''; } catch { return ''; } };
  return {
    books: rows.map((r) => ({
      id: r.id,
      title: (r.c_title as string) || (r.manual_title as string) || '',
      author: r.volume_id ? authors(r.authors_json) : ((r.manual_author as string) ?? ''),
      status: r.status,
      ...(r.percent != null ? { percent: r.percent } : {}),
      ...(r.page != null ? { page: r.page } : {}),
      ...(r.total_pages != null ? { totalPages: r.total_pages } : {}),
      ...(r.volume_id ? { volumeId: r.volume_id } : {}),
      ...(r.cover_url ? { cover: r.cover_url } : {}),
      ...(r.page_count ? { pageCount: r.page_count } : {}),
      shelves: on.get(String(r.id)) ?? [],
      source: r.source,
      addedAt: r.added_at,
    })),
    shelves: shelves.map((s) => ({ id: s.id, name: s.name, ...(s.preset ? { preset: s.preset } : {}) })),
  };
}

export type BookOp =
  | { opId: string; kind: 'book.put'; book: { id: string; volumeId?: string; title?: string; author?: string; status: BookStatus; percent?: number; page?: number; totalPages?: number; shelves?: string[]; source?: string } }
  | { opId: string; kind: 'book.remove'; id: string }
  | { opId: string; kind: 'shelf.put'; shelf: { id: string; name?: string; preset?: string } }
  | { opId: string; kind: 'shelf.remove'; id: string };
export type OpResult = { opId: string; result: 'ok' | 'retry' | 'rejected'; reason?: string };

type BookRow = { id: string; player_id: string; volume_id: string | null; manual_title: string | null; manual_author: string | null; status: BookStatus; percent: number | null; page: number | null; total_pages: number | null; removed_at: number | null; finished_at: number | null };

const intOrNull = (v: unknown, min: number, max: number) => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? Math.round(v) : null);

function progressOf(status: BookStatus, percent: unknown, page: unknown, total: unknown): { percent: number | null; page: number | null; total_pages: number | null } {
  if (status !== 'reading') return { percent: null, page: null, total_pages: null };
  const p = intOrNull(page, 1, 100_000);
  const t = intOrNull(total, 1, 100_000);
  const auto = p && t ? Math.min(100, Math.round((p / t) * 100)) : null;
  return { percent: auto ?? intOrNull(percent, 0, 100), page: p, total_pages: t };
}

async function applyOp(env: BooksEnv, pid: string, origin: string, op: BookOp, now: number, source: 'client' | 'legacy'): Promise<OpResult> {
  const db = env.DB;
  const opId = op.opId;
  const ev = (kind: string, ref: { book?: string | null; shelf?: string | null }, from: unknown, to: unknown) =>
    db.prepare('INSERT OR IGNORE INTO player_book_events (player_id, origin_player_id, player_book_id, collection_id, kind, from_json, to_json, source, client_op_id, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .bind(pid, origin, ref.book ?? null, ref.shelf ?? null, kind, from === null ? null : JSON.stringify(from), JSON.stringify(to), source, opId, now);
  const reject = (reason: string): OpResult => ({ opId, result: 'rejected', reason });

  if (op.kind === 'shelf.put') {
    const id = String(op.shelf?.id ?? '');
    if (!ID_RE.test(id)) return reject('bad_id');
    const preset = typeof op.shelf.preset === 'string' && isPresetCategory(op.shelf.preset) ? op.shelf.preset : null;
    const name = cleanText(op.shelf.name, RULES.shelfNameMax);
    if (!name && !preset) return reject('bad_name');
    const have = await db.prepare('SELECT player_id, name, preset, removed_at FROM book_collections WHERE id=?').bind(id).first<{ player_id: string; name: string; preset: string | null; removed_at: number | null }>();
    if (have && have.player_id !== pid) return reject('not_yours');
    if (!have) {
      if (await count(db, 'SELECT COUNT(*) AS n FROM book_collections WHERE player_id=? AND removed_at IS NULL', pid) >= RULES.shelvesMax) return reject('too_many_shelves');
      await db.batch([
        db.prepare('INSERT INTO book_collections (id, player_id, origin_player_id, name, preset, created_at, updated_at) VALUES (?,?,?,?,?,?,?)').bind(id, pid, origin, name, preset, now, now),
        ev('collection_created', { shelf: id }, null, { name, preset }),
      ]);
      return { opId, result: 'ok' };
    }
    const stmts: Stmt[] = [];
    if (have.name !== name || (have.preset ?? null) !== preset || have.removed_at) {
      stmts.push(db.prepare('UPDATE book_collections SET name=?, preset=?, removed_at=NULL, updated_at=? WHERE id=?').bind(name, preset, now, id));
      stmts.push(ev('collection_renamed', { shelf: id }, { name: have.name, preset: have.preset, removed: !!have.removed_at }, { name, preset }));
    }
    if (stmts.length) await db.batch(stmts);
    return { opId, result: 'ok' };
  }

  if (op.kind === 'shelf.remove') {
    const id = String(op.id ?? '');
    const have = await db.prepare('SELECT player_id, removed_at FROM book_collections WHERE id=?').bind(id).first<{ player_id: string; removed_at: number | null }>();
    if (!have) return { opId, result: 'ok' };
    if (have.player_id !== pid) return reject('not_yours');
    if (have.removed_at) return { opId, result: 'ok' };
    await db.batch([
      db.prepare('UPDATE book_collections SET removed_at=?, updated_at=? WHERE id=?').bind(now, now, id),
      db.prepare('UPDATE book_collection_items SET removed_at=? WHERE collection_id=? AND removed_at IS NULL').bind(now, id),
      ev('collection_removed', { shelf: id }, null, { removed: true }),
    ]);
    return { opId, result: 'ok' };
  }

  if (op.kind === 'book.remove') {
    const id = String(op.id ?? '');
    const have = await db.prepare('SELECT player_id, removed_at, status FROM player_books WHERE id=?').bind(id).first<{ player_id: string; removed_at: number | null; status: string }>();
    if (!have) return { opId, result: 'ok' };
    if (have.player_id !== pid) return reject('not_yours');
    if (have.removed_at) return { opId, result: 'ok' };
    await db.batch([
      db.prepare('UPDATE player_books SET removed_at=?, updated_at=? WHERE id=?').bind(now, now, id),
      ev('removed', { book: id }, { status: have.status }, { removed: true }),
    ]);
    return { opId, result: 'ok' };
  }

  if (op.kind !== 'book.put') return reject('bad_kind');
  const b = op.book ?? ({} as Extract<BookOp, { kind: 'book.put' }>['book']);
  const id = String(b.id ?? '');
  if (!ID_RE.test(id)) return reject('bad_id');
  if (!isStatus(b.status)) return reject('bad_status');
  const status: BookStatus = b.status;
  const prog = progressOf(status, b.percent, b.page, b.totalPages);
  const have = await db.prepare('SELECT id, player_id, volume_id, manual_title, manual_author, status, percent, page, total_pages, removed_at, finished_at FROM player_books WHERE id=?').bind(id).first<BookRow>();
  if (have && have.player_id !== pid) return reject('not_yours');
  const volumeId = typeof b.volumeId === 'string' && b.volumeId ? b.volumeId : null;
  const stmts: Stmt[] = [];
  if (!have) {
    if (await count(db, 'SELECT COUNT(*) AS n FROM player_books WHERE player_id=? AND removed_at IS NULL', pid) >= RULES.booksMax) return reject('too_many_books');
    let manualTitle: string | null = null;
    let manualAuthor: string | null = null;
    if (volumeId) {
      const vol = await ensureVolume(env, volumeId, pid, now);
      if (!vol.ok) return vol.reason === 'retry' ? { opId, result: 'retry', reason: 'volume_unavailable' } : reject(vol.reason);
      if (await count(db, 'SELECT COUNT(*) AS n FROM player_books WHERE player_id=? AND volume_id=? AND removed_at IS NULL', pid, volumeId)) return reject('duplicate_volume');
    } else {
      manualTitle = cleanText(b.title, 200);
      manualAuthor = cleanText(b.author, 200) || null;
      if (!manualTitle) return reject('bad_title');
    }
    const src = volumeId ? 'search' : source === 'legacy' || b.source === 'legacy' ? 'legacy' : 'manual';
    stmts.push(db.prepare(
      `INSERT INTO player_books (id, player_id, origin_player_id, volume_id, manual_title, manual_author, status, percent, page, total_pages, source, added_at, updated_at, finished_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    ).bind(id, pid, origin, volumeId, manualTitle, manualAuthor, status, prog.percent, prog.page, prog.total_pages, src, now, now, status === 'finished' ? now : null));
    stmts.push(ev('added', { book: id }, null, { volumeId, title: manualTitle, author: manualAuthor, status, ...prog, source: src }));
  } else {
    if (have.removed_at) {
      if (have.volume_id && await count(db, 'SELECT COUNT(*) AS n FROM player_books WHERE player_id=? AND volume_id=? AND removed_at IS NULL AND id<>?', pid, have.volume_id, id)) return reject('duplicate_volume');
      stmts.push(db.prepare('UPDATE player_books SET removed_at=NULL, updated_at=? WHERE id=?').bind(now, id));
      stmts.push(ev('restored', { book: id }, { removed: true }, { removed: false }));
    }
    if (have.status !== status) {
      stmts.push(db.prepare('UPDATE player_books SET status=?, finished_at=COALESCE(finished_at, ?), updated_at=? WHERE id=?').bind(status, status === 'finished' ? now : null, now, id));
      stmts.push(ev('status', { book: id }, { status: have.status }, { status }));
    }
    if (have.percent !== prog.percent || have.page !== prog.page || have.total_pages !== prog.total_pages) {
      stmts.push(db.prepare('UPDATE player_books SET percent=?, page=?, total_pages=?, updated_at=? WHERE id=?').bind(prog.percent, prog.page, prog.total_pages, now, id));
      if (status === 'reading') stmts.push(ev('progress', { book: id }, { percent: have.percent, page: have.page, totalPages: have.total_pages }, { percent: prog.percent, page: prog.page, totalPages: prog.total_pages }));
    }
    if (!have.volume_id) {
      const t = cleanText(b.title, 200);
      const a = cleanText(b.author, 200) || null;
      if (t && (t !== have.manual_title || a !== have.manual_author)) {
        stmts.push(db.prepare('UPDATE player_books SET manual_title=?, manual_author=?, updated_at=? WHERE id=?').bind(t, a, now, id));
        stmts.push(ev('edited', { book: id }, { title: have.manual_title, author: have.manual_author }, { title: t, author: a }));
      }
    }
  }
  // Shelf membership: the op carries the full list; unknown or foreign shelves are ignored.
  if (Array.isArray(b.shelves)) {
    const want = new Set(b.shelves.filter((s): s is string => typeof s === 'string' && ID_RE.test(s)).slice(0, RULES.shelvesMax));
    const { results: mine } = await db.prepare('SELECT id FROM book_collections WHERE player_id=? AND removed_at IS NULL').bind(pid).all<{ id: string }>();
    const valid = new Set(mine.map((r) => r.id));
    const { results: cur } = await db.prepare('SELECT collection_id, removed_at FROM book_collection_items WHERE player_book_id=?').bind(id).all<{ collection_id: string; removed_at: number | null }>();
    const active = new Set(cur.filter((r) => !r.removed_at).map((r) => r.collection_id));
    for (const s of want) {
      if (!valid.has(s) || active.has(s)) continue;
      stmts.push(db.prepare('INSERT INTO book_collection_items (collection_id, player_book_id, added_at, removed_at) VALUES (?,?,?,NULL) ON CONFLICT(collection_id, player_book_id) DO UPDATE SET removed_at=NULL, added_at=excluded.added_at').bind(s, id, now));
      stmts.push(ev('shelved', { book: id, shelf: s }, null, { shelf: s }));
    }
    for (const s of active) {
      if (want.has(s) || !valid.has(s)) continue;
      stmts.push(db.prepare('UPDATE book_collection_items SET removed_at=? WHERE collection_id=? AND player_book_id=?').bind(now, s, id));
      stmts.push(ev('unshelved', { book: id, shelf: s }, { shelf: s }, { removed: true }));
    }
  }
  if (stmts.length) await db.batch(stmts);
  return { opId, result: 'ok' };
}

export async function opsRoute(req: Request, env: BooksEnv, pid: string, now = Date.now()): Promise<Response> {
  let b: { ops?: unknown; legacy?: unknown };
  try { b = (await req.json()) as typeof b; } catch { return err(400, 'bad json'); }
  if (!Array.isArray(b.ops)) return err(400, 'bad ops');
  if (b.ops.length > RULES.opsPerRequest) return err(413, 'too many ops');
  const origin = pid;
  const results: OpResult[] = [];
  for (const raw of b.ops as BookOp[]) {
    const opId = typeof raw?.opId === 'string' && ID_RE.test(raw.opId) ? raw.opId : '';
    if (!opId) { results.push({ opId: String(raw?.opId ?? ''), result: 'rejected', reason: 'bad_op_id' }); continue; }
    try {
      results.push(await applyOp(env, pid, origin, { ...raw, opId }, now, b.legacy === true ? 'legacy' : 'client'));
    } catch {
      results.push({ opId, result: 'retry', reason: 'server' });
    }
  }
  return json({ ok: true, results, library: await readLibrary(env.DB, pid) });
}

/** Router for /api/books/* (path is the part after /books). The caller has already resolved the player. */
export async function booksApi(req: Request, env: BooksEnv, path: string, pid: string | null): Promise<Response> {
  if (!pid) return err(401, 'unauthorized');
  if (path === '/search' && req.method === 'GET') return searchRoute(req, env, pid);
  if (path === '/library' && req.method === 'GET') return json({ ok: true, ruleset: BOOKS_RULESET, ...(await readLibrary(env.DB, pid)) });
  if (path === '/ops' && req.method === 'POST') return opsRoute(req, env, pid);
  return err(404, 'no such endpoint');
}

type MergeRow = { id: string; volume_id: string | null; status: BookStatus; percent: number | null; page: number | null; total_pages: number | null };

/**
 * LINE merge (called inside mergePlayers' batch): move the source's books, shelves and events to the primary.
 * The same Google volume on both sides is folded into the primary's row (furthest status and progress win), the
 * source row is soft-removed with merged_into, and its shelf memberships move to the kept row. Nothing is deleted.
 * Returns no statements when the books tables do not exist yet (Worker deployed before migration 012).
 */
export async function booksMergeStatements(db: BooksDb, primaryId: string, sourceId: string, now: number): Promise<Stmt[]> {
  let src: MergeRow[];
  let pri: MergeRow[];
  try {
    const q = 'SELECT id, volume_id, status, percent, page, total_pages FROM player_books WHERE player_id=? AND removed_at IS NULL';
    src = (await db.prepare(q).bind(sourceId).all<MergeRow>()).results;
    pri = (await db.prepare(q).bind(primaryId).all<MergeRow>()).results;
  } catch {
    return [];
  }
  const stmts: Stmt[] = [];
  const byVolume = new Map(pri.filter((r) => r.volume_id).map((r) => [r.volume_id as string, r]));
  for (const s of src) {
    const keep = s.volume_id ? byVolume.get(s.volume_id) : undefined;
    if (!keep) continue;
    const status = furtherStatus(keep.status, s.status);
    const pick = (a: number | null, b2: number | null) => (a == null ? b2 : b2 == null ? a : Math.max(a, b2));
    const next = status === 'reading' ? { percent: pick(keep.percent, s.percent), page: pick(keep.page, s.page), total_pages: keep.total_pages ?? s.total_pages } : { percent: null, page: null, total_pages: null };
    stmts.push(db.prepare('UPDATE player_books SET status=?, percent=?, page=?, total_pages=?, finished_at=CASE WHEN ?=\'finished\' THEN COALESCE(finished_at, ?) ELSE finished_at END, updated_at=? WHERE id=?')
      .bind(status, next.percent, next.page, next.total_pages, status, now, now, keep.id));
    stmts.push(db.prepare('UPDATE player_books SET removed_at=?, merged_into=?, updated_at=? WHERE id=?').bind(now, keep.id, now, s.id));
    stmts.push(db.prepare('UPDATE OR IGNORE book_collection_items SET player_book_id=? WHERE player_book_id=?').bind(keep.id, s.id));
    stmts.push(db.prepare("INSERT INTO player_book_events (player_id, origin_player_id, player_book_id, kind, from_json, to_json, source, created_at) VALUES (?,?,?,'merged',?,?,'merge',?)")
      .bind(primaryId, primaryId, keep.id, JSON.stringify({ kept: { status: keep.status, percent: keep.percent, page: keep.page }, folded: { id: s.id, status: s.status, percent: s.percent, page: s.page } }), JSON.stringify({ status, ...next }), now));
  }
  stmts.push(db.prepare('UPDATE player_books SET player_id=? WHERE player_id=?').bind(primaryId, sourceId));
  stmts.push(db.prepare('UPDATE book_collections SET player_id=? WHERE player_id=?').bind(primaryId, sourceId));
  stmts.push(db.prepare('UPDATE player_book_events SET player_id=? WHERE player_id=?').bind(primaryId, sourceId));
  return stmts;
}

export { BOOK_STATUSES };
