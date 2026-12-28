/**
 * Theme-agnostic completion bus. A minigame publishes its result; modules such as `item` subscribe and decide rewards.
 * Publishing never throws to the game. A subscriber error is swallowed so one module cannot break play.
 * Every minigame publishes each finished round here once (wins and losses). The first clear is derived from it.
 */
import { recordClear } from './firstClear.ts';
import { sharedSlot } from './shared.ts';

export type MinigameResultEvent = {
  game: string;
  won: boolean;
  theme?: string;
  /** Puzzle, level, or figure id when the game has one. */
  puzzle?: string;
  stars?: number;
  hints?: number;
  ms?: number;
};

export type MinigameResultHandler = (event: MinigameResultEvent) => void;

const handlers = sharedSlot('results', () => new Set<MinigameResultHandler>());

/** Subscribe to published minigame results. Returns an unsubscribe function. */
export function onMinigameResult(handler: MinigameResultHandler): () => void {
  handlers.add(handler);
  return () => { handlers.delete(handler); };
}

/** Publish a finished round. Returns the first-clear grant when this win was the game's first clear. */
export function publishResult(event: MinigameResultEvent): ReturnType<typeof recordClear> {
  if (!event.game) return null;
  let grant: ReturnType<typeof recordClear> = null;
  try { grant = recordClear(event.game, event.won); } catch { /* first clear must not break the game */ }
  for (const handler of handlers) {
    try { handler(event); } catch { /* a subscriber must not break the game */ }
  }
  return grant;
}

/** Test helper. */
export function clearMinigameResultHandlers(): void {
  handlers.clear();
}
