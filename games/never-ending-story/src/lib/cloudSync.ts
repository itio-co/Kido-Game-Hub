import { acceptedNickname } from './nickname';
import { appStorage, appBase } from './deployment';
/**
 * Online sync with the Cloudflare Worker API (games.itio.space/never/api).
 * Everything is best-effort: offline, cross-origin previews or API errors fall back to local data silently.
 * See docs/online-leaderboard.md.
 */
import { readPlayerId } from './playerId';
import { clearForeignProgress, markFreshLogin } from './freshLogin';
import { bangkokDay, CELEBRATE_STORAGE_KEY, dayLabel, shouldShowCelebrate, type CelebrateMark, type StreakView } from './streak';
import { normalizeRole, type Role } from './roles';
import { SYNC_KEYS } from './lineMerge';
import { currentTags, type ClientTags } from './scoreTags';
import { isOffline, onConnectivity, requestHealthProbe } from './connectivity';
import { clearInvite, inviteRegisterFields, notifyInviteGate } from './inviteStore';
import { markStat, pendingStats, recordStat } from './offlineStats';
import { ALL_RULESETS } from './rulesetCatalog';

const TOKEN_KEY = 'nesg.playerToken.v1';
const RUNQ_KEY = 'nesg.runQueue.v1';
const META_KEY = 'nesg.sync.v1';
/** Sealed streak token from the server plus the last board view. Not part of the cloud save. */
const STREAK_KEY = 'nesg.streak.v1';
/** A story/practice win made offline today, sent when the API is reachable again the same Bangkok day. */
const STREAK_PENDING_KEY = 'nesg.streakPending.v1';
export const STREAK_EVENT = 'nes-streak';
/** Synced into player_state. Bests and module prefs joined in NEG-40 so a LINE restore on a new device is complete. */
const STATE_KEYS = SYNC_KEYS;
import { EVENT_ID } from '../modules/event-01';
import { case02EventBody } from './case02Merge.ts';
import { eventProgressBody } from '../modules/event-core/progress';

type Meta = { stateRev: number; homeRev: number; localAt: number; dirty: boolean };
/** Device tags are taken when the score is made, so a run sent later from the queue keeps them. */
type QueuedRun = { token: string; mine: boolean; tags?: ClientTags; /** Ledger id (the run's sessionId) so delivery can mark the local stat as synced. */ sid?: string };
/** What the ledger needs to show a queued run in this device's numbers before the server has it. */
export type RunStat = { id: string; game: string; difficulty: string; ruleset?: string; score: number; timeMs: number };
/** Optional score facts for a win report (0.7.0): shown in god admin, not used for the streak. */
export type WinDetail = { difficulty?: string; score?: number; input?: { autocomplete_used: boolean; assisted_inputs: number } };
function safeTags(extra?: WinDetail['input']): ClientTags | undefined {
  try {
    return { ...currentTags(), ...(extra ?? {}) };
  } catch {
    return undefined;
  }
}

const API = (() => {
  try {
    return new URL('api/', `${location.origin}${appBase()}/`).href;
  } catch {
    return '';
  }
})();

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = appStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
const writeJson = (key: string, v: unknown) => appStorage.setItem(key, JSON.stringify(v));
const meta = (): Meta => ({ stateRev: 0, homeRev: 0, localAt: 0, dirty: false, ...readJson<Partial<Meta>>(META_KEY, {}) });
const setMeta = (patch: Partial<Meta>) => writeJson(META_KEY, { ...meta(), ...patch });

/** API calls give up after this long: a hung request must count as a failure for the circuit breaker. */
const CALL_TIMEOUT_MS = 10_000;

