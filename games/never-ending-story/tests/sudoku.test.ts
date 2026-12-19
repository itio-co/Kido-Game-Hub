// sudoku (GAME-0011 lab): variant data, solution counting, seeded generator, logical grading, hints, run state,
// profiles (code defaults without D1 rows), stars / score rule sets, events and first clear.
import { CLASSIC, boxVariant, conflicts, gridString, parseGrid, peersOf, variantErrors, type Grid } from '../src/modules/sudoku/engine.ts';
import { countSolutions, solveRandom } from '../src/modules/sudoku/solver.ts';
import { mixSeed, mulberry32, shuffle } from '../src/modules/sudoku/rng.ts';
import { TECHNIQUES, TIER_OF, grade, nextHint, solveLogically } from '../src/modules/sudoku/logic.ts';
import { DIFFICULTIES, TARGETS, generate, boardSeed } from '../src/modules/sudoku/generator.ts';
import { PACKED_BOARDS, labPuzzle, packedFrom } from '../src/modules/sudoku/boards.ts';
import { acceptHint, erase, hintsLeft, highlights, input, newRun, runFacts, select, showHint, tick, togglePencil, undo, type SudokuSettings } from '../src/modules/sudoku/game.ts';
import { SUDOKU_PROFILE_FIELDS, sudokuProfiles, settingsFor } from '../src/modules/sudoku/profiles.ts';
import { STAR_TIME_SEC, liveScore, scoreFor, starsFor } from '../src/modules/sudoku/ruleSets.ts';
import { GAME_ID, finishRun, onSudokuEvent, type SudokuEvent } from '../src/modules/sudoku/events.ts';
import { setProfileOverrides } from '../src/modules/profile/registry.ts';
import { setRuleOverrides } from '../src/modules/rules/registry.ts';
import { peekFirstClearPage, setFirstClearStore, takeFirstClearPage, type FirstClearStore } from '../src/modules/minigame-core/firstClear.ts';
import { cardListed, cardUnlocked, isGodOnlyLab } from '../src/modules/event-core/practiceUnlock.ts';
declare const process: { exitCode?: number; getBuiltinModule(id: 'node:fs'): { readFileSync(p: URL, enc?: 'utf8'): any } };
const { readFileSync } = process.getBuiltinModule('node:fs');
// compiled to .test-out/tests/ (two levels up); run directly with --experimental-strip-types it is one level up
const read = (rel: string) => { try { return JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8')); } catch { return JSON.parse(readFileSync(new URL(rel.slice(3), import.meta.url), 'utf8')); } };

let failed = 0;
function test(name: string, fn: () => void): void {
  try { fn(); console.log('ok ' + name); } catch (e) { failed++; console.error('FAIL ' + name + ': ' + (e as Error).message); }
}
function ok(c: boolean, msg: string): void { if (!c) throw new Error(msg); }
function eq<T>(a: T, b: T, msg: string): void { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(msg + ': ' + JSON.stringify(a) + ' !== ' + JSON.stringify(b)); }

// A known puzzle with one solution (singles only) and its answer.
const EASY = '530070000600195000098000060800060003400803001700020006060000280000419005000080079';
const EASY_SOL = '534678912672195348198342567859761423426853791713924856961537284287419635345286179';

test('classic variant: 9x9, 27 units of 9, 20 peers per cell, no errors', () => {
  eq(CLASSIC.size, 9, 'size');
  eq(CLASSIC.units.length, 27, 'units');
  ok(CLASSIC.units.every((u) => u.cells.length === 9), 'unit size');
  ok(peersOf(CLASSIC).every((p) => p.length === 20), '20 peers');
  eq(variantErrors(CLASSIC), [], 'no errors');
  eq(CLASSIC.regions.length, 9, '9 boxes drawn');
});

test('variant data: a 4x4 and a 6x6 come from the same builder; bad units are reported', () => {
  const v4 = boxVariant({ id: 'mini4', size: 4, boxW: 2, boxH: 2 });
  eq(v4.units.length, 12, '4x4 units');
  eq(variantErrors(v4), [], '4x4 ok');
  const v6 = boxVariant({ id: 'mini6', size: 6, boxW: 3, boxH: 2 });
  eq(variantErrors(v6), [], '6x6 ok');
  ok(peersOf(v6).every((p) => p.length === 5 + 5 + 2), '6x6 peers');
  const bad = { ...v4, units: [...v4.units, { kind: 'extra', cells: [0, 1, 2] }] };
  ok(variantErrors(bad).length > 0, 'short unit reported');
  const sym = boxVariant({ id: 'pics', size: 4, boxW: 2, boxH: 2, symbols: ['A', 'B', 'C', 'D'] });
  eq(sym.symbols, ['A', 'B', 'C', 'D'], 'symbols are data');
});

test('grid parse / print and conflicts', () => {
  const g = parseGrid(EASY);
  eq(g.length, 81, 'length');
  eq(gridString(g), EASY, 'round trip');
  eq([...conflicts(CLASSIC, g)], [], 'puzzle has no conflicts');
  const bad = g.slice(); bad[2] = 5; // 5 already at r0c0
  eq([...conflicts(CLASSIC, bad)].sort((a, b) => a - b), [0, 2], 'row duplicate');
});

test('countSolutions: unique puzzle = 1, emptied puzzle >= 2, contradiction = 0', () => {
  eq(countSolutions(CLASSIC, parseGrid(EASY)).count, 1, 'unique');
  const loose = parseGrid(EASY); for (let i = 0; i < 30; i++) loose[i] = 0;
  eq(countSolutions(CLASSIC, loose, 2).count, 2, 'stops at the limit');
  const broken = parseGrid(EASY); broken[2] = 5;
  eq(countSolutions(CLASSIC, broken).count, 0, 'no solution');
  const r = countSolutions(CLASSIC, parseGrid(EASY), 2);
  ok(r.complete, 'finished inside the budget');
});

test('solveRandom: seeded full grids are valid and repeatable', () => {
  const a = solveRandom(CLASSIC, mulberry32(7))!;
  const b = solveRandom(CLASSIC, mulberry32(7))!;
  const c = solveRandom(CLASSIC, mulberry32(8))!;
  ok(a.every((x) => x >= 1 && x <= 9), 'full');
  eq([...conflicts(CLASSIC, a)], [], 'valid');
  eq(a, b, 'same seed, same grid');
  ok(gridString(a) !== gridString(c), 'other seed, other grid');
  const v4 = boxVariant({ id: 'mini4', size: 4, boxW: 2, boxH: 2 });
  const s4 = solveRandom(v4, mulberry32(1))!;
  eq([...conflicts(v4, s4)], [], 'works on 4x4 data');
});

test('logic: singles solve the easy puzzle; tiers follow the GDP table', () => {
  const r = solveLogically(CLASSIC, parseGrid(EASY));
  ok(r.solved, 'solved');
  eq(gridString(r.grid), EASY_SOL, 'right answer');
  ok(r.hardest === 'nakedSingle' || r.hardest === 'hiddenSingle', 'singles only');
  eq(grade(CLASSIC, parseGrid(EASY)), 'easy', 'graded easy');
  eq(TIER_OF.nakedSingle, 'easy', 'single → easy');
  eq(TIER_OF.lockedCandidates, 'normal', 'pointing → normal');
  eq(TIER_OF.nakedPair, 'normal', 'pair → normal');
  eq(TIER_OF.nakedTriple, 'hard', 'triple → hard');
  eq(TIER_OF.xWing, 'hard', 'x-wing → hard');
  eq(TIER_OF.swordfish, 'hard', 'swordfish → hard (owner answer 5)');
  eq(TIER_OF.xyWing, 'hard', 'xy-wing → hard (owner answer 5)');
  eq(TECHNIQUES.slice(-2), ['swordfish', 'xyWing'], 'swordfish and xy-wing are the hardest techniques tried');
});

test('logic: swordfish / xy-wing let harder boards be solved and graded hard; boards beyond them stay ungraded', () => {
  let harder = 0, beyond = 0;
  for (let n = 1; n <= 60; n++) {
    const p = labPuzzle('hard', n);
    const r = solveLogically(CLASSIC, p.givens);
    ok(r.solved, 'hard board ' + n + ' solved by the logical solver');
    eq(grade(CLASSIC, p.givens), 'hard', 'hard board ' + n + ' graded hard');
    if (r.steps.some((st) => st.technique === 'swordfish' || st.technique === 'xyWing')) harder++;
  }
  ok(harder > 0, 'some packed hard boards need swordfish / xy-wing (' + harder + ')');
  // minimal boards that none of the techniques finish are not graded (rejected by the generator)
  for (let k = 0; k < 80 && beyond === 0; k++) {
    const rng = mulberry32(mixSeed(777, k));
    const sol = solveRandom(CLASSIC, rng)!;
    const g = sol.slice();
    for (const c of shuffle(rng, [...g.keys()])) { const keep = g[c]; g[c] = 0; if (countSolutions(CLASSIC, g, 2).count !== 1) g[c] = keep; }
    if (!solveLogically(CLASSIC, g).solved) { beyond++; eq(grade(CLASSIC, g), null, 'beyond swordfish / xy-wing → no grade'); }
  }
  ok(beyond > 0, 'found a board beyond the techniques');
});

test('generator: every difficulty gives a unique board, in the clue range, graded to its difficulty, same seed = same board', () => {
  for (const d of DIFFICULTIES) {
    for (const n of [1, 2]) {
      const p = labPuzzle(d, n);
      eq(p.attempts, packedFrom(d, n) + 1, d + ' board ' + n + ': stored attempt hits first time');
      eq(countSolutions(CLASSIC, p.givens).count, 1, d + ' unique');
      const clues = p.givens.filter((x) => x).length;
      ok(clues >= TARGETS[d].min && clues <= TARGETS[d].max, d + ' clues ' + clues);
      eq(p.difficulty, d, 'difficulty kept');
      eq(grade(CLASSIC, p.givens), d, d + ' graded');
      eq(p.variant, 'classic', 'variant field');
      eq([...conflicts(CLASSIC, p.solution)], [], 'solution valid');
      ok(p.givens.every((x, i) => !x || x === p.solution[i]), 'givens agree with the solution');
      const again = generate(CLASSIC, boardSeed(d, n), d, packedFrom(d, n));
      eq(gridString(again.givens), gridString(p.givens), d + ' deterministic');
    }
  }
});

test('board pack: 100 lab boards per difficulty; a stored attempt is the first that fits (spot check)', () => {
  eq(PACKED_BOARDS, 100, 'count');
  for (const d of DIFFICULTIES) for (const n of [3, 50, 100]) {
    const from = packedFrom(d, n);
    const p = generate(CLASSIC, boardSeed(d, n), d, from, 1);
    eq(p.attempts, from + 1, d + ' ' + n);
  }
  ok(boardSeed('easy', 1) !== boardSeed('normal', 1), 'difficulties use different seeds');
});

test('hint: points at a cell with the reason, never fills; uses only correct entries', () => {
  const g = parseGrid(EASY);
  const sol = parseGrid(EASY_SOL);
  const h = nextHint(CLASSIC, g, sol)!;
  ok(h && g[h.cell] === 0, 'an empty cell');
  eq(h.value, sol[h.cell], 'the right number');
  ok(h.technique === 'nakedSingle' || h.technique === 'hiddenSingle', 'a single on an easy board');
  ok(h.cells.length > 0, 'related cells to highlight');
  eq(gridString(g), EASY, 'board unchanged');
  const wrong = g.slice(); wrong[2] = 1; // a wrong entry
  const h2 = nextHint(CLASSIC, wrong, sol)!;
  eq(h2.value, sol[h2.cell], 'still right with a wrong entry on the board');
});

test('hints walk a normal and a hard board to the end, always with a reason (never just the answer)', () => {
  for (const d of ['normal', 'hard'] as const) {
    const p = labPuzzle(d, 1);
    const g = p.givens.slice();
    const vias = new Set<string>();
    for (let guard = 0; guard < 81; guard++) {
      const h = nextHint(CLASSIC, g, p.solution);
      if (!h) break;
      ok(h.technique !== 'answer', d + ': hint has a technique');
      eq(h.value, p.solution[h.cell], d + ': right value');
      h.via.forEach((x) => vias.add(x));
      g[h.cell] = h.value;
    }
    eq(gridString(g), gridString(p.solution), d + ': hints finish the board');
    ok(vias.size > 0, d + ': some hint needed a harder technique first');
  }
});

const EASY_SET: SudokuSettings = settingsFor('easy').values;
const NORMAL: SudokuSettings = settingsFor('normal').values;
const HARD: SudokuSettings = settingsFor('hard').values;
const puzzle = { seed: 1, difficulty: 'easy' as const, variant: 'classic', givens: parseGrid(EASY), solution: parseGrid(EASY_SOL) };

test('profiles: code defaults per difficulty work with no stored rows (migration 029 not applied)', () => {
  setProfileOverrides({});
  eq(settingsFor('easy').id, 'sudoku-easy', 'easy profile');
  eq(settingsFor('normal').id, 'sudoku-normal', 'normal profile');
  eq(settingsFor('hard').id, 'sudoku-hard', 'hard profile');
  eq(EASY_SET.mistakesAllowed, 'off', 'easy never fails');
  eq(EASY_SET.maxHints, null, 'easy unlimited hints');
  eq(EASY_SET.conflictHighlight, true, 'easy conflict highlight');
  eq([NORMAL.mistakesAllowed, NORMAL.maxHints], ['5', null], 'normal 5 mistakes / unlimited hints (owner answer 4)');
  eq([HARD.mistakesAllowed, HARD.maxHints, HARD.conflictHighlight], ['3', null, false], 'hard 3 / unlimited hints / no conflict highlight');
  for (const s of [EASY_SET, NORMAL, HARD]) {
    eq([s.unitHighlight, s.pencil, s.autoEraseNotes, s.undo, s.timeLimitSec], [true, true, true, true, 1200], 'helpers on, 20 min (owner answer 3)');
    eq(s.maxHints, null, 'unlimited hints stored as null');
  }
  eq(sudokuProfiles.list().find((p) => p.id === 'sudoku-normal')?.label, { th: 'ปานกลาง', en: 'Normal' }, 'normal profile label ปานกลาง (owner answer 7)');
  ok([EASY_SET, NORMAL, HARD].every((s) => s.timer === 'countUp' && s.countMistake === 'wrongNumber'), 'count-up, wrongNumber');
  const ids = SUDOKU_PROFILE_FIELDS.map((f) => f.id);
  eq(ids, ['mistakesAllowed', 'countMistake', 'timer', 'timeLimitSec', 'conflictHighlight', 'sameNumberHighlight', 'unitHighlight', 'pencil', 'autoEraseNotes', 'undo', 'maxHints'], 'schema fields');
  eq(sudokuProfiles.list().map((p) => p.id), ['sudoku-easy', 'sudoku-normal', 'sudoku-hard'], 'three defaults');
  eq(settingsFor('normal', 'sudoku-hard').id, 'sudoku-hard', 'lab can pick a profile');
  eq(settingsFor('normal', 'nope').id, 'sudoku-normal', 'unknown pick → difficulty default');
  // God override (stored row) changes the values; a bad stored field is dropped.
  setProfileOverrides({ 'lab:sudoku:sudoku-normal': { values: { maxHints: 7, timer: 'bogus' } } });
  eq(settingsFor('normal').values.maxHints, 7, 'override applied');
  eq(settingsFor('normal').values.timer, 'countUp', 'bad field dropped');
  setProfileOverrides({});
});

test('run: wrongNumber counts mistakes, undo keeps them, loss at the limit', () => {
  let r = newRun(puzzle, NORMAL);
  const empty = r.values.findIndex((x) => x === 0);
  r = select(r, empty);
  const wrongDigit = (puzzle.solution[empty] % 9) + 1;
  r = input(r, NORMAL, wrongDigit);
  eq(r.mistakes, 1, 'one mistake');
  eq(r.values[empty], wrongDigit, 'wrong number stays on the board');
  r = undo(r, NORMAL);
  eq(r.values[empty], 0, 'undo clears it');
  eq(r.mistakes, 1, 'undo does not refund the mistake');
  for (let i = 0; i < 4; i++) { r = input(r, NORMAL, wrongDigit); r = erase(r); }
  eq(r.mistakes, 5, 'five mistakes');
  eq(r.status, 'lost', 'lost at mistakesAllowed');
  eq(r.lostBy, 'mistakes', 'reason');
  const after = input(r, NORMAL, puzzle.solution[empty]);
  eq(after, r, 'no input after the end');
});

test('run: conflict mode counts only duplicates; easy (off) never loses', () => {
  const conflictSet = { ...NORMAL, countMistake: 'conflict' as const };
  let r = newRun(puzzle, conflictSet);
  const empty = r.values.findIndex((x) => x === 0); // r0c2, row has 5,3,7
  r = select(r, empty);
  const free = [1, 2, 4, 6, 8, 9].find((d) => d !== puzzle.solution[empty] && !peersOf(CLASSIC)[empty].some((p) => r.values[p] === d))!;
  if (free) { r = input(r, conflictSet, free); eq(r.mistakes, 0, 'wrong but no duplicate → not counted'); r = erase(r); }
  r = input(r, conflictSet, 5);
  eq(r.mistakes, 1, 'duplicate counted');
  let e = newRun(puzzle, EASY_SET);
  e = select(e, empty);
  for (let i = 0; i < 12; i++) { e = input(e, EASY_SET, 5); e = erase(e); }
  eq(e.status, 'play', 'easy never fails');
  eq(e.mistakes, 12, 'still counted');
});

test('run: givens are locked, pencil notes, auto-erase notes, erase', () => {
  let r = newRun(puzzle, NORMAL);
  r = select(r, 0);
  r = input(r, NORMAL, 1);
  eq(r.values[0], 5, 'given cannot change');
  const a = 2; // r0c2 empty
  const peer = 3; // r0c3 empty, same row
  r = select(r, peer); r = togglePencil(r, NORMAL); r = input(r, NORMAL, 4); r = input(r, NORMAL, 9);
  ok((r.notes[peer] & (1 << 4)) !== 0 && (r.notes[peer] & (1 << 9)) !== 0, 'notes set');
  r = input(r, NORMAL, 9); ok((r.notes[peer] & (1 << 9)) === 0, 'note toggled off');
  r = togglePencil(r, NORMAL);
  r = select(r, a); r = input(r, NORMAL, 4); // solution[2] = 4
  eq(r.values[a], 4, 'placed');
  ok((r.notes[peer] & (1 << 4)) === 0, 'auto-erased the peer note');
  r = erase(r); eq(r.values[a], 0, 'erased');
  const noPencil = { ...NORMAL, pencil: false };
  let q = select(newRun(puzzle, noPencil), a); q = togglePencil(q, noPencil);
  eq(q.pencil, false, 'pencil off in the profile');
});

test('run: win when the board is full and right; time and count-down loss', () => {
  let r = newRun(puzzle, EASY_SET);
  r = tick(r, EASY_SET, 65_000);
  puzzle.givens.forEach((g, i) => { if (!g) { r = select(r, i); r = input(r, EASY_SET, puzzle.solution[i]); } });
  eq(r.status, 'won', 'won');
  eq(Math.round(r.elapsedMs / 1000), 65, 'time kept');
  const cd = { ...NORMAL, timer: 'countDown' as const, timeLimitSec: 60 };
  let c = tick(newRun(puzzle, cd), cd, 61_000);
  eq([c.status, c.lostBy], ['lost', 'time'], 'count-down loss');
  const up = tick(newRun(puzzle, NORMAL), NORMAL, 9_999_000);
  eq(up.status, 'play', 'count-up never times out');
});

test('hint flow: show counts hintsShown, cancel is free, accept fills and counts 1, maxHints caps', () => {
  let r = newRun(puzzle, HARD);
  eq(hintsLeft(r, HARD), Infinity, 'hard unlimited (owner answer 4)');
  const CAP1: SudokuSettings = { ...HARD, maxHints: 1 };
  const s = showHint(r, CAP1)!;
  ok(s.hint && s.run.hintsShown === 1, 'shown');
  eq(s.run.hintsUsed, 0, 'showing is not using');
  r = s.run; // cancel = keep the run as it is
  eq(r.values[s.hint.cell], 0, 'not filled');
  r = acceptHint(r, CAP1, s.hint);
  eq(r.values[s.hint.cell], puzzle.solution[s.hint.cell], 'accept fills');
  eq([r.hintsUsed, r.mistakes], [1, 0], 'counts one hint, no mistake');
  eq(showHint(r, CAP1), null, 'no hints left when the profile caps them');
  ok(showHint(r, HARD) !== null, 'no cap: hints stay available');
  eq(hintsLeft(newRun(puzzle, EASY_SET), EASY_SET), Infinity, 'easy unlimited');
});

test('highlights follow the profile switches', () => {
  let r = select(newRun(puzzle, NORMAL), 2);
  let h = highlights(r, NORMAL);
  ok(h.unit.has(0) && h.unit.has(20), 'row and box of the selected cell');
  r = select(r, 0);
  h = highlights(r, NORMAL);
  ok(h.same.size > 1, 'same number (5)');
  const off = { ...NORMAL, unitHighlight: false, sameNumberHighlight: false, conflictHighlight: false };
  const r2 = input(select(r, 2), off, 5);
  const h2 = highlights(r2, off);
  eq([h2.unit.size, h2.same.size, h2.conflict.size], [0, 0, 0], 'all off');
  const h3 = highlights(r2, NORMAL);
  ok(h3.conflict.has(2) && h3.conflict.has(0), 'conflict on');
});

test('stars and score rule sets: GDP defaults, per difficulty, God override', () => {
  setRuleOverrides({});
  const base = { won: true, timeSec: 100, mistakes: 0, hintsUsed: 0, hintsShown: 0, difficulty: 'easy', profile: 'sudoku-easy', variant: 'classic' };
  eq(starsFor(base), 3, '3 stars');
  eq(starsFor({ ...base, timeSec: STAR_TIME_SEC.easy + 1 }), 2, 'over time → 2');
  eq(starsFor({ ...base, hintsUsed: 1, mistakes: 2 }), 2, '1 hint 2 mistakes → 2');
  eq(starsFor({ ...base, hintsUsed: 2 }), 1, 'more → 1');
  eq(starsFor({ ...base, mistakes: 3 }), 1, '3 mistakes → 1');
  eq(starsFor({ ...base, won: false }), 0, 'loss → 0');
  eq(starsFor({ ...base, difficulty: 'hard', timeSec: STAR_TIME_SEC.easy + 1 }), 3, 'hard has a longer time');
  ok(scoreFor(base) > scoreFor({ ...base, mistakes: 2, hintsUsed: 1 }), 'penalties lower the score');
  eq(scoreFor({ ...base, won: false }), 0, 'loss → 0');
  ok(scoreFor({ ...base, timeSec: 99_999 }) === 0, 'never below 0');
  // owner answer 2: base 1000/2000/3000 − 1/s − 50/mistake − 100/hint
  eq(scoreFor({ ...base, timeSec: 100 }), 900, 'easy 1000 − 100 s');
  eq(scoreFor({ ...base, difficulty: 'normal', timeSec: 100, mistakes: 2, hintsUsed: 1 }), 1700, 'normal 2000 − 100 − 100 − 100');
  eq(scoreFor({ ...base, difficulty: 'hard', timeSec: 300, mistakes: 1, hintsUsed: 2 }), 2450, 'hard 3000 − 300 − 50 − 200');
  eq(scoreFor({ ...base, hintsShown: 5 }), 900, 'shown-then-cancelled hints cost nothing (owner answer 9)');
  eq(liveScore({ ...base, won: false, timeSec: 50 }), 950, 'HUD score while playing counts as if won');
  eq(STAR_TIME_SEC, { easy: 600, normal: 900, hard: 1500 }, 'owner answer 1');
  setRuleOverrides({ 'sudoku:stars@easy': { rules: [{ when: { metric: 'won', op: '==', value: true }, then: 1 }], otherwise: 0 } });
  eq(starsFor(base), 1, 'God override applies');
  setRuleOverrides({});
  const facts = runFacts(newRun(puzzle, NORMAL), 'sudoku-normal');
  eq(Object.keys(facts).sort(), ['difficulty', 'hintsShown', 'hintsUsed', 'mistakes', 'profile', 'timeSec', 'variant', 'won'], 'GDP facts');
});

test('events: run_finished every run, first_clear on the first win, recordClear through minigame-core', () => {
  const seen = new Set<string>();
  const store: FirstClearStore = { has: (id) => seen.has(id), add: (g) => { seen.add(g.achievementId); } };
  setFirstClearStore(store);
  const events: SudokuEvent[] = [];
  const off = onSudokuEvent((e) => events.push(e));
  const base = { won: false, timeSec: 10, mistakes: 3, hintsUsed: 0, hintsShown: 0, difficulty: 'hard', profile: 'sudoku-hard', variant: 'classic' };
  const lost = finishRun(base);
  eq([lost.stars, events.map((e) => e.type)], [0, ['sudoku.run_finished']], 'a loss: no first clear');
  const won = finishRun({ ...base, won: true, mistakes: 0 });
  eq(events.map((e) => e.type), ['sudoku.run_finished', 'sudoku.run_finished', 'sudoku.first_clear'], 'first win');
  ok(won.firstClear && seen.has('first-clear:sudoku'), 'achievement first-clear:sudoku recorded');
  ok(peekFirstClearPage() !== null, 'first-clear page queued'); takeFirstClearPage();
  finishRun({ ...base, won: true });
  eq(events.filter((e) => e.type === 'sudoku.first_clear').length, 1, 'only once');
  eq(GAME_ID, 'sudoku', 'game id');
  off(); setFirstClearStore(null);
});

test('practice menu: sudoku is a GOD-only lab card on the practice list', () => {
  const flow = read('../../public/data/case-flow.json') as { practice: { id: string; game: string; slug: string; title: string; titleEn: string; route?: string; group: string; caseNo: string; future: boolean; icon: string }[] };
  const cards = flow.practice.filter((g) => g.game === 'sudoku');
  eq(cards.length, 1, 'one sudoku card');
  const card = cards[0]!;
  eq(card.slug, 'flow/practice/sudoku', 'slug');
  eq(card.route, '#/play/sudoku', 'opens the lab route');
  eq(card.title, 'ซูโดกุ', 'Thai title');
  eq(card.titleEn, 'Sudoku', 'English title');
  eq(card.group, 'logic', 'logic group');
  eq(card.caseNo, 'lab', 'lab case');
  eq(card.future, false, 'playable');
  eq(card.icon, '🔢', 'icon');
  eq(new Set(flow.practice.map((g) => g.id)).size, flow.practice.length, 'practice ids stay unique');
  const isLab = (id: string) => id === 'sudoku';
  const player = { played: [] as string[], achievements: [] as string[] };
  const god = { played: [] as string[], achievements: [] as string[], god: true };
  const menu = { game: card.game, slug: card.slug, future: card.future };
  ok(isGodOnlyLab('sudoku', isLab), 'GOD-only lab');
  ok(!cardListed(menu, player, isLab) && !cardUnlocked(menu, player, isLab), 'hidden from players');
  ok(cardListed(menu, god, isLab) && cardUnlocked(menu, god, isLab), 'listed and open for GOD');
  ok(!cardListed(menu, { ...god, god: false }, isLab), 'hidden when GOD is not active');
});

test('module: lab tag, version 0.1.0, locales match', () => {
  const mod = read('../../src/modules/sudoku/module.json');
  eq([mod.id, mod.version, mod.tags.isLab], ['sudoku', '0.1.0', true], 'manifest');
  const th = read('../../src/modules/sudoku/locales/th.json');
  const en = read('../../src/modules/sudoku/locales/en.json');
  eq(Object.keys(th).sort(), Object.keys(en).sort(), 'same keys');
  ok(Object.keys(th).every((k) => k.startsWith('sudoku.')), 'prefixed');
  eq(th['sudoku.diff.normal'], 'ปานกลาง', 'normal shows ปานกลาง (owner answer 7)');
});

if (failed) { console.error(failed + ' failed'); process.exitCode = 1; }
