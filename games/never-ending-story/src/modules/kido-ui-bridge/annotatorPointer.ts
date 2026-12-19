/** Hit testing for the Make a Wish screenshot. Pure so tests can pin the coordinate rules. */

export type ContentBox = { left: number; top: number; width: number; height: number };

/**
 * The painted picture inside an element.
 * When the element box already matches the bitmap (the img is sized to its content),
 * that box is the hit target. Letterboxing applies only when the element is a larger frame.
 */
export function containedImageBox(
  frame: ContentBox,
  natural: { width: number; height: number },
): ContentBox {
  if (frame.width <= 0 || frame.height <= 0 || natural.width <= 0 || natural.height <= 0) return { ...frame };
  const frameRatio = frame.width / frame.height;
  const naturalRatio = natural.width / natural.height;
  if (Math.abs(frameRatio - naturalRatio) / naturalRatio <= 0.04) return { ...frame };
  if (naturalRatio > frameRatio) {
    const height = frame.width / naturalRatio;
    return { left: frame.left, top: frame.top + (frame.height - height) / 2, width: frame.width, height };
  }
  const width = frame.height * naturalRatio;
  return { left: frame.left + (frame.width - width) / 2, top: frame.top, width, height: frame.height };
}

/** 0..1 inside the picture. A point just outside the edge is clamped; a clear miss is null. */
export function pointInBox(box: ContentBox, clientX: number, clientY: number): { x: number; y: number } | null {
  if (box.width <= 0 || box.height <= 0) return null;
  const x = (clientX - box.left) / box.width;
  const y = (clientY - box.top) / box.height;
  if (x < -0.02 || x > 1.02 || y < -0.02 || y > 1.02) return null;
  return { x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, y)) };
}