async function call(path: string, init: RequestInit = {}, auth = true): Promise<Response | null> {
  if (!API) return null;
  // Circuit open: do not wait on a dead network. The caller keeps its queue and the breaker's probe brings us back.
  if (isOffline()) return null;
  const headers = new Headers(init.headers);
  if (init.body) headers.set('content-type', 'application/json');
  const token = appStorage.getItem(TOKEN_KEY);
  if (auth && token) headers.set('authorization', `Bearer ${token}`);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), CALL_TIMEOUT_MS);
  try {
    const res = await fetch(API + path, { ...init, headers, credentials: 'omit', signal: ctl.signal });
    // A static host (preview) answers with HTML or 404: ask health, do not mark offline here.
    if (!(res.headers.get('content-type') ?? '').includes('application/json')) { requestHealthProbe(); return null; }
    // 502-504 come from the edge when the Worker is unreachable — ask health. 401/403 and other
    // application errors are not a downed server; only the health probe decides online/offline.
    if ([502, 503, 504].includes(res.status)) requestHealthProbe();
    followPlayer(res.headers.get('x-nes-player-id'));
    return res;
  } catch {
    requestHealthProbe();
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Raw API call for other client modules (LINE login). Same offline rules as every sync call. */
export const apiCall = call;

function resetSyncMeta(): void {
  writeJson(META_KEY, { stateRev: 0, homeRev: 0, localAt: 0, dirty: false } satisfies Meta);
  appStorage.removeItem(STREAK_KEY);
}

/**
 * Switch this device to another player (LINE sign-in on a new device, or after a merge). The next pull adopts that
 * player's cloud save. The token is written to storage only, never logged.
 */
export function switchPlayer(playerId: string, token: string | null, nickname: string | null): void {
  appStorage.setItem('nesg.playerId.v1', JSON.stringify({ playerId, nickname: nickname?.trim() || null }));
  if (token) appStorage.setItem(TOKEN_KEY, token);
  // Drop the previous player's save, nav and queues so they cannot appear as this player's stage.
  try {
    if (typeof localStorage !== 'undefined') clearForeignProgress(localStorage);
    if (typeof sessionStorage !== 'undefined') clearForeignProgress(sessionStorage);
  } catch { /* private mode */ }
  markFreshLogin(appStorage);
  resetSyncMeta();
  // Daily check-in for the switched player only after the cleanup above, and only while the App listens for the
  // streak reply. The LINE callback page never mounts the App (it redirects), so there the next boot checks in
  // after the App has mounted. A check-in still in flight for the previous player is invalidated by the epoch.
  checkInEpoch++;
  pendingCelebrateTaken = false;
  if (streakAppListening) void checkInStreak();
}

/** A merged (tombstoned) player's token now authenticates as the primary: follow it so this device loads that save. */
let following = false;
function followPlayer(serverId: string | null): void {
  if (!serverId) return;
  const me = readPlayerId();
  if (serverId === me.playerId) return;
  if (following) return;
  following = true;
  switchPlayer(serverId, null, null);
  // Reload so the next boot pulls the primary save and consumeFreshLogin opens the room.
  if (typeof location !== 'undefined' && typeof location.reload === 'function') location.reload();
}

/** This device's role from the server (GET /players/me). Null when offline, not registered, or the token is rejected. */
export async function fetchMyRole(): Promise<Role | null> {
  if (!appStorage.getItem(TOKEN_KEY)) return null;
  const res = await call('players/me');
  if (!res?.ok) return null;
  try {
    return normalizeRole(((await res.json()) as { role?: unknown }).role);
  } catch {
    return null;
  }
}

/** Authorization header for god-level endpoints a god player calls with their own token. Empty when there is no token. */
export function playerAuthHeaders(): Record<string, string> {
  const token = appStorage.getItem(TOKEN_KEY);
  return token ? { authorization: `Bearer ${token}` } : {};
}

/** Register this device's player once; the server returns a secret token shown only once. */
export async function ensureToken(): Promise<string | null> {
  const have = appStorage.getItem(TOKEN_KEY);
  if (have) return have;
  const me = readPlayerId();
  const nick = acceptedNickname(me.nickname);
  if (!nick) { notifyInviteGate(); return null; }
  const referredBy = appStorage.getItem('nesg.share.from') || undefined;
  const res = await call('players/register', { method: 'POST', body: JSON.stringify({ playerId: me.playerId, nickname: nick, referredBy, ...inviteRegisterFields() }) }, false);
  // Open Beta: not approved yet. The app shows the invite / waiting-list screen; nothing is retried here.
  if (res?.status === 403) { notifyInviteGate(); return null; }
  if (!res?.ok) return null;
  const data = (await res.json()) as { token?: string };
  // Registered just now (e.g. after passing the invite gate): today's check-in happens at this point.
  if (data.token) { appStorage.setItem(TOKEN_KEY, data.token); clearInvite(); void checkInStreak(); }
  return data.token ?? null;
}

/**
 * Queue a run token. `mine` runs are sent with the bearer token (ranked); challenger runs are sent unverified.
 * A `stat` also writes the run to the local ledger first, so this device's numbers include it while offline.
 */
export function submitRun(token: string, mine: boolean, stat?: RunStat): void {
  if (!token) return;
  const q = readJson<QueuedRun[]>(RUNQ_KEY, []);
  const tags = safeTags();
  if (stat && mine) {
    const me = readPlayerId();
    recordStat({ id: stat.id, playerId: me.playerId, kind: 'run', game: stat.game, difficulty: stat.difficulty, ruleset: stat.ruleset, score: stat.score, timeMs: stat.timeMs, nickname: me.nickname ?? '', tags });
  }
  if (!q.some((r) => r.token === token)) q.push({ token, mine, tags, sid: stat && mine ? stat.id : undefined });
  writeJson(RUNQ_KEY, q.slice(-100));
  if (stat && mine) {
    try { window.dispatchEvent(new CustomEvent(STREAK_EVENT, { detail: { counted: false, view: readStreak()?.view } })); } catch { /* no window */ }
  }
  void trackStreak(flushRuns());
}

/** Win reports still waiting for the server; "play again" waits on these so the streak screen comes first. */
const streakFlights = new Set<Promise<unknown>>();
function trackStreak<T>(p: Promise<T>): Promise<T> {
  streakFlights.add(p);
  p.then(() => streakFlights.delete(p), () => streakFlights.delete(p));
  return p;
}

/** Resolves when every in-flight win report has answered, or after `timeoutMs`. */
export async function streakSettled(timeoutMs = 2500): Promise<void> {
  if (!streakFlights.size) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    Promise.allSettled([...streakFlights]),
    new Promise<void>((r) => { timer = setTimeout(r, timeoutMs); }),
  ]);
  clearTimeout(timer);
}

