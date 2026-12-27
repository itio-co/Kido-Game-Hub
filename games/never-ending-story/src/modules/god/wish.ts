/**
 * God Mode "Wish": a feature request written inside the game by a signed-in God user.
 * Storage is D1 (`god_wishes`). The screenshot is a size-capped base64 column that list queries never select.
 * Rules, validation and the read API live here; `server.ts` only routes to them after the God session check.
 */
import { bangkokDay, dayLabel } from '../../lib/streak';
import { redactSnapshot } from './snapshot';
import { atLeast, type Principal } from '../../lib/roles';
import { deleteWishChat } from './wishChat';

export const WISH_MAX_TEXT = 2000;
/** Player-written wish title. Separate from `title`, which is the screen name from the inspect snapshot. */
export const WISH_MAX_TITLE = 60;
/** Decoded screenshot cap. The client compresses to about 150 KB; this is the hard server limit. */
export const WISH_MAX_SHOT_BYTES = 400_000;
export const WISH_MAX_STATE_BYTES = 200_000;
/** Up to this many images per wish. Image 0 stays in `god_wishes.shot_*` (older readers); the rest live in `god_wish_images` (migrations/016_wish_images.sql). */
export const WISH_MAX_IMAGES = 6;
/** All images of one wish together (decoded). The client compresses each to about 150 KB. */
export const WISH_MAX_IMAGES_BYTES = 1_200_000;
/** 6 images at the cap are 1.6 MB of base64, plus state (200 KB) and text. */
export const WISH_MAX_BODY_BYTES = 2_000_000;
/** At most this many wishes inside the window, so a stuck client cannot fill D1. */
export const WISH_RATE_MAX = 10;
export const WISH_RATE_WINDOW_MS = 10 * 60 * 1000;
export const WISH_LIST_DEFAULT = 50;
export const WISH_LIST_MAX = 200;
export const WISH_MARK_MAX = 100;
const BANGKOK_OFFSET_MS = 7 * 3600 * 1000;
const ID_RE = /^[A-Za-z0-9_-]{16,64}$/;

export const WISH_TABLE_SQL = `CREATE TABLE IF NOT EXISTS god_wishes (
  id           TEXT PRIMARY KEY,
  created_at   INTEGER NOT NULL,
  created_iso  TEXT NOT NULL,
  day_bkk      TEXT NOT NULL,
  text         TEXT NOT NULL,
  wish_title   TEXT,
  route        TEXT,
  screen       TEXT,
  title        TEXT,
  app_version  TEXT,
  modules_json TEXT,
  user_agent   TEXT,
  player_id    TEXT,
  player_role  TEXT,
  inspect_url  TEXT,
  inspect_exp  INTEGER,
  state_json   TEXT,
  shot_mime    TEXT,
  shot_b64     TEXT,
  shot_bytes   INTEGER NOT NULL DEFAULT 0,
  read_at      INTEGER,
  status           TEXT NOT NULL DEFAULT 'new',
  story_id         TEXT,
  released_version TEXT,
  decided_at       INTEGER,
  decided_by       TEXT,
  progress_at      INTEGER,
  released_at      INTEGER
)`;
/** Columns added in 0.8.1 (migrations/010_wish_status.sql). Older D1s get them on first use. */
export const WISH_STATUS_COLUMNS: [string, string][] = [
  ['status', "TEXT NOT NULL DEFAULT 'new'"], ['story_id', 'TEXT'], ['released_version', 'TEXT'],
  ['decided_at', 'INTEGER'], ['decided_by', 'TEXT'], ['progress_at', 'INTEGER'], ['released_at', 'INTEGER'],
];
/** One row per extra image (index 1..), each under the 2 MB D1 row limit. Same SQL as migrations/016_wish_images.sql. */
export const WISH_IMAGES_SQL = `CREATE TABLE IF NOT EXISTS god_wish_images (
  wish_id    TEXT NOT NULL,
  idx        INTEGER NOT NULL,
  mime       TEXT NOT NULL,
  b64        TEXT NOT NULL,
  bytes      INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (wish_id, idx)
)`;
export const WISH_EVENTS_SQL = `CREATE TABLE IF NOT EXISTS god_wish_events (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  wish_id  TEXT NOT NULL,
  action   TEXT NOT NULL,
  actor    TEXT NOT NULL,
  detail   TEXT,
  at       INTEGER NOT NULL
)`;
export const WISH_STATUSES = ['new', 'accepted', 'rejected', 'in_progress', 'released', 'cancelled'] as const;
/** nes-wish-accepted-actions (flag feature:wish-accepted-actions, God only): statuses that count as read once a wish was accepted. */
export const WISH_READ_STATUSES = ['accepted', 'in_progress', 'released', 'cancelled'] as const;
export const WISH_ACCEPTED_FLAG = 'feature:wish-accepted-actions';
export type WishStatus = (typeof WISH_STATUSES)[number];
export type WishAction = 'accept' | 'reject' | 'progress' | 'released' | 'cancel';
const STORY_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{2,95}$/;
const VERSION_RE = /^\d+\.\d+\.\d+$/;

