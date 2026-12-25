/**
 * Lab games: modules whose module.json has `tags.isLab` and a `lab.ts` view entry.
 * Only tags are bundled up front (virtual:nes-module-tags, vite.config.ts); each lab.ts (and its wasm) is a lazy chunk that
 * loadLab() fetches after the caller's GOD check. The precache skips these chunks.
 */
import type { Component } from 'svelte';
import MODULE_TAGS from 'virtual:nes-module-tags';
import { isLab, normalizeTags, type ModuleTags } from './moduleTags';
import { loadGameComponent } from './moduleLoader';

const VIEWS = import.meta.glob('../modules/*/lab.ts') as Record<string, () => Promise<{ default: Component<{ onClose: () => void }> }>>;

export type LabGame = { id: string; tags: ModuleTags; hasView: boolean; route: string };

/** Locale keys for the app status-bar title pill while a lab game is open. */
export const LAB_TITLE_KEYS: Record<string, string> = {
  'river-crossing': 'riverCrossing.title',
  'connecting-star': 'connectingStar.title',
  'lantern-shadow': 'lanternShadow.title',
  'knot-untangle': 'knotUntangle.title',
  'stirfry-grandma': 'stirfryGrandma.title',
  'squirrel-go-nuts': 'squirrelNuts.title',
  sudoku: 'sudoku.title',
  meawdoku: 'meawdoku.title',
  'color-paths': 'colorPaths.title',
  'quiz-dash': 'quizDash.title',
  'star-spin': 'starSpin.title',
};


export const LAB_GAMES: LabGame[] = Object.entries(MODULE_TAGS)
  .filter(([, tags]) => isLab(tags))
  .map(([id, tags]) => ({
    id,
    tags: normalizeTags(tags),
    hasView: !!VIEWS[`../modules/${id}/lab.ts`],
    route: `#/play/${id}`,
  }))
  .sort((a, b) => a.id.localeCompare(b.id));

/** True when this module's `module.json` has `tags.isLab`. Used by the minigame menu, not by challenge or event entry. */
export function isLabGame(id: string): boolean {
  return LAB_GAMES.some((g) => g.id === id);
}

/** Lazy-load a lab.ts view. Refuses unless the caller passed its role-policy check (`can(role, 'lab:view')`). */
export async function loadLab(id: string, allowed: boolean): Promise<Component<{ onClose: () => void }>> {
  if (allowed !== true) throw new Error('lab games are GOD only');
  const load = VIEWS[`../modules/${id}/lab.ts`];
  if (!load || !LAB_GAMES.some((g) => g.id === id && g.hasView)) throw new Error(`unknown lab game ${id}`);
  return loadGameComponent<{ onClose: () => void }>(id, 'default', load);
}

/**
 * Meawdoku Challenge link (`#/challenge/meawdoku/<difficulty>/<board>`): anyone holding the link may open
 * Meawdoku on that board, even without lab:view. Plain `#/play/meawdoku` stays GOD only.
 */
export function isMeawdokuChallengeRoute(hash: string): boolean {
  return /^#\/challenge\/meawdoku\/(easy|normal|hard)\/\d{1,6}\/?(?:\?.*)?$/.test(hash ?? '');
}

/** Lazy-load the Meawdoku view for a Challenge link (the link itself is the permission). */
export async function loadMeawdokuChallenge(): Promise<Component<{ onClose: () => void }>> {
  const load = VIEWS['../modules/meawdoku/lab.ts'];
  if (!load) throw new Error('meawdoku lab view missing');
  return loadGameComponent<{ onClose: () => void }>('meawdoku', 'default', load);
}