let flushing = false;
export async function flushRuns(): Promise<void> {
  if (flushing) return;
  flushing = true;
  try {
    for (const item of readJson<QueuedRun[]>(RUNQ_KEY, [])) {
      if (item.mine && !(await ensureToken())) break;
      const runBody = item.mine ? { token: item.token, streakToken: streakToken(), tags: item.tags } : { token: item.token, tags: item.tags };
      const res = await call('runs', { method: 'POST', body: JSON.stringify(runBody) }, item.mine);
      if (!res || res.status >= 500 || res.status === 429) break; // offline: keep for later
      // 2xx done; 4xx is permanent (tampered, implausible, unauthorized) — drop it.
      // Mark the local stat delivered BEFORE the server's streak view lands, so the merged board never counts it twice.
      if (item.sid) markStat(item.sid, { synced: true });
      if (res.ok && item.mine) await keepStreakFrom(res);
      writeJson(RUNQ_KEY, readJson<QueuedRun[]>(RUNQ_KEY, []).filter((r) => r.token !== item.token));
    }
  } finally {
    flushing = false;
  }
}

export type StreakCache = { token: string | null; view: StreakView; at: number; /** Wins in `view` that only exist on this device so far. */ pending?: number };
type StreakReply = {
  view: StreakView; token: string | null; counted?: boolean; refilled?: boolean; batteryGranted?: boolean;
  /** 0.8.7: achievements this win completed (gamification module); passed on in the STREAK_EVENT detail. */
  unlocks?: unknown[];
};

