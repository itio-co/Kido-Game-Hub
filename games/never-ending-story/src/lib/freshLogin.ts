/**
 * Fresh login / account switch (t1023u, t1026u, t1027u).
 * After a LINE sign-in, an account switch, or logout then login, this device must
 * adopt the server (primary) player and open that player's room — never a leftover
 * stage, hash, or save from the previous player or session.
 * Same-player reloads do not use this path and keep their usual nav restore.
 */
/** Set by switchPlayer; consumed once on the next boot to open the player's room. */
export const FRESH_LOGIN_KEY = 'nesg.resumeHome.v1';

/** Set by nes-logout (`src/lib/logout.ts` on branch cursor/nes-logout). Same key so the two branches merge cleanly. */
export const RESUME_LOGIN_KEY = 'nesg.resumeLogin.v1';

/** Device prefs that are not a player identity. Kept on account switch (matches nes-logout LOGOUT_KEEP_KEYS). */
export const SESSION_KEEP_KEYS = new Set([
  'nesg.invite.code',
  'nesg.share.from',
  'nesg.god.passwordSession.v1',
  'nesg.god.stayOut.v1',
  'nesg.god.locale',
  'nesg.god.float.v1',
  'nesg.rules.v1',
  'nesg.godAccess.v1',
  FRESH_LOGIN_KEY,
  RESUME_LOGIN_KEY,
]);

/** Identity keys rewritten after a switch, then kept. */
export const IDENTITY_KEYS = new Set(['nesg.playerId.v1', 'nesg.playerToken.v1']);

export type HomeNav = {
  screen: 'player-room';
  history: string[];
  slot: 'now';
  page: number;
  talkSlug: null;
  context: 'hub';
  schema: number;
  practice: false;
};

/** The player's own room: hub, no leftover event/practice stage. */
export function homeNav(): HomeNav {
  return {
    screen: 'player-room',
    history: ['player-room'],
    slot: 'now',
    page: 0,
    talkSlug: null,
    context: 'hub',
    schema: 2,
    practice: false,
  };
}

export function isHomeHash(hash: string): boolean {
  return hash === '' || hash === '#' || hash === '#/';
}

export function homeReturnPath(appBase: string): string {
  const base = appBase.replace(/\/$/, '') || '/never';
  return `${base}/#/`;
}

export function shouldAdoptPlayer(localId: string | null | undefined, serverId: string | null | undefined): boolean {
  return typeof serverId === 'string' && serverId.length > 0 && serverId !== localId;
}

/** Logical `nesg.*` key, even when storage is partitioned (`nes-space:…:nesg.*`). */
export function nesgLogicalKey(raw: string): string | null {
  const i = raw.indexOf('nesg.');
  return i >= 0 ? raw.slice(i) : null;
}

type SimpleStorage = {
  length: number;
  key: (index: number) => string | null;
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
};

/** Drop previous-player progress and nav. Keep device prefs and the keys in `keep`. */
export function clearForeignProgress(storage: SimpleStorage, keep: ReadonlySet<string> = new Set()): string[] {
  const doomed: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const raw = storage.key(i);
    if (!raw) continue;
    const logical = nesgLogicalKey(raw);
    if (!logical) continue;
    if (SESSION_KEEP_KEYS.has(logical) || IDENTITY_KEYS.has(logical) || keep.has(logical) || keep.has(raw)) continue;
    doomed.push(raw);
  }
  for (const key of doomed) storage.removeItem(key);
  return doomed;
}

/** Keys that must not leak from player A to player B (progress, nav, boards). */
export const FOREIGN_STATE_KEYS: readonly string[] = [
  'nesg.player.v1',
  'nesg.stirfry.v1',
  'nesg.eggs.v1',
  'nesg.minigame-best.v1',
  'nesg.typist.v1',
  'nesg.typing.v1',
  'nesg.piano.v1',
  'nesg.sync.v1',
  'nesg.streak.v1',
  'nesg.streakPending.v1',
  'nesg.runQueue.v1',
  'nesg.boardCache.v1',
];

export function markFreshLogin(storage: Pick<SimpleStorage, 'setItem'>): void {
  storage.setItem(FRESH_LOGIN_KEY, '1');
}

export function consumeFlag(storage: Pick<SimpleStorage, 'getItem' | 'removeItem'>, key: string): boolean {
  try {
    const hit = storage.getItem(key) === '1';
    if (hit) storage.removeItem(key);
    return hit;
  } catch {
    return false;
  }
}

export function consumeFreshLogin(storage: Pick<SimpleStorage, 'getItem' | 'removeItem'>): boolean {
  return consumeFlag(storage, FRESH_LOGIN_KEY);
}

export function consumeResumeLogin(storage: Pick<SimpleStorage, 'getItem' | 'removeItem'>): boolean {
  return consumeFlag(storage, RESUME_LOGIN_KEY);
}

export function applyFreshLoginNav(save: { flow?: { nav?: unknown } }): boolean {
  if (!save.flow) return false;
  save.flow.nav = homeNav();
  return true;
}

/** After a sign-in that changed the player, return to the room, not the previous hash/stage. */
export function pathAfterLogin(back: string, appBase: string, identityChanged: boolean): string {
  return identityChanged ? homeReturnPath(appBase) : back;
}

/** Shorten a long player id for the Settings row; the full id is shown when `expanded`. */
export function shortPlayerId(id: string, expanded = false): string {
  if (expanded || id.length <= 16) return id;
  return `${id.slice(0, 8)}…${id.slice(-6)}`;
}