/** Allowed moves. Accepted and rejected may swap until work starts (in_progress); after that nothing goes back. */
export function nextStatus(from: string, action: WishAction, acceptedActions = false): WishStatus | null {
  if (action === 'accept') return from === 'new' || from === 'rejected' ? 'accepted' : null;
  // With the flag, an accepted wish can no longer be rejected; it is cancelled instead (only before work starts).
  if (action === 'reject') return from === 'new' || (from === 'accepted' && !acceptedActions) ? 'rejected' : null;
  if (action === 'cancel') return acceptedActions && from === 'accepted' ? 'cancelled' : null;
  if (action === 'progress') return from === 'accepted' ? 'in_progress' : null;
  if (action === 'released') return from === 'in_progress' ? 'released' : null;
  return null;
}
export const WISH_INDEX_SQL = 'CREATE INDEX IF NOT EXISTS god_wishes_created ON god_wishes (created_at)';

// ---- nes-wish-running-number: stored running number per wish (migrations/028_wish_number.sql) ----
/** Numbers existing wishes 1..N by created time (rowid = insertion order breaks ties). Only rows without a number. */
export const WISH_NO_BACKFILL_SQL = `UPDATE god_wishes SET wish_no = (
  SELECT count(*) FROM god_wishes w2
  WHERE w2.created_at < god_wishes.created_at
     OR (w2.created_at = god_wishes.created_at AND w2.rowid <= god_wishes.rowid)
) WHERE wish_no IS NULL`;
export const WISH_NO_INDEX_SQL = 'CREATE UNIQUE INDEX IF NOT EXISTS god_wishes_wish_no ON god_wishes (wish_no)';
/** Highest number ever handed out, so deleting the newest wish never lets its number be reused. */
export const WISH_SEQ_SQL = `CREATE TABLE IF NOT EXISTS god_wish_seq (
  id      INTEGER PRIMARY KEY CHECK (id = 1),
  last_no INTEGER NOT NULL
)`;
export const WISH_SEQ_SYNC_SQL = `INSERT INTO god_wish_seq (id, last_no) VALUES (1, (SELECT COALESCE(MAX(wish_no), 0) FROM god_wishes))
  ON CONFLICT(id) DO UPDATE SET last_no = MAX(last_no, excluded.last_no)`;

/** Structural D1 shape so this file typechecks without Workers types. */
interface WishStatement {
  bind(...args: unknown[]): WishStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta: { changes?: number } }>;
}
export interface WishDb {
  prepare(query: string): WishStatement;
}

let ensured: WishDb | null = null;
/** Databases created before this release get the table on first use (same SQL as schema.sql and migrations/005_wishes.sql). */
export async function ensureWishTable(db: WishDb): Promise<void> {
  if (ensured === db) return;
  await db.prepare(WISH_TABLE_SQL).run();
  await db.prepare(WISH_INDEX_SQL).run();
  const { results } = await db.prepare('PRAGMA table_info(god_wishes)').all<{ name: string }>();
  const have = new Set(results.map((r) => r.name));
  for (const [name, type] of WISH_STATUS_COLUMNS) {
    if (!have.has(name)) await db.prepare(`ALTER TABLE god_wishes ADD COLUMN ${name} ${type}`).run();
  }
  await db.prepare(WISH_EVENTS_SQL).run();
  await db.prepare(WISH_IMAGES_SQL).run();
  if (!have.has('wish_no')) await db.prepare('ALTER TABLE god_wishes ADD COLUMN wish_no INTEGER').run();
  if (!have.has('wish_title')) await db.prepare('ALTER TABLE god_wishes ADD COLUMN wish_title TEXT').run();
  await db.prepare(WISH_NO_BACKFILL_SQL).run();
  await db.prepare(WISH_NO_INDEX_SQL).run();
  await db.prepare(WISH_SEQ_SQL).run();
  await db.prepare(WISH_SEQ_SYNC_SQL).run();
  ensured = db;
}

export type WishResult = { status: number; body: Record<string, unknown> };
const bad = (status: number, error: string, extra: Record<string, unknown> = {}): WishResult => ({ status, body: { ok: false, error, ...extra } });

