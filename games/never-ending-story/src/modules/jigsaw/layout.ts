/** Pixel layout: a large centred board with loose pieces around its perimeter. */
import { tabDepth } from './edges.ts';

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

function packRing(
  play: PixelRect,
  board: PixelRect,
  pieceW: number,
  pieceH: number,
  gap: number,
  count: number,
  avoid: PixelRect[],
): { x: number; y: number }[] {
  if (count <= 0) return [];
  const slots: { x: number; y: number }[] = [];
  const occupied: PixelRect[] = [];

  function tryAdd(x: number, y: number): boolean {
    if (slots.length >= count) return false;
    const box: PixelRect = { x: x - pieceW / 2, y: y - pieceH / 2, w: pieceW, h: pieceH };
    if (!rectContains(play, box, 0.5)) return false;
    if (rectsOverlap(box, board, 1)) return false;
    if (avoid.some((item) => rectsOverlap(box, item, 0))) return false;
    if (occupied.some((item) => rectsOverlap(box, item, gap))) return false;
    slots.push({ x, y });
    occupied.push(box);
    return true;
  }

  function capacity(span: number, size: number): number {
    if (span < -0.5) return 0;
    return Math.max(1, Math.floor(span / (size + gap)) + 1);
  }

  function placeX(y: number, start: number, end: number, n: number): void {
    if (n <= 0) return;
    const span = end - start;
    if (n === 1 || span <= 0) {
      tryAdd((start + end) / 2, y);
      return;
    }
    for (let i = 0; i < n && slots.length < count; i += 1) {
      tryAdd(start + (span * i) / (n - 1), y);
    }
  }

  function placeY(x: number, start: number, end: number, n: number): void {
    if (n <= 0) return;
    const span = end - start;
    if (n === 1 || span <= 0) {
      tryAdd(x, (start + end) / 2);
      return;
    }
    for (let i = 0; i < n && slots.length < count; i += 1) {
      tryAdd(x, start + (span * i) / (n - 1));
    }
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

  // Hug the board: centres sit one half-piece plus a small gap outside the frame.
  const topY = board.y - RING_GAP - pieceH / 2;
  const bottomY = board.y + board.h + RING_GAP + pieceH / 2;
  const leftX = board.x - RING_GAP - pieceW / 2;
  const rightX = board.x + board.w + RING_GAP + pieceW / 2;
  const x0 = Math.max(play.x + pieceW / 2, leftX);
  const x1 = Math.min(play.x + play.w - pieceW / 2, rightX);
  const y0 = Math.max(play.y + pieceH / 2, topY);
  const y1 = Math.min(play.y + play.h - pieceH / 2, bottomY);
  const innerY0 = y0 + pieceH + gap;
  const innerY1 = y1 - pieceH - gap;

  const capT = capacity(x1 - x0, pieceW);
  const capB = capacity(x1 - x0, pieceW);
  const capR = capacity(innerY1 - innerY0, pieceH);
  const capL = capacity(innerY1 - innerY0, pieceH);
  const [nT, nR, nB, nL] = share([capT, capR, capB, capL], count);

  placeX(topY, x0, x1, nT);
  placeY(rightX, innerY0, innerY1, nR);
  placeX(bottomY, x0, x1, nB);
  placeY(leftX, innerY0, innerY1, nL);

  // Overflow (or a missed slot) goes to a second row on the long top/bottom edges, then the sides.
  if (slots.length < count) {
    const extraTop = topY - (pieceH + gap);
    const extraBot = bottomY + (pieceH + gap);
    const extraLeft = leftX - (pieceW + gap);
    const extraRight = rightX + (pieceW + gap);
    const leftover = count - slots.length;
    const [eT, eR, eB, eL] = share([capT, capR, capB, capL], leftover);
    placeX(extraTop, x0, x1, eT);
    placeY(extraRight, innerY0, innerY1, eR);
    placeX(extraBot, x0, x1, eB);
    placeY(extraLeft, innerY0, innerY1, eL);
  }

  return slots;
}

type LayoutOpts = {
  cols: number;
  rows: number;
  looseCount: number;
  playW: number;
  playH: number;
  aspect: number;
  god?: PixelRect | null;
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

function attempt(boardH: number | null, scale: number, opts: LayoutOpts, force: boolean): JigPlayLayout | null {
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
    if (!force) return null;
  }

  const boardX = (opts.playW - width) / 2;
  const boardY = (opts.playH - height) / 2;
  const playRect: PixelRect = { x: 0, y: 0, w: opts.playW, h: opts.playH };
  const boardRect: PixelRect = { x: boardX, y: boardY, w: width, h: height };
  const avoid: PixelRect[] = [];
  if (opts.god && opts.god.w > 0 && opts.god.h > 0) avoid.push(inflateRect(opts.god, GOD_PAD));

  const slotsPx = packRing(playRect, boardRect, looseW, looseH, PIECE_GAP, opts.looseCount, avoid);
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
  const fittedMax = attempt(null, scale, opts, false);
  if (fittedMax) return fittedMax;
  // Not enough ring slots at max size: shrink the board until they fit.
  const fitted = fitBoard(scale, opts);
  const maxH = fitted ? fitted.height : Math.max(MIN_BOARD, opts.playH - 2 * PLAY_PAD);
  for (let height = maxH - 4; height >= MIN_BOARD; height -= 4) {
    const layout = attempt(height, scale, opts, false);
    if (layout) return layout;
  }
  if (force) return attempt(MIN_BOARD, scale, opts, true);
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

export function defaultJigPlayLayout(cols: number, rows: number, looseCount: number, aspect: number = DEFAULT_PLAY.aspect): JigPlayLayout {
  return jigPlayLayout({
    cols,
    rows,
    looseCount,
    playW: DEFAULT_PLAY.playW,
    playH: DEFAULT_PLAY.playH,
    aspect,
  });
}

export function clampToBounds(x: number, y: number, bounds: PlayBounds): { x: number; y: number } {
  return {
    x: Math.min(Math.max(x, bounds.minX), bounds.maxX),
    y: Math.min(Math.max(y, bounds.minY), bounds.maxY),
  };
}
