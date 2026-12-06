// Event jigsaw 1.1.0: profiles, tab/blank edges, snap, and rotation modes.
import {
  angleError,
  canSnap,
  jigComplete,
  lockPiece,
  clampPieceCenter,
  defaultPieceBounds,
  movePiece,
  clampLoosePieces,
  packLooseInTray,
  setPieceAngle,
  settlePlayLayout,
  snapQuarter,
  startJigsaw,
  startPracticeJig,
  tapRotate,
  trySnapPiece,
  type JigPiece,
} from '../src/modules/jigsaw/board.ts';
import { generateEdges, pathHasTabs, piecePath, tabDepth } from '../src/modules/jigsaw/edges.ts';
import { jigPlayLayout, MAX_PAIR_OVERLAP, pairOverlapRatio, rectsOverlap, scatterLooseSlots } from '../src/modules/jigsaw/layout.ts';
import { jigDiffFromLabel, jigProfile, jigProfileForLabel, jigRules } from '../src/modules/jigsaw/ruleset.ts';

declare const process: { exitCode?: number };
let failed = 0;
function test(name: string, fn: () => void): void {
  try {
    fn();
    console.log(`ok ${name}`);
  } catch (e) {
    failed++;
    console.error(`FAIL ${name}: ${(e as Error).message}`);
  }
}
function ok(c: boolean, msg: string): void {
  if (!c) throw new Error(msg);
}
function eq(a: unknown, b: unknown, msg: string): void {
  if (a !== b) throw new Error(`${msg}: ${String(a)} !== ${String(b)}`);
}

test('Thai and English labels map to the three difficulties', () => {
  eq(jigDiffFromLabel('ง่าย'), 'easy', 'easy th');
  eq(jigDiffFromLabel('ปานกลาง'), 'medium', 'medium th');
  eq(jigDiffFromLabel('ยาก'), 'hard', 'hard th');
  eq(jigDiffFromLabel('easy'), 'easy', 'easy en');
  eq(jigDiffFromLabel('normal'), 'medium', 'normal alias');
  eq(jigDiffFromLabel(undefined), 'medium', 'default');
});

test('1.1.0 profiles differ in piece count and rotation mode', () => {
  const easy = jigProfile('easy', '1.1.0');
  const medium = jigProfile('medium', '1.1.0');
  const hard = jigProfile('hard', '1.1.0');
  eq(easy.cols * easy.rows, 9, 'easy count');
  eq(medium.cols * medium.rows, 12, 'medium count');
  eq(hard.cols * hard.rows, 16, 'hard count');
  eq(easy.rotation, 'none', 'easy rotation');
  eq(medium.rotation, 'quarter', 'medium rotation');
  eq(hard.rotation, 'free', 'hard rotation');
  const rules = jigRules('1.1.0');
  ok(!!rules?.grid, 'grid kept for challenge');
  eq(rules!.grid.easy.join('x'), '3x3', 'challenge easy grid');
});

test('labels load the same profiles the event will use', () => {
  eq(jigProfileForLabel('ง่าย').rotation, 'none', 'ง่าย');
  eq(jigProfileForLabel('ปานกลาง').cols * jigProfileForLabel('ปานกลาง').rows, 12, 'ปานกลาง');
  eq(jigProfileForLabel('ยาก').rotation, 'free', 'ยาก');
});

test('neighbor edges match and the outer rim stays flat', () => {
  const cols = 3;
  const rows = 4;
  const edges = generateEdges(cols, rows, () => 0.25);
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const edge = edges[row * cols + col];
      if (col === 0) eq(edge.left, 'flat', `left rim ${col},${row}`);
      if (row === 0) eq(edge.top, 'flat', `top rim ${col},${row}`);
      if (col === cols - 1) eq(edge.right, 'flat', `right rim ${col},${row}`);
      if (row === rows - 1) eq(edge.bottom, 'flat', `bottom rim ${col},${row}`);
      if (col > 0) {
        const left = edges[row * cols + col - 1];
        const pair = (left.right === 'tab' && edge.left === 'blank') || (left.right === 'blank' && edge.left === 'tab');
        ok(pair, `horizontal pair ${col},${row}`);
      }
      if (row > 0) {
        const above = edges[(row - 1) * cols + col];
        const pair = (above.bottom === 'tab' && edge.top === 'blank') || (above.bottom === 'blank' && edge.top === 'tab');
        ok(pair, `vertical pair ${col},${row}`);
      }
    }
  }
});