/** `YYYY-MM-DD` (Bangkok midnight) or a full ISO timestamp. Returns epoch ms, or null when it cannot be read. */
export function parseSince(raw: string | null): number | null {
  if (raw == null || raw.trim() === '') return 0;
  const text = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    const ms = Date.parse(`${text}T00:00:00.000Z`);
    return Number.isFinite(ms) ? ms - BANGKOK_OFFSET_MS : null;
  }
  if (!/^\d{4}-\d{2}-\d{2}[T ]/.test(text)) return null;
  const ms = Date.parse(text.replace(' ', 'T'));
  return Number.isFinite(ms) ? ms : null;
}

export function wishDay(ms: number): string {
  return dayLabel(bangkokDay(ms));
}

export function wishId(bytes: Uint8Array = crypto.getRandomValues(new Uint8Array(18))): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const MIMES: Record<string, (b: Uint8Array) => boolean> = {
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/png': (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  'image/webp': (b) => b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50,
};

/** Accepts a `data:image/...;base64,` URL. The magic bytes must match the claimed type. */
export function readShot(raw: unknown): { mime: string; b64: string; bytes: number } | null | 'bad' | 'too-large' {
  if (raw == null || raw === '') return null;
  if (typeof raw !== 'string') return 'bad';
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(raw);
  if (!m) return 'bad';
  const b64 = m[2];
  const bytes = Math.floor((b64.length * 3) / 4) - (b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0);
  if (bytes > WISH_MAX_SHOT_BYTES) return 'too-large';
  let head: Uint8Array;
  try { head = Uint8Array.from(atob(b64.slice(0, 24)), (c) => c.charCodeAt(0)); } catch { return 'bad'; }
  if (!MIMES[m[1]](head)) return 'bad';
  return { mime: m[1], b64, bytes };
}

export type WishImage = { mime: string; b64: string; bytes: number };

/**
 * Images of a payload: `screenshots` (array, new clients) or `screenshot` (one data URL, older clients).
 * Each is checked by readShot; the count and the total size are capped.
 */
export function readShots(b: Record<string, unknown>): WishImage[] | WishResult {
  const raw = b.screenshots != null ? b.screenshots : b.screenshot != null && b.screenshot !== '' ? [b.screenshot] : [];
  if (!Array.isArray(raw)) return bad(400, 'bad-screenshot');
  if (raw.length > WISH_MAX_IMAGES) return bad(413, 'too-many-images', { max: WISH_MAX_IMAGES });
  const out: WishImage[] = [];
  let total = 0;
  for (const item of raw) {
    const shot = readShot(item);
    if (shot === 'bad' || shot === null) return bad(400, 'bad-screenshot');
    if (shot === 'too-large') return bad(413, 'screenshot-too-large');
    total += shot.bytes;
    out.push(shot);
  }
  if (total > WISH_MAX_IMAGES_BYTES) return bad(413, 'images-too-large');
  return out;
}

const clip = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, max) : '');

/** Empty or omitted becomes ''. A non-string is rejected. Longer than the cap is rejected, not truncated. */
export function readWishTitle(raw: unknown): string | WishResult {
  if (raw == null || raw === '') return '';
  if (typeof raw !== 'string') return bad(400, 'bad-title');
  const title = raw.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[\r\n]+/g, ' ').trim();
  if (title.length > WISH_MAX_TITLE) return bad(413, 'title-too-long', { max: WISH_MAX_TITLE });
  return title;
}

export type WishInput = {
  id: string;
  now: number;
  text: string;
  /** null clears a stored title. undefined means the payload did not include one (a revise keeps the old title). */
  wishTitle: string | null | undefined;
  route: string;
  screen: string;
  title: string;
  appVersion: string;
  modulesJson: string;
  userAgent: string;
  stateJson: string | null;
  /** Image 0 is the primary screenshot; the rest are stored in `god_wish_images`. */
  shots: WishImage[];
  document: unknown;
};