export type StreakCelebrate = { view: StreakView; batteryGranted: boolean };

/** Streak token + view as last stored from the server. */
function readStreakRaw(): StreakCache | null {
  const c = readJson<StreakCache | null>(STREAK_KEY, null);
  return c && c.view && typeof c.view.count === 'number' ? c : null;
}

/**
 * The board to show: the last server view. Wins waiting on this device no longer raise the streak
 * (nes-streak-daily-checkin: only the daily check-in counts a day), so nothing local is added.
 */
export function readStreak(): StreakCache | null {
  return readStreakRaw();
}

function streakToken(): string | null {
  return readStreakRaw()?.token ?? null;
}

/** Counts stored streak replies, so a slow GET can tell that a newer reply (e.g. the check-in) landed meanwhile. */
let streakWrites = 0;

function keepStreak(reply: StreakReply | undefined): StreakReply | null {
  if (!reply?.view) return null;
  // A counted day never becomes uncounted again on the same Bangkok day: a reply read before today's check-in
  // (state not 'done') must not replace a stored view that already shows today as counted.
  const stored = readStreakRaw()?.view;
  if (stored && stored.today === reply.view.today && stored.state === 'done' && reply.view.state !== 'done') return null;
  streakWrites++;
  // Keep the previous token when the server has no key configured (token null): the record is still the server's.
  writeJson(STREAK_KEY, { token: reply.token ?? streakToken(), view: reply.view, at: Date.now() } satisfies StreakCache);
  const batteryGranted = !!(reply.batteryGranted ?? reply.refilled);
  try {
    window.dispatchEvent(new CustomEvent(STREAK_EVENT, {
      detail: { counted: !!reply.counted, refilled: batteryGranted, batteryGranted, view: reply.view, unlocks: Array.isArray(reply.unlocks) ? reply.unlocks : [] },
    }));
  } catch { /* no window in tests */ }
  return reply;
}

async function keepStreakFrom(res: Response): Promise<void> {
  try {
    keepStreak(((await res.json()) as { streak?: StreakReply }).streak);
  } catch {
    /* body already consumed or not JSON */
  }
}


/** Consume a counted-day reply and, at most once per Bangkok day on this device, return the celebration payload. */
export function takeStreakCelebrate(reply: { counted?: boolean; batteryGranted?: boolean; refilled?: boolean; view?: StreakView } | undefined): StreakCelebrate | null {
  if (!reply?.counted || !reply.view) return null;
  const prev = readJson<CelebrateMark | null>(CELEBRATE_STORAGE_KEY, null);
  const { show, next } = shouldShowCelebrate(prev, reply.view.today, true);
  if (next) writeJson(CELEBRATE_STORAGE_KEY, next);
  if (!show) return null;
  return { view: reply.view, batteryGranted: !!(reply.batteryGranted ?? reply.refilled) };
}

/** Bangkok day this device last got a successful check-in reply for, per player: `{ pid, day }`. */
const CHECKIN_KEY = 'nesg.streakCheckin.v1';
/**
 * A counted check-in whose celebration has not been dismissed yet: `{ pid, view, batteryGranted }`. Kept so the
 * celebration survives a reload right after the check-in (LINE merge / player switch reload) or a reply that
 * arrived while no App was listening.
 */
const CHECKIN_CELEBRATE_KEY = 'nesg.streakCheckinCelebrate.v1';
let checkingIn: Promise<void> | null = null;
let checkingEpoch = -1;
/** Bumped by switchPlayer: a reply for an earlier player/identity is dropped. */
let checkInEpoch = 0;
/** True while the App listens for STREAK_EVENT (so a counted reply is not lost). */
let streakAppListening = false;
/** The pending celebration is handed to the App at most once per page load. */
let pendingCelebrateTaken = false;

