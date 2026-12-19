// First-clear rule: the first win of any game grants `first-clear:<game>` once, and the player's save keeps it.
import { ACHIEVEMENT_EVENT, cleanAchievements, cleanGameId, firstClearId, gameOfAchievement, hasFirstClear, isFirstClearId, withFirstClear } from '../src/modules/gamification/firstClear.ts';
import { peekFirstClearPage, recordClear, setFirstClearStore, takeFirstClearPage, type FirstClearStore } from '../src/modules/minigame-core/firstClear.ts';
import { cardIsNew, cardListed, cardUnlocked, isGodOnlyLab, isHubLabGame, lockKind } from '../src/modules/event-core/practiceUnlock.ts';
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

// every game the menu and the Lab know today, plus a future one: one rule, no per-game catalog
const GAMES = ['cross', 'jig', 'slide', 'stirfry', 'piano', 'typing', 'typist', 'stirfry-grandma', 'some-future-game'];

function memoryStore(): { store: FirstClearStore; list: string[]; adds: number } {
  const state = { list: [] as string[], adds: 0, store: null as unknown as FirstClearStore };
  state.store = { has: (id) => state.list.includes(id), add: (g) => { state.adds++; state.list = withFirstClear(state.list, g.game).achievements; } };
  return state;
}

test('ids: clean, namespaced, reversible, hostile input rejected', () => {
  ok(firstClearId('Cross') === 'first-clear:cross', 'lower-cased');
  ok(gameOfAchievement('first-clear:stirfry-grandma') === 'stirfry-grandma', 'game back');
  ok(isFirstClearId('first-clear:jig') && !isFirstClearId('streak-7-row') && !isFirstClearId('first-clear:'), 'is');
  ok(cleanGameId('') === null && cleanGameId('a b') === null && cleanGameId('../x') === null && cleanGameId('x'.repeat(41)) === null && cleanGameId('-lead') === null, 'rejected');
  ok(cleanGameId(7) === null && firstClearId('') === null, 'non-string');
});

test('withFirstClear is idempotent', () => {
  const a = withFirstClear([], 'cross');
  ok(a.granted?.achievementId === 'first-clear:cross' && a.achievements.length === 1, 'first grant');
  const b = withFirstClear(a.achievements, 'cross');
  ok(b.granted === null && b.achievements.length === 1, 'second grant is a no-op');
  ok(withFirstClear(undefined, '!!').granted === null, 'bad id grants nothing');
  ok(hasFirstClear(a.achievements, 'cross') && !hasFirstClear(a.achievements, 'jig'), 'has');
});

test('cleanAchievements keeps only valid unique ids', () => {
  const c = cleanAchievements(['first-clear:cross', 'first-clear:cross', 'streak-7-row', 5, 'first-clear:Bad Id']);
  ok(c.length === 1 && c[0] === 'first-clear:cross', JSON.stringify(c));
  ok(cleanAchievements('nope').length === 0, 'not an array');
});

test('hook: first win grants once for every game; repeat wins do nothing', () => {
  for (const game of GAMES) {
    const m = memoryStore();
    setFirstClearStore(m.store);
    const first = recordClear(game, true);
    ok(first?.achievementId === `first-clear:${game}` && first.kind === 'first-clear', `${game} first`);
    ok(recordClear(game, true) === null && recordClear(game, true) === null, `${game} repeat`);
    ok(m.adds === 1 && m.list.length === 1, `${game} stored once`);
  }
  setFirstClearStore(null);
});

test('hook: a loss, no store, or a bad id never grants', () => {
  const m = memoryStore();
  ok(recordClear('cross', true) === null, 'no store yet');
  setFirstClearStore(m.store);
  ok(recordClear('cross', false) === null && m.adds === 0, 'loss');
  ok(recordClear('', true) === null && recordClear('a b', true) === null && m.adds === 0, 'bad ids');
  ok(recordClear('cross', true) !== null, 'then a win grants');
  setFirstClearStore(null);
});

