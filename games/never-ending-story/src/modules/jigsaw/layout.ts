/** Pixel layout: a large centred board with loose pieces around its perimeter. */
import { tabDepth } from './edges.ts';
import { mulberry32, type Rng } from './rng.ts';

export type PixelRect = { x: number; y: number; w: number; h: number };

/** Piece-centre bounds in cell units, relative to the board origin. */
export type PlayBounds = {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
};

export type JigPlayLayout = {
  placement: 'around';
  boardX: number;
  boardY: number;
  boardW: number;
  boardH: number;
  /** Play area that hosts the perimeter ring (kept for tests and a11y). */
  tray: PixelRect;
  bounds: PlayBounds;
  /** Loose-piece centres in cell units, one per free piece. */
  slots: { x: number; y: number }[];
  cellW: number;
  cellH: number;
  tab: number;
  /** CSS scale applied to loose, undragged pieces so the board can stay large. */
  looseScale: number;
};

export const FRAME_BORDER = 10;
export const MIN_BOARD = 128;
export const PIECE_GAP = 6;
export const RING_GAP = 4;
export const PLAY_PAD = 6;
export const GOD_PAD = 6;
/** Fixed loose-piece scale while undragged (full size when picked up or locked). */
export const LOOSE_SCALE = 0.75;
export const DEFAULT_LOOSE_SCALE = LOOSE_SCALE;
/** Max intersection / min(area) allowed between a pair of loose pieces when the play area is tight. */
export const MAX_PAIR_OVERLAP = 0.3;

/** Play area of a 412×915 event/practice screen, used when no DOM is available. */
export const DEFAULT_PLAY = { playW: 388, playH: 671, aspect: 0.75 };

export function rectsOverlap(a: PixelRect, b: PixelRect, pad: number = 0): boolean {
  return a.x < b.x + b.w + pad && a.x + a.w + pad > b.x && a.y < b.y + b.h + pad && a.y + a.h + pad > b.y;
}

export function rectContains(outer: PixelRect, inner: PixelRect, slop: number = 0): boolean {
  return (
    inner.x >= outer.x - slop
    && inner.y >= outer.y - slop
    && inner.x + inner.w <= outer.x + outer.w + slop
    && inner.y + inner.h <= outer.y + outer.h + slop
  );
}

export function inflateRect(rect: PixelRect, pad: number): PixelRect {
  return { x: rect.x - pad, y: rect.y - pad, w: rect.w + pad * 2, h: rect.h + pad * 2 };
}

export function intersectionArea(a: PixelRect, b: PixelRect): number {
  const w = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const h = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return w * h;
}

/** Intersection area divided by the smaller rectangle's area. 0 means no overlap. */
export function pairOverlapRatio(a: PixelRect, b: PixelRect): number {
  const inter = intersectionArea(a, b);
  if (inter <= 0) return 0;
  const minArea = Math.min(a.w * a.h, b.w * b.h);
  return minArea <= 0 ? 0 : inter / minArea;
}

function boxAt(cx: number, cy: number, w: number, h: number): PixelRect {
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}

function shuffleInPlace<T>(items: T[], rng: Rng): void {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const swap = items[i];
    items[i] = items[j];
    items[j] = swap;
  }
}

function canPlace(
  box: PixelRect,
  play: PixelRect,
  board: PixelRect,
  avoid: PixelRect[],
  occupied: PixelRect[],
  maxOverlap: number,
  gap: number,
): boolean {
  if (!rectContains(play, box, 0.5)) return false;
  if (rectsOverlap(box, board, 1)) return false;
  if (avoid.some((item) => rectsOverlap(box, item, 0))) return false;
  if (maxOverlap <= 0) return occupied.every((item) => !rectsOverlap(box, item, gap));
  return occupied.every((item) => pairOverlapRatio(box, item) <= maxOverlap + 1e-6);
}

type Side = 'top' | 'right' | 'bottom' | 'left';

type Band = { side: Side; x0: number; x1: number; y0: number; y1: number };

