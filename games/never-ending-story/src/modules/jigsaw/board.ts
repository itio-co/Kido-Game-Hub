/** Free-drag jigsaw board: scatter, move, rotate, snap, and lock. */
import { generateEdges, type PieceEdges } from './edges.ts';
import { mulberry32, pickSeed, type Rng } from './rng.ts';
import { defaultJigPlayLayout, clampToBounds, type JigPlayLayout, type PlayBounds } from './layout.ts';
import { JIG_VERSION, jigDiffFromLabel, jigProfileForLabel, type JigDiff, type JigProfile, type JigRotation } from './ruleset.ts';

export type { PlayBounds } from './layout.ts';

export type JigPiece = {
  id: number;
  col: number;
  row: number;
  /** Centre of the rectangular cell, in cell units (board is cols × rows). */
  x: number;
  y: number;
  /** Degrees. 0 is upright (image aligned to the board). */
  angle: number;
  locked: boolean;
};

export type JigBoard = {
  placed: number[];
  sel: number | null;
  cols: number;
  rows: number;
  rotation: JigRotation;
  profileId: JigDiff;
  version: string;
  seed: number;
  pieces: JigPiece[];
  edges: PieceEdges[];
  /** False until the play-area scatter has been applied. Snap and resize must not scatter again. */
  scattered?: boolean;
};

/** Legacy event/practice snapshot used before 1.1.0. */
export type LegacyJigState = { placed: number[]; sel: number | null };

export type JigState = JigBoard | LegacyJigState;

export function isJigBoard(state: JigState | null | undefined): state is JigBoard {
  return !!state && Array.isArray((state as JigBoard).pieces) && typeof (state as JigBoard).cols === 'number';
}

export function normalizeAngle(angle: number): number {
  let a = angle % 360;
  if (a > 180) a -= 360;
  if (a <= -180) a += 360;
  return a;
}

export function angleError(angle: number): number {
  return Math.abs(normalizeAngle(angle));
}

export function snapQuarter(angle: number): number {
  const a = ((angle % 360) + 360) % 360;
  return Math.round(a / 90) * 90 % 360;
}

export function rotateBy(angle: number, delta: number, rotation: JigRotation): number {
  if (rotation === 'none') return 0;
  if (rotation === 'quarter') return snapQuarter(angle + delta);
  return normalizeAngle(angle + delta);
}

function startAngle(rng: Rng, rotation: JigRotation): number {
  if (rotation === 'none') return 0;
  if (rotation === 'quarter') return (Math.floor(rng() * 4) * 90);
  return normalizeAngle(rng() * 360);
}

export function startJigsaw(label: string | null | undefined, opts?: { seed?: number; version?: string }): JigBoard {
  const version = opts?.version ?? JIG_VERSION;
  const profile = jigProfileForLabel(label, version);
  const profileId = jigDiffFromLabel(label);
  const seed = pickSeed(opts?.seed ?? profile.scatterSeed);
  const rng = mulberry32(seed);
  const { cols, rows, rotation } = profile;
  const edges = generateEdges(cols, rows, rng);
  const pieces: JigPiece[] = [];
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const id = row * cols + col;
      pieces.push({
        id,
        col,
        row,
        x: col + 0.5,
        y: row + 0.5,
        angle: startAngle(rng, rotation),
        locked: false,
      });
    }
  }
  const board: JigBoard = {
    placed: [],
    sel: null,
    cols,
    rows,
    rotation,
    profileId,
    version,
    seed,
    pieces,
    edges,
    scattered: false,
  };
  return packLooseInTray(board, defaultJigPlayLayout(cols, rows, pieces.length, undefined, seed).slots);
}

export function cloneJig(state: JigState): JigState {
  if (!isJigBoard(state)) return { placed: [...state.placed], sel: state.sel };
  return {
    placed: [...state.placed],
    sel: state.sel,
    cols: state.cols,
    rows: state.rows,
    rotation: state.rotation,
    profileId: state.profileId,
    version: state.version,
    seed: state.seed,
    pieces: state.pieces.map((piece) => ({ ...piece })),
    edges: state.edges.map((edge) => ({ ...edge })),
    scattered: state.scattered,
  };
}

export function pieceCount(state: JigState): number {
  if (isJigBoard(state)) return state.cols * state.rows;
  return 12;
}

export function jigComplete(state: JigState): boolean {
  const total = pieceCount(state);
  if (isJigBoard(state)) return state.pieces.length === total && state.pieces.every((piece) => piece.locked);
  return state.placed.length >= total;
}

function withPieces(state: JigBoard, pieces: JigPiece[], sel: number | null = state.sel): JigBoard {
  const placed = pieces.filter((piece) => piece.locked).map((piece) => piece.id);
  return { ...state, pieces, placed, sel };
}

export function selectPiece(state: JigBoard, id: number | null): JigBoard {
  return { ...state, sel: id };
}

export function defaultPieceBounds(cols: number, rows: number, looseCount: number = cols * rows): PlayBounds {
  return defaultJigPlayLayout(cols, rows, looseCount).bounds;
}

