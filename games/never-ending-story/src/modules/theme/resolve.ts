import { DEFAULT_THEME, isThemeId, parseTheme, type ThemeId } from '../../lib/themeIds.ts';

export type ThemeSurface = 'hub' | 'event' | 'other';

export type ThemeResolveInput = {
  /** Where the player is looking. Event surfaces include event rooms, event overlays, and story-mode minigames. */
  surface: ThemeSurface;
  /** Saved preference from the player's room picker. */
  playerTheme?: unknown;
  /**
   * Theme declared by the active event (event record wins over the pack/flow default).
   * Ignored when missing or unknown.
   */
  eventTheme?: unknown;
};

/**
 * Theme precedence (event vs player's room):
 *
 * 1. If the current surface is an event and the active event (or its pack) declares
 *    a known theme, that theme wins so the event can match its content.
 *    The player's room preference does not override it while the event is active.
 * 2. Otherwise (player's room / hub, practice, and anything without a declaration)
 *    use `player.uiTheme`, defaulting to `console`.
 * 3. Unknown ids always fall back to `console`.
 *
 * Leaving the event returns the chrome to the player's saved theme.
 */
export function resolveTheme(input: ThemeResolveInput): ThemeId {
  if (input.surface === 'event' && isThemeId(input.eventTheme)) {
    return input.eventTheme;
  }
  return parseTheme(input.playerTheme, DEFAULT_THEME);
}

/** Event-owned surfaces: story context, event HUD, or a story-mode minigame run. */
export function isEventSurface(opts: {
  context?: string | null;
  playMode?: string | null;
  showCaseUi?: boolean;
}): boolean {
  if (opts.playMode === 'story') return true;
  if (opts.context === 'event') return true;
  if (opts.showCaseUi) return true;
  return false;
}

export function declaredEventTheme(flow: {
  theme?: unknown;
  events?: Array<{ eventId?: string; theme?: unknown }>;
} | null | undefined, eventId?: string | null): ThemeId | undefined {
  if (!flow) return undefined;
  const ev = eventId ? flow.events?.find((item) => item.eventId === eventId) : undefined;
  if (isThemeId(ev?.theme)) return ev.theme;
  if (isThemeId(flow.theme)) return flow.theme;
  return undefined;
}