test('the same seed rebuilds the same edges and a piece path has tab curves', () => {
  const a = startJigsaw('ง่าย', { seed: 42, version: '1.1.0' });
  const b = startJigsaw('ง่าย', { seed: 42, version: '1.1.0' });
  eq(JSON.stringify(a.edges), JSON.stringify(b.edges), 'edges');
  eq(a.pieces.length, b.pieces.length, 'count');
  eq(a.pieces[0].x, b.pieces[0].x, 'scatter x');
  const path = piecePath(a.edges[4], 80, 80, tabDepth(80, 80));
  ok(pathHasTabs(path) || a.edges[4].top === 'flat' && a.edges[4].right === 'flat' && a.edges[4].bottom === 'flat' && a.edges[4].left === 'flat', 'interior piece should curve unless all flat');
  const interior = a.edges.find((edge) => edge.top !== 'flat' || edge.right !== 'flat' || edge.bottom !== 'flat' || edge.left !== 'flat');
  ok(!!interior, 'some tabs exist');
  ok(pathHasTabs(piecePath(interior!, 80, 80)), 'tab path uses curves');
});

test('easy starts upright, medium at 90° steps, hard at a free angle', () => {
  const easy = startJigsaw('ง่าย', { seed: 7, version: '1.1.0' });
  ok(easy.pieces.every((piece) => piece.angle === 0), 'easy upright');
  eq(easy.pieces.length, 9, 'easy n');
  const medium = startJigsaw('ปานกลาง', { seed: 7, version: '1.1.0' });
  ok(medium.pieces.every((piece) => piece.angle % 90 === 0), 'medium quarters');
  eq(medium.pieces.length, 12, 'medium n');
  ok(medium.pieces.some((piece) => piece.angle !== 0), 'medium is shuffled');
  const hard = startJigsaw('ยาก', { seed: 11, version: '1.1.0' });
  eq(hard.pieces.length, 16, 'hard n');
  eq(hard.rotation, 'free', 'hard mode');
  ok(hard.pieces.some((piece) => piece.angle % 90 !== 0), 'hard uses free angles');
});

function near(piece: JigPiece, angle = 0): JigPiece {
  return { ...piece, x: piece.col + 0.5 + 0.05, y: piece.row + 0.5 + 0.04, angle };
}

test('a close upright piece snaps and locks; a far or tilted one does not', () => {
  const profile = jigProfile('easy', '1.1.0');
  const board = startJigsaw('ง่าย', { seed: 3, version: '1.1.0' });
  const piece = board.pieces[0];
  const cell = 40;
  ok(!canSnap(piece, profile, cell, cell), 'scattered piece is not already snapped');
  ok(canSnap(near(piece, 0), profile, cell, cell), 'near and upright snaps');
  ok(!canSnap(near(piece, 40), profile, cell, cell), 'tilted piece does not snap even if close');
  const far: JigPiece = { ...piece, x: piece.col + 2.5, y: piece.row + 2.5, angle: 0 };
  ok(!canSnap(far, profile, cell, cell), 'far piece does not snap');
  const snapped = trySnapPiece(movePiece(board, piece.id, piece.col + 0.5, piece.row + 0.5), piece.id, profile, cell, cell);
  ok(snapped.pieces[0].locked, 'locked');
  eq(snapped.pieces[0].x, 0.5, 'x parked');
  eq(snapped.placed[0], piece.id, 'placed');
  const moved = movePiece(snapped, piece.id, 3, 3);
  eq(moved.pieces[0].x, 0.5, 'locked pieces do not move');
});

