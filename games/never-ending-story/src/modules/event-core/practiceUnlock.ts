/**
 * Minigame-menu unlocks (event-core 1.7.0). A card opens on a first clear or an older save's `played` slug.
 * Hub games (stirfry, piano, typing, typist) are tagged isLab: they stay on the menu as locked cards until then.
 * Every other lab game (stirfry-grandma, connecting-star, lantern-shadow, river-crossing, knot-untangle, color-paths, squirrel-go-nuts) is GOD only:
 * hidden from players, and while GOD is active (`state.god`) listed with a LAB badge and open whatever its lock state.
 * Challenge and event entry are not gated here.
 */
import { hasFirstClear } from '../gamification/firstClear.ts';

/** Already on the public practice menu before 0.9.2; shown locked until a first clear. */
export const HUB_LAB_GAMES = ['stirfry', 'piano', 'typing', 'typist'] as const;
export type HubLabGame = (typeof HUB_LAB_GAMES)[number];

export function isHubLabGame(game: string): boolean {
  return (HUB_LAB_GAMES as readonly string[]).includes(game);
}

export type PracticeCard = { game: string; slug: string; future: boolean };

export type UnlockState = { played: readonly string[]; achievements: readonly string[]; god?: boolean };

/** A GOD-only lab game: tagged isLab and not a hub game that players already had on the menu. */
export function isGodOnlyLab(game: string, isLab: (id: string) => boolean): boolean {
  return isLab(game) && !isHubLabGame(game);
}

/**
 * A first clear of this game, or a pre-0.9.2 `played` slug, opens the card. Future placeholders stay closed.
 * While GOD is active every lab game (pass `isLab`) is open whatever its lock state.
 */
export function cardUnlocked(card: PracticeCard, state: UnlockState, isLab?: (id: string) => boolean): boolean {
  if (card.future) return false;
  if (state.god === true && isLab?.(card.game)) return true;
  return state.played.includes(card.slug) || hasFirstClear(state.achievements, card.game);
}

/**
 * Whether the practice menu lists this card. Hub lab games stay visible (locked) so players know to
 * clear them in a challenge or event. Every other lab game is listed only while GOD is active.
 */
export function cardListed(card: PracticeCard, state: UnlockState, isLab: (id: string) => boolean): boolean {
  if (card.future) return true;
  if (isGodOnlyLab(card.game, isLab)) return state.god === true;
  return true;
}

/** Lock caption: hub / lab games wait for a challenge or event; case puzzles keep the case number. */
export function lockKind(card: PracticeCard & { caseNo?: string }): 'challenge' | 'case' | 'soon' {
  if (card.future || card.caseNo === 'soon') return 'soon';
  if (isHubLabGame(card.game) || card.caseNo === 'hub' || card.caseNo === 'lab') return 'challenge';
  return 'case';
}
