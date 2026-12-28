/** Browser helpers: create a share, beacon a visit, queue a Challenge replay, open the sheet. */
import { writable, type Writable } from 'svelte/store';
import { apiCall, ensureToken, flushRuns } from '../../lib/cloudSync';
import { appStorage } from '../../lib/deployment';
import { isLabGame } from '../../lib/labGames';
import { getShareAdapter, parseShareSetting, playHashFor, type ShareSettingV1, type ShareStats } from './contract';
import { t, getLocale } from '../../lib/i18n';
import { normalizeAnyCode, normalizeRoomCode } from './codes';
import type { ShareBoard } from './board';
import { inviteUrl, peekMyInviteCode } from '../invite';
import { defaultShareText, labSafePlayHash, lineShareUrl, withInviteParam, appHomeUrl, meawdokuChallengeHash, meawdokuChallengeUrl } from './resultShare';
import { resolveShareCopy } from './copy';
import type { ResultSharePayload } from '../minigame-core/shareHook';
import { centralShareUrl, createMeawdokuRoom } from './challengeRoom';

const FROM_KEY = 'nesg.share.from';
const REPLAY_KEY = 'nesg.share.replay';
const HIDE_KEY = 'nesg.share.hideName';

export type CreatedShare = { ok: true; code: string; roomCode: string; urlPath: string; sharePath?: string; root: string; depth: number };
export type PublicShare = {
  ok: true;
  code: string;
  roomCode: string;
  root: string;
  depth: number;
  name: string;
  setting: ShareSettingV1 | null;
  stats: ShareStats;
  createdAt: number;
  visitNonce?: string;
};

/** On globalThis so a standalone lab module's openResultShare opens the host's <ShareSheet />. */
const SHEET_SLOT = Symbol.for('nes.share-sheet');
export const shareSheet: Writable<{ url: string; text: string; roomCode: string } | null> = ((globalThis as Record<symbol, unknown>)[SHEET_SLOT] ??= writable<{ url: string; text: string; roomCode: string } | null>(null)) as Writable<{ url: string; text: string; roomCode: string } | null>;
export const sessionBoardScreen = writable<{ code: string; sessionId: string } | null>(null);
export const closestReplay = writable(false);

export function closeShareSheet(): void { shareSheet.set(null); }
export function closeSessionBoard(): void { sessionBoardScreen.set(null); }
export function showSessionBoard(code: string, sessionId: string): void { sessionBoardScreen.set({ code, sessionId }); }
export function setClosestReplay(v: boolean): void { closestReplay.set(v); }

export function fromShareCode(): string | null {
  try { return normalizeAnyCode(appStorage.getItem(FROM_KEY) ?? ''); } catch { return null; }
}

export function setFromShareCode(code: string | null): void {
  if (code) appStorage.setItem(FROM_KEY, code);
  else appStorage.removeItem(FROM_KEY);
}

export function queueReplay(setting: ShareSettingV1): void {
  appStorage.setItem(REPLAY_KEY, JSON.stringify(setting));
}

export function takeShareReplay(module?: string): ShareSettingV1 | null {
  const raw = appStorage.getItem(REPLAY_KEY);
  if (!raw) return null;
  const setting = parseShareSetting(JSON.parse(raw));
  if (!setting) { appStorage.removeItem(REPLAY_KEY); return null; }
  if (module && setting.module !== module) return null;
  appStorage.removeItem(REPLAY_KEY);
  return setting;
}

export function peekShareReplay(module?: string): ShareSettingV1 | null {
  const raw = appStorage.getItem(REPLAY_KEY);
  if (!raw) return null;
  const setting = parseShareSetting(JSON.parse(raw));
  if (!setting || (module && setting.module !== module)) return null;
  return setting;
}

export function readHideName(): boolean {
  return appStorage.getItem(HIDE_KEY) === '1';
}

export function writeHideName(hide: boolean): void {
  appStorage.setItem(HIDE_KEY, hide ? '1' : '0');
}

export async function syncHideName(hide: boolean): Promise<void> {
  writeHideName(hide);
  await ensureToken();
  await apiCall('players/me/share-prefs', { method: 'PATCH', body: JSON.stringify({ hideName: hide }) });
}

