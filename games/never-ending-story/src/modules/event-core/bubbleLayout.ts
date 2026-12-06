/** Place a speech bubble so it stays inside the art inset and misses face/head masks. */

export type Rect = { x: number; y: number; w: number; h: number };

/** Face/head mask in percent of the source comic art (hair included). Do not use `id` — catalog validation treats it as an entity UUID. */
export type FaceMask = { name: string; x: number; y: number; w: number; h: number };

export const MASK_GAP = 4;

export function rectsOverlap(a: Rect, b: Rect, slop = 0.5): boolean {
  return a.x < b.x + b.w - slop && b.x < a.x + a.w - slop && a.y < b.y + b.h - slop && b.y < a.y + a.h - slop;
}

export function artPctToPx(mask: FaceMask, artW: number, artH: number): Rect {
  return { x: artW * mask.x / 100, y: artH * mask.y / 100, w: artW * mask.w / 100, h: artH * mask.h / 100 };
}

export function clampToBounds(box: Rect, bounds: Rect): Rect {
  const w = Math.min(box.w, bounds.w);
  const h = Math.min(box.h, bounds.h);
  return {
    x: Math.min(Math.max(box.x, bounds.x), bounds.x + bounds.w - w),
    y: Math.min(Math.max(box.y, bounds.y), bounds.y + bounds.h - h),
    w,
    h,
  };
}

function hitsAny(box: Rect, masks: Rect[]): boolean {
  return masks.some((mask) => rectsOverlap(box, mask));
}

function distance2(a: Rect, b: Rect): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

/**
 * Preferred `box` is the authored bubble, already measured at the current viewport.
 * Authored x/y/w are a starting point, not a guarantee. Tries shift, then shrink+reflow,
 * then a coarse grid, and always stays inside `bounds`.
 */
export function placeBubble(opts: {
  box: Rect;
  bounds: Rect;
  masks: Rect[];
  minW: number;
  gap?: number;
  heightAtWidth?: (width: number) => number;
}): Rect {
  const gap = opts.gap ?? MASK_GAP;
  const { bounds, masks } = opts;
  const preferred = opts.box;
  const minW = Math.min(Math.max(8, opts.minW), bounds.w);

  const tryBox = (box: Rect): Rect | null => {
    const clamped = clampToBounds(box, bounds);
    return hitsAny(clamped, masks) ? null : clamped;
  };

  const heightFor = (width: number): number => {
    if (Math.abs(width - preferred.w) < 0.5) return preferred.h;
    return opts.heightAtWidth?.(width) ?? preferred.h;
  };

  const widths: number[] = [];
  for (const ratio of [1, 0.88, 0.76, 0.64]) {
    const width = Math.max(minW, preferred.w * ratio);
    if (!widths.some((item) => Math.abs(item - width) < 0.5)) widths.push(width);
  }
  if (!widths.some((item) => Math.abs(item - minW) < 0.5)) widths.push(minW);

  const pick = (candidates: Rect[]): Rect | null => {
    const fitted = candidates.map(tryBox).filter((item): item is Rect => !!item);
    if (!fitted.length) return null;
    fitted.sort((a, b) => distance2(a, preferred) - distance2(b, preferred));
    return fitted[0];
  };

  for (const w of widths) {
    const h = heightFor(w);
    const base = { x: preferred.x, y: preferred.y, w, h };
    const candidates: Rect[] = [base];
    for (const mask of masks) {
      candidates.push(
        { x: mask.x - gap - w, y: base.y, w, h },
        { x: mask.x + mask.w + gap, y: base.y, w, h },
        { x: base.x, y: mask.y - gap - h, w, h },
        { x: base.x, y: mask.y + mask.h + gap, w, h },
      );
    }
    const found = pick(candidates);
    if (found) return found;
  }

  const stepX = Math.max(8, bounds.w / 8);
  const stepY = Math.max(8, bounds.h / 12);
  for (const w of widths) {
    const h = heightFor(w);
    const grid: Rect[] = [];
    for (let y = bounds.y; y + h <= bounds.y + bounds.h + 0.5; y += stepY) {
      for (let x = bounds.x; x + w <= bounds.x + bounds.w + 0.5; x += stepX) {
        grid.push({ x, y, w, h });
      }
    }
    const found = pick(grid);
    if (found) return found;
  }

  return clampToBounds(preferred, bounds);
}

function blockedBy(box: Rect, obstacles: Rect[]): boolean {
  return obstacles.some((item) => rectsOverlap(box, item));
}

function insideBounds(box: Rect, bounds: Rect): boolean {
  return box.x >= bounds.x - 0.5
    && box.y >= bounds.y - 0.5
    && box.x + box.w <= bounds.x + bounds.w + 0.5
    && box.y + box.h <= bounds.y + bounds.h + 0.5;
}