function bandsAround(play: PixelRect, board: PixelRect, pieceW: number, pieceH: number, clearance: number): Band[] {
  const minCX = play.x + pieceW / 2;
  const maxCX = play.x + play.w - pieceW / 2;
  const minCY = play.y + pieceH / 2;
  const maxCY = play.y + play.h - pieceH / 2;
  const topY1 = board.y - RING_GAP - pieceH / 2;
  const botY0 = board.y + board.h + RING_GAP + pieceH / 2;
  const leftX1 = board.x - RING_GAP - pieceW / 2;
  const rightX0 = board.x + board.w + RING_GAP + pieceW / 2;
  const hasTop = topY1 >= minCY - 0.5;
  const hasBot = botY0 <= maxCY + 0.5;
  const hasLeft = leftX1 >= minCX - 0.5;
  const hasRight = rightX0 <= maxCX + 0.5;
  const out: Band[] = [];
  if (hasTop) out.push({ side: 'top', x0: minCX, x1: maxCX, y0: minCY, y1: topY1 });
  if (hasBot) out.push({ side: 'bottom', x0: minCX, x1: maxCX, y0: botY0, y1: maxCY });
  // Inset left/right so they do not collide with the top/bottom corner pieces.
  const sideY0 = Math.max(minCY, board.y, hasTop ? topY1 + clearance : minCY);
  const sideY1 = Math.min(maxCY, board.y + board.h, hasBot ? botY0 - clearance : maxCY);
  if (hasLeft && sideY1 >= sideY0 - 0.5) out.push({ side: 'left', x0: minCX, x1: leftX1, y0: sideY0, y1: sideY1 });
  if (hasRight && sideY1 >= sideY0 - 0.5) out.push({ side: 'right', x0: rightX0, x1: maxCX, y0: sideY0, y1: sideY1 });
  return out;
}

function gridCenters(
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  stepX: number,
  stepY: number,
  hug?: { x?: 'low' | 'high'; y?: 'low' | 'high' },
): { x: number; y: number }[] {
  const spanX = x1 - x0;
  const spanY = y1 - y0;
  const nx = Math.max(1, Math.floor(spanX / Math.max(stepX, 1e-6) + 1e-6) + (spanX >= 0 ? 1 : 0));
  const ny = Math.max(1, Math.floor(spanY / Math.max(stepY, 1e-6) + 1e-6) + (spanY >= 0 ? 1 : 0));
  const xs: number[] = [];
  const ys: number[] = [];
  if (nx <= 1 || spanX <= 0) xs.push(hug?.x === 'low' ? x0 : hug?.x === 'high' ? x1 : (x0 + x1) / 2);
  else for (let i = 0; i < nx; i += 1) xs.push(x0 + (spanX * i) / (nx - 1));
  if (ny <= 1 || spanY <= 0) ys.push(hug?.y === 'low' ? y0 : hug?.y === 'high' ? y1 : (y0 + y1) / 2);
  else for (let i = 0; i < ny; i += 1) ys.push(y0 + (spanY * i) / (ny - 1));
  const out: { x: number; y: number }[] = [];
  for (const y of ys) {
    for (const x of xs) out.push({ x, y });
  }
  return out;
}

function share(caps: number[], want: number): number[] {
  const n = caps.length;
  const out = caps.map(() => 0);
  if (want <= 0 || n === 0) return out;
  let left = want;
  // Put at least one piece on every side that has room, so the ring is not stacked on two edges.
  if (want >= caps.filter((c) => c > 0).length) {
    for (let i = 0; i < n && left > 0; i += 1) {
      if (caps[i] > 0) {
        out[i] = 1;
        left -= 1;
      }
    }
  }
  // Remaining pieces go to the sides with the most leftover room (top/bottom first on a tie).
  while (left > 0) {
    let best = -1;
    let bestRoom = 0;
    for (let i = 0; i < n; i += 1) {
      const room = caps[i] - out[i];
      if (room > bestRoom) {
        best = i;
        bestRoom = room;
      }
    }
    if (best < 0) break;
    out[best] += 1;
    left -= 1;
  }
  return out;
}