/** Validate the client payload. State is redacted again here before it is stored or linked. */
export function parseWish(input: unknown, userAgent: string, now: number): WishInput | WishResult {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return bad(400, 'bad-json');
  const b = input as Record<string, unknown>;
  const hasWishTitle = Object.prototype.hasOwnProperty.call(b, 'wishTitle');
  let wishTitle: string | null | undefined;
  if (!hasWishTitle) wishTitle = undefined;
  else {
    const read = readWishTitle(b.wishTitle);
    if (typeof read !== 'string') return read;
    wishTitle = read || null;
  }
  let text = typeof b.text === 'string' ? b.text.replace(/\r\n/g, '\n').trim() : '';
  if (!text && wishTitle) text = wishTitle;
  if (!text) return bad(400, 'empty-text');
  if (text.length > WISH_MAX_TEXT) return bad(413, 'text-too-long');
  const shots = readShots(b);
  if (!Array.isArray(shots)) return shots;
  let stateJson: string | null = null;
  let document: unknown = null;
  if (b.state != null) {
    if (typeof b.state !== 'object') return bad(400, 'bad-state');
    document = redactSnapshot(b.state);
    stateJson = JSON.stringify(document);
    if (new TextEncoder().encode(stateJson).length > WISH_MAX_STATE_BYTES) return bad(413, 'state-too-large');
  }
  const doc = (document ?? {}) as { page?: { route?: unknown; screen?: unknown; title?: unknown }; versions?: { app?: unknown; modules?: unknown } };
  const modules = doc.versions && typeof doc.versions.modules === 'object' ? doc.versions.modules : {};
  return {
    id: wishId(),
    now,
    text,
    wishTitle,
    route: clip(b.route ?? doc.page?.route, 200),
    screen: clip(doc.page?.screen, 80),
    title: clip(doc.page?.title, 120),
    appVersion: clip(b.appVersion ?? doc.versions?.app, 32),
    modulesJson: JSON.stringify(modules).slice(0, 2000),
    userAgent: clip(userAgent, 300),
    stateJson,
    shots,
    document,
  };
}

type Row = Record<string, unknown>;
const wishNo = (row: Row): number | null => (typeof row.wish_no === 'number' ? row.wish_no : null);

const NO_RE = /^#?([1-9]\d{0,8})$/;
/**
 * A wish is addressed by its id, or by its running number as `#15` or `15` (numbers are short, ids are 16+ chars, so they never clash).
 * Returns the SQL condition and its argument, or null when the reference is neither.
 */
export function wishRef(ref: string): { column: 'id' | 'wish_no'; value: string | number } | null {
  if (ID_RE.test(ref)) return { column: 'id', value: ref };
  const m = NO_RE.exec(ref);
  return m ? { column: 'wish_no', value: Number(m[1]) } : null;
}
const LIST_COLUMNS = 'id, wish_no, created_at, created_iso, day_bkk, text, wish_title, route, screen, title, app_version, modules_json, user_agent, player_id, player_role, inspect_url, inspect_exp, shot_mime, shot_bytes, read_at, status, story_id, released_version, decided_at, decided_by, progress_at, released_at, (SELECT count(*) FROM god_wish_images g WHERE g.wish_id = god_wishes.id) AS extra_images';

/** Image list of a wish: index 0 is the primary screenshot (`shot_*`), the rest come from `god_wish_images`. Never the bytes. */
function imagesView(row: Row, base: string): { count: number; images: { index: number; url: string }[] } {
  const count = (Number(row.shot_bytes ?? 0) > 0 ? 1 : 0) + Number(row.extra_images ?? 0);
  const id = String(row.id);
  const images = Array.from({ length: count }, (_, index) => ({ index, url: index === 0 ? `${base}/wishes/${id}/screenshot` : `${base}/wishes/${id}/images/${index}` }));
  return { count, images };
}

/** Public JSON of one stored wish (never the image bytes). `base` is `<origin><app base>/api/god`. */
export function wishView(row: Row, base: string): Row {
  let modules: unknown = {};
  try { modules = JSON.parse(String(row.modules_json ?? '{}')); } catch { /* keep {} */ }
  const id = String(row.id);
  const hasShot = Number(row.shot_bytes ?? 0) > 0;
  const media = imagesView(row, base);
  return {
    id,
    number: wishNo(row),
    createdAt: row.created_iso,
    createdMs: row.created_at,
    dayBangkok: row.day_bkk,
    text: row.text,
    wishTitle: row.wish_title || null,
    route: row.route || null,
    screen: row.screen || null,
    title: row.title || null,
    appVersion: row.app_version || null,
    modules,
    userAgent: row.user_agent || null,
    playerId: row.player_id || null,
    role: row.player_role || null,
    inspectUrl: row.inspect_url || null,
    inspectExpiresAt: typeof row.inspect_exp === 'number' ? new Date(row.inspect_exp).toISOString() : null,
    screenshotUrl: hasShot ? `${base}/wishes/${id}/screenshot` : null,
    screenshotMime: hasShot ? row.shot_mime : null,
    imageCount: media.count,
    images: media.images,
    stateUrl: `${base}/wishes/${id}`,
    readAt: typeof row.read_at === 'number' ? new Date(row.read_at).toISOString() : null,
    ...statusView(row),
  };
}

