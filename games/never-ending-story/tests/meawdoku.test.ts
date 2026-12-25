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
import { COMBO_DECAY_SEC } from '../src/modules/meawdoku/profiles.ts';
import { comboLabelFor, comboFraction, comboOnCat, comboOnMistake, expireCombo, newCombo, pauseCombo, resumeCombo } from '../src/modules/meawdoku/combo.ts';
import { STAR_TIME_SEC, liveScore, scoreFor, starsFor } from '../src/modules/meawdoku/ruleSets.ts';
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
    eq(s.maxHints, null, 'unlimited hints');
    eq([s.regionHighlight, s.regionPatterns, s.showRegionBorders, s.undo, s.animations, s.sound, s.haptics], [true, false, false, true, true, true, false], 'helpers');
    eq(s.timer, 'countUp', 'count up');
  }
  eq(meawdokuProfiles.list().find((p) => p.id === 'meawdoku-normal')?.label, { th: 'ปานกลาง', en: 'Normal' }, 'ปานกลาง');
  eq(MEAWDOKU_PROFILE_FIELDS.map((f) => f.id), ['lives', 'controls', 'timer', 'autoX', 'regionHighlight', 'regionPatterns', 'showRegionBorders', 'undo', 'maxHints', 'animations', 'sound', 'haptics', 'comboDecaySec', 'comboStepPoints'], 'schema');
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
  eq(hintsLeft(r, EASY), Infinity, 'unlimited');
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
  eq(scoreFor({ ...base, timeSec: 100 }), 900, 'easy 1000 − 100s');
  eq(scoreFor({ ...base, difficulty: 'normal', timeSec: 100, mistakes: 1, hintsUsed: 1 }), 1700, 'normal 2000 − 100 − 100 − 100');
  eq(scoreFor({ ...base, difficulty: 'hard', timeSec: 300, mistakes: 2, hintsUsed: 1 }), 2400, 'hard 3000 − 300 − 200 − 100');
  eq(scoreFor({ ...base, won: false }), 0, 'loss score 0');
  eq(scoreFor({ ...base, timeSec: 5000 }), 0, 'never below 0');
  eq(scoreFor({ ...base, hintsShown: 4 }), 970, 'a cancelled hint is free');
  eq(liveScore({ ...base, won: false, timeSec: 40 }), 960, 'HUD score counts a win in progress');
  eq(STAR_TIME_SEC, { easy: 180, normal: 360, hard: 600 }, 'provisional times');
  setRuleOverrides({ 'meawdoku:stars@easy': { rules: [{ when: { metric: 'won', op: '==', value: true }, then: 1 }], otherwise: 0 } });
  eq(starsFor(base), 1, 'God override applies');
  setRuleOverrides({});
  const facts = runFacts(newRun(lesson), 'meawdoku-easy', EASY);
  eq(Object.keys(facts).sort(), ['comboBonus', 'difficulty', 'hintsShown', 'hintsUsed', 'livesLeft', 'maxCombo', 'mistakes', 'profile', 'size', 'timeSec', 'won'], 'facts');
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

test('combo: default decay 7 / 5 / 3 s and +50 per step, combo bonus adds to the score', () => {
  setProfileOverrides({});
  eq(COMBO_DECAY_SEC, { easy: 7, normal: 5, hard: 3 }, 'defaults');
  eq(DIFFICULTIES.map((d) => settingsFor(d).values.comboDecaySec), [7, 5, 3], 'profile defaults per difficulty');
  eq(DIFFICULTIES.map((d) => settingsFor(d).values.comboStepPoints), [50, 50, 50], '+50 per step');
  ok(MEAWDOKU_PROFILE_FIELDS.some((f) => f.id === 'comboDecaySec') && MEAWDOKU_PROFILE_FIELDS.some((f) => f.id === 'comboStepPoints'), 'editable on #/profiles');
  setRuleOverrides({});
  const base = { won: true, timeSec: 30, mistakes: 0, livesLeft: 3, hintsUsed: 0, hintsShown: 0, difficulty: 'easy', size: 6, profile: 'meawdoku-easy' };
  eq(scoreFor({ ...base, comboBonus: 150, maxCombo: 3 }), 1120, 'combo bonus is added');
  eq(scoreFor({ ...base, won: false, comboBonus: 150 }), 0, 'a loss stays 0');
  eq(scoreFor({ ...base, comboBonus: -50 }), 970, 'a negative combo value is ignored, never subtracted');
});

test('combo: tier names Great, Perfect, Excellent, Unbelievable, Unreal, Insane', () => {
  eq([0, 1, 2, 3, 4, 5, 6, 7, 10].map((n) => comboLabelFor(n)), [null, null, 'Great', 'Perfect', 'Excellent', 'Unbelievable', 'Unreal', 'Insane', 'Insane'], 'tier names');
  const th = read('../../src/modules/meawdoku/locales/th.json');
  ok(!Object.values(th).some((v) => typeof v === 'string' && /Great|Insane/.test(v)), 'tier names are not translated');
});