test('medium tap rotates by 90° and hard accepts a free angle', () => {
  eq(snapQuarter(50), 90, '50→90');
  eq(snapQuarter(350), 0, '350→0');
  eq(Math.round(angleError(-8)), 8, 'error');
  const medium = startJigsaw('ปานกลาง', { seed: 5, version: '1.1.0' });
  const id = medium.pieces[1].id;
  const before = medium.pieces[1].angle;
  const turned = tapRotate(medium, id, 90);
  eq(turned.pieces[1].angle, snapQuarter(before + 90), 'tap');
  const hard = startJigsaw('ยาก', { seed: 5, version: '1.1.0' });
  const hid = hard.pieces[2].id;
  const spun = setPieceAngle(hard, hid, 37);
  eq(Math.round(spun.pieces[2].angle), 37, 'free angle');
  const easy = startJigsaw('ง่าย', { seed: 5, version: '1.1.0' });
  const still = tapRotate(easy, 0, 90);
  eq(still.pieces[0].angle, 0, 'easy ignores rotate');
});

test('locking every piece completes the puzzle and practice can pre-lock some', () => {
  let board = startJigsaw('ง่าย', { seed: 1, version: '1.1.0' });
  ok(!jigComplete(board), 'starts incomplete');
  for (const piece of board.pieces) board = lockPiece(board, piece.id);
  ok(jigComplete(board), 'all locked');
  eq(board.placed.length, 9, 'placed all');
  const practice = startPracticeJig('ปานกลาง', 3, { seed: 2, version: '1.1.0' });
  eq(practice.placed.length, 3, 'pre-locked');
  eq(practice.pieces.filter((piece) => !piece.locked).length, 9, 'free');
});

test('clampPieceCenter keeps the centre in the play area, and loose pieces start in the tray', () => {
  const bounds = defaultPieceBounds(3, 4);
  const at = clampPieceCenter(-80, 99, 3, 4, bounds);
  eq(at.x, bounds.minX, 'clamp min x');
  eq(at.y, bounds.maxY, 'clamp max y');
  const mid = clampPieceCenter(1.5, 2.5, 3, 4, bounds);
  ok(mid.x === 1.5 && mid.y === 2.5, 'inside stays');
  const board = startJigsaw('ยาก', { seed: 7, version: '1.3.0' });
  const free = board.pieces.find((piece) => !piece.locked)!;
  const moved = movePiece(board, free.id, -8, 40);
  const piece = moved.pieces.find((item) => item.id === free.id)!;
  const movedBounds = defaultPieceBounds(moved.cols, moved.rows);
  ok(piece.x >= movedBounds.minX && piece.x <= movedBounds.maxX, 'x clamped to play');
  ok(piece.y >= movedBounds.minY && piece.y <= movedBounds.maxY, 'y clamped to play');
  ok(piece.y < 0 || piece.y > moved.rows || piece.x < 0 || piece.x > moved.cols, 'can sit off the board');
  for (const item of board.pieces) {
    if (item.locked) continue;
    ok(item.y < 0 || item.y > board.rows || item.x < 0 || item.x > board.cols, `scattered ${item.id} starts off the board`);
  }
});

function pieceBox(x: number, y: number, cellW: number, cellH: number, tab: number): { x: number; y: number; w: number; h: number } {
  const w = cellW + tab * 2;
  const h = cellH + tab * 2;
  return { x: x * cellW - w / 2, y: y * cellH - h / 2, w, h };
}