const iso = (v: unknown) => (typeof v === 'number' ? new Date(v).toISOString() : null);
function statusView(row: Row): Row {
  return {
    status: (WISH_STATUSES as readonly unknown[]).includes(row.status) ? row.status : 'new',
    storyId: row.story_id || null,
    releasedVersion: row.released_version || null,
    decidedAt: iso(row.decided_at),
    decidedBy: row.decided_by || null,
    progressAt: iso(row.progress_at),
    releasedAt: iso(row.released_at),
  };
}

/** The narrow view a service account sees: wish text and status only, no player, device, state or inspect link. */
export function serviceWishView(row: Row, base: string): Row {
  const id = String(row.id);
  const media = imagesView(row, base);
  return {
    id, number: wishNo(row), createdAt: row.created_iso, dayBangkok: row.day_bkk, text: row.text, wishTitle: row.wish_title || null, title: row.title || null, screen: row.screen || null,
    appVersion: row.app_version || null,
    screenshotUrl: Number(row.shot_bytes ?? 0) > 0 ? `${base}/wishes/${id}/screenshot` : null,
    imageCount: media.count,
    images: media.images,
    ...statusView(row),
  };
}

export const SERVICE_STATUSES: WishStatus[] = ['accepted', 'in_progress', 'released'];

/**
 * Move a wish. `actor` is recorded (role name, 'password', or 'service:<name>'), never a secret.
 * progress needs `storyId`; released needs `version` (X.Y.Z).
 */
export async function setWishStatus(db: WishDb, ref: string, action: WishAction, input: unknown, actor: string, now: number, base: string, acceptedActions = false): Promise<WishResult> {
  const key = wishRef(ref);
  if (!key) return bad(400, 'bad-id');
  await ensureWishTable(db);
  const row = await db.prepare(`SELECT id, status FROM god_wishes WHERE ${key.column}=?`).bind(key.value).first<{ id: string; status: string | null }>();
  if (!row) return bad(404, 'not-found');
  const id = row.id;
  const from = row.status ?? 'new';
  const to = nextStatus(from, action, acceptedActions);
  if (!to) return bad(409, 'bad-transition', { from, action });
  const b = (input && typeof input === 'object' ? input : {}) as { storyId?: unknown; version?: unknown };
  let detail: string | null = null;
  if (action === 'progress') {
    const story = typeof b.storyId === 'string' ? b.storyId.trim() : '';
    if (!STORY_RE.test(story)) return bad(400, 'bad-story-id');
    detail = story;
    await db.prepare("UPDATE god_wishes SET status='in_progress', story_id=?, progress_at=? WHERE id=? AND status=?").bind(story, now, id, from).run();
  } else if (action === 'released') {
    const version = typeof b.version === 'string' ? b.version.trim() : '';
    if (!VERSION_RE.test(version)) return bad(400, 'bad-version');
    detail = version;
    await db.prepare("UPDATE god_wishes SET status='released', released_version=?, released_at=? WHERE id=? AND status=?").bind(version, now, id, from).run();
  } else {
    await db.prepare('UPDATE god_wishes SET status=?, decided_at=?, decided_by=? WHERE id=? AND status=?').bind(to, now, actor, id, from).run();
    // With the flag, accepting a wish also marks it read.
    if (acceptedActions && action === 'accept') await db.prepare('UPDATE god_wishes SET read_at=? WHERE id=? AND read_at IS NULL').bind(now, id).run();
  }
  await db.prepare('INSERT INTO god_wish_events (wish_id, action, actor, detail, at) VALUES (?,?,?,?,?)').bind(id, action, actor, detail, now).run();
  const fresh = await db.prepare(`SELECT ${LIST_COLUMNS} FROM god_wishes WHERE id=?`).bind(id).first<Row>();
  return { status: 200, body: { ok: true, from, wish: wishView(fresh ?? {}, base) } };
}

export type CreateOpts = {
  db: WishDb;
  /** Makes the signed inspect link for the redacted state. Null when no link can be made. */
  inspect: (document: unknown) => Promise<{ url: string; expiresAt: number } | null>;
  base: string;
  /** Who is sending: a bearer-token player stores playerId + role; a password session stores role only. */
  who: Principal;
  /**
   * nes-wish-accepted-actions: when the submitter has `feature:wish-accepted-actions`, an auto-accepted
   * wish is stored already read (same as POST .../accept).
   */
  acceptedActions?: boolean;
};

/**
 * nes-god-wish-auto-approve (Wish #20): a wish from a God role is accepted as it is stored.
 * God roles are the built-in ranks at or above `god` (`atLeast`): `god`, `super_god`, `a_god`, and the
 * admin password session (it acts as `super_god`). There is no `wishes:accept` action; accepting
 * someone else's wish is `wishes:moderate`. A non-God who was only granted `wishes:create` still starts at `new`.
 */
