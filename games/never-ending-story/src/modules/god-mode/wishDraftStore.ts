/**
 * Temporary on-device copy of the Make-a-wish draft, so a wish survives leaving the page or a reload.
 * Pure over a Storage-like object (tests pass a fake). Holds the wish text, photos, pins and pen strokes,
 * never a token. Cleared when the wish is sent or the player discards it.
 */
import { WISH_MAX_TITLE } from './wish';
import { draftHasContent, type WishDraft, type WishShot, type WishStroke } from './wishDraft';

export const WISH_DRAFT_KEY = 'nesg.wishDraft.v1';
/** A draft older than this is dropped on load. */
export const WISH_DRAFT_TTL_MS = 14 * 24 * 60 * 60 * 1000;

export type DraftStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

type Saved = { v: 1; savedAt: number; draft: WishDraft };

function defaultStorage(): DraftStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** What is stored: the open pin is settled away (no selection) and the wizard step is kept. */
function storable(draft: WishDraft): WishDraft {
  return { ...draft, selectedPinId: null };
}

/** Save the draft; an empty one removes the entry. When the photos do not fit, the text and pins are saved without them. */
export function saveWishDraft(draft: WishDraft, now = Date.now(), storage: DraftStorage | null = defaultStorage()): boolean {
  if (!storage) return false;
  try {
    if (!draftHasContent(draft)) {
      storage.removeItem(WISH_DRAFT_KEY);
      return true;
    }
    const payload: Saved = { v: 1, savedAt: now, draft: storable(draft) };
    try {
      storage.setItem(WISH_DRAFT_KEY, JSON.stringify(payload));
      return true;
    } catch {
      const lean: Saved = { ...payload, draft: { ...payload.draft, shots: [], index: 0, step: 'write' } };
      storage.setItem(WISH_DRAFT_KEY, JSON.stringify(lean));
      return true;
    }
  } catch {
    return false;
  }
}

export function clearWishDraft(storage: DraftStorage | null = defaultStorage()): void {
  try {
    storage?.removeItem(WISH_DRAFT_KEY);
  } catch {
    /* storage unavailable: nothing to clear */
  }
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function readStroke(raw: unknown): WishStroke | null {
  const r = raw as Partial<WishStroke> | null;
  if (!r || typeof r.id !== 'string' || !Array.isArray(r.points)) return null;
  const points = r.points.filter((p): p is [number, number] => Array.isArray(p) && isNum(p[0]) && isNum(p[1]));
  return points.length > 0 ? { id: r.id, points } : null;
}

function readShot(raw: unknown): WishShot | null {
  const r = raw as Partial<WishShot> | null;
  if (!r || typeof r.id !== 'string' || typeof r.src !== 'string' || !r.src.startsWith('data:image/')) return null;
  const pins = (Array.isArray(r.pins) ? r.pins : []).flatMap((p) =>
    p && typeof p.id === 'string' && isNum(p.x) && isNum(p.y) && typeof p.comment === 'string' && p.comment.trim()
      ? [{ id: p.id, x: p.x, y: p.y, comment: p.comment, confirmed: true }]
      : [],
  );
  const strokes = (Array.isArray(r.strokes) ? r.strokes : []).flatMap((k) => {
    const s = readStroke(k);
    return s ? [s] : [];
  });
  return { id: r.id, src: r.src, pins, strokes };
}

/** The saved draft, or null when there is none, it is stale or it is damaged. Bad parts are skipped, never thrown on. */
export function loadWishDraft(now = Date.now(), storage: DraftStorage | null = defaultStorage()): WishDraft | null {
  if (!storage) return null;
  try {
    const text = storage.getItem(WISH_DRAFT_KEY);
    if (!text) return null;
    const saved = JSON.parse(text) as Partial<Saved> | null;
    if (!saved || saved.v !== 1 || !saved.draft || !isNum(saved.savedAt)) return null;
    if (now - saved.savedAt > WISH_DRAFT_TTL_MS) {
      storage.removeItem(WISH_DRAFT_KEY);
      return null;
    }
    const raw = saved.draft;
    const shots = (Array.isArray(raw.shots) ? raw.shots : []).flatMap((s) => {
      const shot = readShot(s);
      return shot ? [shot] : [];
    });
    const index = shots.length === 0 ? 0 : Math.min(shots.length - 1, Math.max(0, isNum(raw.index) ? raw.index : 0));
    const step = raw.step === 'tag' || raw.step === 'review' ? raw.step : 'write';
    const draft: WishDraft = {
      shots,
      index,
      title: typeof raw.title === 'string' ? raw.title.slice(0, WISH_MAX_TITLE) : '',
      text: typeof raw.text === 'string' ? raw.text : '',
      selectedPinId: null,
      step,
    };
    return draftHasContent(draft) ? draft : null;
  } catch {
    return null;
  }
}
