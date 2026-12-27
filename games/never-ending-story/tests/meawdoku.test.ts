// meawdoku (GAME-0014 lab): unique boards, seeded generator, logical grading, hints, tap/drag/lives,
// profiles, stars / score, events, first clear, and Web Audio preload.
import { TUTORIAL_CATS, TUTORIAL_REGIONS, placementErrors, regionErrors, touches } from '../src/modules/meawdoku/engine.ts';
import { countSolutions } from '../src/modules/meawdoku/solver.ts';
import { TECHNIQUES, TIER_OF, grade, nextHint, solveLogically } from '../src/modules/meawdoku/logic.ts';
import { DIFFICULTIES, MIN_REGION_SIZE, SIZE, boardSeed, generate, minRegionSizeOf, tutorialPuzzle } from '../src/modules/meawdoku/generator.ts';
import { PACKED_BOARDS, labPuzzle, packedFrom } from '../src/modules/meawdoku/boards.ts';
import { COLOR_NAMES, findHint, solveByHints } from '../src/modules/meawdoku/hintEngine.ts';
import { assignRegionColors, minNeighborDistance } from '../src/modules/meawdoku/regionColors.ts';
import { TAP_MS, acceptHint, autoX, cleanCushions, clearX, dragX, erase, highlights, hintsLeft, newRun, placeCat, runFacts, select, showHint, tick, toggleX, undo, type MeawdokuSettings, type Run } from '../src/modules/meawdoku/game.ts';
import { MEAWDOKU_PROFILE_FIELDS, meawdokuProfiles, settingsFor } from '../src/modules/meawdoku/profiles.ts';
import { CLEAN_CUSHION_BONUS, STAR_TIME_SEC, liveScore, formatScore, scoreBreakdownFor, scoreFor, starChecklistFor, starConditionsFor, starsFor, timeBonusFor, timeBonusTierFor } from '../src/modules/meawdoku/ruleSets.ts';
import { bestStars, emptyStarBank, parseStarBank, recordBoardStars, starsByDifficulty, totalStars } from '../src/modules/meawdoku/starBank.ts';
import { COMBO_DECAY_SEC } from '../src/modules/meawdoku/profiles.ts';
import { comboLabelFor, comboFraction, comboOnCat, comboOnMistake, expireCombo, newCombo, pauseCombo, resumeCombo } from '../src/modules/meawdoku/combo.ts';
import { GAME_ID, finishRun, onMeawdokuEvent, type MeawdokuEvent } from '../src/modules/meawdoku/events.ts';
import { MOTION, dur, motionOn } from '../src/modules/meawdoku/motion.ts';
import { preloadSfx, sfxEnabled, sfxPrepared } from '../src/modules/meawdoku/sfx.ts';
import { setProfileOverrides } from '../src/modules/profile/registry.ts';
import { setRuleOverrides } from '../src/modules/rules/registry.ts';
import { peekFirstClearPage, setFirstClearStore, takeFirstClearPage, type FirstClearStore } from '../src/modules/minigame-core/firstClear.ts';
import { applyStep, guidePath, guideStepNumber, guideWhere, lessonHint, pendingTargets, trialText } from '../src/modules/meawdoku/lesson.ts';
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
    eq([s.regionHighlight, s.regionPatterns, s.showRegionBorders, s.undo, s.animations, s.sound, s.haptics], [false, false, false, true, true, true, false], 'helpers (regionHighlight off by default)');
    eq(s.timer, 'countUp', 'count up');
  }
  eq(meawdokuProfiles.list().find((p) => p.id === 'meawdoku-normal')?.label, { th: 'ปานกลาง', en: 'Normal' }, 'ปานกลาง');
  eq(MEAWDOKU_PROFILE_FIELDS.map((f) => f.id), ['lives', 'controls', 'timer', 'autoX', 'regionHighlight', 'regionPatterns', 'showRegionBorders', 'undo', 'maxHints', 'minRegionSize', 'animations', 'sound', 'haptics', 'timeBonus', 'comboDecaySec', 'comboStepPoints'], 'schema');
  eq([EASY.minRegionSize, NORMAL.minRegionSize, HARD.minRegionSize], [1, 2, 3], 'minRegionSize 1 / 2 / 3');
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
  eq(highlights(r, EASY).area.size, 0, 'default profile leaves the cushions unhighlighted');
  const h = highlights(r, { ...EASY, regionHighlight: true });
  ok(h.area.has(0) && h.area.has(5) && h.around.has(0), 'row, column and a neighbour when switched on');
  const off = highlights(r, { ...EASY, regionHighlight: false });
  eq([off.area.size, off.around.size], [0, 0], 'switch off');
  eq(highlights(select(r, 0), { ...EASY, regionHighlight: true }).area.size, 0, 'an X is not highlighted as a cat');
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
  eq(starsFor({ ...base, timeSec: STAR_TIME_SEC.easy + 1 }), 3, 'easy ignores time → still 3');
  eq(starsFor({ ...base, hintsUsed: 1, mistakes: 1 }), 1, 'one hint and one mistake → 1 (cleared only)');
  eq(starsFor({ ...base, hintsUsed: 2 }), 2, 'hints but no mistake → 2');
  eq(starsFor({ ...base, mistakes: 2 }), 2, 'mistakes but no hint → 2');
  eq(starsFor({ ...base, won: false }), 0, 'loss → 0');
  eq(starsFor({ ...base, difficulty: 'hard', timeSec: STAR_TIME_SEC.easy + 1 }), 3, 'hard allows a longer time');
  eq(scoreFor({ ...base, timeSec: 100 }), 1800, 'easy default none: time is not scored, 3 mackerel +300, 5 hints left +500');
  eq(scoreFor({ ...base, difficulty: 'normal', timeSec: 100, mistakes: 1, livesLeft: 2, hintsUsed: 1 }), 4000, 'normal 2000 + full tier 1600 + 2 mackerel 200 + 2 hints left 200');
  eq(scoreFor({ ...base, difficulty: 'hard', timeSec: 300, mistakes: 2, livesLeft: 1, hintsUsed: 1 }), 4400, 'hard 3000 + 1200 + 1 mackerel 100 + 1 hint left 100');
  eq(scoreFor({ ...base, won: false }), 0, 'loss score 0');
  eq(scoreFor({ ...base, timeSec: 5000, mistakes: 20, livesLeft: 0, hintsUsed: 20 }), 1000, 'used-up hints add nothing and never subtract');
  eq(scoreFor({ ...base, hintsShown: 4 }), 1800, 'a cancelled hint is free');
  eq(liveScore({ ...base, won: false, timeSec: 40 }), 1800, 'HUD score counts a win in progress');
  eq(STAR_TIME_SEC, { easy: 180, normal: 360, hard: 600 }, 'provisional times');
  setRuleOverrides({ 'meawdoku:stars@easy': { rules: [{ when: { metric: 'won', op: '==', value: true }, then: 1 }], otherwise: 0 } });
  eq(starsFor(base), 1, 'God override applies');
  setRuleOverrides({});
  const facts = runFacts(newRun(lesson), 'meawdoku-easy', EASY);
  eq(Object.keys(facts).sort(), ['cleanCushions', 'comboBonus', 'difficulty', 'hintsShown', 'hintsUsed', 'livesLeft', 'maxCombo', 'maxHints', 'mistakes', 'profile', 'size', 'timeBonus', 'timeSec', 'won'], 'facts');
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
    { difficulty: 'easy', base: 1000, max: 800 },
    { difficulty: 'normal', base: 2000, max: 1600 },
    { difficulty: 'hard', base: 3000, max: 2400 },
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
    eq(timeBonusFor(tiered(star * 0.5)), Math.round(c.base * 0.8), c.difficulty + ' full tier is 80% of base');
    eq(timeBonusTierFor(tiered(star * 0.5 + 1)), 'mid', c.difficulty + ' just over 50% drops to mid');
    eq(timeBonusTierFor(tiered(star)), 'mid', c.difficulty + ' 100% of the star time is mid');
    eq(timeBonusFor(tiered(star)), Math.round(c.base * 0.48), c.difficulty + ' mid tier is 48% of base');
    eq(timeBonusTierFor(tiered(star + 1)), 'small', c.difficulty + ' just over the star time drops to small');
    eq(timeBonusTierFor(tiered(star * 1.5)), 'small', c.difficulty + ' 150% of the star time is small');
    eq(timeBonusFor(tiered(star * 1.5)), Math.round(c.base * 0.24), c.difficulty + ' small tier is 24% of base');
    eq(timeBonusTierFor(tiered(star * 1.5 + 1)), 'zero', c.difficulty + ' over 150% is zero');
    eq(timeBonusFor(tiered(star * 1.5 + 1)), 0, c.difficulty + ' zero tier adds nothing');

    const noneEarly = scoreFor({ ...win, difficulty: c.difficulty, timeSec: 5, timeBonus: 'none' });
    const noneLate = scoreFor({ ...win, difficulty: c.difficulty, timeSec: 5000, timeBonus: 'none' });
    eq([noneEarly, noneLate], [c.base + 300 + (c.difficulty === 'easy' ? 500 : c.difficulty === 'normal' ? 300 : 200), c.base + 300 + (c.difficulty === 'easy' ? 500 : c.difficulty === 'normal' ? 300 : 200)], c.difficulty + ' none: time does not change the score, mackerel and hints left');
    eq(timeBonusFor({ ...win, difficulty: c.difficulty, timeSec: 0, timeBonus: 'none' }), 0, c.difficulty + ' none bonus is 0');
    eq(scoreFor({ ...win, difficulty: c.difficulty, timeSec: 5, timeBonus: 'none', mistakes: 1, livesLeft: 2, hintsUsed: 1 }), c.base + 200 + ((c.difficulty === 'easy' ? 5 : c.difficulty === 'normal' ? 3 : 2) - 1) * 100, c.difficulty + ' none adds remaining mackerel and remaining hints');
  }
  eq(timeBonusFor({ ...win, difficulty: 'hard', timeSec: 0, won: false, timeBonus: 'smooth-decay' }), 0, 'a loss earns no time bonus');
  eq(timeBonusFor({ ...win, difficulty: 'hard', timeSec: -20, timeBonus: 'smooth-decay' }), 2400, 'negative time is treated as 0');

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
  eq([finishedHard.score, finishedHard.timeBonus, finishedHard.timeBonusMode], [6200, 2400, 'smooth-decay'], 'finishRun hard smooth decay plus 3 mackerel and 5 easy hints');
  const finishedMid = finishRun({ ...easyFacts, difficulty: 'normal', won: true, timeSec: 200, timeBonus: 'speed-tiers' });
  eq([finishedMid.score, finishedMid.timeBonus, finishedMid.timeBonusTier], [3760, 960, 'mid'], 'finishRun normal mid tier (960) plus 3 mackerel and 5 easy hints');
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
    ['combo', 'meawdoku.comboBonus', 0, null, 0],
    ['cleanCushions', 'meawdoku.scoreCleanCushions', 0, null, 0],
  ], 'none still shows the clear time as 0, plus remaining mackerel and hints');
  eq(easy.total, 1800, 'easy total includes 3 mackerel and 5 hints');

  const tiers = scoreBreakdownFor({ ...win, difficulty: 'normal', timeSec: 100 });
  eq(tiers.lines.map((l) => [l.kind, l.label, l.delta, l.detail ?? null, l.timeSec ?? null]), [
    ['base', 'meawdoku.scoreBase', 2000, null, null],
    ['timeBonus', 'meawdoku.scoreTimeTier', 1600, 'full', 100],
    ['lives', 'meawdoku.scoreLives', 300, null, null],
    ['hints', 'meawdoku.scoreHintsLeft', 300, null, null],
    ['combo', 'meawdoku.comboBonus', 0, null, null],
    ['cleanCushions', 'meawdoku.scoreCleanCushions', 0, null, null],
  ], 'speed tier row carries the tier and the clear time');
  eq(tiers.total, 4200, 'normal full tier total');

  const smooth = scoreBreakdownFor({ ...win, difficulty: 'hard', timeSec: 300 });
  eq(smooth.lines.map((l) => [l.kind, l.label, l.delta, l.detail ?? null, l.timeSec ?? null]), [
    ['base', 'meawdoku.scoreBase', 3000, null, null],
    ['timeBonus', 'meawdoku.scoreTimeClock', 1200, null, 300],
    ['lives', 'meawdoku.scoreLives', 300, null, null],
    ['hints', 'meawdoku.scoreHintsLeft', 200, null, null],
    ['combo', 'meawdoku.comboBonus', 0, null, null],
    ['cleanCushions', 'meawdoku.scoreCleanCushions', 0, null, null],
  ], 'smooth decay row shows the clear time and no tier');
  eq(smooth.total, 4700, 'hard smooth total');

  const deducted = scoreBreakdownFor({ ...win, difficulty: 'hard', timeSec: 300, mistakes: 1, livesLeft: 2, hintsUsed: 2 });
  eq(deducted.lines.map((l) => [l.kind, l.delta, l.count ?? null]), [
    ['base', 3000, null], ['timeBonus', 1200, null], ['lives', 200, 2], ['hints', 0, 0], ['combo', 0, 0], ['cleanCushions', 0, 0],
  ], 'used hints are not deducted; none left adds 0');
  eq(deducted.total, 4400, '2 mackerel left and no hints left');
  eq(scoreBreakdownFor({ ...win, difficulty: 'easy', livesLeft: 1 }).lines.find((l) => l.kind === 'lives')?.delta, 100, '1 mackerel left +100');
  eq(scoreBreakdownFor({ ...win, difficulty: 'easy', livesLeft: null }).lines.map((l) => l.kind), ['base', 'timeBonus', 'hints', 'combo', 'cleanCushions'], 'lives off: no mackerel row');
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
  eq([mod.id, mod.version, mod.tags.isLab, mod.tags.gdp], ['meawdoku', '0.1.6', true, 'GAME-0014'], 'manifest');
  const th = read('../../src/modules/meawdoku/locales/th.json');
  const en = read('../../src/modules/meawdoku/locales/en.json');
  eq(Object.keys(th).sort(), Object.keys(en).sort(), 'same keys');
  ok(Object.keys(th).every((k) => k.startsWith('meawdoku.')), 'prefixed');
  eq(th['meawdoku.diff.normal'], 'ปานกลาง', 'normal shows ปานกลาง');
  eq(motionOn(false), false, 'animations off');
  eq(dur(false, MOTION.placeX), 0, 'no motion duration');
  eq(MOTION.catOk, 350, 'cat bounce');
  eq(MOTION.win, 1200, 'win celebration breathing room');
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