test('ring layout at 412 and 360 keeps loose pieces around a large board and on-screen', () => {
  const cases = [
    { playW: 388, playH: 671, cols: 3, rows: 3, loose: 9, label: 'easy 412', minW: 200, minH: 270 },
    { playW: 336, playH: 496, cols: 3, rows: 3, loose: 9, label: 'easy 360', minW: 170, minH: 225 },
    { playW: 388, playH: 671, cols: 3, rows: 4, loose: 5, label: 'practice lv1 412', minW: 200, minH: 270 },
    { playW: 336, playH: 496, cols: 3, rows: 4, loose: 5, label: 'practice lv1 360', minW: 170, minH: 225 },
    { playW: 388, playH: 671, cols: 4, rows: 4, loose: 16, label: 'hard 412', minW: 220, minH: 300 },
    { playW: 336, playH: 496, cols: 4, rows: 4, loose: 16, label: 'hard 360', minW: 190, minH: 255 },
  ];
  for (const item of cases) {
    const layout = jigPlayLayout({
      cols: item.cols,
      rows: item.rows,
      looseCount: item.loose,
      playW: item.playW,
      playH: item.playH,
      aspect: 0.75,
    });
    eq(layout.placement, 'around', `${item.label} placement`);
    eq(layout.looseScale, 0.75, `${item.label} loose scale ${layout.looseScale}`);
    eq(layout.slots.length, item.loose, `${item.label} slot count`);
    ok(layout.boardW >= item.minW, `${item.label} boardW ${layout.boardW} < ${item.minW}`);
    ok(layout.boardH >= item.minH, `${item.label} boardH ${layout.boardH} < ${item.minH}`);
    const board = { x: layout.boardX, y: layout.boardY, w: layout.boardW, h: layout.boardH };
    let top = 0, bottom = 0, left = 0, right = 0;
    const boxes: { x: number; y: number; w: number; h: number }[] = [];
    for (const slot of layout.slots) {
      const full = pieceBox(slot.x, slot.y, layout.cellW, layout.cellH, layout.tab);
      const box = {
        x: board.x + slot.x * layout.cellW - (full.w * layout.looseScale) / 2,
        y: board.y + slot.y * layout.cellH - (full.h * layout.looseScale) / 2,
        w: full.w * layout.looseScale,
        h: full.h * layout.looseScale,
      };
      ok(!rectsOverlap(box, board, -0.5), `${item.label} piece overlaps board`);
      ok(
        box.x >= -0.5 && box.y >= -0.5 && box.x + box.w <= item.playW + 0.5 && box.y + box.h <= item.playH + 0.5,
        `${item.label} piece leaves play`,
      );
      boxes.push(box);
      const cx = box.x + box.w / 2;
      const cy = box.y + box.h / 2;
      if (cy < board.y) top += 1;
      else if (cy > board.y + board.h) bottom += 1;
      if (cx < board.x) left += 1;
      else if (cx > board.x + board.w) right += 1;
    }
    for (let i = 0; i < boxes.length; i += 1) {
      for (let j = i + 1; j < boxes.length; j += 1) {
        ok(pairOverlapRatio(boxes[i], boxes[j]) === 0, `${item.label} pieces ${i} and ${j} overlap when there is room`);
      }
    }
    ok(top > 0 && bottom > 0 && left > 0 && right > 0, `${item.label} should use all four sides (t${top} b${bottom} l${left} r${right})`);
  }
});

test('tray packing leaves a gap for the GOD float', () => {
  const god = { x: 300, y: 400, w: 64, h: 64 };
  const layout = jigPlayLayout({
    cols: 3,
    rows: 3,
    looseCount: 9,
    playW: 388,
    playH: 671,
    aspect: 0.75,
    god,
  });
  eq(layout.slots.length, 9, 'slots with god');
  eq(layout.placement, 'around', 'god layout is around');
  for (const slot of layout.slots) {
    const full = pieceBox(slot.x, slot.y, layout.cellW, layout.cellH, layout.tab);
    const box = {
      x: layout.boardX + slot.x * layout.cellW - (full.w * layout.looseScale) / 2,
      y: layout.boardY + slot.y * layout.cellH - (full.h * layout.looseScale) / 2,
      w: full.w * layout.looseScale,
      h: full.h * layout.looseScale,
    };
    ok(!rectsOverlap(box, god, 0), 'piece under the GOD float');
  }
});

test('practice re-packs only the remaining loose pieces into the tray', () => {
  const practice = startPracticeJig('ปานกลาง', 7, { seed: 2, version: '1.3.0' });
  eq(practice.placed.length, 7, 'pre-locked');
  const loose = practice.pieces.filter((piece) => !piece.locked);
  eq(loose.length, 5, 'five free');
  for (const piece of loose) {
    ok(piece.y < 0 || piece.y > practice.rows || piece.x < 0 || piece.x > practice.cols, `practice piece ${piece.id} starts off the board`);
  }
  const relaid = packLooseInTray(practice, jigPlayLayout({
    cols: practice.cols,
    rows: practice.rows,
    looseCount: loose.length,
    playW: 336,
    playH: 496,
    aspect: 0.75,
  }).slots);
  eq(relaid.pieces.filter((piece) => piece.locked).length, 7, 'locks kept');
});

