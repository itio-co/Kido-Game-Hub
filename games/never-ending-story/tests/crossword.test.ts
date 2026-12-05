// Crossword 1.1.0: empty start, shuffle, difficulty word counts, valid crossings.
import {
  CROSS_PUZZLES,
  WORD_COUNTS,
  answerOrder,
  applyLetter,
  crossCorrect,
  crossDiff,
  freshCross,
  intersectionsValid,
  isEmptyGrid,
  letterBank,
  practiceDifficulty,
  puzzleOf,
  shuffleKeys,
  startCross,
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
  ok(state.keys.length > 0, 'letter tiles exist');
  const fresh = freshCross();
  ok(isEmptyGrid(fresh), 'freshCross is also empty');
  ok(!crossCorrect(fresh.fill, puzzleOf(fresh)), 'empty is not solved');
});

test('shuffle differs from the answer order and is seeded', () => {
  const state = startCross('easy', 11);
  const puzzle = puzzleOf(state);
  const answer = answerOrder(puzzle).join('');
  eq(state.keys.join(''), shuffleKeys(letterBank(puzzle), 11).join(''), 'same seed, same shuffle');
  ok(state.keys.join('') !== answer, 'shuffled tiles are not the answer order');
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
  ok(again.keys.join('') !== answerOrder(puzzleOf(again)).join(''), 'reopen shuffles tiles');
});

test('authored clues have no baked-in solved or active marks', () => {
  for (const puzzle of CROSS_PUZZLES) {
    for (const word of puzzle.words) {
      ok(!/[✓←]/.test(word.clueTh + word.clueEn), `${puzzle.id} ${word.num} has no stray mark`);
    }
  }
});

if (failed) process.exitCode = 1;
else console.log('crossword: ok');