test('0.1.2: neighbour-aware cushion colours keep regions distinct, deterministic, and separate touching colours', () => {
  const identity = Array.from({ length: 10 }, (_, i) => i);
  const boards: [string, { size: number; regions: number[] }][] = [];
  for (const d of DIFFICULTIES) for (let n = 1; n <= 20; n++) boards.push([d + ' #' + n, labPuzzle(d, n)]);
  boards.push(['lesson', tutorialPuzzle()]);
  for (const [name, p] of boards) {
    const map = assignRegionColors(p.regions, p.size);
    const ids = [...new Set(p.regions)];
    const used = ids.map((id) => map[id]);
    ok(new Set(used).size === ids.length, name + ' gives every region its own colour: ' + JSON.stringify(map));
    ok(used.every((s) => s >= 0 && s < 10), name + ' uses palette slots 0..9');
    eq(assignRegionColors(p.regions, p.size), map, name + ' is deterministic');
    const before = minNeighborDistance(p.regions, p.size, identity);
    const after = minNeighborDistance(p.regions, p.size, map);
    ok(after >= before, name + ' never puts closer colours together than before: ' + before + ' -> ' + after);
  }
  const medium2 = labPuzzle('normal', 2);
  const m2Before = minNeighborDistance(medium2.regions, medium2.size, identity);
  const m2After = minNeighborDistance(medium2.regions, medium2.size, assignRegionColors(medium2.regions, medium2.size));
  ok(m2After > m2Before, 'Medium board #2 improves: ' + m2Before + ' -> ' + m2After);
  const hard1 = labPuzzle('hard', 1);
  const h1Before = minNeighborDistance(hard1.regions, hard1.size, identity);
  const h1After = minNeighborDistance(hard1.regions, hard1.size, assignRegionColors(hard1.regions, hard1.size));
  ok(h1After > h1Before, 'Hard board #1 improves: ' + h1Before + ' -> ' + h1After);
  console.log('   Medium #2 min neighbour distance ' + m2Before + '% -> ' + m2After + '%; Hard #1 ' + h1Before + '% -> ' + h1After + '%');

  // Dense board: every region touches every other (regions laid out so all 45 pairs share a border).
  const dense: number[] = [];
  for (let r = 0; r < 10; r++) for (let c = 0; c < 10; c++) dense.push((c + r * 3) % 10);
  const t0 = Date.now();
  const dm = assignRegionColors(dense, 10);
  ok(Date.now() - t0 < 2000, 'dense board returns quickly');
  eq(new Set(dm).size, 10, 'dense board still uses 10 distinct colours');
  ok(minNeighborDistance(dense, 10, dm) >= minNeighborDistance(dense, 10, identity), 'dense board returns the best achievable assignment');

  // Hints name the colour actually painted on the region.
  const map = assignRegionColors(medium2.regions, medium2.size);
  const hint = findHint({ n: medium2.size, regions: medium2.regions, marks: new Array(64).fill(0) });
  ok(!!hint, 'medium #2 has an opening hint');
  for (const h of hint!.highlightRegions) {
    eq(h.colorNameTh, COLOR_NAMES[map[h.regionId]].th, 'hint names the displayed colour of region ' + h.regionId);
  }
  const stage = readText('../../src/modules/meawdoku/MeawdokuStage.svelte');
  ok(stage.includes('CUSHION[(cushionOf[reg] ?? reg) % CUSHION.length]'), 'board paints regions through the neighbour-aware mapping');
});