function pickSpread(candidates: { x: number; y: number }[], n: number): { x: number; y: number }[] {
  if (n <= 0 || candidates.length === 0) return [];
  if (n >= candidates.length) return candidates.map((slot) => ({ ...slot }));
  if (n === 1) return [{ ...candidates[Math.floor(candidates.length / 2)] }];
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i < n; i += 1) {
    const index = Math.round((i * (candidates.length - 1)) / (n - 1));
    out.push({ ...candidates[index] });
  }
  return out;
}

/**
 * Place loose-piece centres (pixels) in the free bands around the board.
 * Tries zero overlap first; if that cannot fit `count` pieces, retries with up to `maxOverlap`
 * (default 30% of the smaller piece area, per pair). Deterministic when `seed` is set.
 */
export function scatterLooseSlots(
  play: PixelRect,
  board: PixelRect,
  pieceW: number,
  pieceH: number,
  count: number,
  opts?: { avoid?: PixelRect[]; seed?: number; gap?: number; maxOverlap?: number },
): { x: number; y: number }[] {
  if (count <= 0) return [];
  const gap = opts?.gap ?? PIECE_GAP;
  const cap = opts?.maxOverlap ?? MAX_PAIR_OVERLAP;
  const avoid = opts?.avoid ?? [];
  const rng = opts?.seed != null ? mulberry32(opts.seed >>> 0) : null;

  const tryPack = (maxOverlap: number): { x: number; y: number }[] => {
    const stepX = maxOverlap <= 0 ? pieceW + gap : Math.max(8, pieceW * (1 - maxOverlap));
    const stepY = maxOverlap <= 0 ? pieceH + gap : Math.max(8, pieceH * (1 - maxOverlap));
    const clearance = maxOverlap <= 0 ? Math.max(pieceW, pieceH) + gap : Math.max(pieceW, pieceH) * (1 - maxOverlap);
    const found = bandsAround(play, board, pieceW, pieceH, clearance);
    const sideOrder: Side[] = ['top', 'right', 'bottom', 'left'];
    const hugFor: Record<Side, { x?: 'low' | 'high'; y?: 'low' | 'high' }> = {
      top: { y: 'high' },
      bottom: { y: 'low' },
      left: { x: 'high' },
      right: { x: 'low' },
    };
    const perSide = sideOrder.map((side) => {
      const band = found.find((item) => item.side === side);
      if (!band) return [] as { x: number; y: number }[];
      const raw = gridCenters(band.x0, band.x1, band.y0, band.y1, stepX, stepY, hugFor[side]);
      return raw.filter((slot) => canPlace(boxAt(slot.x, slot.y, pieceW, pieceH), play, board, avoid, [], maxOverlap, gap));
    });
    const caps = perSide.map((list) => list.length);
    const want = share(caps, count);
    const slots: { x: number; y: number }[] = [];
    const occupied: PixelRect[] = [];

    function accept(slot: { x: number; y: number }): boolean {
      const box = boxAt(slot.x, slot.y, pieceW, pieceH);
      if (!canPlace(box, play, board, avoid, occupied, maxOverlap, gap)) return false;
      slots.push(slot);
      occupied.push(box);
      return true;
    }

    for (let s = 0; s < sideOrder.length; s += 1) {
      const chosen = pickSpread(perSide[s], want[s]);
      for (const slot of chosen) accept(slot);
    }

    if (slots.length < count) {
      const leftover: { x: number; y: number }[] = [];
      for (let s = 0; s < sideOrder.length; s += 1) {
        for (const slot of perSide[s]) leftover.push(slot);
      }
      for (const slot of leftover) {
        if (slots.length >= count) break;
        accept(slot);
      }
    }

    return slots;
  };

  let slots = tryPack(0);
  if (slots.length < count) slots = tryPack(cap);

  if (rng) shuffleInPlace(slots, rng);
  return slots.slice(0, Math.min(count, slots.length));
}

type LayoutOpts = {
  cols: number;
  rows: number;
  looseCount: number;
  playW: number;
  playH: number;
  aspect: number;
  god?: PixelRect | null;
  seed?: number;
};

