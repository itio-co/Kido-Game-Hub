/** Draft state for the Make-a-Wish request page: shots, pins and details. */
import { WISH_MAX_IMAGES, type WishRow } from './wish';

export const WISH_SWIPE_SLOP_PX = 24;

export type WishPin = { id: string; x: number; y: number; comment: string; confirmed: boolean };
export type WishShot = { id: string; src: string; pins: WishPin[] };
/** Wizard step: write the wish, tag spots on the photos, review before sending. */
export type WishStep = 'write' | 'tag' | 'review';
export type WishDraft = { shots: WishShot[]; index: number; text: string; selectedPinId: string | null; step?: WishStep };

export type ContentBox = { left: number; top: number; width: number; height: number };

function nid(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

export function emptyDraft(): WishDraft {
  return { shots: [], index: 0, text: '', selectedPinId: null, step: 'write' };
}

/** True while the wish can take another image (the Worker allows WISH_MAX_IMAGES). */
export function canAddShot(draft: WishDraft): boolean {
  return draft.shots.length < WISH_MAX_IMAGES;
}

export function appendShot(draft: WishDraft, src: string | null): WishDraft {
  const base = settlePin(draft);
  if (!src || base.shots.length >= WISH_MAX_IMAGES) return { ...base, selectedPinId: null };
  const shot: WishShot = { id: nid('shot'), src, pins: [] };
  const shots = [...base.shots, shot];
  return { ...base, shots, index: shots.length - 1, selectedPinId: null };
}

/** Drop one photo with its pins. The current index follows the list. */
export function removeShot(draft: WishDraft, index: number): WishDraft {
  const base = settlePin(draft);
  if (index < 0 || index >= base.shots.length) return base;
  const shots = base.shots.filter((_, i) => i !== index);
  const next = Math.min(Math.max(0, shots.length - 1), index < base.index ? base.index - 1 : base.index);
  return { ...base, shots, index: next, selectedPinId: null };
}

export function selectShot(draft: WishDraft, index: number): WishDraft {
  const base = settlePin(draft);
  if (base.shots.length === 0) return { ...base, index: 0, selectedPinId: null };
  const next = Math.min(base.shots.length - 1, Math.max(0, index));
  return { ...base, index: next, selectedPinId: null };
}

export function swipeShot(draft: WishDraft, deltaX: number, slop = WISH_SWIPE_SLOP_PX): WishDraft {
  if (Math.abs(deltaX) < slop) return draft;
  return selectShot(draft, draft.index + (deltaX < 0 ? 1 : -1));
}

export function currentShot(draft: WishDraft): WishShot | null {
  return draft.shots[draft.index] ?? null;
}

/** Rendered image content box inside an object-fit:contain element. */
export function containedBox(
  frame: { left: number; top: number; width: number; height: number },
  natural: { width: number; height: number },
): ContentBox {
  if (frame.width <= 0 || frame.height <= 0 || natural.width <= 0 || natural.height <= 0) return { ...frame };
  const scale = Math.min(frame.width / natural.width, frame.height / natural.height);
  const width = natural.width * scale;
  const height = natural.height * scale;
  return {
    left: frame.left + (frame.width - width) / 2,
    top: frame.top + (frame.height - height) / 2,
    width,
    height,
  };
}

/** Pin coordinates 0..1 relative to the contained image, or null when the point misses it. */
export function pinFromPoint(box: ContentBox, clientX: number, clientY: number): { x: number; y: number } | null {
  if (box.width <= 0 || box.height <= 0) return null;
  const x = (clientX - box.left) / box.width;
  const y = (clientY - box.top) / box.height;
  if (x < 0 || x > 1 || y < 0 || y > 1) return null;
  return { x, y };
}

export function addPin(draft: WishDraft, x: number, y: number): WishDraft {
  const base = settlePin(draft);
  const shot = currentShot(base);
  if (!shot) return base;
  const pin: WishPin = { id: nid('pin'), x, y, comment: '', confirmed: false };
  const shots = base.shots.map((s, i) => (i === base.index ? { ...s, pins: [...s.pins, pin] } : s));
  return { ...base, shots, selectedPinId: pin.id };
}

export function setPinComment(draft: WishDraft, pinId: string, comment: string): WishDraft {
  const shots = draft.shots.map((s) => ({
    ...s,
    pins: s.pins.map((p) => (p.id === pinId ? { ...p, comment } : p)),
  }));
  return { ...draft, shots };
}

export function removePin(draft: WishDraft, pinId: string): WishDraft {
  const shots = draft.shots.map((s) => ({ ...s, pins: s.pins.filter((p) => p.id !== pinId) }));
  return { ...draft, shots, selectedPinId: draft.selectedPinId === pinId ? null : draft.selectedPinId };
}

export function selectedPin(draft: WishDraft): WishPin | null {
  for (const shot of draft.shots) {
    const pin = shot.pins.find((p) => p.id === draft.selectedPinId);
    if (pin) return pin;
  }
  return null;
}

export function pinNumber(draft: WishDraft, pinId: string): number {
  const shot = currentShot(draft);
  if (!shot) return 0;
  const i = shot.pins.findIndex((p) => p.id === pinId);
  return i < 0 ? 0 : i + 1;
}

/** Save the pin comment and clear the selection. */
export function confirmPin(draft: WishDraft, pinId: string, comment: string): WishDraft {
  const shots = draft.shots.map((s) => ({
    ...s,
    pins: s.pins.map((p) => (p.id === pinId ? { ...p, comment, confirmed: true } : p)),
  }));
  return { ...draft, shots, selectedPinId: null };
}

/** Drop an unconfirmed empty pin, or just deselect a pin that already has a saved comment. */
export function settlePin(draft: WishDraft): WishDraft {
  const pin = selectedPin(draft);
  if (!pin) return draft;
  if (!pin.confirmed && !pin.comment.trim()) return removePin(draft, pin.id);
  if (!pin.confirmed) return confirmPin(draft, pin.id, pin.comment);
  return { ...draft, selectedPinId: null };
}

export function selectPin(draft: WishDraft, pinId: string): WishDraft {
  const next = settlePin(draft);
  return { ...next, selectedPinId: pinId };
}

export function setDraftText(draft: WishDraft, text: string): WishDraft {
  return { ...draft, text };
}

export function composeWishText(text: string, shots: WishShot[]): string {
  const parts: string[] = [];
  const body = text.trim();
  if (body) parts.push(body);
  shots.forEach((shot, i) => {
    shot.pins.forEach((pin, j) => {
      const comment = pin.comment.trim();
      if (comment) parts.push(`[${i + 1}.${j + 1}] ${comment}`);
    });
  });
  return parts.join('\n\n');
}

export function primaryScreenshot(draft: WishDraft): string | null {
  return draft.shots[0]?.src ?? null;
}

/** Every image, in order, as sent to the Worker. */
export function allScreenshots(draft: WishDraft): string[] {
  return draft.shots.map((s) => s.src);
}

export function wishMedia(draft: WishDraft): { shotCount: number; pins: { shot: number; x: number; y: number; comment: string }[] } {
  return {
    shotCount: draft.shots.length,
    pins: draft.shots.flatMap((s, shot) =>
      s.pins.map((p) => ({ shot, x: p.x, y: p.y, comment: p.comment })),
    ),
  };
}

export type PinDock = { side: 'left' | 'right'; align: 'above' | 'below' };

/** Place a pin bubble inside the image: flip left or below when the pin is near an edge. */
export function pinDock(x: number, y: number): PinDock {
  return { side: x > 0.55 ? 'left' : 'right', align: y < 0.28 ? 'below' : 'above' };
}

export function isWishFulfilled(status: string): boolean {
  return status === 'released';
}

/** The player's own wishes, split into open vs fulfilled groups. */
export function partitionWishes(wishes: WishRow[], playerId: string | null): { yours: WishRow[]; comeTrue: WishRow[] } {
  const mine = playerId ? wishes.filter((w) => w.playerId === playerId) : wishes;
  return {
    yours: mine.filter((w) => !isWishFulfilled(w.status)),
    comeTrue: mine.filter((w) => isWishFulfilled(w.status)),
  };
}

/** The author may pull a wish back (edit and resend, or delete) only while God has not decided on it. */
export function canPullBack(w: Pick<WishRow, 'playerId' | 'status'>, playerId: string | null): boolean {
  return !!playerId && w.playerId === playerId && w.status === 'new';
}