const smallestRegion = (p: { size: number; regions: readonly number[] }): number => {
  const size = Array(p.size).fill(0);
  for (const r of p.regions) size[r]++;
  return Math.min(...size);
};

test('minRegionSize: every packed board keeps every colour region at or above its difficulty minimum', () => {
  eq(MIN_REGION_SIZE, { easy: 1, normal: 2, hard: 3 }, 'policy defaults');
  for (const d of DIFFICULTIES) {
    eq(settingsFor(d).values.minRegionSize, MIN_REGION_SIZE[d], d + ' profile default matches the generator');
    for (let n = 1; n <= PACKED_BOARDS; n++) {
      const p = labPuzzle(d, n);
      ok(smallestRegion(p) >= MIN_REGION_SIZE[d], d + ' board ' + n + ' smallest region ' + smallestRegion(p) + ' < ' + MIN_REGION_SIZE[d]);
      eq(countSolutions(p.size, p.regions, 2).count, 1, d + ' board ' + n + ' unique');
      eq(grade(p.size, p.regions), d, d + ' board ' + n + ' graded');
    }
  }
  const lesson = tutorialPuzzle();
  eq(lesson.regions, [1, 0, 1, 1, 1, 1, 1, 1, 2, 2, 3, 3, 2, 2, 3, 3], 'the fixed 4x4 lesson is unchanged');
});

test('minRegionSize: direct generator calls enforce a custom minimum', () => {
  eq(minRegionSizeOf('hard'), 3, 'default hard');
  eq(minRegionSizeOf('normal', { minRegionSize: 4 }), 4, 'custom');
  eq(minRegionSizeOf('easy', { minRegionSize: 0 }), 1, 'below 1 falls back');
  eq(minRegionSizeOf('easy', { minRegionSize: 7 }), 1, 'above the board size falls back');
  eq(minRegionSizeOf('normal', { minRegionSize: 2.5 }), 2, 'not whole falls back');
  for (const [d, min] of [['normal', 4], ['hard', 4], ['hard', 5]] as const) {
    for (const n of [1, 2, 3]) {
      const p = generate(boardSeed(d, n), d, 0, undefined, { minRegionSize: min });
      ok(smallestRegion(p) >= min, d + ' seed ' + n + ' minRegionSize ' + min + ' got ' + smallestRegion(p));
      eq(countSolutions(p.size, p.regions, 2).count, 1, d + ' custom unique');
      eq(regionErrors(p.size, p.regions), [], d + ' custom regions connected');
      eq(grade(p.size, p.regions), d, d + ' custom graded');
      const again = generate(boardSeed(d, n), d, 0, undefined, { minRegionSize: min });
      eq(again.regions, p.regions, d + ' custom repeatable');
    }
  }
  // The profile in force sets the policy of a lab board.
  setProfileOverrides({ 'lab:meawdoku:meawdoku-normal': { values: { minRegionSize: 4 } } });
  for (const n of [1, 2, 3]) ok(smallestRegion(labPuzzle('normal', n)) >= 4, 'profile override minRegionSize 4 on normal board ' + n);
  setProfileOverrides({});
  ok(smallestRegion(labPuzzle('normal', 1)) >= 2, 'default back');
  // Easy cannot reach 2 or more, so an override above 1 falls back to the easy default instead of throwing.
  setProfileOverrides({ 'lab:meawdoku:meawdoku-easy': { values: { minRegionSize: 3 } } });
  const easy = labPuzzle('easy', 1);
  eq(easy.regions.length, 36, 'easy board still builds when the override is unreachable');
  eq(easy.regions, generate(boardSeed('easy', 1), 'easy', packedFrom('easy', 1)).regions, 'fallback is the default easy board');
  setProfileOverrides({});
});


