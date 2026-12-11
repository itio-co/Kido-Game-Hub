/** Optional per-game share text or image. Games register from their own file; the default stays in resultShare.ts. */
import type { ResultSharePayload } from '../minigame-core/shareHook';

export type ShareCopy = { text?: string; image?: string };
export type ShareCopyFn = (payload: ResultSharePayload) => ShareCopy | null | undefined;

const copies = new Map<string, ShareCopy | ShareCopyFn>();

export function registerShareCopy(module: string, copy: ShareCopy | ShareCopyFn): void {
  copies.set(module, copy);
}

export function resolveShareCopy(payload: ResultSharePayload): ShareCopy {
  const entry = copies.get(payload.module);
  if (!entry) return {};
  if (typeof entry === 'function') return entry(payload) ?? {};
  return entry;
}
