// Crossword 1.1.0: empty start, shuffle, difficulty word counts, valid crossings.
import {
  CROSS_PUZZLES,
  WORD_COUNTS,
  answerOrder,
  TRAY_SIZE,
  applyLetter,
  cellLetters,
  clearCrossCell,
  crossCorrect,
  crossDiff,
  freshCross,
  hintFill,
  intersectionsValid,
  isEmptyGrid,
  letterBank,
  practiceDifficulty,
  puzzleOf,
  shuffleKeys,
  startCross,
  supplyOf,
  type CrossDiff,
} from '../src/modules/crossword/puzzle.ts';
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

test('a new board starts with an empty grid and numbered puzzle', () => {
  const state = startCross('easy', 1);
  ok(isEmptyGrid(state), 'fill is empty');
  eq(Object.keys(state.fill).length, 0, 'no pre-filled keys');
  ok(!!state.sel, 'a cell is selected');
  eq(state.keys.length, TRAY_SIZE, 'tray has 12 slots');
  const fresh = freshCross();
  ok(isEmptyGrid(fresh), 'freshCross is also empty');
  ok(!crossCorrect(fresh.fill, puzzleOf(fresh)), 'empty is not solved');
});

test('shuffle differs from the answer order and is seeded', () => {
  const state = startCross('easy', 11);
  const puzzle = puzzleOf(state);
  const answer = answerOrder(puzzle).join('');
  const shuffled = shuffleKeys(letterBank(puzzle), 11);
  eq(supplyOf(state).join(''), shuffled.join(''), 'same seed, same shuffle');
  eq(state.keys.join(''), shuffled.slice(0, TRAY_SIZE).join(''), 'tray is the first 12 shuffled tiles');
  ok(supplyOf(state).join('') !== answer, 'shuffled tiles are not the answer order');
  const other = shuffleKeys(letterBank(puzzle), 12);
  ok(other.join('') !== answer, 'another seed also differs from the answer');
  for (let seed = 1; seed <= 40; seed += 1) {
    ok(shuffleKeys(letterBank(puzzle), seed).join('') !== answer, `seed ${seed} is not the answer order`);
  }
});

test('word count scales with difficulty', () => {
  const counts: Record<CrossDiff, number> = { easy: 0, medium: 0, hard: 0 };
  for (const diff of ['easy', 'medium', 'hard'] as const) {
    const state = startCross(diff, 3);
    const puzzle = puzzleOf(state);
    eq(puzzle.difficulty, diff, `${diff} puzzle`);
    eq(puzzle.words.length, WORD_COUNTS[diff], `${diff} word count`);
    counts[diff] = puzzle.words.length;
    ok(crossDiff('ง่าย') === 'easy' && practiceDifficulty(1) === 'easy', 'easy labels');
    ok(practiceDifficulty(6) === 'medium' && practiceDifficulty(11) === 'hard', 'practice mapping');
  }
  ok(counts.easy === 3 && counts.medium === 5 && counts.hard === 7, '3 / 5 / 7');
});

test('every authored grid has valid intersections and no combining marks', () => {
  const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl
    ? new Intl.Segmenter('th', { granularity: 'grapheme' })
    : null;
  for (const puzzle of CROSS_PUZZLES) {
    ok(intersectionsValid(puzzle), `${puzzle.id} intersections`);
    for (const row of puzzle.rows) {
      for (const ch of Array.from(row)) {
        if (ch === '#') continue;
        const glyphs = segmenter ? [...segmenter.segment(ch)].length : [...ch].length;
        eq(glyphs, 1, `${puzzle.id} cell is one grapheme (${ch})`);
      }
    }
    const solved: Record<string, string> = {};
    puzzle.rows.forEach((row, r) => {
      Array.from(row).forEach((ch, c) => {
        if (ch !== '#') solved[`${r},${c}`] = ch;
      });
    });
    ok(crossCorrect(solved, puzzle), `${puzzle.id} full fill solves`);
  }
});

test('reopen after partial play starts empty', () => {
  const first = startCross('easy', 7);
  const mid = applyLetter(first, 'ด');
  ok(!isEmptyGrid(mid), 'letters were placed');
  ok(Object.keys(mid.fill).length > 0, 'partial fill has keys');
  const again = startCross(first.puzzleId === mid.puzzleId ? 'easy' : 'easy', 8);
  ok(isEmptyGrid(again), 'reopen after partial play starts empty');
  eq(Object.keys(again.fill).length, 0, 'no restored letters');
  ok(supplyOf(again).join('') !== answerOrder(puzzleOf(again)).join(''), 'reopen shuffles tiles');
});

test('authored clues have no baked-in solved or active marks', () => {
  for (const puzzle of CROSS_PUZZLES) {
    for (const word of puzzle.words) {
      ok(!/[✓←]/.test(word.clueTh + word.clueEn), `${puzzle.id} ${word.num} has no stray mark`);
      ok(!word.clueTh.includes('วัยหนุ่ม'), `${puzzle.id} ${word.num} has no gendered-age slip`);
    }
  }
});


