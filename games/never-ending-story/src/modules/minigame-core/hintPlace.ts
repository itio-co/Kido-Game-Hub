/** Keep the hint button from covering another control. Pure geometry, no DOM. */

export type Box = { x: number; y: number; width: number; height: number };

export function boxesOverlap(a: Box, b: Box, gap = 0): boolean {
  return a.x < b.x + b.width + gap
    && a.x + a.width + gap > b.x
    && a.y < b.y + b.height + gap
    && a.y + a.height + gap > b.y;
}

/**
 * Full-bleed targets (the room's invisible miss button) are not controls the hint must dodge.
 * Small buttons, hotspot hits and the title pill are.
 */
export function isHudBlocker(box: Box, viewport: Box): boolean {
  if (box.width < 1 || box.height < 1) return false;
  const area = box.width * box.height;
  const view = Math.max(1, viewport.width * viewport.height);
  return area <= view * 0.25;
}

/**
 * Slide `hint` right by `step` until it clears every blocker, staying inside `bounds`.
 * The original box is returned when it is already clear, or when no clear spot fits.
 */
export function placeHintClear(hint: Box, blockers: Box[], bounds: Box, step = 8, gap = 4): Box {
  const within = (box: Box): boolean =>
    box.x >= bounds.x - 0.5
    && box.y >= bounds.y - 0.5
    && box.x + box.width <= bounds.x + bounds.width + 0.5
    && box.y + box.height <= bounds.y + bounds.height + 0.5;
  const blocked = (box: Box): boolean => blockers.some((b) => boxesOverlap(box, b, gap));
  if (!within(hint) || !blocked(hint)) return hint;
  const maxX = bounds.x + bounds.width - hint.width;
  for (let x = hint.x + step; x <= maxX + 0.5; x += step) {
    const next = { ...hint, x };
    if (within(next) && !blocked(next)) return next;
  }
  return hint;
}
