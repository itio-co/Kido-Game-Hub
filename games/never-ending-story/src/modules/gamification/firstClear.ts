/**
 * First-clear achievement (gamification 1.1.0): the first time a player clears a minigame they earn
 * `first-clear:<game>`, which unlocks that game in the minigame menu. Pure helpers shared by minigame-core,
 * event-core and tests. No I/O: the caller owns where the ids are kept (flow progress in the player's save).
 * One definition covers every game (`perGame`), so a new game needs no catalog entry.
 */

export const FIRST_CLEAR_PREFIX = 'first-clear:';
/** window event fired once per new first clear; App shows the toast. */
export const ACHIEVEMENT_EVENT = 'nes-achievement';

export type AchievementGrant = { achievementId: string; game: string; kind: 'first-clear' };

const GAME_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;

/** Module-level game id ('cross', 'stirfry', 'stirfry-grandma'), or null when it is not a usable id. */
export function cleanGameId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const id = raw.trim().toLowerCase();
  return GAME_ID.test(id) ? id : null;
}

export function firstClearId(game: string): string | null {
  const id = cleanGameId(game);
  return id ? `${FIRST_CLEAR_PREFIX}${id}` : null;
}

export function isFirstClearId(id: string): boolean {
  return id.startsWith(FIRST_CLEAR_PREFIX) && cleanGameId(id.slice(FIRST_CLEAR_PREFIX.length)) !== null;
}

/** Game id inside a first-clear achievement id, or null. */
export function gameOfAchievement(id: string): string | null {
  return isFirstClearId(id) ? id.slice(FIRST_CLEAR_PREFIX.length) : null;
}

export function hasFirstClear(achievements: readonly string[] | null | undefined, game: string): boolean {
  const id = firstClearId(game);
  return !!id && !!achievements?.includes(id);
}

/**
 * Add the first-clear achievement for `game`. Idempotent: when it is already there (or the id is unusable)
 * the same list comes back with `granted: null`, so a second clear never grants or toasts again.
 */
export function withFirstClear(
  achievements: readonly string[] | null | undefined,
  game: string,
): { achievements: string[]; granted: AchievementGrant | null } {
  const list = [...(achievements ?? [])];
  const id = firstClearId(game);
  if (!id || list.includes(id)) return { achievements: list, granted: null };
  list.push(id);
  return { achievements: list, granted: { achievementId: id, game: id.slice(FIRST_CLEAR_PREFIX.length), kind: 'first-clear' } };
}

/** Keep only well-formed first-clear ids, without duplicates (used when reading a save). */
export function cleanAchievements(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const v of raw) if (typeof v === 'string' && isFirstClearId(v) && !out.includes(v)) out.push(v);
  return out;
}
