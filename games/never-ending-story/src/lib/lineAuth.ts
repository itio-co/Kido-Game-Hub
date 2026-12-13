/**
 * LINE login in the browser (NEG-40): web OAuth through kido-auth, no LIFF.
 * Settings -> LINE authorize -> /never/callback?code&state -> Worker trades the code and links the player.
 * The browser never holds kido or LINE tokens: only the one-time state and, for a pending merge, a short ticket.
 */
import { appBase, appStorage } from './deployment';
import { callbackReturnPath } from './lineReturn';
import { apiCall, ensureToken, pushNow, switchPlayer } from './cloudSync';
import { notifyInviteGate, readInviteCode } from './inviteStore';
import { pathAfterLogin, shouldAdoptPlayer } from './freshLogin';
import { hasProgress } from './lineMerge';
import { acceptedNickname } from './nickname';
import { readPlayerId } from './playerId';
import { lineNameFailure, signupFresh } from './lineSignupTicket';

const STATE_KEY = 'nesg.auth.state';
const PENDING_KEY = 'nesg.auth.pending';
const NOTICE_KEY = 'nesg.auth.notice';
const SIGNUP_KEY = 'nesg.auth.lineSignup';
const STATE_TTL_MS = 10 * 60 * 1000;

export type LineConfig = { clientId: string; channelId: string; redirectUri: string };
export type LineStatus = { linked: boolean; boundAt: number | null; merges: number; canUnlink: boolean };
export type MergeSide = { playerId: string; nickname: string; streak: number; best: number; items: number; runs: number };
export type MergePreview = { primary: MergeSide; source: MergeSide; result: { streak: number; best: number; items: number } };
export type PendingMerge = { ticket: string; preview: MergePreview; at: number };
export type LineNotice = 'bound' | 'same' | 'adopted' | 'merged' | 'error' | 'cancelled';

