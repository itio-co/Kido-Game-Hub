/**
 * Wish #16: a Slack-like thread on each wish. The wish author and wish moderators (God) exchange plain-text
 * messages on the in-game wish detail and react to a message with an emoji from a fixed set.
 * Storage is D1 (`god_wish_messages`, `god_wish_reactions`; migrations/036_wish_chat.sql). `server.ts` routes here
 * after the God session check. Author keys and player ids are never returned.
 */
import { ensureWishTable, wishActor, wishRef, type WishDb, type WishResult } from './wish';
import type { Principal } from '../../lib/roles';

export const WISH_CHAT_MAX_TEXT = 1000;
export const WISH_CHAT_MAX_BODY_BYTES = 8_000;
export const WISH_CHAT_MAX_MESSAGES = 500;
/** At most this many messages per author inside the window. */
export const WISH_CHAT_RATE_MAX = 20;
export const WISH_CHAT_RATE_WINDOW_MS = 60 * 1000;
export const WISH_CHAT_EMOJIS: readonly string[] = ['👍', '❤️', '😂', '😮', '😢', '🙏', '🎉', '⭐'];

const MESSAGES_SQL = `CREATE TABLE IF NOT EXISTS god_wish_messages (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  wish_id     TEXT NOT NULL,
  author_key  TEXT NOT NULL,
  author_name TEXT NOT NULL DEFAULT '',
  author_side TEXT NOT NULL DEFAULT 'author',
  body        TEXT NOT NULL,
  created_at  INTEGER NOT NULL
)`;
const MESSAGES_INDEX_SQL = 'CREATE INDEX IF NOT EXISTS god_wish_messages_wish ON god_wish_messages (wish_id, id)';
const REACTIONS_SQL = `CREATE TABLE IF NOT EXISTS god_wish_reactions (
  message_id INTEGER NOT NULL,
  wish_id    TEXT NOT NULL,
  actor_key  TEXT NOT NULL,
  emoji      TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (message_id, actor_key, emoji)
)`;
const REACTIONS_INDEX_SQL = 'CREATE INDEX IF NOT EXISTS god_wish_reactions_wish ON god_wish_reactions (wish_id)';

let ensured: WishDb | null = null;
export async function ensureWishChatTables(db: WishDb): Promise<void> {
  if (ensured === db) return;
  await db.prepare(MESSAGES_SQL).run();
  await db.prepare(MESSAGES_INDEX_SQL).run();
  await db.prepare(REACTIONS_SQL).run();
  await db.prepare(REACTIONS_INDEX_SQL).run();
  ensured = db;
}

/** Remove a withdrawn wish's thread. Missing tables mean nobody ever chatted. */
export async function deleteWishChat(db: WishDb, wishId: string): Promise<void> {
  try {
    await db.prepare('DELETE FROM god_wish_reactions WHERE wish_id=?').bind(wishId).run();
    await db.prepare('DELETE FROM god_wish_messages WHERE wish_id=?').bind(wishId).run();
  } catch { /* no chat tables yet */ }
}

const bad = (status: number, error: string, extra: Record<string, unknown> = {}): WishResult => ({ status, body: { ok: false, error, ...extra } });

type Access = { wishId: string; side: 'author' | 'god'; key: string };

/**
 * Who may use a wish thread: the wish author (a bearer-token player whose id is on the wish), or a wish moderator
 * (`wishes:moderate`: God and above). Everyone else who can list wishes still cannot read another player's thread.
 */
async function chatAccess(db: WishDb, ref: string, who: Principal, moderate: boolean): Promise<Access | WishResult> {
  let decoded = ref;
  try { decoded = decodeURIComponent(ref); } catch { return bad(400, 'bad-id'); }
  const key = wishRef(decoded);
  if (!key) return bad(400, 'bad-id');
  await ensureWishTable(db);
  const row = await db.prepare(`SELECT id, player_id FROM god_wishes WHERE ${key.column}=?`).bind(key.value).first<{ id: string; player_id: string | null }>();
  if (!row) return bad(404, 'not-found');
  const isAuthor = who.via === 'token' && !!who.playerId && row.player_id === who.playerId;
  if (isAuthor) return { wishId: row.id, side: 'author', key: wishActor(who) };
  if (moderate && !who.serviceName) return { wishId: row.id, side: 'god', key: wishActor(who) };
  // Hide other players' wishes the same way as a missing wish.
  return bad(isAuthor ? 403 : 404, 'not-found');
}

async function nicknameOf(db: WishDb, who: Principal): Promise<string> {
  if (!who.playerId) return '';
  try {
    const row = await db.prepare('SELECT nickname FROM players WHERE playerId=?').bind(who.playerId).first<{ nickname: string | null }>();
    return (row?.nickname ?? '').trim().slice(0, 40);
  } catch { return ''; }
}

type MessageRow = { id: number; author_key: string; author_name: string; author_side: string; body: string; created_at: number };
type ReactionRow = { message_id: number; actor_key: string; emoji: string };

