/**
 * Books client (books 2.0.0): Google Books search through our Worker, and the offline-safe outbox of library ops.
 * Ops are kept in `nesg.books-outbox.v1` until POST /api/books/ops answers; the server reply carries the whole
 * library, which replaces the cache (ops the server asked to retry are re-applied on top).
 */
import { apiCall, ensureToken } from '../../lib/cloudSync';
import { isOffline } from '../../lib/connectivity';
import { appStorage } from '../../lib/deployment';
import { applyOps, legacyOps, type BookOp } from './ops.ts';
import { parseBooks, type BooksState } from './store.ts';

const OUTBOX_KEY = 'nesg.books-outbox.v1';
const CHUNK = 100;

type Queued = { op: BookOp; legacy?: boolean };

export type SearchItem = {
  volumeId: string;
  title: string;
  authors: string[];
  year?: string;
  cover?: string;
  language?: string;
  pageCount?: number;
  categories: string[];
  description?: string;
  infoLink: string;
  inLibrary: boolean;
};
export type SearchError = 'offline' | 'busy' | 'rate_limited' | 'unavailable' | 'too_short';
export type SearchReply = { ok: true; items: SearchItem[]; more: boolean } | { ok: false; error: SearchError };

function readOutbox(): Queued[] {
  try {
    const raw = JSON.parse(appStorage.getItem(OUTBOX_KEY) ?? '[]');
    return Array.isArray(raw) ? raw.filter((q) => q && typeof q === 'object' && q.op && typeof q.op.opId === 'string') : [];
  } catch {
    return [];
  }
}
function writeOutbox(list: Queued[]): void {
  if (list.length) appStorage.setItem(OUTBOX_KEY, JSON.stringify(list));
  else appStorage.removeItem(OUTBOX_KEY);
}

export function pendingOps(): number {
  return readOutbox().length;
}

export function queueOps(ops: BookOp[], legacy = false): void {
  if (!ops.length) return;
  writeOutbox([...readOutbox(), ...ops.map((op) => ({ op, ...(legacy ? { legacy: true } : {}) }))]);
}

/** Search Google Books (kid-filtered on the server). Needs the network. */
export async function searchBooks(q: string, page = 0): Promise<SearchReply> {
  if (q.trim().length < 2) return { ok: false, error: 'too_short' };
  if (isOffline()) return { ok: false, error: 'offline' };
  if (!(await ensureToken())) return { ok: false, error: 'offline' };
  const res = await apiCall(`books/search?q=${encodeURIComponent(q.trim())}&page=${page}`);
  if (!res) return { ok: false, error: 'offline' };
  const body = (await res.json().catch(() => null)) as { ok?: boolean; items?: SearchItem[]; more?: boolean; error?: string } | null;
  if (res.ok && body?.ok && Array.isArray(body.items)) return { ok: true, items: body.items, more: !!body.more };
  const e = body?.error;
  return { ok: false, error: e === 'search_busy' ? 'busy' : e === 'rate_limited' ? 'rate_limited' : e === 'query_too_short' ? 'too_short' : 'unavailable' };
}

let inflight: Promise<BooksState | null> | null = null;

/**
 * Upload the old Book Mark list once, flush queued ops, and return the server's library (or null when offline:
 * the caller keeps its cache). Safe to call often; concurrent calls share one run.
 */
export function syncBooks(state: BooksState): Promise<BooksState | null> {
  inflight ??= run(state).finally(() => { inflight = null; });
  return inflight;
}

async function run(state: BooksState): Promise<BooksState | null> {
  let current = state;
  if (!current.legacyQueued) {
    queueOps(legacyOps(current), true);
    current = { ...current, legacyQueued: true };
  }
  if (isOffline() || !(await ensureToken())) return current === state ? null : current;
  let library: unknown = null;
  for (;;) {
    const box = readOutbox();
    if (!box.length) break;
    const legacy = !!box[0].legacy;
    const batch: Queued[] = [];
    for (const q of box) {
      if (!!q.legacy !== legacy || batch.length >= CHUNK) break;
      batch.push(q);
    }
    const res = await apiCall('books/ops', { method: 'POST', body: JSON.stringify({ ops: batch.map((q) => q.op), legacy }) });
    if (!res?.ok) return current === state ? null : current;
    const body = (await res.json().catch(() => null)) as { results?: Array<{ opId: string; result: string }>; library?: unknown } | null;
    if (!body?.results) return current === state ? null : current;
    const retry = new Set(body.results.filter((r) => r.result === 'retry').map((r) => r.opId));
    const sent = new Set(batch.map((q) => q.op.opId));
    // Keep retry ops (and anything queued meanwhile); drop the rest of this batch.
    writeOutbox(readOutbox().filter((q) => !sent.has(q.op.opId) || retry.has(q.op.opId)));
    library = body.library;
    if (retry.size) break;
  }
  if (!library) {
    const res = await apiCall('books/library');
    if (!res?.ok) return current === state ? null : current;
    library = await res.json().catch(() => null);
  }
  const fresh = parseBooks({ ...(library as object), syncedAt: Date.now(), legacyQueued: true });
  const left = readOutbox().map((q) => q.op);
  return applyOps(fresh, left);
}