function readJson<T>(key: string): T | null {
  try {
    const raw = appStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
const writeJson = (key: string, v: unknown) => appStorage.setItem(key, JSON.stringify(v));

/** `/never/callback` (or the deployment base + /callback). */
export function callbackPath(): string {
  return `${appBase()}/callback`;
}
export function isCallback(path = location.pathname): boolean {
  return path === callbackPath();
}

export async function lineConfig(): Promise<LineConfig | null> {
  const res = await apiCall('auth/config', {}, false);
  if (!res?.ok) return null;
  const data = (await res.json()) as Partial<LineConfig> & { enabled?: boolean };
  return data.enabled && data.channelId && data.redirectUri ? { clientId: String(data.clientId), channelId: data.channelId, redirectUri: data.redirectUri } : null;
}

/** LINE authorize URL. `redirect_uri` must match the URI registered in LINE Developers exactly. */
export function lineAuthorizeUrl(cfg: LineConfig, state: string, userAgent = typeof navigator === 'undefined' ? '' : navigator.userAgent): string {
  const q = new URLSearchParams({ response_type: 'code', client_id: cfg.channelId, redirect_uri: cfg.redirectUri, state, scope: 'profile openid' });
  // Inside the LINE app, allow LINE's auto login (the in-app session is already signed in).
  if (/\bLine\//i.test(userAgent)) q.set('disable_auto_login', 'false');
  return `https://access.line.me/oauth2/v2.1/authorize?${q.toString()}`;
}

function randomState(): string {
  const b = crypto.getRandomValues(new Uint8Array(24));
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

export { callbackReturnPath, safeAppPath } from './lineReturn';

/** Start LINE login. Registers this device first so the Worker can link the current save. */
export async function startLineLogin(opts?: { returnTo?: string }): Promise<'redirect' | 'offline'> {
  const cfg = await lineConfig();
  if (!cfg) return 'offline';
  if (await ensureToken()) await pushNow();
  const state = randomState();
  writeJson(STATE_KEY, { state, at: Date.now(), hash: location.hash || '#/', returnTo: typeof opts?.returnTo === 'string' ? opts.returnTo : undefined });
  location.assign(lineAuthorizeUrl(cfg, state));
  return 'redirect';
}

type SessionReply = {
  ok?: boolean; error?: string; status?: string; playerId?: string; token?: string; nickname?: string;
  ticket?: string; preview?: MergePreview;
};

export type LineSignupPending = { ticket: string; suggestedName: string };

export function readLineSignup(): LineSignupPending | null {
  const p = readJson<LineSignupPending & { at?: number }>(SIGNUP_KEY);
  if (!p?.ticket) return null;
  // The Worker drops the ticket after 10 minutes (or once used). A remembered one must not pin the device to the name screen.
  if (!signupFresh(p.at)) { appStorage.removeItem(SIGNUP_KEY); return null; }
  return { ticket: p.ticket, suggestedName: p.suggestedName ?? '' };
}

export function writeLineSignup(p: LineSignupPending): void {
  writeJson(SIGNUP_KEY, { ...p, at: Date.now() });
}

export function clearLineSignup(): void {
  appStorage.removeItem(SIGNUP_KEY);
}

/** Finish a pending LINE signup after the player confirms a display name. */
export async function completeLineName(ticket: string, nickname: string): Promise<{ ok: true; waiting?: boolean } | { ok: false; error: string }> {
  const nick = acceptedNickname(nickname);
  if (!nick) return { ok: false, error: 'bad nickname' };
  const res = await apiCall('auth/line/session', { method: 'POST', body: JSON.stringify({
    ticket,
    nickname: nick,
    invite: readInviteCode() || undefined,
    referredBy: appStorage.getItem('nesg.share.from') || undefined,
  }) });
  if (!res) return { ok: false, error: 'offline' };
  const data = (await res.json()) as SessionReply & { waiting?: boolean };
  if (!res.ok || data.status === 'error' || !data.playerId || !data.token) {
    const error = data.error ?? 'error';
    // A used / expired ticket can never work again: forget it so the next screen is LINE login, not the same name form.
    if (lineNameFailure(error) === 'expired') clearLineSignup();
    return { ok: false, error };
  }
  switchPlayer(data.playerId, data.token, data.nickname ?? nick);
  clearLineSignup();
  notifyInviteGate();
  return { ok: true, waiting: data.waiting };
}


/** Handle `/never/callback`: check state, let the Worker trade the code, apply the result, return to the game. */
export async function handleCallback(href = location.href): Promise<string> {
  const url = new URL(href);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const saved = readJson<{ state: string; at: number; hash: string; returnTo?: string }>(STATE_KEY);
  appStorage.removeItem(STATE_KEY);
  const back = callbackReturnPath(saved, appBase());
  const done = (notice: LineNotice, home = false) => {
    writeJson(NOTICE_KEY, { notice, at: Date.now() });
    return pathAfterLogin(back, appBase(), home);
  };
  if (url.searchParams.get('error')) return done('cancelled');
  if (!code || !state || !saved || saved.state !== state || Date.now() - saved.at > STATE_TTL_MS) return done('error');
  const res = await apiCall('auth/line/session', { method: 'POST', body: JSON.stringify({
    code,
    nickname: acceptedNickname(readPlayerId().nickname) ?? undefined,
    invite: readInviteCode() || undefined,
    referredBy: appStorage.getItem('nesg.share.from') || undefined,
  }) });
  if (!res?.ok) return done('error');
  const data = (await res.json()) as SessionReply & { suggestedName?: string };
  if (data.status === 'need-name' && data.ticket) {
    writeLineSignup({ ticket: data.ticket, suggestedName: data.suggestedName ?? '' });
    notifyInviteGate();
    return back;
  }
  if (data.status === 'adopted' && data.playerId && data.token) {
    switchPlayer(data.playerId, data.token, data.nickname ?? null);
    notifyInviteGate();
    return done('adopted', true);
  }
  if (data.status === 'merge-needed' && data.ticket && data.preview) {
    writeJson(PENDING_KEY, { ticket: data.ticket, preview: data.preview, at: Date.now() } satisfies PendingMerge);
    return back;
  }
  notifyInviteGate();
  // 'same' / 'bound' still include the primary playerId. A tombstoned local id must switch
  // (the token already authenticates as the primary, so the Worker reports 'same').
  const localId = readPlayerId().playerId;
  const changed = shouldAdoptPlayer(localId, data.playerId);
  if (changed && data.playerId) switchPlayer(data.playerId, data.token ?? null, data.nickname ?? null);
  return done(data.status === 'same' ? 'same' : 'bound', changed);
}

export function pendingMerge(): PendingMerge | null {
  const p = readJson<PendingMerge>(PENDING_KEY);
  if (!p || Date.now() - p.at > STATE_TTL_MS) {
    appStorage.removeItem(PENDING_KEY);
    return null;
  }
  return p;
}

export function cancelMerge(): void {
  appStorage.removeItem(PENDING_KEY);
}

/** Confirm the merge sheet. On success this device switches to the first player and reloads its save. */
export async function confirmMerge(): Promise<{ ok: boolean; error?: string }> {
  const p = pendingMerge();
  if (!p) return { ok: false, error: 'ticket-expired' };
  const res = await apiCall('players/me/line/merge', { method: 'POST', body: JSON.stringify({ ticket: p.ticket }) });
  if (!res) return { ok: false, error: 'offline' };
  const data = (await res.json()) as SessionReply;
  if (!res.ok || !data.playerId || !data.token) return { ok: false, error: data.error ?? 'merge-failed' };
  appStorage.removeItem(PENDING_KEY);
  switchPlayer(data.playerId, data.token, data.nickname ?? null);
  writeJson(NOTICE_KEY, { notice: 'merged', at: Date.now() });
  return { ok: true };
}

/** One-shot result shown in Settings after returning from LINE. */
export function takeNotice(): LineNotice | null {
  const n = readJson<{ notice: LineNotice; at: number }>(NOTICE_KEY);
  appStorage.removeItem(NOTICE_KEY);
  return n && Date.now() - n.at < STATE_TTL_MS ? n.notice : null;
}

export async function lineStatus(): Promise<LineStatus | null> {
  if (!appStorage.getItem('nesg.playerToken.v1')) return { linked: false, boundAt: null, merges: 0, canUnlink: false };
  const res = await apiCall('players/me/line');
  // null = network / health circuit open / non-JSON. A 401 or other application error is not offline.
  if (!res) return null;
  if (!res.ok) return { linked: false, boundAt: null, merges: 0, canUnlink: false };
  return (await res.json()) as LineStatus;
}

export async function unlinkLine(): Promise<boolean> {
  const res = await apiCall('players/me/line', { method: 'DELETE' });
  return !!res?.ok;
}

/** Local progress check for the Settings copy (sign in vs. connect this save). */
export function localHasProgress(): boolean {
  const read = (k: string) => readJson<unknown>(k);
  const streak = readJson<{ view?: { count?: number; best?: number; totalWins?: number } }>('nesg.streak.v1');
  return hasProgress({
    state: { 'nesg.player.v1': read('nesg.player.v1'), 'nesg.minigame-best.v1': read('nesg.minigame-best.v1'), 'nesg.stirfry.v1': read('nesg.stirfry.v1') },
    streak: streak?.view ? { count: streak.view.count, best: streak.view.best, totalWins: streak.view.totalWins } : null,
  });
}