test('a challenge seed rebuilds the same free-drag board per difficulty', () => {
  const cases = [
    ['easy', 3, 3, 'none'],
    ['medium', 3, 4, 'quarter'],
    ['hard', 4, 4, 'free'],
  ] as const;
  for (const [diff, cols, rows, rotation] of cases) {
    const a = startJigsaw(diff, { seed: 482913, version: '1.1.1' });
    const b = startJigsaw(diff, { seed: 482913, version: '1.1.1' });
    eq(a.cols, cols, `${diff} cols`);
    eq(a.rows, rows, `${diff} rows`);
    eq(a.rotation, rotation, `${diff} rotation`);
    eq(JSON.stringify(a.pieces), JSON.stringify(b.pieces), `${diff} pieces`);
    eq(JSON.stringify(a.edges), JSON.stringify(b.edges), `${diff} edges`);
  }
});

test('the same seed scatters the same slots', () => {
  const a = jigPlayLayout({ cols: 3, rows: 3, looseCount: 9, playW: 388, playH: 671, aspect: 0.75, seed: 1101 });
  const b = jigPlayLayout({ cols: 3, rows: 3, looseCount: 9, playW: 388, playH: 671, aspect: 0.75, seed: 1101 });
  const c = jigPlayLayout({ cols: 3, rows: 3, looseCount: 9, playW: 388, playH: 671, aspect: 0.75, seed: 2202 });
  eq(JSON.stringify(a.slots), JSON.stringify(b.slots), 'same seed');
  ok(JSON.stringify(a.slots) !== JSON.stringify(c.slots), 'different seeds should shuffle slots');
});

test('snapping one piece does not re-layout the other loose pieces', () => {
  let board = startJigsaw('ง่าย', { seed: 1101, version: '1.3.1' });
  const layout = jigPlayLayout({
    cols: board.cols,
    rows: board.rows,
    looseCount: board.pieces.length,
    playW: 388,
    playH: 671,
    aspect: 0.75,
    seed: board.seed,
  });
  board = settlePlayLayout(board, layout);
  ok(board.scattered === true, 'marked scattered');
  const before = board.pieces.map((piece) => ({ id: piece.id, x: piece.x, y: piece.y, locked: piece.locked }));
  const target = board.pieces.find((piece) => !piece.locked)!;
  let next = movePiece(board, target.id, target.col + 0.5, target.row + 0.5, layout.bounds);
  next = trySnapPiece(next, target.id, jigProfile('easy', '1.3.1'), layout.cellW, layout.cellH);
  ok(next.pieces.find((piece) => piece.id === target.id)!.locked, 'snapped');
  const settled = settlePlayLayout(next, layout);
  eq(settled, next, 'settle after scatter is a no-op');
  next = settled;
  for (const piece of next.pieces) {
    if (piece.id === target.id) continue;
    const prev = before.find((item) => item.id === piece.id)!;
    eq(piece.x, prev.x, `piece ${piece.id} x moved after snap`);
    eq(piece.y, prev.y, `piece ${piece.id} y moved after snap`);
    eq(piece.locked, prev.locked, `piece ${piece.id} lock changed`);
  }
});

test('crowded scatter keeps pieces in bounds and overlaps at most 30% per pair', () => {
  const play = { x: 0, y: 0, w: 240, h: 240 };
  const board = { x: 70, y: 70, w: 100, h: 100 };
  const pieceW = 55;
  const pieceH = 55;
  const slots = scatterLooseSlots(play, board, pieceW, pieceH, 16, { seed: 3303, maxOverlap: MAX_PAIR_OVERLAP });
  eq(slots.length, 16, 'placed all 16 in a tight frame');
  const boxes = slots.map((slot) => ({ x: slot.x - pieceW / 2, y: slot.y - pieceH / 2, w: pieceW, h: pieceH }));
  for (let i = 0; i < boxes.length; i += 1) {
    ok(
      boxes[i].x >= -0.5 && boxes[i].y >= -0.5 && boxes[i].x + boxes[i].w <= play.w + 0.5 && boxes[i].y + boxes[i].h <= play.h + 0.5,
      `crowded piece ${i} left play`,
    );
    ok(!rectsOverlap(boxes[i], board, -0.5), `crowded piece ${i} overlaps board`);
    for (let j = i + 1; j < boxes.length; j += 1) {
      const ratio = pairOverlapRatio(boxes[i], boxes[j]);
      ok(ratio <= MAX_PAIR_OVERLAP + 1e-6, `pair ${i},${j} overlap ${ratio} > 30%`);
    }
  }
  ok(boxes.some((box, i) => boxes.slice(i + 1).some((other) => pairOverlapRatio(box, other) > 0)), 'crowded pack should need some overlap');
});

