/** Wizard flow of the Make-a-wish page: write (+ photos) → tag spots on photos → review and send. */
import { pinOffset, removePin, settlePin, wishTitleOk, type WishDraft, type WishStep } from './wishDraft';

export const WISH_STEPS: readonly WishStep[] = ['write', 'tag', 'review'];

export type StepState = 'done' | 'current' | 'todo' | 'skipped';
export type StepPip = { id: WishStep; n: number; state: StepState };

export function hasPhotos(draft: WishDraft): boolean {
  return draft.shots.length > 0;
}

/** The step to show. 'tag' needs a photo, so a draft without one falls back to 'write'. */
export function stepOf(draft: WishDraft): WishStep {
  const step = draft.step ?? 'write';
  return step === 'tag' && !hasPhotos(draft) ? 'write' : step;
}

/** Step 1 asks for a short title. The description and photos are optional, and pins are optional. */
export function canGoNext(draft: WishDraft): boolean {
  const step = stepOf(draft);
  if (step === 'review') return false;
  if (step === 'write') return wishTitleOk(draft.title);
  return true;
}

export function canGoBack(draft: WishDraft): boolean {
  return stepOf(draft) !== 'write';
}

/** Leaving the tag step keeps a pin that has a note and drops an empty one. */
function leave(draft: WishDraft): WishDraft {
  return settlePin(draft);
}

export function goToStep(draft: WishDraft, step: WishStep): WishDraft {
  const base = leave(draft);
  if (step === 'tag' && !hasPhotos(base)) return { ...base, step: 'write' };
  return { ...base, step };
}

export function nextStep(draft: WishDraft): WishDraft {
  if (!canGoNext(draft)) return draft;
  const step = stepOf(draft);
  if (step === 'write') return goToStep(draft, hasPhotos(draft) ? 'tag' : 'review');
  return goToStep(draft, 'review');
}

export function prevStep(draft: WishDraft): WishDraft {
  const step = stepOf(draft);
  if (step === 'review') return goToStep(draft, hasPhotos(draft) ? 'tag' : 'write');
  if (step === 'tag') return goToStep(draft, 'write');
  return draft;
}

/** Three pips for the step indicator. Step 2 shows as skipped while no photo is attached. */
export function stepPips(draft: WishDraft): StepPip[] {
  const current = WISH_STEPS.indexOf(stepOf(draft));
  return WISH_STEPS.map((id, i) => {
    const n = i + 1;
    if (i === current) return { id, n, state: 'current' as const };
    if (id === 'tag' && !hasPhotos(draft)) return { id, n, state: 'skipped' as const };
    return { id, n, state: i < current ? ('done' as const) : ('todo' as const) };
  });
}

export type ReviewPin = { shot: number; n: number; comment: string };

/** Pins with a note, in photo order, as listed on the review step. Numbers run on across photos. */
export function reviewPins(draft: WishDraft): ReviewPin[] {
  return draft.shots.flatMap((s, shot) =>
    s.pins.flatMap((p, j) => (p.comment.trim() ? [{ shot, n: pinOffset(draft, shot) + j + 1, comment: p.comment.trim() }] : [])),
  );
}

/** Remove every pin that has no note (used before sending). */
export function dropEmptyPins(draft: WishDraft): WishDraft {
  return draft.shots.reduce(
    (acc, s) => s.pins.reduce((d, p) => (p.comment.trim() ? d : removePin(d, p.id)), acc),
    settlePin(draft),
  );
}

export type Rect = { top: number; left: number; width: number; height: number };

/**
 * The visible frame (window coordinates) clipped to the element that hosts the sheet and expressed
 * relative to it. In a phone-sized window the host is the whole window; on a wide screen the host is
 * the phone frame, so the sheet no longer spills out of it.
 */
export function frameWithin(frame: Rect, host: Rect): Rect {
  const left = Math.max(frame.left, host.left);
  const top = Math.max(frame.top, host.top);
  const right = Math.min(frame.left + frame.width, host.left + host.width);
  const bottom = Math.min(frame.top + frame.height, host.top + host.height);
  return { left: left - host.left, top: top - host.top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
}
