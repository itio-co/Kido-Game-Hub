/**
 * Side-effect import: loads every module's `ruleSets.ts` so its rule sets are registered in this bundle (God lists them all).
 * Convention: a module that has rule sets registers them in `src/modules/<module>/ruleSets.ts`. A new module needs no change here.
 */
import.meta.glob('../*/ruleSets.ts', { eager: true });