function fitBoard(scale: number, opts: LayoutOpts): { width: number; height: number; cellW: number; cellH: number; tab: number; looseW: number; looseH: number } | null {
  const aspect = opts.aspect > 0 ? opts.aspect : 0.75;
  let width = Math.min(opts.playW - 2 * PLAY_PAD, (opts.playH - 2 * PLAY_PAD) * aspect);
  let height = width / aspect;
  if (width < MIN_BOARD || height < MIN_BOARD) return null;

  for (let i = 0; i < 8; i += 1) {
    const cellW = width / opts.cols;
    const cellH = height / opts.rows;
    const tab = tabDepth(cellW, cellH);
    const looseW = (cellW + tab * 2) * scale;
    const looseH = (cellH + tab * 2) * scale;
    const maxW = Math.min(opts.playW - 2 * PLAY_PAD, opts.playW - 2 * (looseW + RING_GAP + PLAY_PAD));
    const maxH = Math.min(opts.playH - 2 * PLAY_PAD, opts.playH - 2 * (looseH + RING_GAP + PLAY_PAD));
    // Grow or shrink to the largest board that leaves a ring for the current loose-piece size.
    let nextW = Math.max(MIN_BOARD, maxW);
    let nextH = nextW / aspect;
    if (nextH > maxH) {
      nextH = Math.max(MIN_BOARD, maxH);
      nextW = nextH * aspect;
    }
    if (Math.abs(nextW - width) < 0.5 && Math.abs(nextH - height) < 0.5) {
      return { width: nextW, height: nextH, cellW: nextW / opts.cols, cellH: nextH / opts.rows, tab: tabDepth(nextW / opts.cols, nextH / opts.rows), looseW: (nextW / opts.cols + tabDepth(nextW / opts.cols, nextH / opts.rows) * 2) * scale, looseH: (nextH / opts.rows + tabDepth(nextW / opts.cols, nextH / opts.rows) * 2) * scale };
    }
    width = nextW;
    height = nextH;
  }
  const cellW = width / opts.cols;
  const cellH = height / opts.rows;
  const tab = tabDepth(cellW, cellH);
  return {
    width,
    height,
    cellW,
    cellH,
    tab,
    looseW: (cellW + tab * 2) * scale,
    looseH: (cellH + tab * 2) * scale,
  };
}

function attempt(boardH: number | null, scale: number, opts: LayoutOpts, force: boolean, allowOverlap: boolean): JigPlayLayout | null {
  const fitted = boardH == null
    ? fitBoard(scale, opts)
    : (() => {
        const aspect = opts.aspect > 0 ? opts.aspect : 0.75;
        let height = boardH;
        let width = height * aspect;
        const cellW = width / opts.cols;
        const cellH = height / opts.rows;
        const tab = tabDepth(cellW, cellH);
        return {
          width,
          height,
          cellW,
          cellH,
          tab,
          looseW: (cellW + tab * 2) * scale,
          looseH: (cellH + tab * 2) * scale,
        };
      })();
  if (!fitted) return null;
  const { width, height, cellW, cellH, tab, looseW, looseH } = fitted;
  if (width < MIN_BOARD || height < MIN_BOARD) return null;

  const needX = looseW + RING_GAP + PLAY_PAD;
  const needY = looseH + RING_GAP + PLAY_PAD;
  if (opts.playW - width < 2 * needX - 0.5 || opts.playH - height < 2 * needY - 0.5) {
    if (!force && !allowOverlap) return null;
  }

  const boardX = (opts.playW - width) / 2;
  const boardY = (opts.playH - height) / 2;
  const playRect: PixelRect = { x: 0, y: 0, w: opts.playW, h: opts.playH };
  const boardRect: PixelRect = { x: boardX, y: boardY, w: width, h: height };
  const avoid: PixelRect[] = [];
  if (opts.god && opts.god.w > 0 && opts.god.h > 0) avoid.push(inflateRect(opts.god, GOD_PAD));

  const slotsPx = scatterLooseSlots(playRect, boardRect, looseW, looseH, opts.looseCount, {
    avoid,
    seed: opts.seed,
    maxOverlap: allowOverlap || force ? MAX_PAIR_OVERLAP : 0,
  });
  if (slotsPx.length < opts.looseCount && !force) return null;

  const halfW = ((cellW + tab * 2) / 2) * Math.SQRT2;
  const halfH = ((cellH + tab * 2) / 2) * Math.SQRT2;
  const bounds: PlayBounds = {
    minX: (0 - boardX + halfW) / cellW,
    maxX: (opts.playW - boardX - halfW) / cellW,
    minY: (0 - boardY + halfH) / cellH,
    maxY: (opts.playH - boardY - halfH) / cellH,
  };
  bounds.minX = Math.min(bounds.minX, 0);
  bounds.maxX = Math.max(bounds.maxX, opts.cols);
  bounds.minY = Math.min(bounds.minY, 0);
  bounds.maxY = Math.max(bounds.maxY, opts.rows);
  if (bounds.minX > bounds.maxX || bounds.minY > bounds.maxY) return null;

  return {
    placement: 'around',
    boardX,
    boardY,
    boardW: width,
    boardH: height,
    tray: playRect,
    bounds,
    slots: slotsPx.map((slot) => ({
      x: (slot.x - boardX) / cellW,
      y: (slot.y - boardY) / cellH,
    })),
    cellW,
    cellH,
    tab,
    looseScale: scale,
  };
}

