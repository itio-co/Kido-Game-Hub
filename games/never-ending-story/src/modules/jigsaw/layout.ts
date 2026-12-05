/** Pixel layout for the jigsaw board plus a reserved loose-piece tray. */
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
  placement: 'below' | 'side';
  boardX: number;
  boardY: number;
  boardW: number;
  boardH: number;
  tray: PixelRect;
  bounds: PlayBounds;
  /** Loose-piece centres in cell units, one per free piece. */
  slots: { x: number; y: number }[];
  cellW: number;
  cellH: number;
  tab: number;
};

export const FRAME_BORDER = 10;
export const MIN_BOARD = 128;
export const PIECE_GAP = 8;
export const AREA_GAP = 10;
export const PLAY_PAD = 6;
export const GOD_PAD = 6;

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

function packSlots(
  tray: PixelRect,
  pieceW: number,
  pieceH: number,
  gap: number,
  count: number,
  avoid: PixelRect[],
  play: PixelRect,
): { x: number; y: number }[] {
  if (count <= 0) return [];
  const pitchX = pieceW + gap;
  const pitchY = pieceH + gap;
  const cols = Math.max(1, Math.floor((tray.w + gap) / pitchX));
  const slots: { x: number; y: number }[] = [];
  const maxRows = Math.max(1, Math.ceil(count / cols) + 8);
  for (let row = 0; row < maxRows && slots.length < count; row += 1) {
    for (let col = 0; col < cols && slots.length < count; col += 1) {
      const x = tray.x + pieceW / 2 + col * pitchX;
      const y = tray.y + pieceH / 2 + row * pitchY;
      const box: PixelRect = { x: x - pieceW / 2, y: y - pieceH / 2, w: pieceW, h: pieceH };
      if (!rectContains(play, box, 0.5) || !rectContains(tray, box, 0.5)) continue;
      if (avoid.some((item) => rectsOverlap(box, item, 0))) continue;
      slots.push({ x, y });
    }
  }
  return slots;
}

