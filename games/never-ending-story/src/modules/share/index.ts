/** Public entry of the share module. */
import { installDialogKeyboard } from '../minigame-core/dialogKeyboard';
import { registerWinShareHandler } from '../minigame-core/shareHook';
import { openResultShare } from './client';
if (typeof window !== 'undefined') {
  installDialogKeyboard();
  registerWinShareHandler(async (payload) => { await openResultShare(payload); });
}

export { registerShareAdapter, getShareAdapter, parseShareSetting, displayShareName, seedFromContent, playHashFor, ANON_NAME, type ShareSettingV1, type ShareAdapter, type ShareStats } from './contract';
export { CODE_RE, ROOM_RE, ROOM_ALPHABET, newShareCode, newRoomCode, normalizeShareCode, normalizeRoomCode, normalizeAnyCode } from './codes';
export { isCrawlerUa } from './crawlers';
export {
  openShare, openResultShare, presentShare, createShare, fetchShare, fetchBoard, beaconVisit, reportPlay, reportFinish,
  startSharedPlay, fromShareCode, setFromShareCode, takeShareReplay, peekShareReplay, queueReplay,
  shareCodeFromLocation, shareUrlFor, shareSheet, closeShareSheet, sessionBoardScreen, showSessionBoard,
  closeSessionBoard, closestReplay, setClosestReplay, readHideName, writeHideName, syncHideName,
} from './client';
export type { PublicShare, CreatedShare } from './client';
export type { ShareBoard, BoardRow } from './board';
export { default as ShareSheet } from './ShareSheet.svelte';
export { default as LandingView } from './LandingView.svelte';
export { default as JoinRoom } from './JoinRoom.svelte';
export { default as QrFrame } from './QrFrame.svelte';
export { default as BoardView } from './BoardView.svelte';
export { default as SessionBoard } from './SessionBoard.svelte';
export { default as GodShares } from './GodShares.svelte';
export { defaultShareText, withInviteParam, lineShareUrl, labSafePlayHash, formatShareTime, shareStat, appHomeUrl, LINE_SHARE_BASE, meawdokuChallengeHash, meawdokuChallengeUrl } from './resultShare';
export { registerShareCopy, resolveShareCopy, type ShareCopy } from './copy';

export { qrSvg } from './qr';
