import type { CompatibilityIssue } from './compatibility';

/** Context a MinigameHost gives the games inside it (and their WinResultDialog). */
export const HOST_KEY = Symbol.for('nes.minigame-host');

/** Reactive compatibility box (a $state object) so games can pause when the profile is not met. */
export const COMPAT_KEY = Symbol.for('nes.minigame-compat');

export type CompatStatus = {
  ok: boolean;
  issue: CompatibilityIssue | null;
};

export type MinigameHostApi = {
  /** False when this session's compatibility profile is not met (wrong orientation, and so on). */
  readonly compatible: boolean;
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

/** Context a MinigameHost gives games so they can fill the shared top status bar. */
export const STATUS_BAR_KEY = Symbol.for('nes.minigame-status-bar');

/** Optional App-level sound control for the minigame settings sheet. */
export const MINIGAME_SETTINGS_KEY = Symbol.for('nes.minigame-settings');

export type MetroControl = {
  on: boolean;
  toggle: () => void;
  onLabel: string;
  offLabel: string;
};

/** Optional trophy / practice chips shown on the per-game header row. */
export type PlayMeta = {
  best?: string;
  difficulty?: string;
  practice?: string | null;
};

export type StatusBarApi = {
  setTimer: (label: string | null) => void;
  setMetronome: (ctrl: MetroControl | null) => void;
  setDetail: (text: string | null) => void;
  setBack: (fn: (() => void) | null) => void;
  setTitle: (text: string | null) => void;
  setMeta: (meta: PlayMeta | null) => void;
};

export type MinigameSettingsApi = {
  soundEnabled: boolean;
  setSound: (enabled: boolean) => void;
};