export function setStreakAppListening(on: boolean): void {
  streakAppListening = on;
}

/**
 * Daily check-in (nes-streak-daily-checkin): count today's streak day when a registered player enters the app.
 * Only a device that already holds its player token checks in; it never registers (a visitor on the invite /
 * waiting list has no token). At most one request per player per Bangkok day once the server answered;
 * a failed request is retried on the next entry, foreground return or reconnect.
 */
export function checkInStreak(opts: { retry?: boolean } = {}): Promise<void> {
  if (checkingIn && checkingEpoch === checkInEpoch) return checkingIn;
  checkingEpoch = checkInEpoch;
  const run: Promise<void> = doCheckIn(!!opts.retry).catch(() => undefined).finally(() => { if (checkingIn === run) checkingIn = null; });
  checkingIn = run;
  return run;
}

async function doCheckIn(retry: boolean): Promise<void> {
  if (!appStorage.getItem(TOKEN_KEY)) return;
  const epoch = checkInEpoch;
  const pid = readPlayerId().playerId;
  const today = dayLabel(bangkokDay(Date.now()));
  const mark = readJson<{ pid?: string; day?: string } | null>(CHECKIN_KEY, null);
  // `retry` (streak panel opened while today is not counted): ask again even if this device thinks it checked in.
  if (!retry && mark?.pid === pid && mark.day === today) return;
  const res = await call('players/me/streak/checkin', { method: 'POST', body: JSON.stringify({ streakToken: streakToken() }) });
  if (!res?.ok) return;
  const data = (await res.json()) as { streak?: StreakReply };
  // The device switched to another player while this request was in flight: the reply is not this player's.
  if (epoch !== checkInEpoch || readPlayerId().playerId !== pid) return;
  const reply = keepStreak(data.streak);
  if (reply) {
    writeJson(CHECKIN_KEY, { pid, day: reply.view.today || today });
    if (reply.counted) {
      writeJson(CHECKIN_CELEBRATE_KEY, { pid, view: reply.view, batteryGranted: !!(reply.batteryGranted ?? reply.refilled) });
    }
  }
}

/**
 * The counted check-in celebration still waiting to be dismissed (today, this player), or null.
 * Goes through takeStreakCelebrate, so a day already offered on this device is not offered twice.
 */
export function takePendingCheckinCelebrate(): StreakCelebrate | null {
  const p = readJson<{ pid?: string; view?: StreakView; batteryGranted?: boolean } | null>(CHECKIN_CELEBRATE_KEY, null);
  if (pendingCelebrateTaken || !p?.view) return null;
  const today = dayLabel(bangkokDay(Date.now()));
  if (p.pid !== readPlayerId().playerId || p.view.today !== today) {
    appStorage.removeItem(CHECKIN_CELEBRATE_KEY);
    return null;
  }
  // Not filtered by the per-day celebrate mark: that mark is written when the reply is offered, which may have
  // happened on a page that reloaded before the player saw it. The pending entry itself lives until dismissal.
  pendingCelebrateTaken = true;
  return { view: p.view, batteryGranted: !!p.batteryGranted };
}

/** The player dismissed the celebration (or it is no longer wanted). */
export function clearPendingCheckinCelebrate(): void {
  appStorage.removeItem(CHECKIN_CELEBRATE_KEY);
}

