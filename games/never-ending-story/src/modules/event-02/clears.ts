/** Case 02 minigame first clears (GDP 4.3, owner t138u): a win inside the case records the game's first-clear achievement, which unlocks it in the minigame menu. */
import { recordClear } from '../minigame-core/firstClear.ts';
import type { AchievementGrant } from '../gamification/firstClear.ts';

/** Case step -> minigame module id (the first-clear game id). */
export const CASE02_GAMES = { stirfry: 'stirfry-grandma', knot: 'knot-untangle', lantern: 'lantern-shadow', 'connecting-star': 'connecting-star' } as const;

/** Record the first clear of the minigame played at this step. Idempotent (the stage may already have recorded it). */
export function recordCaseClear(step: string): AchievementGrant | null {
  const game = (CASE02_GAMES as Record<string, string>)[step];
  return game ? recordClear(game, true) : null;
}