async function threadView(db: WishDb, access: Access): Promise<Record<string, unknown>> {
  const { results: rows } = await db.prepare('SELECT id, author_key, author_name, author_side, body, created_at FROM god_wish_messages WHERE wish_id=? ORDER BY id ASC LIMIT ?')
    .bind(access.wishId, WISH_CHAT_MAX_MESSAGES).all<MessageRow>();
  const { results: reactions } = await db.prepare('SELECT message_id, actor_key, emoji FROM god_wish_reactions WHERE wish_id=? ORDER BY created_at ASC')
    .bind(access.wishId).all<ReactionRow>();
  const byMessage = new Map<number, Map<string, { count: number; mine: boolean }>>();
  for (const r of reactions) {
    let m = byMessage.get(r.message_id);
    if (!m) byMessage.set(r.message_id, (m = new Map()));
    const cur = m.get(r.emoji) ?? { count: 0, mine: false };
    cur.count += 1;
    if (r.actor_key === access.key) cur.mine = true;
    m.set(r.emoji, cur);
  }
  return {
    ok: true,
    side: access.side,
    emojis: WISH_CHAT_EMOJIS,
    maxLength: WISH_CHAT_MAX_TEXT,
    messages: rows.map((m) => ({
      id: m.id,
      body: m.body,
      createdAt: new Date(m.created_at).toISOString(),
      authorName: m.author_name,
      authorSide: m.author_side === 'god' ? 'god' : 'author',
      mine: m.author_key === access.key,
      reactions: [...(byMessage.get(m.id) ?? new Map<string, { count: number; mine: boolean }>()).entries()]
        .filter(([emoji]) => WISH_CHAT_EMOJIS.includes(emoji))
        .map(([emoji, v]) => ({ emoji, count: v.count, mine: v.mine })),
    })),
  };
}

export async function listWishMessages(db: WishDb, ref: string, who: Principal, moderate: boolean): Promise<WishResult> {
  const access = await chatAccess(db, ref, who, moderate);
  if ('status' in access) return access;
  await ensureWishChatTables(db);
  return { status: 200, body: await threadView(db, access) };
}

/** Validate a message body: a non-empty string of at most WISH_CHAT_MAX_TEXT characters after trimming. */
export function parseChatBody(input: unknown): { body: string } | { error: WishResult } {
  const raw = input && typeof input === 'object' ? (input as { body?: unknown }).body : undefined;
  if (typeof raw !== 'string') return { error: bad(400, 'bad-body') };
  // Drop control characters except newline and tab.
  const body = raw.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim();
  if (!body) return { error: bad(400, 'empty-message') };
  if ([...body].length > WISH_CHAT_MAX_TEXT) return { error: bad(413, 'message-too-long') };
  return { body };
}

export async function postWishMessage(db: WishDb, ref: string, who: Principal, moderate: boolean, input: unknown, now: number): Promise<WishResult> {
  const access = await chatAccess(db, ref, who, moderate);
  if ('status' in access) return access;
  const parsed = parseChatBody(input);
  if ('error' in parsed) return parsed.error;
  await ensureWishChatTables(db);
  const total = await db.prepare('SELECT count(*) AS n FROM god_wish_messages WHERE wish_id=?').bind(access.wishId).first<{ n: number }>();
  if ((total?.n ?? 0) >= WISH_CHAT_MAX_MESSAGES) return bad(409, 'thread-full');
  const recent = await db.prepare('SELECT count(*) AS n FROM god_wish_messages WHERE author_key=? AND created_at>=?').bind(access.key, now - WISH_CHAT_RATE_WINDOW_MS).first<{ n: number }>();
  if ((recent?.n ?? 0) >= WISH_CHAT_RATE_MAX) return bad(429, 'rate-limited');
  const name = await nicknameOf(db, who);
  await db.prepare('INSERT INTO god_wish_messages (wish_id, author_key, author_name, author_side, body, created_at) VALUES (?,?,?,?,?,?)')
    .bind(access.wishId, access.key, name, access.side, parsed.body, now).run();
  return { status: 201, body: await threadView(db, access) };
}

/** Toggle the caller's emoji reaction on one message of the wish. */
export async function toggleWishReaction(db: WishDb, ref: string, messageId: string, who: Principal, moderate: boolean, input: unknown, now: number): Promise<WishResult> {
  const access = await chatAccess(db, ref, who, moderate);
  if ('status' in access) return access;
  if (!/^\d{1,12}$/.test(messageId)) return bad(400, 'bad-message');
  const emoji = input && typeof input === 'object' ? (input as { emoji?: unknown }).emoji : undefined;
  if (typeof emoji !== 'string' || !WISH_CHAT_EMOJIS.includes(emoji)) return bad(400, 'bad-emoji');
  await ensureWishChatTables(db);
  const mid = Number(messageId);
  const msg = await db.prepare('SELECT id FROM god_wish_messages WHERE id=? AND wish_id=?').bind(mid, access.wishId).first<{ id: number }>();
  if (!msg) return bad(404, 'not-found');
  const had = await db.prepare('SELECT 1 AS x FROM god_wish_reactions WHERE message_id=? AND actor_key=? AND emoji=?').bind(mid, access.key, emoji).first<{ x: number }>();
  if (had) await db.prepare('DELETE FROM god_wish_reactions WHERE message_id=? AND actor_key=? AND emoji=?').bind(mid, access.key, emoji).run();
  else await db.prepare('INSERT OR IGNORE INTO god_wish_reactions (message_id, wish_id, actor_key, emoji, created_at) VALUES (?,?,?,?,?)').bind(mid, access.wishId, access.key, emoji, now).run();
  return { status: 200, body: { ...(await threadView(db, access)), reacted: !had } };
}