test('a hard 4x4 on a small viewport stays in bounds with at most 30% overlap', () => {
  const layout = jigPlayLayout({
    cols: 4,
    rows: 4,
    looseCount: 16,
    playW: 240,
    playH: 280,
    aspect: 0.75,
    seed: 3303,
  });
  eq(layout.slots.length, 16, 'hard small viewport slot count');
  const board = { x: layout.boardX, y: layout.boardY, w: layout.boardW, h: layout.boardH };
  const boxes = layout.slots.map((slot) => {
    const full = pieceBox(slot.x, slot.y, layout.cellW, layout.cellH, layout.tab);
    return {
      x: layout.boardX + slot.x * layout.cellW - (full.w * layout.looseScale) / 2,
      y: layout.boardY + slot.y * layout.cellH - (full.h * layout.looseScale) / 2,
      w: full.w * layout.looseScale,
      h: full.h * layout.looseScale,
    };
  });
  for (let i = 0; i < boxes.length; i += 1) {
    ok(
      boxes[i].x >= -0.5 && boxes[i].y >= -0.5 && boxes[i].x + boxes[i].w <= 240.5 && boxes[i].y + boxes[i].h <= 280.5,
      `hard-small piece ${i} left play`,
    );
    ok(!rectsOverlap(boxes[i], board, -0.5), `hard-small piece ${i} overlaps board`);
    for (let j = i + 1; j < boxes.length; j += 1) {
      const ratio = pairOverlapRatio(boxes[i], boxes[j]);
      ok(ratio <= MAX_PAIR_OVERLAP + 1e-6, `hard-small pair ${i},${j} overlap ${ratio} > 30%`);
    }
  }
});

test('resize clamps only pieces that left the new bounds', () => {
  let board = startJigsaw('ง่าย', { seed: 1101, version: '1.3.1' });
  const layout = jigPlayLayout({
    cols: board.cols,
    rows: board.rows,
    looseCount: board.pieces.length,
    playW: 388,
    playH: 671,
    aspect: 0.75,
    seed: board.seed,
  });
  board = settlePlayLayout(board, layout);
  const loose = board.pieces.filter((piece) => !piece.locked);
  const movedId = loose[0].id;
  const untouchedId = loose[1].id;
  const midX = (layout.bounds.minX + layout.bounds.maxX) / 2;
  const midY = (layout.bounds.minY + layout.bounds.maxY) / 2;
  const out = {
    ...board,
    scattered: true,
    pieces: board.pieces.map((piece) => {
      if (piece.id === movedId) return { ...piece, x: layout.bounds.minX - 8, y: layout.bounds.maxY + 8 };
      if (piece.id === untouchedId) return { ...piece, x: midX, y: midY };
      return piece;
    }),
  };
  const next = clampLoosePieces(out, layout.bounds);
  const moved = next.pieces.find((piece) => piece.id === movedId)!;
  const untouched = next.pieces.find((piece) => piece.id === untouchedId)!;
  ok(moved.x >= layout.bounds.minX && moved.x <= layout.bounds.maxX && moved.y >= layout.bounds.minY && moved.y <= layout.bounds.maxY, 'out-of-bounds piece clamped');
  eq(untouched.x, midX, 'in-bounds piece x stayed');
  eq(untouched.y, midY, 'in-bounds piece y stayed');
});

if (failed) process.exitCode = 1;
else console.log('jigsaw: all tests passed');
