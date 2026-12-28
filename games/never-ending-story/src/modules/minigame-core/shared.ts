/**
 * One slot per page for minigame-core state. Standalone module bundles (scripts/buildModules.mjs) each carry their own
 * copy of minigame-core, so module-level state would split between the app and every game. globalThis keeps one copy.
 */
export function sharedSlot<T>(name: string, init: () => T): T {
  const key = Symbol.for('nes.minigame-core.' + name);
  const g = globalThis as Record<symbol, unknown>;
  return (g[key] ??= init()) as T;
}
