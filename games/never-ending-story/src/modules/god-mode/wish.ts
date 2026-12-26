/** Client side of the God Mode Wish: build the payload and post it. The server redacts and stamps the date. */
import { appBase } from '../../lib/deployment';
import { dataUrlBytes } from './capture';
import { inspectDocument, redact, type InspectPage } from './inspect';

export const WISH_MAX_TEXT = 2000;
/** Short wish title. The description stays in `text` (up to WISH_MAX_TEXT). */
export const WISH_MAX_TITLE = 60;
/** Same limits as the Worker (src/modules/god/wish.ts); tests/wishImagesHttp.test.mjs keeps them equal. */
export const WISH_MAX_IMAGES = 6;
export const WISH_MAX_IMAGES_BYTES = 1_200_000;

export type WishPayload = {
  text: string;
  /** Short title. Empty when the player did not set one (older clients). */
  wishTitle: string;
  /** Every image of the wish, the first one is the primary screenshot. Empty when none could be taken. */
  screenshots: string[];
  state: Record<string, unknown>;
  route: string;
  appVersion: string;
};

export type WishSent = { id: string; number: number | null; createdAt: string; dayBangkok: string; inspectUrl: string | null; hasScreenshot: boolean; imageCount: number };

export type WishFailure = 'empty' | 'too-long' | 'title-too-long' | 'unauthorized' | 'forbidden' | 'rate-limited' | 'too-large' | 'too-many-images' | 'network' | 'error';

export function wishPayload(page: InspectPage, text: string, screenshots: string[] | string | null, wishTitle = ''): WishPayload {
  const state = inspectDocument(page);
  const versions = (state.versions ?? {}) as { app?: unknown };
  return {
    text: text.trim(),
    wishTitle: wishTitle.trim().slice(0, WISH_MAX_TITLE),
    screenshots: Array.isArray(screenshots) ? screenshots.slice(0, WISH_MAX_IMAGES) : screenshots ? [screenshots] : [],
    // Redacted here and again on the server.
    state: redact(state) as Record<string, unknown>,
    route: page.page.route,
    appVersion: typeof versions.app === 'string' ? versions.app : '',
  };
}

/** Title and description as the player should read them. An old wish has no title, so the single text field is the description. */
export function wishCopy(wishTitle: string | null | undefined, text: string): { title: string; description: string } {
  const title = (wishTitle ?? '').trim();
  const description = text.trim();
  if (!title) return { title: '', description };
  if (description === title) return { title, description: '' };
  return { title, description };
}

export function wishProblem(text: string): WishFailure | null {
  const trimmed = text.trim();
  if (!trimmed) return 'empty';
  if (trimmed.length > WISH_MAX_TEXT) return 'too-long';
  return null;
}

/** Map a server error code to the copy key suffix. */
export function failureOf(status: number, code: string): WishFailure {
  if (status === 0) return 'network';
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  if (status === 429) return 'rate-limited';
  if (status === 413) return code === 'too-many-images' ? 'too-many-images' : 'too-large';
  if (code === 'empty-text') return 'empty';
  if (code === 'title-too-long') return 'title-too-long';
  return 'error';
}

