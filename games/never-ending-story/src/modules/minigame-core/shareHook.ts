/** Hook so the share module can attach a standard result-share action without minigame-core importing share (cycle). */
import { writable, get, type Writable } from 'svelte/store';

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

/**
 * Lab games ship as standalone module files, each with its own copy of minigame-core, so the flag and the
 * handler live on globalThis (one slot per page). Otherwise the host sets them in its copy and a lab's
 * ShareAction never sees them.
 */
type ShareHookSlot = { enabled: Writable<boolean>; handler: WinShareHandler | null };
const SLOT = Symbol.for('nes.share-hook');
const slot: ShareHookSlot = ((globalThis as Record<symbol, unknown>)[SLOT] ??= { enabled: writable(false), handler: null }) as ShareHookSlot;

export const shareEveryGameEnabled = slot.enabled;

export function setShareEveryGameEnabled(on: boolean): void {
  shareEveryGameEnabled.set(!!on);
}

export function isShareEveryGameEnabled(): boolean {
  return get(shareEveryGameEnabled);
}

export function registerWinShareHandler(h: WinShareHandler): void {
  slot.handler = h;
}

export function getWinShareHandler(): WinShareHandler | null {
  return slot.handler;
}

/** True when the standard (flag-gated) button should show, not when a game passed its own onShare. */
export function shouldAutoShare(hasOnShare: boolean, flagOn = isShareEveryGameEnabled(), hasHandler = !!slot.handler): boolean {
  return !hasOnShare && flagOn && hasHandler;
}
