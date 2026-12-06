/**
 * Theme-agnostic completion bus. A minigame publishes its result; modules such as `item` subscribe and decide rewards.
 * Publishing never throws to the game. A subscriber error is swallowed so one module cannot break play.
 */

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

const handlers = new Set<MinigameResultHandler>();

/** Subscribe to published minigame results. Returns an unsubscribe function. */
export function onMinigameResult(handler: MinigameResultHandler): () => void {
  handlers.add(handler);
  return () => { handlers.delete(handler); };
}

/** Publish a finished run. Safe to call from a game after it has built its own typed result. */
export function publishResult(event: MinigameResultEvent): void {
  if (!event.game) return;
  for (const handler of handlers) {
    try { handler(event); } catch { /* a subscriber must not break the game */ }
  }
}

/** Test helper. */
export function clearMinigameResultHandlers(): void {
  handlers.clear();
}
