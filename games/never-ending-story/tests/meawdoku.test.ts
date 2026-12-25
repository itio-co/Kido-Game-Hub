// meawdoku (GAME-0014 lab): unique boards, seeded generator, logical grading, hints, tap/drag/lives,
// profiles, stars / score, events, first clear, and Web Audio preload.
import { TUTORIAL_CATS, TUTORIAL_REGIONS, placementErrors, regionErrors, touches } from '../src/modules/meawdoku/engine.ts';
import { countSolutions } from '../src/modules/meawdoku/solver.ts';
import { TECHNIQUES, TIER_OF, grade, nextHint, solveLogically } from '../src/modules/meawdoku/logic.ts';
import { DIFFICULTIES, SIZE, boardSeed, generate, tutorialPuzzle } from '../src/modules/meawdoku/generator.ts';
import { PACKED_BOARDS, labPuzzle, packedFrom } from '../src/modules/meawdoku/boards.ts';
import { findHint, solveByHints } from '../src/modules/meawdoku/hintEngine.ts';
import { TAP_MS, acceptHint, autoX, clearX, dragX, erase, highlights, hintsLeft, newRun, placeCat, runFacts, select, showHint, tick, toggleX, undo, type MeawdokuSettings } from '../src/modules/meawdoku/game.ts';
import { MEAWDOKU_PROFILE_FIELDS, meawdokuProfiles, settingsFor } from '../src/modules/meawdoku/profiles.ts';
import { STAR_TIME_SEC, liveScore, formatScore, scoreBreakdownFor, scoreFor, starsFor, timeBonusFor, timeBonusTierFor } from '../src/modules/meawdoku/ruleSets.ts';
import { GAME_ID, finishRun, onMeawdokuEvent, type MeawdokuEvent } from '../src/modules/meawdoku/events.ts';
import { MOTION, dur, motionOn } from '../src/modules/meawdoku/motion.ts';
import { preloadSfx, sfxEnabled, sfxPrepared } from '../src/modules/meawdoku/sfx.ts';
import { setProfileOverrides } from '../src/modules/profile/registry.ts';
import { setRuleOverrides } from '../src/modules/rules/registry.ts';
import { peekFirstClearPage, setFirstClearStore, takeFirstClearPage, type FirstClearStore } from '../src/modules/minigame-core/firstClear.ts';
import { cardListed, cardUnlocked, isGodOnlyLab } from '../src/modules/event-core/practiceUnlock.ts';