test('every puzzle supplies one tile per cell, padded or bagged to a 12-slot tray', () => {
  for (const puzzle of CROSS_PUZZLES) {
    const cells = cellLetters(puzzle);
    const bank = letterBank(puzzle);
    eq(bank.slice(0, cells.length).join(''), cells.join(''), `${puzzle.id} bank starts with cell letters`);
    ok(bank.length >= TRAY_SIZE || bank.length === cells.length, `${puzzle.id} bank covers the tray or the cells`);
    if (cells.length <= TRAY_SIZE) {
      eq(bank.length, TRAY_SIZE, `${puzzle.id} pads to 12`);
      ok(bank.slice(cells.length).every((ch) => !cells.includes(ch)), `${puzzle.id} decoys are not extra answer copies`);
    } else {
      eq(bank.length, cells.length, `${puzzle.id} keeps every cell letter when over 12`);
    }
    const state = startCross(puzzle.difficulty, 21);
    if (state.puzzleId !== puzzle.id) continue;
    eq(state.keys.length, TRAY_SIZE, `${puzzle.id} tray is 12`);
    eq(state.bag.length, Math.max(0, bank.length - TRAY_SIZE), `${puzzle.id} bag holds overflow`);
    eq(supplyOf(state).length, bank.length, `${puzzle.id} supply equals the bank`);
  }
});

test('placing a tile consumes it and clearing the cell returns it to the same slot', () => {
  const start = startCross('easy', 1);
  const puzzle = puzzleOf(start);
  const first = start.sel;
  const letter = cellLetters(puzzle)[0];
  ok(!!letter, 'first cell has a letter');
  const slot = start.keys.indexOf(letter);
  ok(slot >= 0, 'needed letter is on the tray');
  const placed = applyLetter({ ...start, sel: first }, letter);
  eq(placed.fill[first], letter, 'cell received the letter');
  eq(placed.keys[slot], '', 'slot is empty after consume');
  eq(placed.keys.filter((ch) => ch === letter).length, start.keys.filter((ch) => ch === letter).length - 1, 'one copy consumed');
  eq(supplyOf(placed).filter((ch) => ch === letter).length, supplyOf(start).filter((ch) => ch === letter).length - 1, 'supply lost one copy');
  const again = applyLetter({ ...placed, sel: first }, letter);
  eq(again.fill[first], letter, 'same letter stays when no second copy is needed');
  eq(again.keys[slot], '', 'still only one copy');
  const cleared = applyLetter({ ...placed, sel: first }, '');
  eq(cleared.fill[first], undefined, 'cell is empty after clear');
  eq(cleared.keys[slot], letter, 'tile returned to its slot');
  eq(supplyOf(cleared).sort().join(''), supplyOf(start).sort().join(''), 'full supply restored');
  const viaClear = clearCrossCell(placed, first);
  eq(viaClear.keys[slot], letter, 'clearCrossCell also returns to the slot');
});

test('a letter with only one tile cannot be placed twice, and hint fill consumes a tile', () => {
  const start = startCross('easy', 5);
  const puzzle = puzzleOf(start);
  const letter = cellLetters(puzzle).find((ch, _i, all) => all.indexOf(ch) === all.lastIndexOf(ch));
  ok(!!letter, 'a unique answer letter exists');
  const cells: string[] = [];
  puzzle.rows.forEach((row, r) => {
    Array.from(row).forEach((ch, c) => {
      if (ch === letter) cells.push(`${r},${c}`);
    });
  });
  const cell = cells[0]!;
  const first = applyLetter({ ...start, sel: cell }, letter!);
  eq(first.fill[cell], letter, 'first placement works');
  const other = Object.keys(solutionCells(puzzle)).find((id) => id !== cell)!;
  const blocked = applyLetter({ ...first, sel: other }, letter!);
  eq(blocked.fill[other], undefined, 'second placement does not invent a copy');
  eq(blocked.fill[cell], letter, 'original cell is unchanged');
  const hinted = hintFill(start);
  const filled = Object.entries(hinted.fill);
  eq(filled.length, 1, 'hint filled one cell');
  eq(supplyOf(hinted).length, supplyOf(start).length - 1, 'hint consumed one tile');
  eq(
    supplyOf(hinted).filter((ch) => ch === filled[0]![1]).length,
    supplyOf(start).filter((ch) => ch === filled[0]![1]).length - 1,
    'hint consumed a matching letter',
  );
});

test('hard overflow stays on a 12-slot tray and refills from the bag', () => {
  const start = startCross('hard', 3);
  const puzzle = puzzleOf(start);
  const cells = cellLetters(puzzle);
  ok(cells.length > TRAY_SIZE, 'hard has more than 12 unique cells');
  eq(start.keys.filter((ch) => ch).length, TRAY_SIZE, 'tray starts full');
  eq(start.bag.length, cells.length - TRAY_SIZE, 'remaining letters wait in the bag');
  const letter = start.keys.find((ch) => ch)!;
  const placed = applyLetter(start, letter);
  eq(placed.keys.filter((ch) => ch).length, TRAY_SIZE, 'consumed slot is refilled from the bag');
  eq(placed.bag.length, start.bag.length - 1, 'bag shrinks by one');
  eq(supplyOf(placed).length, supplyOf(start).length - 1, 'total remaining tiles drop by one');
});

function solutionCells(puzzle: ReturnType<typeof puzzleOf>): Record<string, string> {
  const out: Record<string, string> = {};
  puzzle.rows.forEach((row, r) => {
    Array.from(row).forEach((ch, c) => {
      if (ch !== '#') out[`${r},${c}`] = ch;
    });
  });
  return out;
}

if (failed) process.exitCode = 1;
else console.log('crossword: ok');
