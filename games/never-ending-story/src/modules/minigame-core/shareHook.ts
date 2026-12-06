/** Hook so the share module can attach a standard result-share action without minigame-core importing share (cycle). */
import { writable, get } from 'svelte/store';

export const SHARE_EVERY_GAME_FLAG = 'feature:share-every-game' as const;

export type ResultSharePayload = {
  module: string;
  gameLabel: string;
  stars?: number;
  score?: number;
  timeMs?: number;
  difficulty?: string;
  eventTheme?: string;
  customText?: string;
  customImage?: string;
  isLab?: boolean;
  sessionId?: string;
  setting?: unknown;
};

export type WinShareHandler = (payload: ResultSharePayload) => void | Promise<void>;

export const shareEveryGameEnabled = writable(false);

export function setShareEveryGameEnabled(on: boolean): void {
  shareEveryGameEnabled.set(!!on);
}

export function isShareEveryGameEnabled(): boolean {
  return get(shareEveryGameEnabled);
}

let handler: WinShareHandler | null = null;

export function registerWinShareHandler(h: WinShareHandler): void {
  handler = h;
}

export function getWinShareHandler(): WinShareHandler | null {
  return handler;
}

/** True when the standard (flag-gated) button should show, not when a game passed its own onShare. */
export function shouldAutoShare(hasOnShare: boolean, flagOn = isShareEveryGameEnabled(), hasHandler = !!handler): boolean {
  return !hasOnShare && flagOn && hasHandler;
}
