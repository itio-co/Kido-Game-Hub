/** Context a MinigameHost gives the games inside it (and their WinResultDialog). */
export const HOST_KEY = Symbol('minigame-host');

export type MinigameHostApi = {
  /**
   * "Play again": end this game session (unmount it, clear its session data), then streak screen if any,
   * then the splash/loading screen, then mount a fresh session.
   * `endSession` clears the module's saved in-progress run (session data, not bests or saves).
   */
  replay: (endSession?: (() => void) | null, handoff?: Record<string, string>) => void;
  /** True for a session mounted by "play again": a game with a start menu may begin its round right away. */
  readonly relaunch: boolean;
  /**
   * Small plain values the finished session passed to `replay` for the next one (e.g. the quote to avoid
   * repeating). Copied, never shared; empty for the first session.
   */
  readonly handoff: Readonly<Record<string, string>>;
};
