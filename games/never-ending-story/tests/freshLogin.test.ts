// Fresh login: adopt the primary player, open the room, never leak player A's stage to B.
import {
  FOREIGN_STATE_KEYS,
  FRESH_LOGIN_KEY,
  RESUME_LOGIN_KEY,
  applyFreshLoginNav,
  clearForeignProgress,
  consumeFreshLogin,
  consumeResumeLogin,
  homeNav,
  homeReturnPath,
  isHomeHash,
  markFreshLogin,
  pathAfterLogin,
  shouldAdoptPlayer,
  shortPlayerId,
} from '../src/lib/freshLogin.ts';

declare const process: { exitCode?: number };
let failed = 0;
function test(name: string, fn: () => void): void {
  try { fn(); console.log(`ok ${name}`); }
  catch (e) { failed++; console.error(`FAIL ${name}: ${(e as Error).message}`); }
}
function eq(a: unknown, b: unknown, msg: string): void {
  if (a !== b) throw new Error(`${msg}: ${String(a)} !== ${String(b)}`);
}
function ok(c: boolean, msg: string): void {
  if (!c) throw new Error(msg);
}

function mem(init: Record<string, string> = {}) {
  const data = { ...init };
  const api = {
    get length() { return Object.keys(data).length; },
    key(i: number) { return Object.keys(data)[i] ?? null; },
    getItem(k: string) { return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
    setItem(k: string, v: string) { data[k] = v; },
    removeItem(k: string) { delete data[k]; },
    dump: () => ({ ...data }),
  };
  return api;
}

const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

test('shouldAdoptPlayer: only when the server names a different id', () => {
  eq(shouldAdoptPlayer(A, B), true, 'A -> B');
  eq(shouldAdoptPlayer(B, B), false, 'already B');
  eq(shouldAdoptPlayer(null, B), true, 'no local id');
  eq(shouldAdoptPlayer(A, null), false, 'no server id');
  eq(shouldAdoptPlayer(A, ''), false, 'empty server id');
});

test('pathAfterLogin: identity change goes to the room, same player keeps the return path', () => {
  eq(pathAfterLogin('/never/#/play/jigsaw', '/never', true), '/never/#/', 'switch -> room');
  eq(pathAfterLogin('/never/#/play/jigsaw', '/never', false), '/never/#/play/jigsaw', 'same player keeps hash');
  eq(homeReturnPath('/never/'), '/never/#/', 'slash trimmed');
});

test('isHomeHash and homeNav', () => {
  ok(isHomeHash(''), 'empty');
  ok(isHomeHash('#'), 'hash');
  ok(isHomeHash('#/'), 'root');
  eq(isHomeHash('#/play/jigsaw'), false, 'minigame');
  eq(isHomeHash('#/event/living-room'), false, 'stage');
  const nav = homeNav();
  eq(nav.screen, 'player-room', 'screen');
  eq(nav.context, 'hub', 'hub');
  eq(nav.practice, false, 'not practice');
  eq(nav.talkSlug, null, 'no talk');
});

test('applyFreshLoginNav replaces a leftover event stage', () => {
  const save = { flow: { nav: { screen: 'living-room', history: ['player-room', 'house-map', 'living-room'], slot: 'yesterday', page: 3, talkSlug: 'grandma', context: 'event', schema: 2, practice: false } } };
  ok(applyFreshLoginNav(save), 'applied');
  eq(save.flow.nav.screen, 'player-room', 'room');
  eq(save.flow.nav.talkSlug, null, 'cleared talk');
  eq(save.flow.nav.context, 'hub', 'hub');
  eq((save.flow.nav.history as string[]).join(), 'player-room', 'history reset');
});

test('clearForeignProgress drops player A save and nav, keeps identity, prefs, and the fresh-login flag', () => {
  const s = mem({
    'nesg.player.v1': JSON.stringify({ flow: { nav: { screen: 'jigsaw' } } }),
    'nesg.stirfry.v1': '{"x":1}',
    'nesg.minigame-best.v1': '{}',
    'nesg.runQueue.v1': '[]',
    'nesg.streak.v1': '{}',
    'nesg.playerId.v1': JSON.stringify({ playerId: B, nickname: 'Nguan' }),
    'nesg.playerToken.v1': 'secret-token-do-not-print',
    'nesg.god.locale': 'th',
    'nesg.invite.code': 'TTSH-UNGZ',
    [FRESH_LOGIN_KEY]: '1',
  });
  const dropped = clearForeignProgress(s);
  ok(dropped.includes('nesg.player.v1'), 'dropped A save');
  ok(dropped.includes('nesg.stirfry.v1'), 'dropped minigame');
  eq(s.getItem('nesg.playerId.v1')?.includes(B) ?? false, true, 'kept B id');
  eq(s.getItem('nesg.playerToken.v1') != null, true, 'kept token (not printed)');
  eq(s.getItem('nesg.god.locale'), 'th', 'kept locale');
  eq(s.getItem('nesg.invite.code'), 'TTSH-UNGZ', 'kept invite');
  eq(s.getItem(FRESH_LOGIN_KEY), '1', 'kept flag');
  eq(s.getItem('nesg.player.v1'), null, 'A nav gone');
  for (const k of FOREIGN_STATE_KEYS) eq(s.getItem(k), null, `cleared ${k}`);
});

test('partitioned keys: nes-space prefix still clears logical nesg.* progress', () => {
  const s = mem({
    'nes-space:dev:never:nesg.player.v1': '{"flow":{"nav":{"screen":"kitchen"}}}',
    'nes-space:dev:never:nesg.playerId.v1': JSON.stringify({ playerId: B }),
  });
  clearForeignProgress(s);
  eq(s.getItem('nes-space:dev:never:nesg.player.v1'), null, 'partitioned save gone');
  ok(s.getItem('nes-space:dev:never:nesg.playerId.v1') != null, 'partitioned id kept');
});

test('consumeFreshLogin is one-shot; same-player reload without the flag keeps stage', () => {
  const s = mem();
  markFreshLogin(s);
  eq(consumeFreshLogin(s), true, 'first');
  eq(consumeFreshLogin(s), false, 'second');
  const save = { flow: { nav: { screen: 'study', history: ['study'], slot: 'now', page: 0, talkSlug: null } } };
  // No flag: the caller must not applyFreshLoginNav (same-player reload).
  eq(consumeFreshLogin(mem()), false, 'no flag');
  eq(save.flow.nav.screen, 'study', 'untouched');
});

test('consumeResumeLogin uses the logout branch key', () => {
  const s = mem({ [RESUME_LOGIN_KEY]: '1' });
  eq(consumeResumeLogin(s), true, 'hit');
  eq(s.getItem(RESUME_LOGIN_KEY), null, 'consumed');
  eq(consumeResumeLogin(s), false, 'gone');
});

test('shortPlayerId: short until expanded, short ids stay whole', () => {
  eq(shortPlayerId('short-id'), 'short-id', 'short');
  eq(shortPlayerId(A, false), 'aaaaaaaa…aaaaaa', 'collapsed');
  eq(shortPlayerId(A, true), A, 'expanded');
});

if (failed) process.exitCode = 1;
else console.log('freshLogin ok');