declare const process: { exitCode?: number; getBuiltinModule(id: 'node:fs'): { readFileSync(p: URL, enc?: 'utf8'): string } };
const { readFileSync } = process.getBuiltinModule('node:fs');
const readText = (rel: string) => { try { return readFileSync(new URL(rel, import.meta.url), 'utf8'); } catch { return readFileSync(new URL(rel.slice(3), import.meta.url), 'utf8'); } };
const read = (rel: string) => { try { return JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8')); } catch { return JSON.parse(readFileSync(new URL(rel.slice(3), import.meta.url), 'utf8')); } };

let failed = 0;
function test(name: string, fn: () => void): void {
  try { fn(); console.log('ok ' + name); } catch (e) { failed++; console.error('FAIL ' + name + ': ' + (e as Error).message); }
}
function ok(c: boolean, msg: string): void { if (!c) throw new Error(msg); }
function eq<T>(a: T, b: T, msg: string): void { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(msg + ': ' + JSON.stringify(a) + ' !== ' + JSON.stringify(b)); }

test('tutorial 4x4: connected regions, one solution, solved by singles', () => {
  eq(regionErrors(4, TUTORIAL_REGIONS), [], 'regions');
  eq(placementErrors(4, TUTORIAL_REGIONS, TUTORIAL_CATS), [], 'cats');
  const counted = countSolutions(4, TUTORIAL_REGIONS, 2);
  eq(counted.count, 1, 'unique');
  eq(counted.solution, [...TUTORIAL_CATS], 'the lesson solution');
  const solved = solveLogically(4, TUTORIAL_REGIONS);
  ok(solved.solved && solved.hardest === 'single', 'singles finish the lesson');
  eq(solved.cats, [...TUTORIAL_CATS], 'logic agrees');
  ok(!touches(4, 1, 7), 'first two cats do not touch');
});

test('logic tiers match the GDP table', () => {
  eq(TIER_OF.single, 'easy', 'single → easy');
  eq(TIER_OF.regionInLine, 'normal', 'region in a line → normal');
  eq(TIER_OF.lineInRegion, 'normal', 'line in a region → normal');
  eq(TIER_OF.regionSet, 'hard', 'region set → hard');
  eq(TIER_OF.lineSet, 'hard', 'line set → hard');
  eq(TIER_OF.contradiction, 'hard', 'contradiction → hard');
  eq(TECHNIQUES[0], 'single', 'singles are tried first');
  eq(SIZE, { easy: 6, normal: 8, hard: 10 }, 'sizes');
});

test('generator: every difficulty is unique, graded, and repeatable from the stored attempt', () => {
  for (const d of DIFFICULTIES) {
    for (const n of [1, 2]) {
      const p = labPuzzle(d, n);
      eq(p.attempts, packedFrom(d, n) + 1, d + ' board ' + n + ' hits the stored attempt');
      eq(p.size, SIZE[d], 'size');
      eq(regionErrors(p.size, p.regions), [], d + ' regions');
      eq(placementErrors(p.size, p.regions, p.solution), [], d + ' solution');
      eq(countSolutions(p.size, p.regions, 2).count, 1, d + ' unique');
      eq(grade(p.size, p.regions), d, d + ' graded');
      const again = generate(boardSeed(d, n), d, packedFrom(d, n), 1);
      eq(again.regions, p.regions, d + ' same regions');
      eq(again.solution, p.solution, d + ' same cats');
    }
  }
});

test('board pack: 100 lab boards per difficulty; a stored attempt is the first that fits', () => {
  eq(PACKED_BOARDS, 100, 'count');
  for (const d of DIFFICULTIES) for (const n of [3, 50, 100]) {
    const from = packedFrom(d, n);
    const p = generate(boardSeed(d, n), d, from, 1);
    eq(p.attempts, from + 1, d + ' ' + n);
    eq(grade(p.size, p.regions), d, d + ' ' + n + ' grade');
  }
  ok(boardSeed('easy', 1) !== boardSeed('normal', 1), 'difficulties use different seeds');
});

test('hints walk a normal and a hard board to the cats, always with a technique', () => {
  for (const d of ['normal', 'hard'] as const) {
    const p = labPuzzle(d, 1);
    const cats = Array(p.size).fill(-1);
    const ruled = Array(p.size * p.size).fill(0);
    const seen = new Set<string>();
    for (let guard = 0; guard < p.size * p.size; guard++) {
      const h = nextHint(p.size, p.regions, cats, ruled);
      if (!h) break;
      seen.add(h.technique);
      ok(h.cells.length > 0, 'cells to show');
      if (h.kind === 'cat') {
        eq(p.solution[Math.floor(h.cell / p.size)], h.cell % p.size, d + ' cat is right');
        cats[Math.floor(h.cell / p.size)] = h.cell % p.size;
      } else for (const c of h.cells) ruled[c] = 1;
    }
    eq(cats, p.solution, d + ' hints finish the board');
    ok([...seen].some((t) => t !== 'single'), d + ' needed more than a single');
  }
});

const EASY = settingsFor('easy').values;
const NORMAL = settingsFor('normal').values;
const HARD = settingsFor('hard').values;
const lesson = { ...tutorialPuzzle(), board: 0, tutorial: true };

test('profiles: code defaults per difficulty, 3 lives, hamdoku, auto-X off, unlimited hints', () => {
  setProfileOverrides({});
  eq(settingsFor('easy').id, 'meawdoku-easy', 'easy profile');
  eq(settingsFor('normal').id, 'meawdoku-normal', 'normal profile');
  eq(settingsFor('hard').id, 'meawdoku-hard', 'hard profile');
  for (const s of [EASY, NORMAL, HARD]) {
    eq(s.lives, '3', '3 mackerel');
    eq(s.controls, 'hamdoku', 'hamdoku controls');
    eq(s.autoX, false, 'auto-X off until pressed');
    eq(s.maxHints, s === EASY ? 5 : s === NORMAL ? 3 : 2, 'hint quota 5 / 3 / 2');
    eq([s.regionHighlight, s.regionPatterns, s.showRegionBorders, s.undo, s.animations, s.sound, s.haptics], [true, false, false, true, true, true, false], 'helpers');
    eq(s.timer, 'countUp', 'count up');
  }
  eq(meawdokuProfiles.list().find((p) => p.id === 'meawdoku-normal')?.label, { th: 'ปานกลาง', en: 'Normal' }, 'ปานกลาง');
  eq(MEAWDOKU_PROFILE_FIELDS.map((f) => f.id), ['lives', 'controls', 'timer', 'autoX', 'regionHighlight', 'regionPatterns', 'showRegionBorders', 'undo', 'maxHints', 'animations', 'sound', 'haptics', 'timeBonus'], 'schema');
  eq(settingsFor('normal', 'meawdoku-hard').id, 'meawdoku-hard', 'lab can pick a profile');
  eq(settingsFor('normal', 'nope').id, 'meawdoku-normal', 'unknown pick falls back');
  setProfileOverrides({ 'lab:meawdoku:meawdoku-normal': { values: { maxHints: 2, timer: 'bogus' } } });
  eq(settingsFor('normal').values.maxHints, 2, 'override applied');
  eq(settingsFor('normal').values.timer, 'countUp', 'bad field dropped');
  setProfileOverrides({});
  eq(TAP_MS, 250, 'double-tap window');
});

test('run: X is not a mistake, a wrong cat costs a life and becomes X, undo keeps the life lost', () => {
  let r = select(newRun(lesson), 0);
  r = toggleX(r);
  eq([r.marks[0], r.mistakes, r.status], [1, 0, 'play'], 'X is free');
  r = toggleX(r);
  eq(r.marks[0], 0, 'tap again clears X');
  r = placeCat(r, NORMAL, 0);
  eq([r.marks[0], r.mistakes], [1, 1], 'wrong cat becomes X and costs a life');
  r = undo(r, NORMAL);
  eq(r.marks[0], 0, 'undo removes the X');
  eq(r.mistakes, 1, 'undo does not give the life back');
  r = placeCat(select(r, 0), NORMAL, 0);
  r = placeCat(r, NORMAL, 0);
  eq([r.mistakes, r.status, r.lostBy], [3, 'lost', 'lives'], 'lost when the third life goes');
  eq(placeCat(r, NORMAL, 0), r, 'no more moves after the loss');
});

test('run: a cat can cover an X, an X cannot cover a cat, clear X is one undoable step', () => {
  let r = select(newRun(lesson), 1);
  r = toggleX(r);
  eq(r.marks[1], 1, 'X on the true cat cell');
  r = placeCat(r, NORMAL, 1);
  eq([r.marks[1], r.mistakes], [2, 0], 'cat replaces X');
  const stuck = toggleX(select(r, 1));
  eq(stuck.marks[1], 2, 'X cannot replace a cat');
  r = select(r, 4);
  r = toggleX(r);
  r = clearX(r);
  eq(r.marks.filter((m) => m === 1).length, 0, 'clear X');
  eq(r.marks[1], 2, 'the cat stays');
  r = undo(r, NORMAL);
  eq(r.marks[4], 1, 'clear X undoes');
});

test('run: drag marks X or erases X and never places a cat; lives off never loses', () => {
  let r = newRun(lesson);
  r = dragX(r, [0, 4, 5], false);
  eq([r.marks[0], r.marks[4], r.marks[5], r.marks.filter((m) => m === 2).length], [1, 1, 1, 0], 'drag marks X and no cat');
  eq(r.history.length, 1, 'one undo step for the drag');
  r = dragX(r, [0, 4], true);
  eq([r.marks[0], r.marks[4], r.marks[5]], [0, 0, 1], 'drag from an X erases X');
  const free: MeawdokuSettings = { ...NORMAL, lives: 'off' };
  let e = newRun(lesson);
  for (let i = 0; i < 6; i++) e = placeCat(e, free, 0);
  eq(e.status, 'play', 'lives off never loses');
  eq(e.mistakes, 6, 'mistakes still count');
});

test('run: auto-X only marks cells a placed cat rules out, and a full cat set wins', () => {
  let r = newRun(lesson);
  eq(autoX(r), r, 'nothing to mark before a cat');
  r = placeCat(r, EASY, 1);
  const filled = autoX(r);
  ok(filled.marks[0] === 1 && filled.marks[2] === 1, 'row of the cat is marked');
  ok(filled.marks.filter((m) => m === 2).length === 1, 'auto-X does not place cats');
  let done = newRun(lesson);
  for (let row = 0; row < 4; row++) done = placeCat(done, EASY, row * 4 + lesson.solution[row]);
  eq(done.status, 'won', 'four right cats win');
  const waited = tick(newRun(lesson), 2500);
  eq(waited.elapsedMs, 2500, 'the clock runs');
  eq(tick(done, 1000).status, 'won', 'a finished run does not keep ticking into a new state');
});

test('hint flow: show counts hintsShown, cancel is free, accept places and counts, a cap stops', () => {
  const cap: MeawdokuSettings = { ...EASY, maxHints: 1 };
  let r = newRun(lesson);
  eq(hintsLeft(r, EASY), 5, 'easy quota 5');
  eq(hintsLeft(r, { ...EASY, maxHints: null }), Infinity, 'unlimited');
  const shown = showHint(r, cap)!;
  ok(shown.hint.kind === 'cat' && shown.run.hintsShown === 1 && shown.run.hintsUsed === 0, 'shown, not used');
  eq(shown.run.marks[shown.hint.cell], 0, 'not applied yet');
  r = acceptHint(shown.run, cap, shown.hint);
  eq(r.marks[shown.hint.cell], 2, 'accept places the cat');
  eq([r.hintsUsed, r.mistakes], [1, 0], 'one hint, no mistake');
  eq(showHint(r, cap), null, 'cap reached');
  ok(showHint(r, EASY) !== null, 'no cap still has a hint');
  const h = nextHint(4, lesson.regions, [1, -1, -1, -1], r.ruled);
  ok(!!h && (h.kind !== 'cat' || lesson.solution[Math.floor(h.cell / 4)] === h.cell % 4), 'a player X does not change the hint');
});

test('highlights follow the profile and only a selected cat', () => {
  let r = placeCat(select(newRun(lesson), 1), EASY, 1);
  r = select(r, 1);
  const h = highlights(r, EASY);
  ok(h.area.has(0) && h.area.has(5) && h.around.has(0), 'row, column and a neighbour');
  const off = highlights(r, { ...EASY, regionHighlight: false });
  eq([off.area.size, off.around.size], [0, 0], 'switch off');
  eq(highlights(select(r, 0), EASY).area.size, 0, 'an X is not highlighted as a cat');
});

test('erase removes an X or a cat and does not refund a mistake', () => {
  let r = placeCat(select(newRun(lesson), 0), NORMAL, 0);
  eq(r.mistakes, 1, 'wrong');
  r = erase(select(r, 0));
  eq([r.marks[0], r.mistakes], [0, 1], 'erased, mistake kept');
  r = placeCat(select(r, 1), NORMAL, 1);
  r = erase(select(r, 1));
  eq(r.marks[1], 0, 'a cat can be erased');
  eq(r.status, 'play', 'still playing');
});

test('stars and score: 3 / 2 / 1 / 0, deductions, God override', () => {
  setRuleOverrides({});
  const base = { won: true, timeSec: 30, mistakes: 0, livesLeft: 3, hintsUsed: 0, hintsShown: 0, difficulty: 'easy', size: 6, profile: 'meawdoku-easy' };
  eq(starsFor(base), 3, '3 stars');
  eq(starsFor({ ...base, timeSec: STAR_TIME_SEC.easy + 1 }), 2, 'over the easy time → 2');
  eq(starsFor({ ...base, hintsUsed: 1, mistakes: 1 }), 2, 'one hint and one mistake → 2');
  eq(starsFor({ ...base, hintsUsed: 2 }), 1, 'two hints → 1');
  eq(starsFor({ ...base, mistakes: 2 }), 1, 'two mistakes → 1');
  eq(starsFor({ ...base, won: false }), 0, 'loss → 0');
  eq(starsFor({ ...base, difficulty: 'hard', timeSec: STAR_TIME_SEC.easy + 1 }), 3, 'hard allows a longer time');
  eq(scoreFor({ ...base, timeSec: 100 }), 1800, 'easy default none: time is not scored, 3 mackerel +300, 5 hints left +500');
  eq(scoreFor({ ...base, difficulty: 'normal', timeSec: 100, mistakes: 1, livesLeft: 2, hintsUsed: 1 }), 3400, 'normal 2000 + full tier 1000 + 2 mackerel 200 + 2 hints left 200');
  eq(scoreFor({ ...base, difficulty: 'hard', timeSec: 300, mistakes: 2, livesLeft: 1, hintsUsed: 1 }), 3950, 'hard 3000 + 750 + 1 mackerel 100 + 1 hint left 100');
  eq(scoreFor({ ...base, won: false }), 0, 'loss score 0');
  eq(scoreFor({ ...base, timeSec: 5000, mistakes: 20, livesLeft: 0, hintsUsed: 20 }), 1000, 'used-up hints add nothing and never subtract');
  eq(scoreFor({ ...base, hintsShown: 4 }), 1800, 'a cancelled hint is free');
  eq(liveScore({ ...base, won: false, timeSec: 40 }), 1800, 'HUD score counts a win in progress');
  eq(STAR_TIME_SEC, { easy: 180, normal: 360, hard: 600 }, 'provisional times');
  setRuleOverrides({ 'meawdoku:stars@easy': { rules: [{ when: { metric: 'won', op: '==', value: true }, then: 1 }], otherwise: 0 } });
  eq(starsFor(base), 1, 'God override applies');
  setRuleOverrides({});
  const facts = runFacts(newRun(lesson), 'meawdoku-easy', EASY);
  eq(Object.keys(facts).sort(), ['difficulty', 'hintsShown', 'hintsUsed', 'livesLeft', 'maxHints', 'mistakes', 'profile', 'size', 'timeBonus', 'timeSec', 'won'], 'facts');
  eq(facts.timeBonus, 'none', 'easy default profile does not score time');
});

test('events: run_finished every run, first_clear once, recordClear through minigame-core', () => {
  const seen = new Set<string>();
  const store: FirstClearStore = { has: (id) => seen.has(id), add: (g) => { seen.add(g.achievementId); } };
  setFirstClearStore(store);
  const events: MeawdokuEvent[] = [];
  const off = onMeawdokuEvent((e) => events.push(e));
  const base = { won: false, timeSec: 10, mistakes: 3, livesLeft: 0, hintsUsed: 0, hintsShown: 0, difficulty: 'hard', size: 10, profile: 'meawdoku-hard' };
  const lost = finishRun(base);
  eq([lost.stars, events.map((e) => e.type)], [0, ['meawdoku.run_finished']], 'a loss emits no first clear');
  const won = finishRun({ ...base, won: true, mistakes: 0, livesLeft: 3 });
  eq(events.map((e) => e.type), ['meawdoku.run_finished', 'meawdoku.run_finished', 'meawdoku.first_clear'], 'first win');
  ok(won.firstClear && seen.has('first-clear:meawdoku'), 'achievement recorded');
  ok(peekFirstClearPage() !== null, 'page queued');
  takeFirstClearPage();
  finishRun({ ...base, won: true });
  eq(events.filter((e) => e.type === 'meawdoku.first_clear').length, 1, 'only once');
  eq(GAME_ID, 'meawdoku', 'game id');
  off();
  setFirstClearStore(null);
});


test('time bonus: none, speed tiers, smooth decay, per-profile mode', () => {
  setRuleOverrides({});
  setProfileOverrides({});
  const field = MEAWDOKU_PROFILE_FIELDS.find((f) => f.id === 'timeBonus');
  eq(field?.type, 'enum', 'timeBonus is an enum profile field');
  eq(field?.type === 'enum' ? field.options.map((o) => o.value) : [], ['none', 'speed-tiers', 'smooth-decay'], 'three modes');
  eq(field?.label, { th: 'โบนัสเวลา (ได้โบนัสคะแนนเพิ่มเมื่อเล่นจบเร็ว)', en: 'Time bonus (Award bonus points for finishing faster)' }, 'timeBonus labels');
  eq(settingsFor('easy').values.timeBonus, 'none', 'easy defaults to none');
  eq(settingsFor('normal').values.timeBonus, 'speed-tiers', 'normal defaults to speed tiers');
  eq(settingsFor('hard').values.timeBonus, 'smooth-decay', 'hard defaults to smooth decay');

  const win = { won: true, mistakes: 0, livesLeft: 3, hintsUsed: 0, hintsShown: 0, size: 6, profile: 'meawdoku-easy' };
  const cases = [
    { difficulty: 'easy', base: 1000, max: 500 },
    { difficulty: 'normal', base: 2000, max: 1000 },
    { difficulty: 'hard', base: 3000, max: 1500 },
  ] as const;
  for (const c of cases) {
    const half = STAR_TIME_SEC[c.difficulty] / 2;
    const star = STAR_TIME_SEC[c.difficulty];
    const smooth = (timeSec: number) => timeBonusFor({ ...win, difficulty: c.difficulty, timeSec, timeBonus: 'smooth-decay' });
    eq(smooth(0), c.max, c.difficulty + ' smooth t=0 is the full bonus');
    eq(smooth(half), Math.round(c.max / 2), c.difficulty + ' smooth t=halfLife is half the bonus');
    eq(smooth(2 * half), Math.round(c.max / 3), c.difficulty + ' smooth t=2*halfLife is a third');
    const late = smooth(half * 40);
    ok(late > 0 && late < smooth(2 * half), c.difficulty + ' smooth large t stays positive and smaller');
    let prev = smooth(0);
    for (let tsec = 1; tsec <= half * 8; tsec++) {
      const b = smooth(tsec);
      ok(b >= 0 && b <= prev, c.difficulty + ' smooth never negative and never rises at ' + tsec);
      ok(prev - b <= Math.max(2, prev * 0.05), c.difficulty + ' decays smoothly at ' + tsec);
      prev = b;
    }

    const tiered = (timeSec: number) => ({ ...win, difficulty: c.difficulty, timeSec, timeBonus: 'speed-tiers' as const });
    eq(timeBonusTierFor(tiered(star * 0.5)), 'full', c.difficulty + ' 50% of the star time is the full tier');
    eq(timeBonusFor(tiered(star * 0.5)), Math.round(c.base * 0.5), c.difficulty + ' full tier is 50% of base');
    eq(timeBonusTierFor(tiered(star * 0.5 + 1)), 'mid', c.difficulty + ' just over 50% drops to mid');
    eq(timeBonusTierFor(tiered(star)), 'mid', c.difficulty + ' 100% of the star time is mid');
    eq(timeBonusFor(tiered(star)), Math.round(c.base * 0.3), c.difficulty + ' mid tier is 30% of base');
    eq(timeBonusTierFor(tiered(star + 1)), 'small', c.difficulty + ' just over the star time drops to small');
    eq(timeBonusTierFor(tiered(star * 1.5)), 'small', c.difficulty + ' 150% of the star time is small');
    eq(timeBonusFor(tiered(star * 1.5)), Math.round(c.base * 0.15), c.difficulty + ' small tier is 15% of base');
    eq(timeBonusTierFor(tiered(star * 1.5 + 1)), 'zero', c.difficulty + ' over 150% is zero');
    eq(timeBonusFor(tiered(star * 1.5 + 1)), 0, c.difficulty + ' zero tier adds nothing');

    const noneEarly = scoreFor({ ...win, difficulty: c.difficulty, timeSec: 5, timeBonus: 'none' });
    const noneLate = scoreFor({ ...win, difficulty: c.difficulty, timeSec: 5000, timeBonus: 'none' });
    eq([noneEarly, noneLate], [c.base + 300 + (c.difficulty === 'easy' ? 500 : c.difficulty === 'normal' ? 300 : 200), c.base + 300 + (c.difficulty === 'easy' ? 500 : c.difficulty === 'normal' ? 300 : 200)], c.difficulty + ' none: time does not change the score, mackerel and hints left');
    eq(timeBonusFor({ ...win, difficulty: c.difficulty, timeSec: 0, timeBonus: 'none' }), 0, c.difficulty + ' none bonus is 0');
    eq(scoreFor({ ...win, difficulty: c.difficulty, timeSec: 5, timeBonus: 'none', mistakes: 1, livesLeft: 2, hintsUsed: 1 }), c.base + 200 + ((c.difficulty === 'easy' ? 5 : c.difficulty === 'normal' ? 3 : 2) - 1) * 100, c.difficulty + ' none adds remaining mackerel and remaining hints');
  }
  eq(timeBonusFor({ ...win, difficulty: 'hard', timeSec: 0, won: false, timeBonus: 'smooth-decay' }), 0, 'a loss earns no time bonus');
  eq(timeBonusFor({ ...win, difficulty: 'hard', timeSec: -20, timeBonus: 'smooth-decay' }), 1500, 'negative time is treated as 0');

  setProfileOverrides({ 'lab:meawdoku:meawdoku-normal': { values: { timeBonus: 'smooth-decay' } } });
  eq(settingsFor('normal').values.timeBonus, 'smooth-decay', 'God can change the normal mode');
  setProfileOverrides({ 'lab:meawdoku:meawdoku-easy': { values: { timeBonus: 'speed-tiers' } } });
  const easyTiers = settingsFor('easy').values;
  eq(easyTiers.timeBonus, 'speed-tiers', 'God can give easy the speed tiers');
  const facts = runFacts(newRun(lesson), 'meawdoku-easy', easyTiers);
  eq(facts.timeBonus, 'speed-tiers', 'run facts carry the profile mode');
  setProfileOverrides({});
  const easyFacts = runFacts(newRun(lesson), 'meawdoku-easy', settingsFor('easy').values);
  eq(easyFacts.timeBonus, 'none', 'easy run facts default to none');
  const finishedNone = finishRun({ ...easyFacts, won: true, timeSec: 0 });
  eq([finishedNone.score, finishedNone.timeBonus, finishedNone.timeBonusMode], [1800, 0, 'none'], 'finishRun easy none plus 3 mackerel and 5 hints');
  const finishedHard = finishRun({ ...easyFacts, difficulty: 'hard', won: true, timeSec: 0, timeBonus: 'smooth-decay' });
  eq([finishedHard.score, finishedHard.timeBonus, finishedHard.timeBonusMode], [5300, 1500, 'smooth-decay'], 'finishRun hard smooth decay plus 3 mackerel and 5 easy hints');
  const finishedMid = finishRun({ ...easyFacts, difficulty: 'normal', won: true, timeSec: 200, timeBonus: 'speed-tiers' });
  eq([finishedMid.score, finishedMid.timeBonus, finishedMid.timeBonusTier], [3400, 600, 'mid'], 'finishRun normal mid tier plus 3 mackerel and 5 easy hints');
});

test('score breakdown: base, time with clock, remaining mackerel, hints, total matches score', () => {
  setRuleOverrides({});
  const win = { won: true, timeSec: 30, mistakes: 0, livesLeft: 3, hintsUsed: 0, hintsShown: 0, size: 6, profile: 'meawdoku-easy' };
  const sum = (f: Parameters<typeof scoreBreakdownFor>[0]) => scoreBreakdownFor(f).lines.reduce((n, l) => n + l.delta, 0);

  const easy = scoreBreakdownFor({ ...win, difficulty: 'easy', timeSec: 42 });
  eq(easy.mode, 'none', 'easy default mode none');
  eq(easy.lines.map((l) => [l.kind, l.label, l.delta, l.timeSec ?? null, l.count ?? null]), [
    ['base', 'meawdoku.scoreBase', 1000, null, null],
    ['timeBonus', 'meawdoku.scoreTimeOnly', 0, 42, null],
    ['lives', 'meawdoku.scoreLives', 300, null, 3],
    ['hints', 'meawdoku.scoreHintsLeft', 500, null, 5],
  ], 'none still shows the clear time as 0, plus remaining mackerel and hints');
  eq(easy.total, 1800, 'easy total includes 3 mackerel and 5 hints');

  const tiers = scoreBreakdownFor({ ...win, difficulty: 'normal', timeSec: 100 });
  eq(tiers.lines.map((l) => [l.kind, l.label, l.delta, l.detail ?? null, l.timeSec ?? null]), [
    ['base', 'meawdoku.scoreBase', 2000, null, null],
    ['timeBonus', 'meawdoku.scoreTimeTier', 1000, 'full', 100],
    ['lives', 'meawdoku.scoreLives', 300, null, null],
    ['hints', 'meawdoku.scoreHintsLeft', 300, null, null],
  ], 'speed tier row carries the tier and the clear time');
  eq(tiers.total, 3600, 'normal full tier total');

  const smooth = scoreBreakdownFor({ ...win, difficulty: 'hard', timeSec: 300 });
  eq(smooth.lines.map((l) => [l.kind, l.label, l.delta, l.detail ?? null, l.timeSec ?? null]), [
    ['base', 'meawdoku.scoreBase', 3000, null, null],
    ['timeBonus', 'meawdoku.scoreTimeClock', 750, null, 300],
    ['lives', 'meawdoku.scoreLives', 300, null, null],
    ['hints', 'meawdoku.scoreHintsLeft', 200, null, null],
  ], 'smooth decay row shows the clear time and no tier');
  eq(smooth.total, 4250, 'hard smooth total');

  const deducted = scoreBreakdownFor({ ...win, difficulty: 'hard', timeSec: 300, mistakes: 1, livesLeft: 2, hintsUsed: 2 });
  eq(deducted.lines.map((l) => [l.kind, l.delta, l.count ?? null]), [
    ['base', 3000, null], ['timeBonus', 750, null], ['lives', 200, 2], ['hints', 0, 0],
  ], 'used hints are not deducted; none left adds 0');
  eq(deducted.total, 3950, '2 mackerel left and no hints left');
  eq(scoreBreakdownFor({ ...win, difficulty: 'easy', livesLeft: 1 }).lines.find((l) => l.kind === 'lives')?.delta, 100, '1 mackerel left +100');
  eq(scoreBreakdownFor({ ...win, difficulty: 'easy', livesLeft: null }).lines.map((l) => l.kind), ['base', 'timeBonus', 'hints'], 'lives off: no mackerel row');
  eq(scoreFor({ ...win, difficulty: 'easy', livesLeft: null }), 1500, 'lives off: no mackerel bonus, hints left still count');
  const unlimited = scoreBreakdownFor({ ...win, difficulty: 'easy', maxHints: null, hintsUsed: 2 });
  eq(unlimited.lines.find((l) => l.kind === 'hints'), { kind: 'hints', label: 'meawdoku.scoreHints', delta: 0, count: 2 }, 'unlimited hints show used count at +0');
  eq(unlimited.total, 1300, 'unlimited hints never subtract');
  ok(scoreBreakdownFor({ ...win, difficulty: 'hard', hintsUsed: 9 }).lines.every((l) => l.delta >= 0), 'no negative rows');

  for (const f of [
    { ...win, difficulty: 'easy' },
    { ...win, difficulty: 'normal', timeSec: 100 },
    { ...win, difficulty: 'normal', timeSec: 400, mistakes: 1, livesLeft: 2, hintsUsed: 1 },
    { ...win, difficulty: 'hard', timeSec: 300, mistakes: 1, livesLeft: 2, hintsUsed: 2 },
    { ...win, difficulty: 'hard', timeBonus: 'none', mistakes: 1, livesLeft: 2 },
    { ...win, difficulty: 'easy', hintsUsed: 20, livesLeft: 0 },
  ]) {
    const b = scoreBreakdownFor(f);
    eq(b.total, scoreFor(f), 'breakdown total equals scoreFor');
    if (sum(f) >= 0) eq(sum(f), b.total, 'rows sum to the total');
    else eq(b.total, 0, 'a negative sum is floored at 0');
  }
  eq(scoreBreakdownFor({ ...win, won: false, difficulty: 'hard' }), { lines: [], total: 0, mode: 'smooth-decay' }, 'a loss has no breakdown');
});

test('score text uses thousands separators', () => {
  eq(formatScore(3600), '3,600', '3600');
  eq(formatScore(2000), '2,000', '2000');
  eq(formatScore(1495), '1,495', '1495');
  eq(formatScore(300), '300', 'below 1000 stays plain');
  eq(formatScore(0), '0', 'zero');
});

test('practice menu: meawdoku is a GOD-only lab card', () => {
  const flow = read('../../public/data/case-flow.json') as { practice: { id: string; game: string; slug: string; title: string; titleEn: string; route?: string; group: string; caseNo: string; future: boolean; icon: string }[] };
  const cards = flow.practice.filter((g) => g.game === 'meawdoku');
  eq(cards.length, 1, 'one card');
  const card = cards[0]!;
  eq(card.slug, 'flow/practice/meawdoku', 'slug');
  eq(card.route, '#/play/meawdoku', 'route');
  eq(card.title, 'เหมียวดูกุ', 'Thai title');
  eq(card.titleEn, 'Meawdoku', 'English title');
  eq(card.group, 'logic', 'logic');
  eq(card.caseNo, 'lab', 'lab');
  eq(card.future, false, 'playable');
  eq(card.icon, '🐱', 'icon');
  const isLab = (id: string) => id === 'meawdoku';
  const menu = { game: card.game, slug: card.slug, future: card.future };
  const player = { played: [] as string[], achievements: [] as string[] };
  const god = { ...player, god: true };
  ok(isGodOnlyLab('meawdoku', isLab), 'GOD-only');
  ok(!cardListed(menu, player, isLab) && cardListed(menu, god, isLab) && cardUnlocked(menu, god, isLab), 'hidden from players, open for GOD');
});

test('module, locales, motion and sound preload', () => {
  const mod = read('../../src/modules/meawdoku/module.json');
  eq([mod.id, mod.version, mod.tags.isLab, mod.tags.gdp], ['meawdoku', '0.1.2', true, 'GAME-0014'], 'manifest');
  const th = read('../../src/modules/meawdoku/locales/th.json');
  const en = read('../../src/modules/meawdoku/locales/en.json');
  eq(Object.keys(th).sort(), Object.keys(en).sort(), 'same keys');
  ok(Object.keys(th).every((k) => k.startsWith('meawdoku.')), 'prefixed');
  eq(th['meawdoku.diff.normal'], 'ปานกลาง', 'normal shows ปานกลาง');
  eq(motionOn(false), false, 'animations off');
  eq(dur(false, MOTION.placeX), 0, 'no motion duration');
  eq(MOTION.catOk, 350, 'cat bounce');
  eq(MOTION.win, 900, 'win wave');
  preloadSfx();
  ok(sfxPrepared(), 'buffers prepared');
  preloadSfx();
  ok(sfxPrepared(), 'preload is safe to repeat');
  eq(sfxEnabled(false), false, 'profile sound off');
  eq(sfxEnabled(true), false, 'global sound stays off by default');
});

test('human-logic hints: every shipped board, and the 4×4 lesson, finishes with no guessing', () => {
  const lesson = tutorialPuzzle();
  const lessonRun = solveByHints(lesson.size, lesson.regions, lesson.solution);
  ok(lessonRun.solved, 'tutorial solves');
  const seen = new Set<string>();
  for (const d of DIFFICULTIES) {
    for (let n = 1; n <= PACKED_BOARDS; n++) {
      const p = labPuzzle(d, n);
      const run = solveByHints(p.size, p.regions, p.solution);
      for (const rule of run.rules) seen.add(rule);
      ok(run.solved, d + ' board ' + n + ' solves by hints');
    }
  }
  ok(seen.has('adjacency_blocks_unit') || seen.has('adjacent_pair_domination'), 'an adjacency pattern appears');
  ok(seen.has('k_regions_fill_k_rows') || seen.has('k_regions_fill_k_cols'), 'a region subset appears');
  const empty = findHint({ n: lesson.size, regions: lesson.regions, marks: Array(lesson.size * lesson.size).fill(0) });
  ok(!!empty && empty.tier === 1, 'an empty lesson opens on a basic rule');
});

if (failed) { console.error(failed + ' failed'); process.exitCode = 1; }

test('0.1.1: instant tap / drag input, win dialog fixes, portrait-only lab', () => {
  const stage = readText('../../src/modules/meawdoku/MeawdokuStage.svelte');
  ok(!stage.includes('timer: window.setTimeout(() => { arm = null;'), 'a single tap no longer waits for the double-tap timer');
  ok(stage.includes('commit(toggleX(select(run, cell)));\n  }\n  function cancel') || /A single tap toggles X at once/.test(stage), 'single tap toggles X on release');
  ok(stage.includes('onpointercancel={cancel}'), 'pointercancel has its own path');
  ok(stage.includes('const DRAG_PX = 10;'), 'finger jitter threshold');
  ok(!stage.includes("(fx?.kind === 'drag' ? 80"), 'no stagger delay on dragged X marks');
  ok(!stage.includes("(fx.kind === 'xin' || fx.kind === 'drag'"), 'dragged X marks do not fade in from invisible');
  ok(!stage.includes('.mwd-end { margin-right: 72px;'), 'win card is not pushed left');
  ok(stage.includes('class="mwd-stat"'), 'result stats wrap as whole tokens');
  ok(stage.includes('.mwd-stat { white-space: nowrap; }'), 'stat tokens never break');
  const lab = readText('../../src/modules/meawdoku/MeawdokuLab.svelte');
  ok(stage.includes('<ShareAction payload={sharePayload} />'), 'win dialog has the standard share button');
  ok(lab.includes('SCENE_PORTRAIT_PROFILE') && lab.includes('allowOrientationBypass={false}'), 'lab is portrait only on phones');
});