export function shareUrlFor(roomCode: string): string {
  const base = document.querySelector('meta[name="nes-app-base"]')?.getAttribute('content') || '/never';
  const path = normalizeRoomCode(roomCode) ? `/r/${roomCode}` : `/s/${roomCode}`;
  return `${location.origin}${base}${path}`;
}

function shareText(score: number, game: string, roomCode?: string): string {
  const where = roomCode ? t('share.system.room', { code: roomCode }) : t('share.system.plain');
  return t('share.system.body', { score: score.toLocaleString('en-US'), game, where });
}

function withShareLocale(setting: ShareSettingV1): ShareSettingV1 {
  return { ...setting, params: { ...setting.params, locale: getLocale() } };
}

export async function createShare(sessionId: string, setting: ShareSettingV1, stats?: ShareStats): Promise<CreatedShare | { ok: false; error: string }> {
  await flushRuns();
  await ensureToken();
  const parentCode = fromShareCode();
  const stamped = withShareLocale(setting);
  const res = await apiCall('shares', {
    method: 'POST',
    body: JSON.stringify({ sessionId, setting: stamped, parentCode, ...(stats ? { stats } : {}) }),
  });
  if (!res?.ok) {
    const err = res ? ((await res.json().catch(() => ({}))) as { error?: string }).error : 'offline';
    return { ok: false, error: err || 'failed' };
  }
  return (await res.json()) as CreatedShare;
}

function appBase(): string {
  return document.querySelector('meta[name="nes-app-base"]')?.getAttribute('content') || '/never';
}

async function invitedUrl(url: string): Promise<string> {
  return withInviteParam(url, await peekMyInviteCode());
}

/** Put the sheet up, then try the Web Share API. If the user cancels or it is missing, the sheet stays as the fallback. */
export async function presentShare(sheet: { url: string; text: string; roomCode: string }): Promise<void> {
  shareSheet.set(sheet);
  const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { share?: (d: ShareData) => Promise<void> }) : null;
  if (!nav || typeof nav.share !== 'function') return;
  try {
    await nav.share({ title: 'Never Ending Story', text: sheet.text, url: sheet.url });
    closeShareSheet();
  } catch (e) {
    if ((e as DOMException).name === 'AbortError') return;
  }
}

export async function openShare(opts: { sessionId: string; setting?: ShareSettingV1 | null; stats?: ShareStats; gameLabel?: string }): Promise<boolean> {
  const s = opts.setting ?? null;
  if (!s) return false;
  const created = await createShare(opts.sessionId, s, opts.stats);
  if (!created.ok) return false;
  const roomCode = created.roomCode || created.code;
  const url = await centralShareUrl(await invitedUrl(shareUrlFor(roomCode)), s.module);
  const text = shareText(opts.stats?.score ?? 0, opts.gameLabel ?? s.module, created.roomCode);
  await presentShare({ url, text, roomCode });
  return true;
}