test('guided lesson: hint-engine steps walk the 4x4 lesson board to a win, step numbers follow the board', () => {
  const p = tutorialPuzzle();
  const path = guidePath(p);
  ok(path.length >= 4, 'several steps: ' + path.length);
  eq(path[0], new Array(16).fill(0), 'starts empty');
  let marks = path[0];
  for (let k = 0; k < path.length; k++) {
    eq(guideStepNumber(path, marks), k + 1, 'step number at start of step ' + (k + 1));
    const h = lessonHint(p, marks)!;
    ok(!!h, 'hint at step ' + k);
    const pending = pendingTargets(h, marks);
    ok(pending.length > 0, 'pending targets');
    if (pending.length > 1 && h.action !== 'place_cat') {
      const partial = marks.slice();
      partial[pending[0]] = h.action === 'clear_x' ? 0 : 1;
      eq(guideStepNumber(path, partial), k + 1, 'partial progress stays on the same step');
      eq(pendingTargets(h, partial).length, pending.length - 1, 'one fewer pending');
    }
    ok(guideWhere(h, 'hamdoku', pending.length).startsWith('guide.where.'), 'where line');
    marks = applyStep(marks, h);
  }
  eq(lessonHint(p, marks), null, 'no step left once solved');
  for (let r = 0; r < 4; r++) eq(marks[r * 4 + p.solution[r]], 2, 'solution cat in row ' + r);
});

