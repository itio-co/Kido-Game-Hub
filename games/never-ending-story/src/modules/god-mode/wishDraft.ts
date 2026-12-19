/** Draft state for the Make-a-Wish request page: shots, pins and details. */
import { WISH_MAX_IMAGES, WISH_MAX_TITLE, type WishRow } from './wish';

export const WISH_SWIPE_SLOP_PX = 24;

export type WishPin = { id: string; x: number; y: number; comment: string; confirmed: boolean };
/** A pen stroke on a photo: points are 0..1 relative to the contained image. */
export type WishStroke = { id: string; points: [number, number][] };
export type WishShot = { id: string; src: string; pins: WishPin[]; strokes?: WishStroke[] };
/** Wizard step: write the wish, tag spots on the photos, review before sending. */
export type WishStep = 'write' | 'tag' | 'review';
export type WishDraft = {
  shots: WishShot[];
  index: number;
  /** Short wish title, at most WISH_MAX_TITLE characters. */
  title: string;
  /** Longer description. Pin notes are appended when the wish is sent. */
  text: string;
  selectedPinId: string | null;
  step?: WishStep;
};

export type ContentBox = { left: number; top: number; width: number; height: number };

function nid(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

export function emptyDraft(): WishDraft {
  return { shots: [], index: 0, title: '', text: '', selectedPinId: null, step: 'write' };
}

/** A title the player can send: non-empty and within the 60-character cap. */
export function wishTitleOk(title: string): boolean {
  const n = title.trim().length;
  return n > 0 && n <= WISH_MAX_TITLE;
}

/** Keep a single line and the character cap. */
export function setDraftTitle(draft: WishDraft, title: string): WishDraft {
  return { ...draft, title: title.replace(/[\r\n]/g, ' ').slice(0, WISH_MAX_TITLE) };
}

/** True while the wish can take another image (the Worker allows WISH_MAX_IMAGES). */
export function canAddShot(draft: WishDraft): boolean {
  return draft.shots.length < WISH_MAX_IMAGES;
}

export function appendShot(draft: WishDraft, src: string | null): WishDraft {
  const base = settlePin(draft);
  if (!src || base.shots.length >= WISH_MAX_IMAGES) return { ...base, selectedPinId: null };
  const shot: WishShot = { id: nid('shot'), src, pins: [], strokes: [] };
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

/** Pins on the photos before `shotIndex`: pin numbers run on across every photo instead of restarting. */
export function pinOffset(draft: WishDraft, shotIndex: number): number {
  return draft.shots.slice(0, Math.max(0, shotIndex)).reduce((n, s) => n + s.pins.length, 0);
}

/** Pin number as the player sees it: continuous over all photos (1-based), 0 when the pin is unknown. */
export function pinNumber(draft: WishDraft, pinId: string): number {
  for (let i = 0; i < draft.shots.length; i++) {
    const j = draft.shots[i].pins.findIndex((p) => p.id === pinId);
    if (j >= 0) return pinOffset(draft, i) + j + 1;
  }
  return 0;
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

/**
 * What the server stores. `text` is the description plus pin notes.
 * When the description is empty, the title fills `text` so older readers that only show that column still see the wish.
 */
export function submissionOf(draft: WishDraft): { wishTitle: string; text: string } {
  const wishTitle = draft.title.trim().slice(0, WISH_MAX_TITLE);
  const text = composeWishText(draft.text, draft.shots) || wishTitle;
  return { wishTitle, text };
}

export function composeWishText(text: string, shots: WishShot[]): string {
  const parts: string[] = [];
  const body = text.trim();
  if (body) parts.push(body);
  let n = 0;
  shots.forEach((shot, i) => {
    shot.pins.forEach((pin) => {
      n += 1;
      const comment = pin.comment.trim();
      if (!comment) return;
      parts.push(shots.length > 1 ? `[${n}] (photo ${i + 1}) ${comment}` : `[${n}] ${comment}`);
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

export type WishMedia = {
  shotCount: number;
  pins: { shot: number; n: number; x: number; y: number; comment: string }[];
  strokes: { shot: number; points: [number, number][] }[];
};

export function wishMedia(draft: WishDraft): WishMedia {
  return {
    shotCount: draft.shots.length,
    pins: draft.shots.flatMap((s, shot) =>
      s.pins.map((p, j) => ({ shot, n: pinOffset(draft, shot) + j + 1, x: p.x, y: p.y, comment: p.comment })),
    ),
    strokes: draft.shots.flatMap((s, shot) => (s.strokes ?? []).map((k) => ({ shot, points: k.points }))),
  };
}

// ---- pen ----

export const STROKE_MIN_STEP = 0.004;
export const STROKE_MAX_POINTS = 400;
export const SHOT_MAX_STROKES = 40;

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const round3 = (v: number): number => Math.round(v * 1000) / 1000;

/** Drop points closer than STROKE_MIN_STEP to the previous kept one, clamp to 0..1 and cap the length. */
export function simplifyStroke(points: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  for (const [x, y] of points) {
    const p: [number, number] = [round3(clamp01(x)), round3(clamp01(y))];
    const last = out[out.length - 1];
    if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) < STROKE_MIN_STEP) continue;
    out.push(p);
    if (out.length >= STROKE_MAX_POINTS) break;
  }
  return out;
}

/** Add a finished pen stroke to the current photo. A single tap becomes a dot (two identical points). */
export function addStroke(draft: WishDraft, points: [number, number][]): WishDraft {
  const shot = currentShot(draft);
  const pts = simplifyStroke(points);
  if (!shot || pts.length === 0) return draft;
  const stroke: WishStroke = { id: nid('ink'), points: pts.length === 1 ? [pts[0], pts[0]] : pts };
  const shots = draft.shots.map((s, i) =>
    i === draft.index ? { ...s, strokes: [...(s.strokes ?? []), stroke].slice(-SHOT_MAX_STROKES) } : s,
  );
  return { ...draft, shots };
}

export function strokesOf(shot: WishShot | null): WishStroke[] {
  return shot?.strokes ?? [];
}

/** True when the current photo has a pin or a pen stroke, i.e. Clear has something to remove. */
export function hasMarks(draft: WishDraft): boolean {
  const shot = currentShot(draft);
  return !!shot && (shot.pins.length > 0 || strokesOf(shot).length > 0);
}

/** Clear button: remove every pin and pen stroke from the current photo (the photo and the wish text stay). */
export function clearMarks(draft: WishDraft): WishDraft {
  if (!currentShot(draft)) return draft;
  const shots = draft.shots.map((s, i) => (i === draft.index ? { ...s, pins: [], strokes: [] } : s));
  return { ...draft, shots, selectedPinId: null };
}

/** True when there is anything worth keeping as a draft. */
export function draftHasContent(draft: WishDraft): boolean {
  return draft.title.trim().length > 0 || draft.text.trim().length > 0 || draft.shots.length > 0;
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
