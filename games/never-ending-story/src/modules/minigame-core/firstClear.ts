/**
 * Shared first-clear hook (minigame-core 1.11.0). Rule (owner, 5 Dec 2026): the first time a player clears ANY
 * minigame they earn a gamification achievement that unlocks the game in the minigame menu.
 *
 * Every game reaches `recordClear` through a shared path: `submitFinishedRun` (ranked/practice runs: stirfry, piano,
 * typing, typist, challenge crossword/jigsaw/slide), `reportWin` (story puzzles) and, for lab stages that own their
 * result, an explicit call. The host app registers ONE store (`setFirstClearStore`); this module never touches storage itself.
 * Idempotent: only the first clear per game id grants, queues the full-screen achievement page, and unlocks.
 */
import { ACHIEVEMENT_EVENT, cleanGameId, firstClearId, type AchievementGrant } from '../gamification/firstClear.ts';

/** Where first-clear achievements live. The app backs it with the player's save (flow.achievements). */
export type FirstClearStore = {
  has(achievementId: string): boolean;
  /** Persist the achievement (and any menu unlock tied to it). Called at most once per id. */
  add(grant: AchievementGrant): void;
};

let store: FirstClearStore | null = null;
const inFlight = new Set<string>();
/** The grant waiting to be shown as the full-screen first-clear page. Taken once when the page is dismissed. */
let pendingPage: AchievementGrant | null = null;

export function setFirstClearStore(next: FirstClearStore | null): void {
  store = next;
  inFlight.clear();
  if (next === null) pendingPage = null;
}

/** A first-clear grant waiting to be shown after the win dialog is dismissed, or null. */
export function peekFirstClearPage(): AchievementGrant | null {
  return pendingPage;
}

/** Consume the pending page so it is shown only once. */
export function takeFirstClearPage(): AchievementGrant | null {
  const grant = pendingPage;
  pendingPage = null;
  return grant;
}

/**
 * `won` is the game's own win rule (a lab stage with a star bar passes its `StageResult.won`).
 * Returns the grant when this call was the first clear, otherwise null (not a win, no store, repeat, bad id).
 */
export function recordClear(game: string, won: boolean): AchievementGrant | null {
  if (!won || !store) return null;
  const id = firstClearId(game);
  const clean = cleanGameId(game);
  if (!id || !clean || inFlight.has(id) || store.has(id)) return null;
  inFlight.add(id);
  const grant: AchievementGrant = { achievementId: id, game: clean, kind: 'first-clear' };
  try {
    store.add(grant);
  } catch {
    inFlight.delete(id);
    return null;
  }
  pendingPage = grant;
  try { window.dispatchEvent(new CustomEvent(ACHIEVEMENT_EVENT, { detail: grant })); } catch { /* no window (tests) */ }
  return grant;
}