/** Authored width first, then wider (shorter wrap), then narrower. */
function widthChoices(preferred: number, boundsW: number, minW: number): number[] {
  const floor = Math.min(boundsW, Math.max(8, minW));
  const raw = [
    preferred,
    preferred * 1.35,
    preferred * 1.8,
    preferred * 2.4,
    boundsW * 0.62,
    boundsW * 0.82,
    boundsW,
    Math.max(floor, preferred * 0.82),
    floor,
  ];
  const out: number[] = [];
  for (const value of raw) {
    const width = Math.min(boundsW, Math.max(floor, value));
    if (!out.some((item) => Math.abs(item - width) < 1)) out.push(width);
  }
  const rank = (width: number) => (width + 0.5 >= preferred ? width - preferred : 1_000_000 + (preferred - width));
  out.sort((a, b) => rank(a) - rank(b));
  return out;
}

function candidateBoxes(pref: Rect, w: number, h: number, obstacles: Rect[], bounds: Rect, gap: number): Rect[] {
  const list: Rect[] = [
    { x: pref.x, y: pref.y, w, h },
    { x: bounds.x, y: pref.y, w, h },
    { x: bounds.x + bounds.w - w, y: pref.y, w, h },
    { x: pref.x, y: bounds.y, w, h },
    { x: bounds.x, y: bounds.y, w, h },
  ];
  for (const mask of obstacles) {
    list.push(
      { x: mask.x - gap - w, y: pref.y, w, h },
      { x: mask.x + mask.w + gap, y: pref.y, w, h },
      { x: pref.x, y: mask.y - gap - h, w, h },
      { x: pref.x, y: mask.y + mask.h + gap, w, h },
      { x: bounds.x, y: mask.y - gap - h, w, h },
      { x: bounds.x + bounds.w - w, y: mask.y - gap - h, w, h },
      { x: bounds.x, y: mask.y + mask.h + gap, w, h },
      { x: bounds.x + bounds.w - w, y: mask.y + mask.h + gap, w, h },
    );
  }
  const stepX = Math.max(10, bounds.w / 7);
  const stepY = Math.max(10, bounds.h / 12);
  for (let y = bounds.y; y + h <= bounds.y + bounds.h + 0.5; y += stepY) {
    for (let x = bounds.x; x + w <= bounds.x + bounds.w + 0.5; x += stepX) {
      list.push({ x, y, w, h });
    }
  }
  return list;
}

function searchBox(
  pref: Rect,
  heightAt: (width: number) => number,
  obstacles: Rect[],
  bounds: Rect,
  minW: number,
  gap: number,
): Rect | null {
  if (insideBounds(pref, bounds) && !blockedBy(pref, obstacles)) return { ...pref };
  let best: Rect | null = null;
  let bestScore = Infinity;
  for (const w of widthChoices(pref.w, bounds.w, minW)) {
    const h = heightAt(w);
    if (!(h > 0) || h > bounds.h + 0.5) continue;
    for (const cand of candidateBoxes(pref, w, h, obstacles, bounds, gap)) {
      const box = clampToBounds({ ...cand, w, h }, bounds);
      if (box.w < w - 1 || box.h < h - 1) continue;
      if (!insideBounds(box, bounds) || blockedBy(box, obstacles)) continue;
      const dx = box.x - pref.x;
      const dy = box.y - pref.y;
      const dw = box.w - pref.w;
      const score = dx * dx + dy * dy + dw * dw * 0.15;
      if (score < bestScore) {
        best = box;
        bestScore = score;
      }
    }
  }
  return best;
}

/**
 * Place every speech bubble inside `bounds`, clear of face masks and of each other.
 * Authored rects are a preference. A long line may grow wider (so it gets shorter)
 * or move. Returns null when the measured heights cannot fit, so the caller can
 * retry at a smaller font.
 */
export function layoutBubbles(opts: {
  preferred: Rect[];
  bounds: Rect;
  masks: Rect[];
  minW: number;
  gap?: number;
  heightAt: (index: number, width: number) => number;
}): Rect[] | null {
  const n = opts.preferred.length;
  if (!n) return [];
  const gap = opts.gap ?? MASK_GAP;
  const order = [...Array(n).keys()].sort((a, b) => {
    const dy = opts.preferred[a].y - opts.preferred[b].y;
    return Math.abs(dy) > 1 ? dy : opts.preferred[a].x - opts.preferred[b].x;
  });
  const placed: Rect[] = new Array(n);
  const done: Rect[] = [];
  for (let step = 0; step < order.length; step += 1) {
    const index = order[step];
    const later = order.slice(step + 1).map((item) => opts.preferred[item]);
    const hard = [...opts.masks, ...done];
    const pref = opts.preferred[index];
    const heightAt = (width: number) => {
      if (Math.abs(width - pref.w) < 0.5) return pref.h;
      return opts.heightAt(index, width);
    };
    let fit = searchBox(pref, heightAt, [...hard, ...later], opts.bounds, opts.minW, gap);
    if (!fit) fit = searchBox(pref, heightAt, hard, opts.bounds, opts.minW, gap);
    if (!fit) return null;
    placed[index] = fit;
    done.push(fit);
  }
  return placed;
}