/** Fetch the board from the server (needs this device's player token). Falls back to the cached view. */
export async function refreshStreak(): Promise<StreakCache | null> {
  if (!appStorage.getItem(TOKEN_KEY)) return readStreak();
  // Startup race: the check-in POST may count today while this GET is in flight. Let an in-flight check-in
  // answer first, and never let a GET that started before a newer stored reply overwrite it.
  if (checkingIn) await checkingIn;
  if (!appStorage.getItem(TOKEN_KEY)) return readStreak();
  const started = streakWrites;
  const tok = streakToken();
  const res = await call('players/me/streak', tok ? { headers: { 'x-streak-token': tok } } : {});
  if (res?.ok) {
    const streak = ((await res.json()) as { streak?: StreakReply }).streak;
    if (checkingIn) await checkingIn;
    if (streakWrites === started) keepStreak(streak);
  }
  return readStreak();
}

/**
 * A story or practice minigame was won. The server counts the streak at most once per Bangkok day;
 * ranked runs count through POST /runs instead. Offline wins retry later the same day only.
 */
export async function reportStreakWin(game: string, detail?: WinDetail): Promise<void> {
  const me = readPlayerId();
  const tags = safeTags(detail?.input);
  const sid = `win-${crypto.randomUUID()}`;
  recordStat({ id: sid, playerId: me.playerId, kind: 'win', game, difficulty: detail?.difficulty, score: detail?.score, tags });
  // Mirror of the newest waiting win (older builds and tests read this key); the ledger is what gets delivered.
  writeJson(STREAK_PENDING_KEY, { sid, day: dayLabel(bangkokDay(Date.now())), game, difficulty: detail?.difficulty, score: detail?.score, tags });
  window.dispatchEvent(new CustomEvent(STREAK_EVENT, { detail: { counted: false, view: readStreak()?.view } }));
  await trackStreak(flushStreakWin());
}

/** Wins are delivered one at a time, in order; calls queue up so two flushes never send the same win twice. */
let winQueue: Promise<void> = Promise.resolve();
function flushStreakWin(): Promise<void> {
  winQueue = winQueue.then(deliverWins, deliverWins);
  return winQueue;
}

async function deliverWins(): Promise<void> {
  const me = readPlayerId();
  // A waiting win written by an older build has no ledger entry yet: adopt it once.
  const legacy = readJson<{ sid?: string; day: string; game: string; difficulty?: string; score?: number; tags?: ClientTags } | null>(STREAK_PENDING_KEY, null);
  if (legacy && !legacy.sid) {
    const e = recordStat({ id: `legacy-win-${legacy.day}-${legacy.game}`, playerId: me.playerId, kind: 'win', at: Date.parse(`${legacy.day}T05:00:00Z`) || Date.now(), game: legacy.game, difficulty: legacy.difficulty, score: legacy.score, tags: legacy.tags });
    if (e.day !== legacy.day) markStat(e.id, { expired: true });
    appStorage.removeItem(STREAK_PENDING_KEY);
  }
  const today = dayLabel(bangkokDay(Date.now()));
  for (const e of pendingStats(me.playerId, 'win')) {
    // The server counts the streak on the day it receives the win, so an older win must not be sent as today's.
    if (e.day !== today) { markStat(e.id, { expired: true }); continue; }
    if (!(await ensureToken())) return;
    const res = await call('players/me/streak/win', { method: 'POST', body: JSON.stringify({ game: e.game, difficulty: e.difficulty, score: e.score, tags: e.tags, streakToken: streakToken(), clientId: e.id }) });
    if (!res || res.status >= 500 || res.status === 429) return;
    markStat(e.id, { synced: true });
    if (res.ok) keepStreak(((await res.json()) as { streak?: StreakReply }).streak);
  }
  if (!pendingStats(me.playerId, 'win').length) appStorage.removeItem(STREAK_PENDING_KEY);
}

export type OnlineRow = {
  playerId: string; nickname: string; score: number; timeMs: number;
  seed?: number; ts?: number; ruleset?: string; version?: string; game?: string; difficulty?: string;
  avatarUrl?: string;
};