export function clampPieceCenter(x: number, y: number, cols: number, rows: number, bounds?: PlayBounds): { x: number; y: number } {
  return clampToBounds(x, y, bounds ?? defaultPieceBounds(cols, rows));
}

export function applyTraySlots(state: JigBoard, slots: { x: number; y: number }[]): JigBoard {
  let index = 0;
  const pieces = state.pieces.map((piece) => {
    if (piece.locked) return piece;
    const slot = slots[index];
    index += 1;
    if (!slot) return piece;
    return { ...piece, x: slot.x, y: slot.y };
  });
  return withPieces(state, pieces);
}

export function packLooseInTray(state: JigBoard, slots: { x: number; y: number }[], rng?: Rng): JigBoard {
  const copy = slots.map((slot) => ({ ...slot }));
  if (rng) {
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      const swap = copy[i];
      copy[i] = copy[j];
      copy[j] = swap;
    }
  }
  return applyTraySlots(state, copy);
}

export function clampLoosePieces(state: JigBoard, bounds: PlayBounds): JigBoard {
  let changed = false;
  const pieces = state.pieces.map((piece) => {
    if (piece.locked) return piece;
    const at = clampToBounds(piece.x, piece.y, bounds);
    if (at.x === piece.x && at.y === piece.y) return piece;
    changed = true;
    return { ...piece, x: at.x, y: at.y };
  });
  return changed ? withPieces(state, pieces) : state;
}

/** Apply the initial play-area scatter once. Later calls leave positions untouched. */
export function settlePlayLayout(state: JigBoard, layout: JigPlayLayout): JigBoard {
  if (state.scattered) return state;
  return { ...applyTraySlots(state, layout.slots), scattered: true };
}

export function movePiece(state: JigBoard, id: number, x: number, y: number, bounds?: PlayBounds): JigBoard {
  const loose = state.pieces.filter((piece) => !piece.locked).length;
  const at = clampPieceCenter(x, y, state.cols, state.rows, bounds ?? defaultPieceBounds(state.cols, state.rows, loose));
  const pieces = state.pieces.map((piece) => {
    if (piece.id !== id || piece.locked) return piece;
    return { ...piece, x: at.x, y: at.y };
  });
  return withPieces(state, pieces, id);
}

export function setPieceAngle(state: JigBoard, id: number, angle: number): JigBoard {
  if (state.rotation === 'none') return state;
  const next = state.rotation === 'quarter' ? snapQuarter(angle) : normalizeAngle(angle);
  const pieces = state.pieces.map((piece) => {
    if (piece.id !== id || piece.locked) return piece;
    return { ...piece, angle: next };
  });
  return withPieces(state, pieces, id);
}

export function tapRotate(state: JigBoard, id: number, delta: number = 90): JigBoard {
  const piece = state.pieces.find((item) => item.id === id);
  if (!piece || piece.locked || state.rotation === 'none') return state;
  return setPieceAngle(state, id, piece.angle + delta);
}

export function lockPiece(state: JigBoard, id: number): JigBoard {
  const pieces = state.pieces.map((piece) => {
    if (piece.id !== id) return piece;
    return { ...piece, x: piece.col + 0.5, y: piece.row + 0.5, angle: 0, locked: true };
  });
  return withPieces(state, pieces, null);
}

export function canSnap(piece: JigPiece, profile: JigProfile, cellW: number, cellH: number = cellW): boolean {
  if (piece.locked) return false;
  if (angleError(piece.angle) > profile.angleTolerance) return false;
  const dx = (piece.x - (piece.col + 0.5)) * cellW;
  const dy = (piece.y - (piece.row + 0.5)) * cellH;
  return Math.hypot(dx, dy) <= profile.snapDistance;
}

export function trySnapPiece(state: JigBoard, id: number, profile: JigProfile, cellW: number, cellH: number = cellW): JigBoard {
  const piece = state.pieces.find((item) => item.id === id);
  if (!piece || !canSnap(piece, profile, cellW, cellH)) return state;
  return lockPiece(state, id);
}

export function firstFreePiece(state: JigBoard): JigPiece | undefined {
  return state.pieces.find((piece) => !piece.locked);
}

export function placeHint(state: JigBoard): JigBoard {
  const piece = firstFreePiece(state);
  if (!piece) return state;
  return lockPiece(state, piece.id);
}

/** Practice: lock the first `lockedCount` pieces in order, scatter the rest. */
export function startPracticeJig(label: string | null | undefined, lockedCount: number, opts?: { seed?: number; version?: string }): JigBoard {
  const board = startJigsaw(label, opts);
  const n = Math.max(0, Math.min(board.pieces.length, lockedCount));
  let next = board;
  for (let i = 0; i < n; i += 1) next = lockPiece(next, i);
  const loose = next.pieces.filter((piece) => !piece.locked);
  return { ...packLooseInTray(next, defaultJigPlayLayout(next.cols, next.rows, loose.length, undefined, next.seed).slots), scattered: false };
}

export function targetOf(piece: Pick<JigPiece, 'col' | 'row'>): { x: number; y: number } {
  return { x: piece.col + 0.5, y: piece.row + 0.5 };
}
