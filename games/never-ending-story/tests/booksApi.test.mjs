// books 2.0.0 Worker API on node:sqlite: Google Books search proxy (stubbed fetch, kid filter, key handling, rate
// limits), library ops (idempotent, offline-safe), append-only events, LINE merge of two libraries. Run by `npm test`.
// Never uses a real Google key: the env key below is a fake and fetch is stubbed.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { rolldown } from 'rolldown';

async function load(input) {
  const bundle = await rolldown({ input, platform: 'neutral' });
  const { output } = await bundle.generate({ format: 'esm' });
  await bundle.close();
  return import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));
}
const { default: worker } = await load('worker/index.ts');
const ll = await load('src/lib/lineLink.ts');
const lm = await load('src/lib/lineMerge.ts');

function d1(db) {
  const norm = (a) => a.map((v) => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v));
  const prepare = (sql) => {
    let args = [];
    const s = {
      bind(...a) { args = norm(a); return s; },
      async first() { return db.prepare(sql).get(...args) ?? null; },
      async all() { return { results: db.prepare(sql).all(...args) }; },
      async run() { const r = db.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; },
    };
    return s;
  };
  return {
    prepare,
    async batch(list) {
      db.exec('BEGIN');
      try { const out = []; for (const s of list) out.push(await s.run()); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
  };
}

const sqlite = new DatabaseSync(':memory:');
sqlite.exec(readFileSync('worker/schema.sql', 'utf8'));
sqlite.exec(readFileSync('worker/migrations/012_books.sql', 'utf8')); // idempotent re-run
const DB = d1(sqlite);
const KV = { async getWithMetadata() { return { value: null, metadata: null }; }, async get() { return null; }, async put() {}, async delete() {} };
const FAKE_KEY = 'fake-test-key-not-real';
let env = { APP_BASE: '/never', INVITE_MODE: 'public', ASSETS_KV: KV, DB, GOOGLE_BOOKS_API_KEY: FAKE_KEY };
const JSON_H = { 'content-type': 'application/json' };
let ipSeq = 0;
const call = (path, init = {}, tok) => worker.fetch(new Request('https://games.itio.space/never/api' + path, {
  ...init,
  headers: { ...(init.headers ?? {}), ...(tok ? { authorization: `Bearer ${tok}` } : {}), 'cf-connecting-ip': init.ip ?? `203.0.113.${(ipSeq++ % 200) + 1}` },
}), env);

// ---- Google stub ----
const upstreamUrls = [];
const vol = (id, title, extra = {}) => ({ id, volumeInfo: { title, authors: ['A. Author'], maturityRating: 'NOT_MATURE', pageCount: 200, publishedDate: '2003-01-01',
  imageLinks: { thumbnail: `http://books.google.com/books/content?id=${id}&img=1` }, description: '<b>Bold</b> &amp; fine', ...extra } });
const VOLUMES = {
  vol00000001: vol('vol00000001', 'Harry Potter and the Goblet of Fire'),
  vol00000002: vol('vol00000002', 'Grown-up Book', { maturityRating: 'MATURE' }),
  vol00000003: vol('vol00000003', 'Adult Coloring Secrets'),
  vol00000004: vol('vol00000004', 'Blocked Book'),
  volthai0001: vol('volthai0001', 'แฮร์รี่ พอตเตอร์ กับศิลาอาถรรพ์'),
};
globalThis.fetch = async (input) => {
  const url = new URL(typeof input === 'string' ? input : input.url);
  assert.equal(url.hostname, 'www.googleapis.com', 'only Google is called');
  assert.equal(url.searchParams.get('key'), FAKE_KEY);
  upstreamUrls.push(url);
  const m = url.pathname.match(/\/volumes\/([^/]+)$/);
  if (m) return VOLUMES[m[1]] ? Response.json(VOLUMES[m[1]]) : new Response('{}', { status: 404 });
  const q = url.searchParams.get('q');
  if (q === 'quota') return new Response('{}', { status: 429 });
  if (/แฮร์รี่/.test(q)) {
    const items = url.searchParams.get('langRestrict') === 'th' ? [VOLUMES.volthai0001] : [];
    return Response.json({ totalItems: items.length, items });
  }
  return Response.json({ totalItems: 4, items: [VOLUMES.vol00000001, VOLUMES.vol00000002, VOLUMES.vol00000003, VOLUMES.vol00000004] });
};

async function register(id) {
  const res = await call('/players/register', { method: 'POST', headers: JSON_H, body: JSON.stringify({ playerId: id, nickname: id.slice(0, 6) }) });
  assert.equal(res.status, 200, await res.clone().text());
  return (await res.json()).token;
}
const A = 'books-test-player-a1';
const B = 'books-test-player-b1';
const tokA = await register(A);
const tokB = await register(B);

// ---- auth ----
assert.equal((await call('/books/library')).status, 401, 'no token → 401');

// ---- search ----
sqlite.prepare("INSERT INTO books_blocklist (volume_id, reason, by_actor, created_at) VALUES ('vol00000004','test','test',0)").run();
let r = await call('/books/search?q=harry%20potter', {}, tokA);
assert.equal(r.status, 200, await r.clone().text());
let body = await r.json();
assert.deepEqual(body.items.map((i) => i.volumeId), ['vol00000001'], 'MATURE, deny-word and blocklisted volumes are hidden');
const card = body.items[0];
assert.ok(card.cover.startsWith('https://books.google.com/'), 'cover upgraded to https');
assert.equal(card.description, 'Bold fine', 'HTML stripped');
assert.equal(card.pageCount, 200);
assert.equal(card.inLibrary, false);
assert.equal(body.attribution, 'Google Books');
assert.ok(!JSON.stringify(body).includes(FAKE_KEY), 'key never in the reply');
const sent = upstreamUrls.at(-1);
assert.equal(sent.searchParams.get('maxAllowedMaturityRating'), 'not-mature');
assert.equal(sent.searchParams.get('printType'), 'books');

r = await call('/books/search?q=' + encodeURIComponent('แฮร์รี่ พอตเตอร์'), {}, tokA);
body = await r.json();
assert.deepEqual(body.items.map((i) => i.volumeId), ['volthai0001'], 'Thai query retries with langRestrict=th');
assert.equal(upstreamUrls.at(-1).searchParams.get('langRestrict'), 'th');

r = await call('/books/search?q=9780747532743', {}, tokA);
assert.equal(upstreamUrls.at(-1).searchParams.get('q'), 'isbn:9780747532743', 'ISBN query');
assert.equal((await call('/books/search?q=a', {}, tokA)).status, 400, 'too short');
r = await call('/books/search?q=quota', {}, tokA);
assert.equal(r.status, 429);
assert.equal((await r.json()).error, 'search_busy');
const qs = sqlite.prepare('SELECT q_sha256 FROM books_api_calls WHERE q_sha256 IS NOT NULL').all();
assert.ok(qs.length > 0 && qs.every((x) => /^[0-9a-f]{64}$/.test(x.q_sha256)), 'only a hash of the query is stored');
assert.equal(sqlite.prepare("SELECT count(*) n FROM books_api_calls WHERE q_sha256 LIKE '%harry%'").get().n, 0);

// missing key → 503, no upstream call
env = { ...env, GOOGLE_BOOKS_API_KEY: undefined };
const before = upstreamUrls.length;
r = await call('/books/search?q=fresh%20query', {}, tokB);
assert.equal(r.status, 503);
assert.equal((await r.json()).error, 'search_unavailable');
assert.equal(upstreamUrls.length, before);
// Secrets Store binding works the same
env = { ...env, GOOGLE_BOOKS_API_KEY_STORE: { get: async () => FAKE_KEY } };
r = await call('/books/search?q=fresh%20query%202', {}, tokB);
assert.equal(r.status, 200, 'key from the Secrets Store binding');

// per-player rate limit (30 / 10 min)
const PID_RL = 'books-test-player-rl';
const tokRL = await register(PID_RL);
const now = Date.now();
const ins = sqlite.prepare("INSERT INTO books_api_calls (player_id, kind, upstream, status, ms, created_at) VALUES (?, 'search', 0, 200, 0, ?)");
for (let i = 0; i < 30; i++) ins.run(PID_RL, now - 1000);
r = await call('/books/search?q=harry%20potter', {}, tokRL);
assert.equal(r.status, 429);
assert.equal((await r.json()).error, 'rate_limited');

// ---- ops ----
const ops = (list, tok, legacy = false) => call('/books/ops', { method: 'POST', headers: JSON_H, body: JSON.stringify({ ops: list, legacy }) }, tok);
const shelf = { opId: 'op-shelf-0001', kind: 'shelf.put', shelf: { id: 'shelf-a-0001', name: 'การ์ตูน' } };
const addVol = { opId: 'op-add-00001', kind: 'book.put', book: { id: 'book-a-0001', volumeId: 'vol00000001', title: 'ignored', author: '', status: 'want', shelves: ['shelf-a-0001'], source: 'search' } };
const addManual = { opId: 'op-add-00002', kind: 'book.put', book: { id: 'book-a-0002', title: 'สมุดบันทึก', author: 'ฉันเอง', status: 'reading', page: 10, totalPages: 40, shelves: [], source: 'manual' } };
r = await ops([shelf, addVol, addManual], tokA);
assert.equal(r.status, 200, await r.clone().text());
body = await r.json();
assert.deepEqual(body.results.map((x) => x.result), ['ok', 'ok', 'ok']);
assert.equal(body.library.books.length, 2);
const lv = body.library.books.find((b) => b.id === 'book-a-0001');
assert.equal(lv.title, 'Harry Potter and the Goblet of Fire', 'title comes from the catalog, not the client');
assert.deepEqual(lv.shelves, ['shelf-a-0001']);
assert.equal(body.library.books.find((b) => b.id === 'book-a-0002').percent, 25);
const evCount = () => sqlite.prepare('SELECT count(*) n FROM player_book_events').get().n;
const ev1 = evCount();
// replay (lost reply / offline retry) is a no-op
r = await ops([shelf, addVol, addManual], tokA);
assert.deepEqual((await r.json()).results.map((x) => x.result), ['ok', 'ok', 'ok']);
assert.equal(evCount(), ev1, 'replayed ops add no events');
// same volume under another id is refused
r = await ops([{ opId: 'op-add-00003', kind: 'book.put', book: { ...addVol.book, id: 'book-a-0003' } }], tokA);
assert.equal((await r.json()).results[0].reason, 'duplicate_volume');
// blocked / mature volumes cannot be added
r = await ops([{ opId: 'op-add-00004', kind: 'book.put', book: { ...addVol.book, id: 'book-a-0004', volumeId: 'vol00000004' } }], tokA);
assert.equal((await r.json()).results[0].result, 'rejected');
r = await ops([{ opId: 'op-add-00005', kind: 'book.put', book: { ...addVol.book, id: 'book-a-0005', volumeId: 'vol00000002' } }], tokA);
assert.equal((await r.json()).results[0].result, 'rejected', 'MATURE volume refused');
// progress + finish → events
r = await ops([{ opId: 'op-prog-0001', kind: 'book.put', book: { ...addVol.book, status: 'reading', page: 50, totalPages: 200 } }], tokA);
r = await ops([{ opId: 'op-fin-00001', kind: 'book.put', book: { ...addVol.book, status: 'finished' } }], tokA);
const kinds = sqlite.prepare("SELECT kind FROM player_book_events WHERE player_book_id='book-a-0001' ORDER BY id").all().map((x) => x.kind);
assert.deepEqual(kinds, ['added', 'shelved', 'status', 'progress', 'status']);
assert.ok(sqlite.prepare("SELECT finished_at FROM player_books WHERE id='book-a-0001'").get().finished_at > 0);
// someone else's ids are refused
r = await ops([{ opId: 'op-steal-001', kind: 'book.remove', id: 'book-a-0002' }], tokB);
assert.equal((await r.json()).results[0].reason, 'not_yours');
// shelf remove keeps the book
r = await ops([{ opId: 'op-shelf-rm1', kind: 'shelf.remove', id: 'shelf-a-0001' }], tokA);
body = await r.json();
assert.equal(body.library.shelves.length, 0);
assert.equal(body.library.books.find((b) => b.id === 'book-a-0001').shelves.length, 0);
// remove is soft
r = await ops([{ opId: 'op-rm-000001', kind: 'book.remove', id: 'book-a-0002' }], tokA);
assert.equal((await r.json()).library.books.length, 1);
assert.ok(sqlite.prepare("SELECT removed_at FROM player_books WHERE id='book-a-0002'").get().removed_at > 0);
// search marks books already in the library
r = await call('/books/search?q=harry%20potter', {}, tokA);
assert.equal((await r.json()).items[0].inLibrary, true);
// legacy upload: source legacy on the event
r = await ops([{ opId: 'op-leg-00001', kind: 'book.put', book: { id: '3f2a9c1e-0000-4000-8000-000000000001', title: 'Old list book', author: '', status: 'want', shelves: [], source: 'legacy' } }], tokB, true);
assert.equal((await r.json()).results[0].result, 'ok');
assert.equal(sqlite.prepare("SELECT source FROM player_books WHERE id='3f2a9c1e-0000-4000-8000-000000000001'").get().source, 'legacy');
assert.equal(sqlite.prepare("SELECT source FROM player_book_events WHERE player_book_id='3f2a9c1e-0000-4000-8000-000000000001'").get().source, 'legacy');
// too many ops
r = await ops(Array.from({ length: 101 }, (_, i) => ({ ...addManual, opId: `op-many-${i}` })), tokA);
assert.equal(r.status, 413);

// ---- events are append-only ----
assert.throws(() => sqlite.exec('DELETE FROM player_book_events'), /append-only/);
assert.throws(() => sqlite.exec("UPDATE player_book_events SET kind='removed'"), /append-only/);

// ---- LINE merge: B (source) folds into A (primary); the same volume becomes one row ----
r = await ops([
  { opId: 'op-b-shelf01', kind: 'shelf.put', shelf: { id: 'shelf-b-0001', name: 'ของ B' } },
  { opId: 'op-b-add0001', kind: 'book.put', book: { id: 'book-b-0001', volumeId: 'vol00000001', title: '', author: '', status: 'reading', page: 20, totalPages: 200, shelves: ['shelf-b-0001'], source: 'search' } },
  { opId: 'op-b-add0002', kind: 'book.put', book: { id: 'book-b-0002', volumeId: 'volthai0001', title: '', author: '', status: 'want', shelves: [], source: 'search' } },
], tokB);
assert.deepEqual((await r.json()).results.map((x) => x.result), ['ok', 'ok', 'ok']);
await ll.mergePlayers({ DB }, 'U-books-test-0001', A, B);
r = await call('/books/library', {}, tokA);
body = await r.json();
const vols = body.library ? body.library.books : body.books;
const ids = vols.map((b) => b.id).sort();
assert.deepEqual(ids, ['3f2a9c1e-0000-4000-8000-000000000001', 'book-a-0001', 'book-b-0002'], 'B books moved to A; same volume folded');
assert.equal(vols.find((b) => b.id === 'book-a-0001').status, 'finished', 'furthest status kept');
assert.ok((body.library ? body.library.shelves : body.shelves).some((s) => s.id === 'shelf-b-0001'), 'B shelves moved');
assert.equal(sqlite.prepare("SELECT merged_into FROM player_books WHERE id='book-b-0001'").get().merged_into, 'book-a-0001');
assert.equal(sqlite.prepare("SELECT count(*) n FROM player_book_events WHERE player_id=?").get(B).n, 0, 'events now belong to A');
assert.ok(sqlite.prepare("SELECT count(*) n FROM player_book_events WHERE origin_player_id=?").get(B).n > 0, 'origin kept');
assert.equal(sqlite.prepare("SELECT count(*) n FROM player_book_events WHERE kind='merged'").get().n, 1);

// client save merge (lineMerge.mergeSave) keeps both cached lists too
const merged = lm.mergeSave(
  { version: 1, player: { bookmark: { books: [{ id: 'p1-uuid-aaaa', title: 'Primary book', author: '', category: 'other', status: 'want' }] } } },
  { version: 1, player: { bookmark: { books: [{ id: 's1-uuid-bbbb', title: 'Source book', author: '', category: 'fiction', status: 'reading', percent: 10 }] } } },
);
assert.deepEqual(merged.player.books.books.map((b) => b.title).sort(), ['Primary book', 'Source book'], 'LINE merge keeps both Book Mark lists');
assert.equal(merged.player.books.legacyQueued, false, 'merged legacy books are uploaded');

console.log('booksApi: ok (search proxy, kid filter, key dual-read, limits, ops, events, LINE merge)');