/** Last server board per game/difficulty/ruleset, so a board still shows (marked as saved) when the server is unreachable. */
const BOARD_CACHE_KEY = 'nesg.boardCache.v1';
const boardKey = (game: string, difficulty: string, ruleset?: string) => `${game}|${difficulty}|${ruleset ?? ''}`;
export function cachedTop(game: string, difficulty: string, ruleset?: string): OnlineRow[] | null {
  return readJson<Record<string, { rows: OnlineRow[]; at: number }>>(BOARD_CACHE_KEY, {})[boardKey(game, difficulty, ruleset)]?.rows ?? null;
}
function cacheTop(game: string, difficulty: string, ruleset: string | undefined, rows: OnlineRow[]): void {
  const all = readJson<Record<string, { rows: OnlineRow[]; at: number }>>(BOARD_CACHE_KEY, {});
  all[boardKey(game, difficulty, ruleset)] = { rows: rows.slice(0, 20), at: Date.now() };
  const keep = Object.entries(all).sort((a, b) => b[1].at - a[1].at).slice(0, 16);
  try { writeJson(BOARD_CACHE_KEY, Object.fromEntries(keep)); } catch { /* quota: the cache is optional */ }
}

export async function onlineTop(game: string, difficulty: string, limit = 20, ruleset?: string): Promise<OnlineRow[] | null> {
  const q = new URLSearchParams({ game, difficulty, limit: String(limit) });
  if (ruleset) q.set('ruleset', ruleset);
  const res = await call(`leaderboard?${q}`, {}, false);
  if (!res?.ok) return null;
  const rows = ((await res.json()) as { rows: OnlineRow[] }).rows;
  cacheTop(game, difficulty, ruleset, rows);
  return rows;
}

export type OnlineMe = OnlineRow & { rank: number };
export type OnlineBoard = { rows: OnlineRow[]; me: OnlineMe | null; ruleset: string };

/** Combined board (`ruleset=all`) with optional `me` when this device has a player token. */
export async function onlineBoard(game: string, difficulty: string, limit = 20, ruleset: string = ALL_RULESETS): Promise<OnlineBoard | null> {
  const q = new URLSearchParams({ game, difficulty, limit: String(limit), ruleset });
  const res = await call(`leaderboard?${q}`, {}, true);
  if (!res?.ok) return null;
  const body = (await res.json()) as { rows: OnlineRow[]; me?: OnlineMe | null; ruleset?: string };
  cacheTop(game, difficulty, ruleset, body.rows);
  return { rows: body.rows ?? [], me: body.me ?? null, ruleset: body.ruleset ?? ruleset };
}

export async function pushNickname(nickname: string): Promise<void> {
  if (!(await ensureToken())) return;
  await call(`players/${encodeURIComponent(readPlayerId().playerId)}`, { method: 'PATCH', body: JSON.stringify({ nickname }) });
}

function snapshot(): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of STATE_KEYS) out[k] = readJson<unknown>(k, null);
  return out;
}

type SaveLike = { player?: { decor?: unknown; calendarTheme?: unknown; room?: { calendar?: unknown; grandpaPhoto?: unknown } }; flow?: Record<string, unknown> };

/** Home room document: what "my room" holds today, with room for future items. */
function homeDoc(save: SaveLike): Record<string, unknown> {
  return { roomId: 'player-room', decor: save.player?.decor ?? {}, calendarTheme: save.player?.calendarTheme ?? null, calendar: save.player?.room?.calendar ?? 'original', grandpaPhoto: save.player?.room?.grandpaPhoto ?? 'shelf', placed: [], unlocked: [] };
}

function eventDoc(save: SaveLike) {
  return eventProgressBody(save.flow);
}

async function putRev(path: 'state' | 'home', data: unknown, revKey: 'stateRev' | 'homeRev'): Promise<boolean> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await call(`players/me/${path}`, { method: 'PUT', body: JSON.stringify({ rev: meta()[revKey], schema_version: 1, data }) });
    if (!res) return false;
    if (res.ok) {
      setMeta({ [revKey]: ((await res.json()) as { rev: number }).rev });
      return true;
    }
    if (res.status !== 409) return false;
    // Conflict: this push is the newest local edit, so last write wins — retry on the server's rev.
    const cur = (await res.json()) as { current?: { rev: number } };
    setMeta({ [revKey]: cur.current?.rev ?? 0 });
  }
  return false;
}