test('hook: a clear already in the save (older device, merged account) never re-grants', () => {
  const m = memoryStore();
  m.list = ['first-clear:piano'];
  setFirstClearStore(m.store);
  ok(recordClear('piano', true) === null && m.adds === 0, 'already cleared');
  setFirstClearStore(null);
});

test('hook: a failing store (save not loaded yet) can retry on the next clear', () => {
  let ready = false;
  const list: string[] = [];
  setFirstClearStore({ has: (id) => list.includes(id), add: (g) => { if (!ready) throw new Error('not ready'); list.push(g.achievementId); } });
  ok(recordClear('jig', true) === null && list.length === 0, 'not ready: nothing granted');
  ready = true;
  ok(recordClear('jig', true) !== null && list.length === 1, 'retry grants');
  setFirstClearStore(null);
});

test('hook: dispatches the achievement event once per grant', () => {
  const seen: unknown[] = [];
  const g = globalThis as unknown as { window?: unknown; CustomEvent?: unknown };
  const prev = { window: g.window, CustomEvent: g.CustomEvent };
  g.CustomEvent = class { type: string; detail: unknown; constructor(t: string, i: { detail: unknown }) { this.type = t; this.detail = i.detail; } };
  g.window = { dispatchEvent: (e: { type: string; detail: unknown }) => { if (e.type === ACHIEVEMENT_EVENT) seen.push(e.detail); return true; } };
  try {
    const m = memoryStore();
    setFirstClearStore(m.store);
    recordClear('slide', true);
    recordClear('slide', true);
    ok(seen.length === 1, `events ${seen.length}`);
  } finally {
    g.window = prev.window;
    g.CustomEvent = prev.CustomEvent;
    setFirstClearStore(null);
  }
});


test('hook: queues a one-shot achievement page, then consumes it', () => {
  const m = memoryStore();
  setFirstClearStore(m.store);
  ok(peekFirstClearPage() === null, 'empty before');
  recordClear('cross', true);
  ok(peekFirstClearPage()?.game === 'cross', 'queued');
  ok(peekFirstClearPage()?.game === 'cross', 'peek does not consume');
  ok(takeFirstClearPage()?.game === 'cross' && peekFirstClearPage() === null, 'taken once');
  ok(takeFirstClearPage() === null, 'second take is empty');
  recordClear('cross', true);
  ok(peekFirstClearPage() === null, 'repeat clear does not queue again');
  setFirstClearStore(null);
  ok(peekFirstClearPage() === null, 'store reset clears the queue');
});

test('practice menu: hub lab games list locked until first clear; GOD-only lab games are hidden from players; played is honoured', () => {
  const stir = { game: 'stirfry', slug: 'flow/practice/stirfry', future: false, caseNo: 'hub' };
  const jig = { game: 'jig', slug: 'flow/practice/jig-1', future: false, caseNo: '01' };
  const grandma = { game: 'stirfry-grandma', slug: 'flow/practice/stirfry-grandma', future: false, caseNo: 'lab' };
  const empty = { played: [], achievements: [] };
  const lab = (id: string) => ['stirfry', 'piano', 'typing', 'typist', 'stirfry-grandma'].includes(id);
  ok(isHubLabGame('stirfry') && !isHubLabGame('jig'), 'hub set');
  ok(cardListed(stir, empty, lab) && !cardUnlocked(stir, empty), 'stirfry listed, locked');
  ok(cardListed(jig, empty, lab) && !cardUnlocked(jig, empty), 'jig listed, locked');
  ok(!cardListed(grandma, empty, lab), 'grandma hidden from players');
  ok(lockKind(stir) === 'challenge' && lockKind(jig) === 'case', 'lock captions');
  const cleared = { played: [], achievements: ['first-clear:stirfry', 'first-clear:stirfry-grandma'] };
  ok(cardUnlocked(stir, cleared) && cardUnlocked(grandma, cleared), 'first clear opens both');
  ok(!cardListed(grandma, cleared, lab), 'a player who cleared a lab game still does not see it (GOD only)');
  const legacy = { played: ['flow/practice/stirfry', 'flow/practice/jig-1'], achievements: [] };
  ok(cardUnlocked(stir, legacy) && cardUnlocked(jig, legacy), 'older played slugs still unlock');
});

