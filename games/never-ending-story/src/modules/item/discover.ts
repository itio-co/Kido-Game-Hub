/**
 * Side-effect import: loads every module's `rewards.ts` so its reward rules and items are registered.
 * Convention: a module that awards items on a minigame result registers them in `src/modules/<module>/rewards.ts`.
 * A new consumer needs no change here.
 */
import.meta.glob('../*/rewards.ts', { eager: true });