function search(opts: LayoutOpts, force: boolean): JigPlayLayout | null {
  const scale = LOOSE_SCALE;
  const fittedMax = attempt(null, scale, opts, false, false);
  if (fittedMax) return fittedMax;
  // Not enough zero-overlap slots at max size: shrink the board until they fit.
  const fitted = fitBoard(scale, opts);
  const maxH = fitted ? fitted.height : Math.max(MIN_BOARD, opts.playH - 2 * PLAY_PAD);
  for (let height = maxH - 4; height >= MIN_BOARD; height -= 4) {
    const layout = attempt(height, scale, opts, false, false);
    if (layout) return layout;
  }
  // Still tight: keep the largest board that fits with at most 30% pairwise overlap.
  const overlappedMax = attempt(null, scale, opts, false, true);
  if (overlappedMax) return overlappedMax;
  for (let height = maxH - 4; height >= MIN_BOARD; height -= 4) {
    const layout = attempt(height, scale, opts, false, true);
    if (layout) return layout;
  }
  if (force) return attempt(MIN_BOARD, scale, opts, true, true);
  return null;
}

export function jigPlayLayout(opts: {
  cols: number;
  rows: number;
  looseCount: number;
  playW: number;
  playH: number;
  aspect: number;
  god?: PixelRect | null;
  seed?: number;
}): JigPlayLayout {
  const found = search(opts, false) ?? search(opts, true);
  if (found) return found;
  const boardW = Math.min(opts.playW, Math.max(80, MIN_BOARD));
  const boardH = boardW / (opts.aspect > 0 ? opts.aspect : 0.75);
  const cellW = boardW / Math.max(1, opts.cols);
  const cellH = boardH / Math.max(1, opts.rows);
  return {
    placement: 'around',
    boardX: Math.max(0, (opts.playW - boardW) / 2),
    boardY: Math.max(0, (opts.playH - boardH) / 2),
    boardW,
    boardH,
    tray: { x: 0, y: 0, w: opts.playW, h: opts.playH },
    bounds: { minX: 0, maxX: opts.cols, minY: 0, maxY: opts.rows },
    slots: [],
    cellW,
    cellH,
    tab: tabDepth(cellW, cellH),
    looseScale: DEFAULT_LOOSE_SCALE,
  };
}

export function defaultJigPlayLayout(
  cols: number,
  rows: number,
  looseCount: number,
  aspect: number = DEFAULT_PLAY.aspect,
  seed?: number,
): JigPlayLayout {
  return jigPlayLayout({
    cols,
    rows,
    looseCount,
    playW: DEFAULT_PLAY.playW,
    playH: DEFAULT_PLAY.playH,
    aspect,
    seed,
  });
}

export function clampToBounds(x: number, y: number, bounds: PlayBounds): { x: number; y: number } {
  return {
    x: Math.min(Math.max(x, bounds.minX), bounds.maxX),
    y: Math.min(Math.max(y, bounds.minY), bounds.maxY),
  };
}