let timer = 0;
let lastEvent = '';
let lastCase02 = '';
/** Called after every local save; debounced upload of state, home and event progress. */
export function markDirty(): void {
  setMeta({ dirty: true, localAt: Date.now() });
  clearTimeout(timer);
  timer = window.setTimeout(() => void pushAll(), 2500);
}

/** Upload the whole local save now (before LINE sign-in, so the server judges and merges the latest progress). */
export async function pushNow(): Promise<void> {
  setMeta({ dirty: true, localAt: Date.now() });
  clearTimeout(timer);
  await pushAll();
}

export async function pushAll(): Promise<void> {
  if (!meta().dirty || !(await ensureToken())) return;
  const snap = snapshot();
  const save = (snap['nesg.player.v1'] ?? {}) as SaveLike;
  const okState = await putRev('state', snap, 'stateRev');
  const okHome = await putRev('home', homeDoc(save), 'homeRev');
  const ev = eventDoc(save);
  if (ev && JSON.stringify(ev) !== lastEvent) {
    const res = await call(`players/me/events/${EVENT_ID}`, { method: 'PUT', body: JSON.stringify(ev) });
    if (res?.ok) lastEvent = JSON.stringify(ev);
  }
  // nes-god-event-detail: Case 02 progress (run save nesg.case02.v1) is synced as events/case-02, like Case 01.
  const ev2 = case02EventBody(snap['nesg.case02.v1']);
  if (ev2 && JSON.stringify(ev2) !== lastCase02) {
    const res = await call('players/me/events/case-02', { method: 'PUT', body: JSON.stringify(ev2) });
    if (res?.ok) lastCase02 = JSON.stringify(ev2);
  }
  if (okState && okHome) setMeta({ dirty: false });
}

/**
 * Startup: pull the server copy and adopt it when it is newer than the last local edit
 * (keeps local if the server is empty). Runs before the app mounts; bounded by a timeout.
 */
export async function pullOnStartup(timeoutMs = 1500): Promise<void> {
  if (!appStorage.getItem(TOKEN_KEY)) return;
  const work = (async () => {
    const res = await call('players/me/state');
    if (!res?.ok) return;
    const doc = (await res.json()) as { data: Record<string, unknown> | null; rev: number; updated_at: number };
    const m = meta();
    if (!doc.data || doc.updated_at <= m.localAt) {
      setMeta({ stateRev: doc.rev });
      return;
    }
    for (const k of STATE_KEYS) {
      const v = doc.data[k];
      if (v != null) writeJson(k, v);
    }
    // Existing readSave()/nav migrations (nav.schema) run on the adopted data as usual.
    setMeta({ stateRev: doc.rev, localAt: doc.updated_at, dirty: false });
    const home = await call('players/me/home');
    if (home?.ok) setMeta({ homeRev: ((await home.json()) as { rev: number }).rev });
  })();
  await Promise.race([work.catch(() => undefined), new Promise((r) => setTimeout(r, timeoutMs))]);
}

export function startBackgroundSync(): void {
  void flushRuns();
  void flushStreakWin();
  void checkInStreak();
  if (meta().dirty) void pushAll();
  const resync = () => {
    void flushRuns();
    void flushStreakWin();
    void checkInStreak();
    void pushAll();
  };
  window.addEventListener('online', resync);
  // The circuit breaker closed: the health probe passed, so deliver everything that queued while offline.
  onConnectivity((state) => { if (state === 'online') resync(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void pushAll();
    // Back in the foreground: check in when this is a new Bangkok day (a no-op once today is checked in).
    else void checkInStreak();
  });
}
