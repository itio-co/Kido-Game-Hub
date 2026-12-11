/**
 * Side-effect import: loads every module's `settings.ts` (and every `ruleSets.ts`, so layers such as star-rules have registered
 * their settings) so the God page lists them all. Convention: a module with settings registers them in `src/modules/<module>/settings.ts`.
 * A new module needs no change here.
 */
import '../rules/discover.ts';
import.meta.glob('../*/settings.ts', { eager: true });