/** Standard result share: room + invite when a verified run exists; otherwise the player's invite link. Lab games never deep-link into the lab, except Meawdoku, whose result shares a Challenge link to the same difficulty and board. */
export async function openResultShare(payload: ResultSharePayload): Promise<boolean> {
  const copy = resolveShareCopy(payload);
  const text = copy.text || defaultShareText({
    gameLabel: payload.gameLabel,
    stars: payload.stars,
    score: payload.score,
    timeMs: payload.timeMs,
    difficulty: payload.difficulty,
    eventTheme: payload.eventTheme,
    customText: payload.customText,
  }, t);
  const lab = payload.isLab === true || isLabGame(payload.module);
  const setting = payload.setting ? parseShareSetting(payload.setting) : null;
  let url = '';
  let roomCode = '';
  // Meawdoku: a self-contained Challenge link to the same difficulty and board (no verified run needed).
  const meawdoku = meawdokuChallengeHash(payload);
  if (meawdoku) url = meawdokuChallengeUrl(location.origin, appBase(), meawdoku);
  // Meawdoku: prefer a short Challenge Room link /never/c/XXXXXX (6-char code + crisp QR). The invite code rides
  // inside the room record, so the short URL stays clean. Offline / API error: keep the legacy hash link.
  if (meawdoku) {
    const parsed = parseMeawdokuRoomInput(payload, meawdoku);
    const invite = await peekMyInviteCode().catch(() => null);
    const room = parsed ? await createMeawdokuRoom({ ...parsed, invite, hash: meawdoku }) : null;
    if (room) {
      await presentShare({ url: room.url, text, roomCode: room.code });
      return true;
    }
  }
  if (!lab && payload.sessionId && setting) {
    const created = await createShare(payload.sessionId, setting, {
      score: payload.score ?? 0,
      timeMs: payload.timeMs ?? 0,
    });
    if (created.ok) {
      roomCode = created.roomCode || created.code;
      url = shareUrlFor(roomCode);
    }
  }
  if (!url) {
    const code = await peekMyInviteCode();
    url = code
      ? inviteUrl(location.origin, appBase(), code)
      : appHomeUrl(location.origin, appBase());
  }
  url = await invitedUrl(url);
  // Every game's result share goes out as the central short link /never/c/XXXXXX (nes-challenge-room-all-games).
  // Meawdoku already returned above. Offline / API error: centralShareUrl keeps the legacy URL.
  url = await centralShareUrl(url, payload.module || setting?.module || 'share');
  await presentShare({ url, text, roomCode });
  return true;
}

export async function fetchShare(code: string): Promise<PublicShare | null> {
  const res = await apiCall(`share/${encodeURIComponent(code)}`, { method: 'GET' }, false);
  if (!res?.ok) return null;
  return (await res.json()) as PublicShare;
}

export async function beaconVisit(code: string, nonce?: string): Promise<void> {
  if (!nonce) return;
  await apiCall(`share/${encodeURIComponent(code)}/visit`, { method: 'POST', body: JSON.stringify({ nonce }) }, false);
}

export async function reportPlay(code: string): Promise<void> {
  await ensureToken();
  await apiCall(`share/${encodeURIComponent(code)}/play`, { method: 'POST', body: '{}' });
}

export async function reportFinish(code: string, sessionId: string): Promise<void> {
  await flushRuns();
  await ensureToken();
  await apiCall(`share/${encodeURIComponent(code)}/finish`, { method: 'POST', body: JSON.stringify({ sessionId }) });
}

export async function fetchBoard(code: string): Promise<ShareBoard | null> {
  const res = await apiCall(`share/${encodeURIComponent(code)}/board`, { method: 'GET' });
  if (!res?.ok) return null;
  return (await res.json()) as ShareBoard;
}

export async function startSharedPlay(code: string, setting: ShareSettingV1): Promise<string> {
  const adapter = getShareAdapter(setting.module);
  const result = adapter ? await adapter.replaySetting(setting) : { ok: false as const, reason: 'no-adapter' };
  setClosestReplay(!!(result.ok && result.closest) || !result.ok);
  queueReplay(setting);
  setFromShareCode(code);
  await reportPlay(code);
  return labSafePlayHash(isLabGame(setting.module), playHashFor(setting));
}

export function shareCodeFromLocation(pathname = location.pathname): string | null {
  const m = /\/(?:s|r)\/([A-Za-z0-9]{6,10})(?:\/|$)/i.exec(pathname);
  return m ? normalizeAnyCode(m[1] ?? '') : null;
}

/** Difficulty / board / challenger record of a Meawdoku share payload, from its setting and the legacy hash query. */
function parseMeawdokuRoomInput(payload: ResultSharePayload, hash: string): { difficulty: string; board: number; score: number | null; timeMs: number | null; stars: number | null } | null {
  const m = /^#\/challenge\/meawdoku\/([a-z]+)\/(\d{1,6})/.exec(hash);
  if (!m) return null;
  const q = new URLSearchParams(hash.split('?')[1] ?? '');
  const n = (v: string | null) => (v != null && /^\d+$/.test(v) ? Number(v) : null);
  const time = n(q.get('time'));
  return {
    difficulty: m[1]!,
    board: Number(m[2]),
    score: payload.score ?? n(q.get('score')),
    timeMs: payload.timeMs ?? (time == null ? null : time * 1000),
    stars: payload.stars ?? n(q.get('stars')),
  };
}