export function godWishAutoAccept(who: Principal): boolean {
  return atLeast(who.role, 'god');
}

/** Same actor string a manual accept records (`password`, or `role:playerId`). */
export function wishActor(who: Principal): string {
  return who.via === 'password' ? 'password' : `${who.role}:${who.playerId ?? ''}`;
}

export async function createWish(opts: CreateOpts, input: WishInput): Promise<WishResult> {
  await ensureWishTable(opts.db);
  const recent = await opts.db.prepare('SELECT count(*) AS n FROM god_wishes WHERE created_at>=?').bind(input.now - WISH_RATE_WINDOW_MS).first<{ n: number }>();
  if ((recent?.n ?? 0) >= WISH_RATE_MAX) return bad(429, 'rate-limited', { retryAfterSec: Math.ceil(WISH_RATE_WINDOW_MS / 1000) });
  let link: { url: string; expiresAt: number } | null = null;
  if (input.document != null) {
    try { link = await opts.inspect(input.document); } catch { link = null; }
  }
  const playerId = opts.who.via === 'token' ? opts.who.playerId : null;
  const playerRole = opts.who.role;
  const auto = godWishAutoAccept(opts.who);
  const actor = wishActor(opts.who);
  // With the flag, accepting also marks the wish read. Same rule as setWishStatus(..., 'accept').
  const readAt = auto && opts.acceptedActions ? input.now : null;
  // Hand out the next running number first (one atomic statement), then store it on the new row.
  const seq = await opts.db.prepare('UPDATE god_wish_seq SET last_no = last_no + 1 WHERE id=1 RETURNING last_no').first<{ last_no: number }>();
  await opts.db.prepare(
    `INSERT INTO god_wishes (id, wish_no, created_at, created_iso, day_bkk, text, wish_title, route, screen, title, app_version, modules_json, user_agent,
       player_id, player_role, inspect_url, inspect_exp, state_json, shot_mime, shot_b64, shot_bytes, read_at, status, decided_at, decided_by)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).bind(
    input.id, seq?.last_no ?? null, input.now, new Date(input.now).toISOString(), wishDay(input.now), input.text, input.wishTitle || null, input.route, input.screen, input.title,
    input.appVersion, input.modulesJson, input.userAgent, playerId, playerRole, link?.url ?? null, link?.expiresAt ?? null, input.stateJson,
    input.shots[0]?.mime ?? null, input.shots[0]?.b64 ?? null, input.shots[0]?.bytes ?? 0,
    readAt, auto ? 'accepted' : 'new', auto ? input.now : null, auto ? actor : null,
  ).run();
  try {
    for (let i = 1; i < input.shots.length; i++) {
      const s = input.shots[i];
      await opts.db.prepare('INSERT INTO god_wish_images (wish_id, idx, mime, b64, bytes, created_at) VALUES (?,?,?,?,?,?)').bind(input.id, i, s.mime, s.b64, s.bytes, input.now).run();
    }
  } catch {
    // Never keep a wish with only some of its images. The accept audit is written only after this succeeds.
    await opts.db.prepare('DELETE FROM god_wish_images WHERE wish_id=?').bind(input.id).run().catch(() => undefined);
    await opts.db.prepare('DELETE FROM god_wishes WHERE id=?').bind(input.id).run().catch(() => undefined);
    return bad(500, 'image-store-failed');
  }
  if (auto) {
    await opts.db.prepare('INSERT INTO god_wish_events (wish_id, action, actor, detail, at) VALUES (?,?,?,?,?)').bind(input.id, 'accept', actor, null, input.now).run();
  }
  const row = await opts.db.prepare(`SELECT ${LIST_COLUMNS} FROM god_wishes WHERE id=?`).bind(input.id).first<Row>();
  return { status: 200, body: { ok: true, wish: wishView(row ?? {}, opts.base) } };
}

/** Who may change a wish: its author (a bearer-token player whose id is stored on the row), only while it is still `new`. */
async function ownPendingWish(db: WishDb, id: string, who: Principal): Promise<{ error: WishResult } | { ok: true }> {
  if (!ID_RE.test(id)) return { error: bad(400, 'bad-id') };
  await ensureWishTable(db);
  const row = await db.prepare('SELECT player_id, status FROM god_wishes WHERE id=?').bind(id).first<{ player_id: string | null; status: string | null }>();
  if (!row) return { error: bad(404, 'not-found') };
  if (who.via !== 'token' || !who.playerId || row.player_id !== who.playerId) return { error: bad(403, 'not-author') };
  if ((row.status ?? 'new') !== 'new') return { error: bad(409, 'not-pending', { status: row.status ?? 'new' }) };
  return { ok: true };
}

/** Author deletes their own wish while God has not decided on it. Images go too; the audit event stays (no text, no player). */
export async function withdrawWish(db: WishDb, id: string, who: Principal, now: number): Promise<WishResult> {
  const gate = await ownPendingWish(db, id, who);
  if ('error' in gate) return gate.error;
  const res = await db.prepare("DELETE FROM god_wishes WHERE id=? AND player_id=? AND COALESCE(status,'new')='new'").bind(id, who.playerId).run();
  if (!(res.meta.changes ?? 0)) return bad(409, 'not-pending');
  await db.prepare('DELETE FROM god_wish_images WHERE wish_id=?').bind(id).run();
  // Wish #16: a withdrawn wish takes its thread with it.
  await deleteWishChat(db, id);
  await db.prepare('INSERT INTO god_wish_events (wish_id, action, actor, detail, at) VALUES (?,?,?,?,?)').bind(id, 'withdraw', 'author', null, now).run();
  return { status: 200, body: { ok: true, id } };
}

/**
 * Author edits their own wish while it is still `new` and sends it again: the text is replaced (images too when the
 * payload carries `screenshots`), the wish is stamped as sent now and read_at is cleared so God sees it as fresh.
 * The id, the player, the route and the inspect link stay.
 */
export async function reviseWish(db: WishDb, id: string, who: Principal, input: unknown, now: number, base: string): Promise<WishResult> {
  const gate = await ownPendingWish(db, id, who);
  if ('error' in gate) return gate.error;
  const parsed = parseWish(input, '', now);
  if (!('id' in parsed)) return parsed;
  const b = input as Record<string, unknown>;
  const replaceImages = b.screenshots != null || b.screenshot != null;
  const titleSql = parsed.wishTitle !== undefined ? ', wish_title=?' : '';
  const titleArg = parsed.wishTitle !== undefined ? [parsed.wishTitle] : [];
  const res = await db.prepare(
    `UPDATE god_wishes SET text=?${titleSql}, created_at=?, created_iso=?, day_bkk=?, read_at=NULL WHERE id=? AND player_id=? AND COALESCE(status,'new')='new'`,
  ).bind(parsed.text, ...titleArg, now, new Date(now).toISOString(), wishDay(now), id, who.playerId).run();
  if (!(res.meta.changes ?? 0)) return bad(409, 'not-pending');
  if (replaceImages) {
    await db.prepare('UPDATE god_wishes SET shot_mime=?, shot_b64=?, shot_bytes=? WHERE id=?')
      .bind(parsed.shots[0]?.mime ?? null, parsed.shots[0]?.b64 ?? null, parsed.shots[0]?.bytes ?? 0, id).run();
    await db.prepare('DELETE FROM god_wish_images WHERE wish_id=?').bind(id).run();
    for (let i = 1; i < parsed.shots.length; i++) {
      const s = parsed.shots[i];
      await db.prepare('INSERT INTO god_wish_images (wish_id, idx, mime, b64, bytes, created_at) VALUES (?,?,?,?,?,?)').bind(id, i, s.mime, s.b64, s.bytes, now).run();
    }
  }
  await db.prepare('INSERT INTO god_wish_events (wish_id, action, actor, detail, at) VALUES (?,?,?,?,?)').bind(id, 'revise', 'author', replaceImages ? 'text+images' : 'text', now).run();
  const fresh = await db.prepare(`SELECT ${LIST_COLUMNS} FROM god_wishes WHERE id=?`).bind(id).first<Row>();
  return { status: 200, body: { ok: true, wish: wishView(fresh ?? {}, base) } };
}

/** `since` is inclusive (created_at >= since). Oldest first so a puller works in order; `order=desc` is for the in-game list and the admin page. `page` is 1-based (default 1). */
export async function listWishes(db: WishDb, query: URLSearchParams, base: string, service = false, acceptedActions = false): Promise<WishResult> {
  const since = parseSince(query.get('since'));
  if (since == null) return bad(400, 'bad-since');
  const unread = ['1', 'true', 'yes'].includes((query.get('unread') ?? '').toLowerCase());
  const limit = Math.min(WISH_LIST_MAX, Math.max(1, Number(query.get('limit')) || WISH_LIST_DEFAULT));
  const page = Math.max(1, Math.floor(Number(query.get('page')) || 1) || 1);
  const dir = query.get('order') === 'desc' ? 'DESC' : 'ASC';
  const offset = (page - 1) * limit;
  const statusRaw = (query.get('status') ?? '').trim();
  const statuses = statusRaw ? statusRaw.split(',').map((x) => x.trim()) : service ? SERVICE_STATUSES : [];
  if (!statuses.every((x) => (WISH_STATUSES as readonly string[]).includes(x))) return bad(400, 'bad-status');
  if (service && !statuses.every((x) => (SERVICE_STATUSES as string[]).includes(x))) return bad(403, 'forbidden-status');
  const unlinked = ['1', 'true', 'yes'].includes((query.get('unlinked') ?? '').toLowerCase());
  const where = [
    'created_at>=?',
    unread && !service ? (acceptedActions ? `read_at IS NULL AND COALESCE(status,'new') NOT IN (${WISH_READ_STATUSES.map((x) => `'${x}'`).join(',')})` : 'read_at IS NULL') : '',
    statuses.length ? `COALESCE(status,'new') IN (${statuses.map(() => '?').join(',')})` : '',
    unlinked ? 'story_id IS NULL' : '',
  ].filter(Boolean).join(' AND ');
  const args = [since, ...statuses];
  await ensureWishTable(db);
  const { results } = await db.prepare(
    `SELECT ${LIST_COLUMNS} FROM god_wishes WHERE ${where} ORDER BY created_at ${dir}, id ${dir} LIMIT ? OFFSET ?`,
  ).bind(...args, limit, offset).all<Row>();
  const total = await db.prepare(`SELECT count(*) AS n FROM god_wishes WHERE ${where}`).bind(...args).first<{ n: number }>();
  const shape = service ? serviceWishView : wishView;
  return { status: 200, body: { ok: true, since: since ? new Date(since).toISOString() : null, unread, statuses, unlinked, count: results.length, total: total?.n ?? results.length, page, pageSize: limit, wishes: results.map((r) => shape(r, base)) } };
}

export async function readWish(db: WishDb, ref: string, base: string, service = false): Promise<WishResult> {
  const key = wishRef(ref);
  if (!key) return bad(400, 'bad-id');
  await ensureWishTable(db);
  const row = await db.prepare(`SELECT ${LIST_COLUMNS}, state_json FROM god_wishes WHERE ${key.column}=?`).bind(key.value).first<Row>();
  if (!row) return bad(404, 'not-found');
  if (service) {
    if (!(SERVICE_STATUSES as unknown[]).includes(row.status)) return bad(404, 'not-found');
    return { status: 200, body: { ok: true, wish: serviceWishView(row, base) } };
  }
  let state: unknown = null;
  try { state = row.state_json ? JSON.parse(String(row.state_json)) : null; } catch { state = null; }
  return { status: 200, body: { ok: true, wish: wishView(row, base), state } };
}

/** Image `index` of a wish (0 = the primary screenshot). Null when the wish, the image or (for a service) the status does not allow it. */
export async function readWishShot(db: WishDb, ref: string, service = false, index = 0): Promise<{ mime: string; bytes: Uint8Array } | null> {
  const key = wishRef(ref);
  if (!key) return null;
  if (!Number.isInteger(index) || index < 0 || index >= WISH_MAX_IMAGES) return null;
  await ensureWishTable(db);
  const row = await db.prepare(`SELECT id, shot_mime, shot_b64, status FROM god_wishes WHERE ${key.column}=?`).bind(key.value).first<{ id: string; shot_mime: string | null; shot_b64: string | null; status: string | null }>();
  if (!row) return null;
  if (service && !(SERVICE_STATUSES as unknown[]).includes(row.status)) return null;
  let mime: string | null = row.shot_mime;
  let b64: string | null = row.shot_b64;
  if (index > 0) {
    const extra = await db.prepare('SELECT mime, b64 FROM god_wish_images WHERE wish_id=? AND idx=?').bind(row.id, index).first<{ mime: string; b64: string }>();
    mime = extra?.mime ?? null;
    b64 = extra?.b64 ?? null;
  }
  if (!b64 || !mime) return null;
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { mime, bytes };
}

export async function markWishesRead(db: WishDb, input: unknown, now: number): Promise<WishResult> {
  const ids = input && typeof input === 'object' ? (input as { ids?: unknown }).ids : null;
  if (!Array.isArray(ids) || ids.length === 0) return bad(400, 'bad-ids');
  if (ids.length > WISH_MARK_MAX) return bad(413, 'too-many-ids');
  if (!ids.every((id) => typeof id === 'string' && ID_RE.test(id))) return bad(400, 'bad-ids');
  await ensureWishTable(db);
  let marked = 0;
  for (const id of ids as string[]) {
    const res = await db.prepare('UPDATE god_wishes SET read_at=? WHERE id=? AND read_at IS NULL').bind(now, id).run();
    marked += res.meta.changes ?? 0;
  }
  return { status: 200, body: { ok: true, marked, requested: ids.length } };
}