test('practice menu: while GOD is active the lab games list and open whatever their lock state', () => {
  const ids = ['stirfry-grandma', 'connecting-star', 'lantern-shadow', 'river-crossing', 'knot-untangle', 'color-paths', 'squirrel-go-nuts', 'sudoku', 'quiz-dash', 'star-spin'];
  const labIds = ['stirfry', 'piano', 'typing', 'typist', ...ids];
  const lab = (id: string) => labIds.includes(id);
  const card = (game: string) => ({ game, slug: `flow/practice/${game}`, future: false, caseNo: 'lab' });
  const player = { played: [], achievements: [] };
  const god = { played: [], achievements: [], god: true };
  for (const id of ids) {
    ok(isGodOnlyLab(id, lab), `${id} is GOD-only`);
    ok(!cardListed(card(id), player, lab) && !cardUnlocked(card(id), player, lab), `${id} hidden and closed for a player`);
    ok(cardListed(card(id), god, lab) && cardUnlocked(card(id), god, lab), `${id} listed and open for GOD, no clear needed`);
  }
  ok(!isGodOnlyLab('stirfry', lab) && !isGodOnlyLab('jig', lab), 'hub games and story puzzles are not GOD-only');
  ok(cardListed(card('stirfry'), player, lab) && !cardUnlocked(card('stirfry'), player, lab), 'hub game still listed locked for a player');
  ok(cardUnlocked(card('stirfry'), god, lab), 'GOD opens a hub game too');
  ok(!cardUnlocked(card('jig'), god, lab), 'GOD does not open a story puzzle (not a lab game)');
  ok(!cardUnlocked({ ...card('connecting-star'), future: true }, god, lab), 'a future placeholder stays closed');
});

test('practice "new" badge: an open card the player already played is not new (event-core 1.9.2)', () => {
  const cross = { game: 'cross', slug: 'flow/practice/cross-0', future: false };
  const jigCard = { game: 'jig', slug: 'flow/practice/jig-1', future: false };
  const typing = { game: 'typing', slug: 'flow/practice/typing', future: false };
  // cleared in the event / a challenge (first clear), never opened from the menu: used to show "new"
  const cleared = { played: [], achievements: ['first-clear:cross', 'first-clear:jig', 'first-clear:typing'], seen: [] };
  ok(!cardIsNew(cross, cleared), 'first clear in the event: crossword is not new');
  ok(!cardIsNew(jigCard, cleared), 'first clear in the event: jigsaw is not new');
  ok(!cardIsNew(typing, cleared), 'first clear in a challenge: typing is not new');
  // older save: unlocked by `played`
  ok(!cardIsNew(cross, { played: ['flow/practice/cross-0'], achievements: [], seen: [] }), 'older played slug: not new');
  // stars on the practice levels without a recorded first clear
  ok(!cardIsNew(jigCard, { played: ['flow/practice/jig-1'], achievements: [], seen: [], levels: { jig: [0, 2] } }), 'level stars: not new');
  ok(!cardIsNew(jigCard, { played: ['flow/practice/jig-1'], achievements: [], seen: [] }), 'older played slug opens and is not new');
  // opened from the menu before
  ok(!cardIsNew(cross, { ...cleared, seen: ['flow/practice/cross-0'] }), 'seen: not new');
  // GOD opens lab cards without a clear: an unplayed open card is still new
  const lab = { played: [], achievements: [], seen: [], god: true };
  const star = { game: 'connecting-star', slug: 'flow/practice/connecting-star', future: false };
  ok(cardIsNew(star, { ...lab }, cardUnlocked(star, lab, (id) => id === 'connecting-star')), 'GOD lab card never played: new');
  ok(!cardIsNew(star, { ...lab, achievements: ['first-clear:connecting-star'] }), 'GOD lab card cleared: not new');
  // locked cards never show the badge
  ok(!cardIsNew(cross, { played: [], achievements: [], seen: [] }), 'locked card: no badge');
  ok(!cardIsNew({ ...cross, future: true }, cleared), 'future card: no badge');
});

process.exitCode = failed ? 1 : 0;