test('trial hints: words only, name a cushion / row / column to inspect, follow the board', () => {
  const p = tutorialPuzzle();
  const th = read('../../src/modules/meawdoku/locales/th.json') as Record<string, string>;
  const en = read('../../src/modules/meawdoku/locales/en.json') as Record<string, string>;
  let marks = new Array<number>(16).fill(0);
  const seen = new Set<string>();
  for (let g = 0; g < 20; g++) {
    const h = lessonHint(p, marks);
    if (!h) break;
    const text = trialText(h, p);
    seen.add(text.key);
    ok(th[text.key]?.startsWith('ลองตรวจ'), 'Thai trial hint starts with ลองตรวจ: ' + th[text.key]);
    ok(/^Try checking/.test(en[text.key] ?? ''), 'English trial hint: ' + en[text.key]);
    ok(!/ที่นี่|here/.test(th[text.key] + en[text.key]), 'does not point at a cell');
    marks = applyStep(marks, h);
  }
  ok(seen.has('meawdoku.trial.region'), 'region suggestion');
  ok(seen.has('meawdoku.trial.around'), 'around-the-cat suggestion');
  const stage = readText('../../src/modules/meawdoku/MeawdokuStage.svelte');
  ok(stage.includes('const spot = $derived(hint ?? guide);'), 'spotlight is only a normal hint or a guided step');
  ok(!/trialHint[^\n]*class:/.test(stage), 'trial hint never drives a cell class');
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

{
  const { parseMeawdokuChallengeHash } = await import('../src/modules/meawdoku/challengeLink.ts');
  ok(JSON.stringify(parseMeawdokuChallengeHash('#/challenge/meawdoku/easy/21?score=1234&time=95&stars=3')) === JSON.stringify({ difficulty: 'easy', board: 21, score: 1234, time: 95, stars: 3 }), 'challenge link parses difficulty, board and stats');
  ok(JSON.stringify(parseMeawdokuChallengeHash('#/challenge/meawdoku/hard/100')) === JSON.stringify({ difficulty: 'hard', board: 100, score: null, time: null, stars: null }), 'hard board 100');
  ok(parseMeawdokuChallengeHash('#/challenge/meawdoku/normal/4')?.difficulty === 'normal', 'normal');
  for (const bad of ['#/challenge/meawdoku/medium/4', '#/challenge/meawdoku/easy/0', '#/challenge/meawdoku/easy', '#/challenge/cross/easy/123456', '#/play/meawdoku', '#/challenge/meawdoku/easy/-1']) {
    ok(parseMeawdokuChallengeHash(bad) === null, 'not a Meawdoku challenge: ' + bad);
  }
  const stage = readText('../../src/modules/meawdoku/MeawdokuStage.svelte');
  ok(stage.includes('variant: run.puzzle.difficulty, level: String(run.puzzle.board ?? 1)'), 'share payload carries difficulty and board');
  ok(stage.includes('if (challenge) showChallengeIntro(challenge);'), 'opening a challenge link shows the Challenge Intro first');
  ok(stage.includes('begin(challenge.difficulty, challenge.board);'), 'Start on the Challenge Intro opens the exact linked board');
  ok(stage.includes('data-testid="mwd-challenge-intro"') && stage.includes('data-testid="mwd-challenge-start"') && stage.includes('data-testid="mwd-challenge-howto"'), 'Challenge Intro has the card, Start and How to play');
  ok(stage.includes('data-testid="mwd-challenge-invite"'), 'a link without stats shows the invite line instead of numbers');
  ok(stage.includes("{#if phase !== 'challenge'}<button"), 'rules sheet hides the trial board on the Challenge Intro');
  const chal = stage.slice(stage.indexOf('data-testid="mwd-challenge-intro"'), stage.indexOf('data-testid="mwd-challenge-start"'));
  ok(!chal.includes('mwd-breakdown') && !chal.includes('scoreBreakdownFor'), 'Challenge Intro never shows an itemised score breakdown');
  for (const k of ['meawdoku.challengeAbout', 'meawdoku.challengeRecord', 'meawdoku.challengeInvite', 'meawdoku.challengeStart']) {
    ok(typeof read('../../src/modules/meawdoku/locales/th.json')[k] === 'string' && typeof read('../../src/modules/meawdoku/locales/en.json')[k] === 'string', k + ' in th and en');
  }
  ok(stage.includes('if (!challenge) writeJson(PREFS_KEY'), 'challenge play does not overwrite lab prefs');
  const app = readText('../../src/App.svelte');
  ok(app.includes('playingLab || meawdokuChallenge'), 'app shell renders Meawdoku for a challenge link');
  const labs = readText('../../src/lib/labGames.ts');
  ok(labs.includes('export async function loadMeawdokuChallenge'), 'challenge loader exists');
  console.log('meawdoku challenge link ok');
}

{
  const stage = readText('../../src/modules/meawdoku/MeawdokuStage.svelte');
  ok(stage.includes('data-testid="mwd-share-board"'), 'in-game share button exists');
  ok(stage.includes('canShareBoard && !run.puzzle.tutorial && (run.puzzle.board ?? 0) > 0'), 'in-game share hidden on the lesson board and behind the share flag');
  ok(stage.includes("t('meawdoku.shareBoardText'"), 'in-game share uses the board challenge text');
  const tools = stage.slice(stage.indexOf('data-testid="mwd-tools"'), stage.indexOf('data-testid="mwd-tools"') + 3200);
  ok(tools.includes('mwd-share-board'), 'in-game share sits in the bottom tool bar');
  for (const loc of ['th', 'en']) {
    const j = JSON.parse(readText('../../src/modules/meawdoku/locales/' + loc + '.json'));
    ok(typeof j['meawdoku.shareBoard'] === 'string' && j['meawdoku.shareBoardText'].includes('{board}') && j['meawdoku.shareBoardText'].includes('{diff}'), loc + ' share strings');
  }
  console.log('meawdoku in-game share button ok');
}
test('0.1.2: Back / close from a board, the lesson or a result returns to the Meawdoku Lobby; only the Lobby leaves the game', () => {
  const stage = readText('../../src/modules/meawdoku/MeawdokuStage.svelte');
  const lab = readText('../../src/modules/meawdoku/MeawdokuLab.svelte');
  ok(stage.includes('statusBar?.setBack(stepBack)'), 'top bar Back is owned by the stage');
  ok(/function stepBack\(\)[^]*?if \(phase === 'intro'\) \{ onExit\(\); return; \}[^]*?toLobby\(\);/.test(stage), 'Lobby leaves, anything else returns to the Lobby');
  ok(/function toLobby\(\)[^]*?phase = 'intro';/.test(stage), 'toLobby shows the intro Lobby');
  ok(/function toLobby\(\)[^]*?run\.status === 'play' && !run\.puzzle\.tutorial[^]*?writeJson\(RUN_KEY, s\); saved = s;/.test(stage), 'unfinished board stays saved for Resume');
  ok(/function toLobby\(\)[^]*?window\.clearTimeout\(buildTimer\);[^]*?window\.clearTimeout\(endTimer\);/.test(stage), 'pending build / result timers are cancelled');
  ok(stage.includes('data-testid="mwd-close" onclick={() => afterWin(toLobby)}'), 'result close returns to the Lobby');
  ok(!stage.includes('afterWin(onExit)'), 'result close no longer leaves the game');
  ok(stage.includes('statusBar?.setBack(null)'), 'status bar Back is released on destroy');
  ok(!/pushState|popstate/.test(stage + lab), 'no extra history entries (device back never loops)');
  ok(lab.includes('bind:backHandler={stageBack}') && lab.includes('onExit={exitBack}'), 'rotate-gate exit follows the same Back path');
  ok(lab.includes('<MeawdokuStage onExit={onClose}'), 'leaving from the Lobby still calls the app close');
  const mod = read('../../src/modules/meawdoku/module.json');
  eq(mod.version, '0.1.6', 'module version');
});
test('no skip on loss: the loss dialog offers retry (primary) and close, never a new board', () => {
  const stage = readText('../../src/modules/meawdoku/MeawdokuStage.svelte');
  ok(stage.includes("{#if !result.tutorial && result.won}<button type=\"button\" class=\"mwd-primary\" data-testid=\"mwd-next\""), 'next board button only renders after a win');
  ok(!stage.includes("result.won ? t('meawdoku.next') : t('meawdoku.newBoard')"), 'loss dialog no longer labels a new-board button');
  ok(stage.includes("class={result.won ? 'mwd-ghost' : 'mwd-primary'} data-testid=\"mwd-retry\""), 'retry is the primary button on a loss');
  ok(/if \(!result\?\.won\) return;\n\s*boards = \{ \.\.\.boards/.test(stage), 'nextBoard refuses to advance an uncleared board');
  ok(!/data-testid="mwd-board-(pick|select|input)"/.test(stage), 'no board-number picker is added');
  eq(read('../../src/modules/meawdoku/module.json').version, '0.1.6', 'meawdoku bumped to 0.1.6');
});
test('star checklist: clear / no mackerel lost / difficulty goal, stars = met conditions', () => {
  setRuleOverrides({});
  const base = { won: true, timeSec: 30, mistakes: 0, livesLeft: 3, hintsUsed: 0, hintsShown: 0, difficulty: 'easy', size: 6, profile: 'meawdoku-easy' };
  const ids = (f: typeof base) => starChecklistFor(f).items.map((i) => i.earned);
  eq(starChecklistFor(base).items.map((i) => i.id), ['clear', 'clean', 'goal'], 'three conditions in order');
  eq(starChecklistFor(base).items.map((i) => i.label.th), ['ผ่านกระดาน', 'ไม่เสียปลาทู', 'ไม่ใช้คำใบ้'], 'easy labels');
  eq(starChecklistFor({ ...base, difficulty: 'normal' }).items[2].label, { th: 'ไม่ใช้คำใบ้และทัน 6 นาที', en: 'No hints & within 6 min' }, 'normal goal label names the target time');
  eq(starConditionsFor('hard').map((c) => c.label.th), ['ผ่านกระดาน', 'ไม่เสียปลาทู', 'ไม่ใช้คำใบ้และทัน 10 นาที'], 'rules sheet lists hard conditions');
  eq(starConditionsFor('easy')[2].label.en, 'No hints used', 'easy goal ignores time');
  eq(starChecklistFor(base).items.map((i) => i.label.en), ['Board cleared', 'No mackerel lost', 'No hints used'], 'english labels');
  eq([ids(base), starChecklistFor(base).stars], [[true, true, true], 3], '3 stars');
  eq(ids({ ...base, hintsUsed: 1 }), [true, true, false], 'hint used misses the goal → 2');
  eq(ids({ ...base, mistakes: 1 }), [true, false, true], 'mackerel lost, no hint → 2 (goal still met)');
  eq(ids({ ...base, mistakes: 1, hintsUsed: 1 }), [true, false, false], '1 star');
  eq([ids({ ...base, won: false }), starChecklistFor({ ...base, won: false }).stars], [[false, false, false], 0], 'loss → 0');
  eq(ids({ ...base, timeSec: 9999 }), [true, true, true], 'easy ignores time');
  for (const d of ['normal', 'hard'] as const) {
    const n = { ...base, difficulty: d };
    eq(ids({ ...n, timeSec: STAR_TIME_SEC[d] }), [true, true, true], d + ' at the target time → 3');
    eq(ids({ ...n, timeSec: STAR_TIME_SEC[d] + 1 }), [true, true, false], d + ' over the target time → 2');
    eq(ids({ ...n, hintsUsed: 1 }), [true, true, false], d + ' hint used → 2');
  }
  // starsFor (meawdoku:stars defaults) agrees with the checklist for every combination.
  for (const d of ['easy', 'normal', 'hard'] as const) for (const won of [true, false]) for (const mistakes of [0, 1, 2]) for (const hintsUsed of [0, 1]) for (const timeSec of [10, STAR_TIME_SEC[d] + 1]) {
    const f = { ...base, difficulty: d, won, mistakes, hintsUsed, timeSec };
    eq(starsFor(f), starChecklistFor(f).stars, 'starsFor matches checklist ' + JSON.stringify([d, won, mistakes, hintsUsed, timeSec]));
  }
});

test('star bank: best per board, replay adds only the positive delta, totals per difficulty', () => {
  let bank = emptyStarBank();
  let rec = recordBoardStars(bank, 'easy', 1, 1);
  eq([rec.prevBest, rec.best, rec.delta], [0, 1, 1], 'first win 1 star → +1');
  bank = rec.bank;
  rec = recordBoardStars(bank, 'easy', 1, 3);
  eq([rec.prevBest, rec.best, rec.delta], [1, 3, 2], 'replay to 3 stars → +2');
  bank = rec.bank;
  rec = recordBoardStars(bank, 'easy', 1, 3);
  eq([rec.best, rec.delta, totalStars(rec.bank)], [3, 0, 3], 'replay 3 stars again → +0, still 3');
  bank = rec.bank;
  rec = recordBoardStars(bank, 'easy', 1, 2);
  eq([rec.best, rec.delta], [3, 0], 'worse replay keeps the best');
  rec = recordBoardStars(bank, 'easy', 1, 0);
  eq([rec.best, rec.delta], [3, 0], 'a loss never removes stars');
  eq(recordBoardStars(bank, 'easy', 0, 3).delta, 0, 'lesson board 0 is not recorded');
  eq(recordBoardStars(bank, 'easy', 2, 3, true).delta, 0, 'tutorial flag is not recorded');
  bank = recordBoardStars(bank, 'normal', 4, 2).bank;
  bank = recordBoardStars(bank, 'hard', 1, 3).bank;
  bank = recordBoardStars(bank, 'easy', 2, 9).bank;
  eq(bestStars(bank, 'easy', 2), 3, 'stars clamp to 3');
  eq(starsByDifficulty(bank), { easy: 6, normal: 2, hard: 3 }, 'per-difficulty totals');
  eq(totalStars(bank), 11, 'total across difficulties');
  // Backward compatible: old prefs without a bank, and malformed data.
  eq(parseStarBank(undefined), emptyStarBank(), 'missing bank → empty');
  eq(parseStarBank({ easy: { 1: 2, 0: 3, x: 1, 3: 'a' }, normal: null, hard: { 5: 7 } }), { easy: { 1: 2 }, normal: {}, hard: { 5: 3 } }, 'malformed entries dropped, clamped');
  eq(parseStarBank(JSON.parse(JSON.stringify(bank))), bank, 'round trip through storage');
  const stage = readText('../../src/modules/meawdoku/MeawdokuStage.svelte');
  ok(stage.includes('data-testid="mwd-help-stars"') && stage.includes('data-testid="mwd-star-checks"') && stage.includes('data-testid="mwd-star-bank"'), 'win checklist and lobby bank are rendered');
  ok(stage.includes('starBest = rec.bank'), 'a win records the board in the bank');
});
test('combo: consecutive right cats within the decay earn +0, +50, +100 and track the best combo', () => {
  const p = { comboDecaySec: 7, comboStepPoints: 50 };
  let c = newCombo();
  c = comboOnCat(c, p, 1000);
  eq([c.combo, c.lastStepBonus, c.comboBonusTotal, c.expiresAtMs], [1, 0, 0, 8000], 'first right cat is x1 (+0)');
  c = comboOnCat(c, p, 3000);
  eq([c.combo, c.lastStepBonus, c.comboBonusTotal], [2, 50, 50], 'second right cat within decay is x2 (+50)');
  c = comboOnCat(c, p, 6000);
  eq([c.combo, c.lastStepBonus, c.comboBonusTotal, c.maxCombo], [3, 100, 150, 3], 'third is x3 (+100)');
  c = comboOnCat(c, p, 6500);
  eq([c.combo, c.lastStepBonus, c.comboBonusTotal], [4, 150, 300], 'fourth is x4 (+150)');
  eq(comboFraction(c, p, 6500), 1, 'bar starts full');
  ok(Math.abs(comboFraction(c, p, 10000) - 0.5) < 1e-9, 'bar is half after half the decay');
  const t = comboOnCat(newCombo(), p, 0, true);
  eq(t.combo, 0, 'lesson board never counts');
  const off = comboOnCat(newCombo(), { comboDecaySec: 0, comboStepPoints: 50 }, 0);
  eq(off.combo, 0, 'decay 0 turns the combo off');
});

test('combo: decay running out drops the combo to 0 but keeps the earned bonus and best combo', () => {
  const p = { comboDecaySec: 5, comboStepPoints: 50 };
  let c = comboOnCat(comboOnCat(newCombo(), p, 0), p, 1000);
  eq([c.combo, c.comboBonusTotal], [2, 50], 'x2');
  eq(expireCombo(c, 5999).combo, 2, 'still alive just before the decay ends');
  c = expireCombo(c, 6000);
  eq([c.combo, c.expiresAtMs, c.comboBonusTotal, c.maxCombo], [0, null, 50, 2], 'decay end resets combo, keeps bonus');
  c = comboOnCat(c, p, 7000);
  eq([c.combo, c.comboBonusTotal], [1, 50], 'next right cat starts again at x1, bonus kept');
  // A late placement after the decay also starts over at x1.
  let d = comboOnCat(comboOnCat(newCombo(), p, 0), p, 1000);
  d = comboOnCat(d, p, 20000);
  eq([d.combo, d.comboBonusTotal], [1, 50], 'late cat is x1');
});

test('combo: a mistake resets the combo to 0 and keeps the earned bonus; pause holds the decay', () => {
  const p = { comboDecaySec: 3, comboStepPoints: 50 };
  let c = comboOnCat(comboOnCat(comboOnCat(newCombo(), p, 0), p, 500), p, 1000);
  eq([c.combo, c.comboBonusTotal], [3, 150], 'x3');
  c = comboOnMistake(c);
  eq([c.combo, c.expiresAtMs, c.comboBonusTotal, c.maxCombo], [0, null, 150, 3], 'mistake resets combo only');
  let d = comboOnCat(newCombo(), p, 0);
  d = pauseCombo(d, 1000);
  eq([d.pausedLeftMs, d.expiresAtMs], [2000, null], 'pause keeps 2 s left');
  eq(expireCombo(d, 60000).combo, 1, 'paused decay never runs out');
  d = resumeCombo(d, 60000);
  eq(d.expiresAtMs, 62000, 'resume continues from where it stopped');
  d = comboOnCat(d, p, 61000);
  eq(d.combo, 2, 'right cat after resume within the held time continues the combo');
});

test('combo: default decay 15 / 12 / 8 s and +50 per step, combo bonus adds to the score', () => {
  setProfileOverrides({});
  eq(COMBO_DECAY_SEC, { easy: 15, normal: 12, hard: 8 }, 'defaults');
  eq(DIFFICULTIES.map((d) => settingsFor(d).values.comboDecaySec), [15, 12, 8], 'profile defaults per difficulty');
  eq(DIFFICULTIES.map((d) => settingsFor(d).values.comboStepPoints), [50, 50, 50], '+50 per step');
  ok(MEAWDOKU_PROFILE_FIELDS.some((f) => f.id === 'comboDecaySec') && MEAWDOKU_PROFILE_FIELDS.some((f) => f.id === 'comboStepPoints'), 'editable on #/profiles');
  setRuleOverrides({});
  const base = { won: true, timeSec: 30, mistakes: 0, livesLeft: 3, hintsUsed: 0, hintsShown: 0, difficulty: 'easy', size: 6, profile: 'meawdoku-easy' };
  eq(scoreFor({ ...base, comboBonus: 150, maxCombo: 3 }), 1950, 'combo bonus is added on top of the all-positive score (base 1000 + 3 mackerel 300 + 5 hints 500)');
  eq(scoreBreakdownFor({ ...base, comboBonus: 150, maxCombo: 3 }).lines.find((l) => l.kind === 'combo'), { kind: 'combo', label: 'meawdoku.comboBonusMax', delta: 150, count: 3 }, 'breakdown lists the combo bonus row');
  eq(scoreBreakdownFor({ ...base, comboBonus: 150, maxCombo: 3 }).total, 1950, 'breakdown total includes the combo bonus');
  eq(scoreFor({ ...base, won: false, comboBonus: 150 }), 0, 'a loss stays 0');
  eq(scoreFor({ ...base, comboBonus: -50 }), 1800, 'a negative combo value is ignored, never subtracted');
});

test('combo: tier names Great, Perfect, Excellent, Unbelievable, Unreal, Insane', () => {
  eq([0, 1, 2, 3, 4, 5, 6, 7, 10].map((n) => comboLabelFor(n)), [null, null, 'Great', 'Perfect', 'Excellent', 'Unbelievable', 'Unreal', 'Insane', 'Insane'], 'tier names');
  const th = read('../../src/modules/meawdoku/locales/th.json') as Record<string, string>;
  // The rules-sheet combo guide lists the English tier names on purpose (same words in Thai and English).
  ok(!Object.entries(th).some(([k, v]) => k !== 'meawdoku.comboRulesTiers' && typeof v === 'string' && /Great|Insane/.test(v)), 'tier names are not translated');
  ok(th['meawdoku.comboRulesTiers'].includes('Great') && th['meawdoku.comboRulesTiers'].includes('Insane'), 'rules sheet lists the combo tier names');
});

test('clean cushions: bonus per difficulty, double tap stays clean, X left or cleared excludes the cushion', () => {
  setRuleOverrides({});
  eq(CLEAN_CUSHION_BONUS, { easy: 80, normal: 120, hard: 150 }, 'clean-cushion bonus per cushion: easy +80, normal +120, hard +150');
  const p = labPuzzle('easy', 1);
  const n = p.size;
  const cat = (row: number) => row * n + p.solution[row];
  const regionOf = (cell: number) => p.regions[cell];
  const solve = (r: Run, rows: number[], put: (r: Run, cell: number) => Run) => { for (const row of rows) r = put(r, cat(row)); return r; };
  const rows = [...Array(n).keys()];
  // (a) modeToggle in cat mode: a plain cat placement on an empty cell.
  const plain = solve(newRun(p), rows, (r, c) => placeCat(select(r, c), EASY, c));
  eq(plain.status, 'won', 'plain cats solve the board');
  eq(cleanCushions(plain), n, '(a) pure cat placement keeps every cushion clean');
  // (b) hamdoku double tap: first tap toggles X, the second tap restores the run before it and places the cat.
  const doubleTap = (r: Run, c: number) => { const before = r; const first = toggleX(select(r, c)); void first; return placeCat(select(before, c), EASY, c); };
  const dbl = solve(newRun(p), rows, doubleTap);
  eq(dbl.status, 'won', 'double taps solve the board');
  eq(cleanCushions(dbl), n, '(b) hamdoku double tap empty -> X -> cat keeps every cushion clean');
  eq(runFacts(dbl, 'meawdoku-easy', EASY).cleanCushions, n, 'won run facts carry the clean cushions');
  // Double tap on a cell that already had an X: the first tap removes it, the roll-back restores it, the cat replaces it.
  const xFirst = toggleX(select(newRun(p), cat(0)));
  eq(cleanCushions(doubleTap(xFirst, cat(0))), n, 'double tap on an existing X that becomes the cat is not a clear');
  // (c) X left on the board at the finish.
  const other = (row: number) => row * n + ((p.solution[row] + 1) % n);
  let left = toggleX(select(newRun(p), other(0)));
  left = solve(left, rows, doubleTap);
  eq(left.status, 'won', 'solved with an X left');
  eq(cleanCushions(left), n - 1, '(c) an X left on a cushion excludes that cushion');
  // (d) X placed then cleared: toggle off, clear X, drag erase, undo.
  let off = toggleX(select(newRun(p), other(1)));
  off = toggleX(select(off, other(1)));
  off = solve(off, rows, doubleTap);
  eq(cleanCushions(off), n - 1, '(d) X placed then tapped off excludes the cushion');
  let wiped = toggleX(select(newRun(p), other(2)));
  wiped = clearX(wiped);
  wiped = solve(wiped, rows, doubleTap);
  eq(cleanCushions(wiped), n - 1, '(d) X placed then removed with clear X excludes the cushion');
  let dragged = dragX(newRun(p), [other(3), other(4)], false);
  dragged = dragX(dragged, [other(3)], true);
  dragged = solve(dragged, rows, doubleTap);
  const dragRegions = new Set([regionOf(other(3)), regionOf(other(4))]);
  eq(cleanCushions(dragged), n - dragRegions.size, '(d) dragged X left, and dragged X erased, both exclude their cushions');
  let undone = toggleX(select(newRun(p), other(5)));
  undone = undo(undone, EASY);
  eq(undone.marks[other(5)], 0, 'undo removed the X');
  undone = solve(undone, rows, doubleTap);
  eq(cleanCushions(undone), n - 1, 'X placed then undone excludes the cushion');
  // Undo cannot wash the cleared list: clear X, then undo the clear, then clear again.
  let redo = toggleX(select(newRun(p), other(1)));
  redo = clearX(redo);
  redo = undo(redo, EASY);
  redo = clearX(redo);
  redo = solve(redo, rows, doubleTap);
  eq(cleanCushions(redo), n - 1, 'undo after clear X does not make the cushion clean again');
  // Auto-X marks every region a placed cat rules out.
  let auto = placeCat(select(newRun(p), cat(0)), EASY, cat(0));
  auto = autoX(auto);
  auto = solve(auto, rows.slice(1), doubleTap);
  ok(cleanCushions(auto) < n, 'auto-X marks exclude cushions');
  // During play the facts report 0 clean cushions, so the HUD does not count the bonus early.
  const mid = solve(newRun(p), rows.slice(0, 2), doubleTap);
  eq(runFacts(mid, 'meawdoku-easy', EASY).cleanCushions, 0, 'clean cushions are 0 while the board is in play');

  // Scoring: positive only, per difficulty, shown as a breakdown row.
  const base = { won: true, timeSec: 30, mistakes: 0, livesLeft: 3, hintsUsed: 0, hintsShown: 0, size: 6, profile: 'meawdoku-easy' };
  for (const [d, per] of [['easy', 80], ['normal', 120], ['hard', 150]] as const) {
    const total0 = scoreFor({ ...base, difficulty: d });
    const f = { ...base, difficulty: d, cleanCushions: 3 };
    const row = scoreBreakdownFor(f).lines.find((l) => l.kind === 'cleanCushions');
    eq(row, { kind: 'cleanCushions', label: 'meawdoku.scoreCleanCushions', delta: 3 * per, count: 3 }, d + ' clean-cushion row is 3 x ' + per);
    eq(scoreFor(f), total0 + 3 * per, d + ' total adds the clean-cushion bonus');
    eq(scoreFor({ ...f, cleanCushions: -2 }), total0, d + ' a negative clean-cushion count is ignored');
    eq(scoreFor({ ...f, won: false }), 0, d + ' a loss gets no clean-cushion bonus');
  }
  eq(liveScore({ ...base, difficulty: 'easy', won: false, cleanCushions: 6 }), 1800, 'HUD score while playing leaves out the clean-cushion bonus');
  eq(liveScore({ ...base, difficulty: 'easy', won: true, cleanCushions: 6 }), 1800 + 480, 'once won the live score includes it');
  const th = read('../../src/modules/meawdoku/locales/th.json') as Record<string, string>;
  const en = read('../../src/modules/meawdoku/locales/en.json') as Record<string, string>;
  eq([th['meawdoku.scoreCleanCushions'], en['meawdoku.scoreCleanCushions']], ['เบาะสะอาด ({n} เบาะ)', 'Clean cushions ({n})'], 'clean-cushion row labels');
  const stage = readText('../../src/modules/meawdoku/MeawdokuStage.svelte');
  ok(stage.includes("data-testid={line.kind === 'combo' ? 'mwd-combo-bonus' : 'mwd-break-' + line.kind}"), 'win dialog breakdown renders every line kind, so the clean-cushion row shows as mwd-break-cleanCushions');
  ok(stage.includes('{#each result.lines as line (line.kind)}'), 'win dialog lists the breakdown lines');
  ok(stage.includes('data-testid="mwd-break-toggle"') && stage.includes('aria-expanded={breakdownOpen}') && stage.includes('aria-controls="mwd-breakdown"'), 'win screen breakdown has an accessible toggle (aria-expanded + aria-controls)');
  ok(stage.includes('hidden={!breakdownOpen}') && stage.includes('let breakdownOpen = $state(false);'), 'win screen breakdown is collapsed by default');
  ok(stage.includes('breakdownOpen = false;'), 'every finished run resets the breakdown to collapsed');
  ok(stage.indexOf('data-testid="mwd-break-toggle"') > stage.indexOf('data-testid="mwd-final-score"') && stage.indexOf('data-testid="mwd-break-toggle"') < stage.indexOf('data-testid="mwd-percentile"'), 'breakdown toggle sits directly under the total score, above the percentile line');
  eq([th['meawdoku.scoreShowDetail'], th['meawdoku.scoreHideDetail']], ['ดูรายละเอียดคะแนน', 'ซ่อนรายละเอียดคะแนน'], 'Thai toggle labels');
});

test('time bonus rebalance: easy 0, normal tiers 1600 / 960 / 480 / 0, hard smooth decay max 2400', () => {
  setRuleOverrides({});
  const win = { won: true, mistakes: 0, livesLeft: 3, hintsUsed: 0, hintsShown: 0, size: 6, profile: 'meawdoku-easy' };
  eq(timeBonusFor({ ...win, difficulty: 'easy', timeSec: 0 }), 0, 'easy default none is 0');
  const star = STAR_TIME_SEC.normal;
  const tier = (timeSec: number) => timeBonusFor({ ...win, difficulty: 'normal', timeSec });
  eq([tier(star * 0.5), tier(star), tier(star * 1.5), tier(star * 1.5 + 1)], [1600, 960, 480, 0], 'normal speed tiers');
  eq(timeBonusFor({ ...win, difficulty: 'hard', timeSec: 0 }), 2400, 'hard smooth decay max 2400 at 0 s');
  eq(timeBonusFor({ ...win, difficulty: 'hard', timeSec: 300 }), 1200, 'hard smooth decay halves at 300 s');
});

test('tutorial blink: only the preview cat / X on the guided target blinks; the cushion stays steady with a static ring', () => {
  const stage = readText('../../src/modules/meawdoku/MeawdokuStage.svelte');
  ok(/class:hinted=\{!!spot && spotPending\.includes\(i\)\}/.test(stage), 'guided step targets (and hints) get the hinted class');
  ok(stage.includes("{:else if spot?.action === 'place_cat' && spotPending.includes(i)}"), 'place-cat target shows a preview cat');
  const start = stage.indexOf('.mwd-cell.hinted {');
  const hinted = stage.slice(start, stage.indexOf('}', start));
  ok(!hinted.includes('animation'), 'target cushion does not animate');
  ok(hinted.includes('box-shadow: inset 0 0 0 3px var(--success)'), 'target cushion keeps a calm static ring');
  ok(!stage.includes('@keyframes mwd-blink'), 'no cushion blink keyframes remain');
  ok(!/\.mwd-cell\.hinted\s*\{[^}]*animation/.test(stage), 'no rule animates the hinted cushion');
  ok(!/\.mwd-cell\.hinted \{[^}]*(0 0 0 2px|filter)/.test(stage), 'no extra glow or brightness on the cushion');
  ok(/\.mwd-cell\.hinted \.mwd-ghost, \.mwd-cell\.hinted \.mwd-x\.ghost \{ animation: mwd-ghost-blink 1s/.test(stage), 'preview cat and preview X blink on a 1 s cycle');
  const ghostKf = stage.slice(stage.indexOf('@keyframes mwd-ghost-blink'), stage.indexOf('@keyframes mwd-ghost-blink') + 200);
  ok(/opacity: 0\.1\d/.test(ghostKf) && ghostKf.includes('opacity: 1'), 'preview blink fades between full and almost invisible');
  ok(!ghostKf.includes('scale'), 'preview blink is a simple opacity blink, no scale');
  ok(stage.includes('.mwd-still .mwd-cell.hinted .mwd-ghost'), 'animations-off stops the preview blink');
  ok(/@media \(prefers-reduced-motion: reduce\) \{[^}]*\.mwd-cell\.hinted \.mwd-ghost/.test(stage), 'reduced motion stops the preview blink');
  ok(!/\.mwd-ghost \{[^}]*animation/.test(stage), 'plain .mwd-ghost buttons are not animated');
});