export async function sendWish(payload: WishPayload, fetcher: typeof fetch = fetch, extraHeaders: Record<string, string> = {}): Promise<{ ok: true; wish: WishSent } | { ok: false; failure: WishFailure }> {
  const problem = wishProblem(payload.text);
  if (problem) return { ok: false, failure: problem };
  if (payload.screenshots.length > WISH_MAX_IMAGES) return { ok: false, failure: 'too-many-images' };
  if (payload.screenshots.reduce((n, src) => n + dataUrlBytes(src), 0) > WISH_MAX_IMAGES_BYTES) return { ok: false, failure: 'too-large' };
  let res: Response;
  try {
    const url = new URL('api/wishes', `${location.origin}${appBase()}/`).href;
    res = await fetcher(url, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', ...extraHeaders }, body: JSON.stringify(payload) });
  } catch {
    return { ok: false, failure: 'network' };
  }
  let data: { ok?: boolean; error?: string; wish?: Record<string, unknown> } = {};
  try { data = await res.json(); } catch { /* non-JSON */ }
  if (!res.ok || data.ok !== true || !data.wish) return { ok: false, failure: failureOf(res.status, String(data.error ?? '')) };
  const w = data.wish;
  return {
    ok: true,
    wish: {
      id: String(w.id),
      number: typeof w.number === 'number' ? w.number : null,
      createdAt: String(w.createdAt),
      dayBangkok: String(w.dayBangkok),
      inspectUrl: typeof w.inspectUrl === 'string' ? w.inspectUrl : null,
      hasScreenshot: typeof w.screenshotUrl === 'string',
      imageCount: typeof w.imageCount === 'number' ? w.imageCount : typeof w.screenshotUrl === 'string' ? 1 : 0,
    },
  };
}

/** Date stamp shown to the user, always in Bangkok time. */
export function stampText(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', dateStyle: 'medium', timeStyle: 'short' });
}

export const WISH_PAGE_SIZE = 20;

export type WishRow = {
  id: string;
  /** Running number (#1, #2, ...) in creation order. Null from an older Worker. */
  number: number | null;
  createdAt: string;
  createdMs: number;
  dayBangkok: string;
  text: string;
  route: string | null;
  screen: string | null;
  title: string | null;
  /** Player-written title. Null on wishes saved before the title field existed. */
  wishTitle: string | null;
  appVersion: string | null;
  playerId: string | null;
  role: string | null;
  inspectUrl: string | null;
  screenshotUrl: string | null;
  /** Every image in order (index 0 = screenshotUrl). Older Workers send none; then it is just the screenshot. */
  images: { index: number; url: string }[];
  readAt: string | null;
  status: 'new' | 'accepted' | 'rejected' | 'in_progress' | 'released' | 'cancelled';
  storyId: string | null;
  releasedVersion: string | null;
};

export type WishPage = { wishes: WishRow[]; total: number; page: number; pageSize: number };

function imagesOf(raw: Record<string, unknown>): { index: number; url: string }[] {
  if (Array.isArray(raw.images)) {
    return raw.images
      .filter((i): i is { index: number; url: string } => !!i && typeof i === 'object' && typeof (i as { url?: unknown }).url === 'string')
      .map((i, n) => ({ index: typeof i.index === 'number' ? i.index : n, url: i.url }));
  }
  return typeof raw.screenshotUrl === 'string' ? [{ index: 0, url: raw.screenshotUrl }] : [];
}

function asRow(raw: Record<string, unknown>): WishRow {
  return {
    id: String(raw.id ?? ''),
    number: typeof raw.number === 'number' ? raw.number : null,
    createdAt: String(raw.createdAt ?? ''),
    createdMs: typeof raw.createdMs === 'number' ? raw.createdMs : 0,
    dayBangkok: String(raw.dayBangkok ?? ''),
    text: String(raw.text ?? ''),
    route: typeof raw.route === 'string' ? raw.route : null,
    screen: typeof raw.screen === 'string' ? raw.screen : null,
    title: typeof raw.title === 'string' ? raw.title : null,
    wishTitle: typeof raw.wishTitle === 'string' ? raw.wishTitle : null,
    appVersion: typeof raw.appVersion === 'string' ? raw.appVersion : null,
    playerId: typeof raw.playerId === 'string' ? raw.playerId : null,
    role: typeof raw.role === 'string' ? raw.role : null,
    inspectUrl: typeof raw.inspectUrl === 'string' ? raw.inspectUrl : null,
    screenshotUrl: typeof raw.screenshotUrl === 'string' ? raw.screenshotUrl : null,
    images: imagesOf(raw),
    readAt: typeof raw.readAt === 'string' ? raw.readAt : null,
    status: raw.status === 'accepted' || raw.status === 'rejected' || raw.status === 'in_progress' || raw.status === 'released' || raw.status === 'cancelled' ? raw.status : 'new',
    storyId: typeof raw.storyId === 'string' ? raw.storyId : null,
    releasedVersion: typeof raw.releasedVersion === 'string' ? raw.releasedVersion : null,
  };
}

/** Newest first, one page of `WISH_PAGE_SIZE`. `fetcher` is for tests. */
export async function fetchWishPage(
  page: number,
  fetcher: typeof fetch = fetch,
  extraHeaders: Record<string, string> = {},
  origin = (typeof location !== 'undefined' ? location.origin : ''),
  base = (typeof document !== 'undefined' ? appBase() : '/never'),
  pageSize = WISH_PAGE_SIZE,
): Promise<{ ok: true; page: WishPage } | { ok: false; failure: WishFailure }> {
  const n = Math.max(1, Math.floor(page) || 1);
  const size = Math.max(1, Math.floor(pageSize) || WISH_PAGE_SIZE);
  const root = base.endsWith('/') ? base : `${base}/`;
  const url = new URL(`api/god/wishes?order=desc&limit=${size}&page=${n}`, `${origin}${root}`).href;
  let res: Response;
  try {
    res = await fetcher(url, { credentials: 'same-origin', headers: extraHeaders });
  } catch {
    return { ok: false, failure: 'network' };
  }
  let data: { ok?: boolean; error?: string; wishes?: unknown; total?: unknown; page?: unknown; pageSize?: unknown } = {};
  try { data = await res.json(); } catch { /* non-JSON */ }
  if (!res.ok || data.ok !== true || !Array.isArray(data.wishes)) return { ok: false, failure: failureOf(res.status, String(data.error ?? '')) };
  const rows = data.wishes.filter((w): w is Record<string, unknown> => !!w && typeof w === 'object').map(asRow);
  return {
    ok: true,
    page: {
      wishes: rows,
      total: typeof data.total === 'number' ? data.total : rows.length,
      page: typeof data.page === 'number' ? data.page : n,
      pageSize: typeof data.pageSize === 'number' ? data.pageSize : WISH_PAGE_SIZE,
    },
  };
}

/** Load a wish screenshot with the same session cookie / bearer as other God calls. Returns a blob URL, or null. */
export async function fetchWishShotUrl(
  pathOrUrl: string,
  fetcher: typeof fetch = fetch,
  extraHeaders: Record<string, string> = {},
): Promise<string | null> {
  const path = pathOrUrl.startsWith('http') ? pathOrUrl : pathOrUrl;
  let res: Response;
  try {
    res = await fetcher(path, { credentials: 'same-origin', headers: extraHeaders });
  } catch {
    return null;
  }
  if (!res.ok) return null;
  const type = res.headers.get('content-type') ?? '';
  if (!type.startsWith('image/')) return null;
  try {
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

export type WishChangeFailure = WishFailure | 'not-author' | 'not-pending' | 'not-found';

function changeFailure(status: number, code: string): WishChangeFailure {
  if (status === 403 && code === 'not-author') return 'not-author';
  if (status === 409) return 'not-pending';
  if (status === 404) return 'not-found';
  return failureOf(status, code);
}

async function changeWish(id: string, method: 'PUT' | 'DELETE', body: unknown, fetcher: typeof fetch, extraHeaders: Record<string, string>): Promise<{ ok: true; wish: WishRow | null } | { ok: false; failure: WishChangeFailure }> {
  let res: Response;
  try {
    const url = new URL(`api/god/wishes/${encodeURIComponent(id)}`, `${location.origin}${appBase()}/`).href;
    res = await fetcher(url, {
      method,
      credentials: 'same-origin',
      headers: body === undefined ? extraHeaders : { 'content-type': 'application/json', ...extraHeaders },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    return { ok: false, failure: 'network' };
  }
  let data: { ok?: boolean; error?: string; wish?: unknown } = {};
  try { data = await res.json(); } catch { /* non-JSON */ }
  if (!res.ok || data.ok !== true) return { ok: false, failure: changeFailure(res.status, String(data.error ?? '')) };
  return { ok: true, wish: data.wish && typeof data.wish === 'object' ? asRow(data.wish as Record<string, unknown>) : null };
}

/** Author deletes their own wish while God has not decided on it. */
export function deleteWish(id: string, fetcher: typeof fetch = fetch, extraHeaders: Record<string, string> = {}) {
  return changeWish(id, 'DELETE', undefined, fetcher, extraHeaders);
}

/** Author edits the title and description of their own wish while God has not decided on it, and sends it again. */
export function resendWish(id: string, text: string, wishTitle = '', fetcher: typeof fetch = fetch, extraHeaders: Record<string, string> = {}) {
  const title = wishTitle.trim().slice(0, WISH_MAX_TITLE);
  if (wishTitle.trim().length > WISH_MAX_TITLE) return Promise.resolve({ ok: false as const, failure: 'title-too-long' as WishChangeFailure });
  const body = text.trim() || title;
  const problem = wishProblem(body);
  if (problem) return Promise.resolve({ ok: false as const, failure: problem as WishChangeFailure });
  return changeWish(id, 'PUT', { text: body, wishTitle: title }, fetcher, extraHeaders);
}

// ---- Wish #16: the thread on a wish (messages + emoji reactions) ----

export const WISH_CHAT_EMOJIS: readonly string[] = ['👍', '❤️', '😂', '😮', '😢', '🙏', '🎉', '⭐'];
export const WISH_CHAT_MAX_TEXT = 1000;

export type WishChatReaction = { emoji: string; count: number; mine: boolean };
export type WishChatMessage = {
  id: number;
  body: string;
  createdAt: string;
  authorName: string;
  authorSide: 'author' | 'god';
  mine: boolean;
  reactions: WishChatReaction[];
};
export type WishChatThread = { side: 'author' | 'god'; messages: WishChatMessage[] };
export type WishChatFailure = 'empty-message' | 'message-too-long' | 'thread-full' | 'rate-limited' | 'forbidden' | 'not-found' | 'network' | 'error';

function chatMessage(raw: unknown): WishChatMessage | null {
  if (!raw || typeof raw !== 'object') return null;
  const m = raw as Record<string, unknown>;
  if (typeof m.id !== 'number' || typeof m.body !== 'string') return null;
  const reactions = Array.isArray(m.reactions) ? m.reactions : [];
  return {
    id: m.id,
    body: m.body,
    createdAt: typeof m.createdAt === 'string' ? m.createdAt : '',
    authorName: typeof m.authorName === 'string' ? m.authorName : '',
    authorSide: m.authorSide === 'god' ? 'god' : 'author',
    mine: m.mine === true,
    reactions: reactions
      .filter((r): r is Record<string, unknown> => !!r && typeof r === 'object' && typeof (r as { emoji?: unknown }).emoji === 'string')
      .map((r) => ({ emoji: String(r.emoji), count: typeof r.count === 'number' ? r.count : 1, mine: r.mine === true })),
  };
}

async function chatCall(path: string, method: 'GET' | 'POST', body: unknown, fetcher: typeof fetch, extraHeaders: Record<string, string>): Promise<{ ok: true; thread: WishChatThread } | { ok: false; failure: WishChatFailure }> {
  let res: Response;
  try {
    const url = new URL(path, `${location.origin}${appBase()}/`).href;
    res = await fetcher(url, {
      method,
      credentials: 'same-origin',
      headers: body === undefined ? extraHeaders : { 'content-type': 'application/json', ...extraHeaders },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    return { ok: false, failure: 'network' };
  }
  let data: Record<string, unknown> = {};
  try { data = (await res.json()) as Record<string, unknown>; } catch { /* non-JSON */ }
  if (!res.ok || data.ok !== true || !Array.isArray(data.messages)) {
    const code = String(data.error ?? '');
    const known: WishChatFailure[] = ['empty-message', 'message-too-long', 'thread-full', 'rate-limited'];
    const failure: WishChatFailure = res.status === 0 ? 'network'
      : (known as string[]).includes(code) ? (code as WishChatFailure)
      : res.status === 429 ? 'rate-limited'
      : res.status === 401 || res.status === 403 ? 'forbidden'
      : res.status === 404 ? 'not-found'
      : 'error';
    return { ok: false, failure };
  }
  return {
    ok: true,
    thread: {
      side: data.side === 'god' ? 'god' : 'author',
      messages: data.messages.map(chatMessage).filter((m): m is WishChatMessage => !!m),
    },
  };
}

const chatPath = (id: string) => `api/god/wishes/${encodeURIComponent(id)}/messages`;

export function fetchWishThread(id: string, fetcher: typeof fetch = fetch, extraHeaders: Record<string, string> = {}) {
  return chatCall(chatPath(id), 'GET', undefined, fetcher, extraHeaders);
}

export function postWishMessage(id: string, body: string, fetcher: typeof fetch = fetch, extraHeaders: Record<string, string> = {}) {
  return chatCall(chatPath(id), 'POST', { body }, fetcher, extraHeaders);
}

export function toggleWishReaction(id: string, messageId: number, emoji: string, fetcher: typeof fetch = fetch, extraHeaders: Record<string, string> = {}) {
  return chatCall(`${chatPath(id)}/${messageId}/reactions`, 'POST', { emoji }, fetcher, extraHeaders);
}