function attempt(
  boardH: number,
  placement: 'below' | 'side',
  opts: {
    cols: number;
    rows: number;
    looseCount: number;
    playW: number;
    playH: number;
    aspect: number;
    god?: PixelRect | null;
  },
  force: boolean,
): JigPlayLayout | null {
  if (boardH < MIN_BOARD || opts.playW <= 0 || opts.playH <= 0) return null;
  const aspect = opts.aspect > 0 ? opts.aspect : 0.75;
  let height = boardH;
  let width = height * aspect;
  const maxW = placement === 'side'
    ? Math.max(MIN_BOARD, opts.playW * 0.62)
    : opts.playW - 2 * PLAY_PAD;
  if (width > maxW) {
    width = maxW;
    height = width / aspect;
  }
  if (height > opts.playH - 2 * PLAY_PAD) {
    height = opts.playH - 2 * PLAY_PAD;
    width = height * aspect;
  }

  const cellW = width / opts.cols;
  const cellH = height / opts.rows;
  const tab = tabDepth(cellW, cellH);
  // Keep a board-edge piece (centre 0.5, plus its tab) inside the play area.
  const edgePad = Math.max(PLAY_PAD, tab + 4);
  if (width > opts.playW - 2 * edgePad) {
    width = Math.max(MIN_BOARD, opts.playW - 2 * edgePad);
    height = width / aspect;
  }
  if (height < MIN_BOARD || width < MIN_BOARD) return null;

  let boardX: number;
  let boardY: number;
  let tray: PixelRect;
  if (placement === 'below') {
    boardX = (opts.playW - width) / 2;
    boardY = PLAY_PAD;
    const trayY = boardY + height + AREA_GAP;
    tray = { x: PLAY_PAD, y: trayY, w: opts.playW - 2 * PLAY_PAD, h: opts.playH - trayY - PLAY_PAD };
  } else {
    boardY = Math.max(PLAY_PAD, (opts.playH - height) / 2);
    boardX = PLAY_PAD;
    const trayX = boardX + width + AREA_GAP;
    tray = { x: trayX, y: PLAY_PAD, w: opts.playW - trayX - PLAY_PAD, h: opts.playH - 2 * PLAY_PAD };
  }
  if (tray.w < 40 || tray.h < 40) return null;

  const finalCellW = width / opts.cols;
  const finalCellH = height / opts.rows;
  const finalTab = tabDepth(finalCellW, finalCellH);
  const pieceW = finalCellW + finalTab * 2;
  const pieceH = finalCellH + finalTab * 2;
  const playRect: PixelRect = { x: 0, y: 0, w: opts.playW, h: opts.playH };
  const boardRect: PixelRect = { x: boardX, y: boardY, w: width, h: height };
  const avoid: PixelRect[] = [boardRect];
  if (opts.god && opts.god.w > 0 && opts.god.h > 0) avoid.push(inflateRect(opts.god, GOD_PAD));

  const slotsPx = packSlots(tray, pieceW, pieceH, PIECE_GAP, opts.looseCount, avoid, playRect);
  if (slotsPx.length < opts.looseCount && !force) return null;

  const halfW = (pieceW / 2) * Math.SQRT2;
  const halfH = (pieceH / 2) * Math.SQRT2;
  const bounds: PlayBounds = {
    minX: (0 - boardX + halfW) / finalCellW,
    maxX: (opts.playW - boardX - halfW) / finalCellW,
    minY: (0 - boardY + halfH) / finalCellH,
    maxY: (opts.playH - boardY - halfH) / finalCellH,
  };
  bounds.minX = Math.min(bounds.minX, 0);
  bounds.maxX = Math.max(bounds.maxX, opts.cols);
  bounds.minY = Math.min(bounds.minY, 0);
  bounds.maxY = Math.max(bounds.maxY, opts.rows);
  if (bounds.minX > bounds.maxX || bounds.minY > bounds.maxY) return null;

  return {
    placement,
    boardX,
    boardY,
    boardW: width,
    boardH: height,
    tray,
    bounds,
    slots: slotsPx.map((slot) => ({
      x: (slot.x - boardX) / finalCellW,
      y: (slot.y - boardY) / finalCellH,
    })),
    cellW: finalCellW,
    cellH: finalCellH,
    tab: finalTab,
  };
}

function search(
  placement: 'below' | 'side',
  opts: Parameters<typeof attempt>[2],
  force: boolean,
): JigPlayLayout | null {
  const maxH = Math.max(MIN_BOARD, opts.playH - 48);
  for (let height = maxH; height >= MIN_BOARD; height -= 4) {
    const layout = attempt(height, placement, opts, force);
    if (layout) return layout;
  }
  return attempt(MIN_BOARD, placement, opts, true);
}

export function preferPlacement(playW: number, playH: number): 'below' | 'side' {
  return playW >= 520 && playW / Math.max(1, playH) >= 1.15 ? 'side' : 'below';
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
  const preferred = preferPlacement(opts.playW, opts.playH);
  const other: 'below' | 'side' = preferred === 'below' ? 'side' : 'below';
  for (const placement of [preferred, other] as const) {
    const found = search(placement, opts, false);
    if (found) return found;
  }
  const fallback = search(preferred, opts, true);
  if (fallback) return fallback;
  // Degenerate play area: park a tiny board at the top and empty tray.
  const boardW = Math.min(opts.playW, Math.max(80, MIN_BOARD));
  const boardH = boardW / (opts.aspect > 0 ? opts.aspect : 0.75);
  const cellW = boardW / Math.max(1, opts.cols);
  const cellH = boardH / Math.max(1, opts.rows);
  return {
    placement: preferred,
    boardX: Math.max(0, (opts.playW - boardW) / 2),
    boardY: 0,
    boardW,
    boardH,
    tray: { x: 0, y: boardH, w: opts.playW, h: Math.max(0, opts.playH - boardH) },
    bounds: { minX: 0, maxX: opts.cols, minY: 0, maxY: opts.rows + 2 },
    slots: [],
    cellW,
    cellH,
    tab: tabDepth(cellW, cellH),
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
