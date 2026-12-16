/**
 * Side-effect import: loads every module's `profiles.ts` so the God page lists every registered profile schema.
 * Convention: a game with profiles registers them in `src/modules/<module>/profiles.ts`. A new game needs no change here.
 */
import.meta.glob('../*/profiles.ts', { eager: true });
