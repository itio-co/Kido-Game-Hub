/**
 * Achievement icon set (gamification 1.3.0): one hand-drawn glyph per achievement on a 48x48 board, drawn with
 * `currentColor` only. The medallion, ring, lock and check come from AchievementIcon.svelte and its theme tokens, so
 * an icon has an earned and a locked look without a second drawing. No external assets, no colour values here.
 *
 * Icon ids: `<metricKey>-<threshold>` for a metric tier (`streak_in_a_row-7`), `first-clear:<game>` for a game's first
 * clear. `iconIdFor` falls back from the exact id to the metric (`streak_in_a_row`), then to `first-clear` / `medal`.
 * A new game or metric adds its glyph with `registerAchievementIcon(id, svgInner)` in its own file; nothing here changes.
 */

const S = 'fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"';
const F = 'fill="currentColor"';

const BOLT = `<path ${F} stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" d="M26.5 9.5 14.5 26h8l-2.2 12.5L33.5 21.5h-8.2z"/>`;

const GLYPHS: Record<string, string> = {
  /* ---- streak tiers: bolt, double bolt, calendar, flame, crown ---- */
  'streak_in_a_row': BOLT,
  'streak_in_a_row-7': BOLT,
  'streak_in_a_row-14':
    `<path ${F} stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" d="M19.5 11 10.5 25h6.2l-1.8 11 9.6-14.5h-6.4z"/>` +
    `<path ${F} stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" d="M31 13l-7 10.6h5l-1.4 8.6 8.5-12.2h-5z"/>`,
  'streak_in_a_row-30':
    `<rect ${S} x="10" y="14" width="28" height="24" rx="4"/><path ${S} d="M10 21h28M17 10v7M31 10v7"/>` +
    `<path ${F} d="M25.5 23.5 19 31h4.4l-1.2 5 6.8-8h-4.4z"/>`,
  'streak_in_a_row-60':
    `<path ${F} stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" d="M24 8c1 6 8 9 8 18a8 8 0 0 1-16 0c0-4 2-6 3.6-8 .4 3 1.8 4 3 4.4C21.4 17 22.6 12.6 24 8z"/>`,
  'streak_in_a_row-90':
    `<path ${F} stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" d="M9.5 33 11.5 15l8 8 4.5-10 4.5 10 8-8 2 18z"/>` +
    `<path ${S} d="M10 38h28"/>`,

  /* ---- first clear: medal fallback and one glyph per minigame ---- */
  'first-clear': `<circle ${S} cx="24" cy="29" r="8"/><path ${S} d="M18 8l6 10 6-10M24 25.5v7M21 29h6"/>`,
  'first-clear:stirfry':
    `<path ${F} stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" d="M10 25h26c0 7.5-5.4 12.5-13 12.5S10 32.5 10 25z"/>` +
    `<path ${S} d="M36 27l4-2.4M17 20c-1-2 1-3 0-5M24 20c-1-2 1-3 0-5M31 20c-1-2 1-3 0-5"/>`,
  'first-clear:piano':
    `<rect ${S} x="9" y="13" width="30" height="22" rx="3.5"/><path ${S} d="M17 28v7M24 28v7M31 28v7"/>` +
    `<path ${F} d="M14.5 13h5v13h-5zM28.5 13h5v13h-5z"/>`,
  'first-clear:typing':
    `<rect ${S} x="7" y="15" width="34" height="20" rx="4"/>` +
    `<path ${S} d="M13 21h2M19 21h2M25 21h2M31 21h2M35 21h0M13 26h2M19 26h2M25 26h2M31 26h2M16 31h16"/>`,
  'first-clear:typist':
    `<path ${S} d="M9 13h30a3 3 0 0 1 3 3v14a3 3 0 0 1-3 3H25l-7 6v-6H9a3 3 0 0 1-3-3V16a3 3 0 0 1 3-3z"/>` +
    `<path ${S} d="M20 19l-5 5 5 5M28 19l5 5-5 5"/>`,
  'first-clear:stirfry-grandma':
    `<path ${F} stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" d="M11 25h26v8a5 5 0 0 1-5 5H16a5 5 0 0 1-5-5z"/>` +
    `<path ${S} d="M8.5 28h2.5M37 28h2.5M14 21h20"/>` +
    `<path ${F} d="M24 19.4c-3.4-2.6-5.4-4.4-5.4-6.7a2.9 2.9 0 0 1 5.4-1.4 2.9 2.9 0 0 1 5.4 1.4c0 2.3-2 4.1-5.4 6.7z"/>`,
  'first-clear:connecting-star':
    `<path ${S} d="M24 9.5l4.4 9.2 10.1 1.4-7.4 7 1.8 10L24 32.2l-8.9 4.9 1.8-10-7.4-7 10.1-1.4z"/>` +
    `<circle ${F} cx="24" cy="9.5" r="3"/><circle ${F} cx="38.5" cy="20.1" r="3"/><circle ${F} cx="32.9" cy="37.1" r="3"/><circle ${F} cx="15.1" cy="37.1" r="3"/><circle ${F} cx="9.5" cy="20.1" r="3"/>`,
  'first-clear:lantern-shadow':
    `<path ${S} d="M24 7v5"/><path ${F} d="M18 12h12v3.4H18zM18 34.6h12V38H18z"/>` +
    `<ellipse ${S} cx="24" cy="25" rx="13" ry="9.6"/><path ${S} d="M24 15.4v19.2M18.5 16.5c-3.2 5-3.2 13 0 18M29.5 16.5c3.2 5 3.2 13 0 18"/>` +
    `<path ${S} d="M24 38v5M20.5 43h7"/>`,
  'first-clear:river-crossing':
    `<path ${F} stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" d="M9 28h30l-5 7H14z"/>` +
    `<path ${S} d="M24 9v19"/><path ${F} stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" d="M26 11c6 3 8 9 8 14h-8z"/>` +
    `<path ${S} d="M8 40c3-2 5-2 8 0s5 2 8 0 5-2 8 0 5 2 8 0"/>`,
  'first-clear:knot-untangle':
    `<path ${S} d="M23.1 21.1L24.3 21.1L25.7 21.2L27.1 21.3L28.5 21.6L29.9 22.0L31.2 22.5L32.4 23.0L33.5 23.7L34.6 24.4L35.5 25.2L36.4 26.0L37.1 26.9L37.8 27.8L38.3 28.7L38.6 29.7L38.9 30.6L39.0 31.6L39.0 32.5L38.8 33.4L38.6 34.2L38.2 34.9L37.6 35.6L37.0 36.3L36.3 36.8L35.5 37.2L34.6 37.5L33.6 37.8L32.6 37.9L31.5 37.9L30.4 37.7L29.3 37.5L29.0 37.4M19.7 30.0L19.0 28.8L18.3 27.5L17.8 26.2L17.4 24.9L17.1 23.5L16.8 22.2L16.7 20.8L16.7 19.5L16.9 18.2L17.1 17.0L17.4 15.9L17.8 14.8L18.3 13.8L18.9 13.0L19.5 12.2L20.2 11.5L21.0 11.0L21.8 10.6L22.6 10.3L23.5 10.1L24.3 10.1L25.2 10.3L26.0 10.5L26.9 10.9L27.6 11.4L28.3 12.0L29.0 12.8L29.6 13.7L30.1 14.6L30.5 15.7L30.9 16.8L30.9 16.8M29.2 28.6L28.5 29.8L27.7 31.0L26.8 32.1L25.8 33.2L24.8 34.1L23.8 35.0L22.7 35.7L21.5 36.4L20.4 36.9L19.2 37.3L18.1 37.6L16.9 37.8L15.8 37.9L14.8 37.8L13.8 37.6L12.9 37.4L12.0 37.0L11.3 36.5L10.6 35.9L10.0 35.2L9.6 34.5L9.3 33.7L9.1 32.8L9.0 31.9L9.1 31.0L9.2 30.1L9.6 29.1L10.0 28.2L10.6 27.3L11.3 26.4L12.1 25.5L12.1 25.5"/>`,
  'first-clear:color-paths':
    `<path ${S} d="M8 13q5.5-5 10.5 0t10.5 0 10.5 0"/>` +
    `<path ${S} stroke-dasharray="6 5" d="M8 24q5.5-5 10.5 0t10.5 0 10.5 0"/>` +
    `<path ${S} stroke-dasharray="0.1 5.4" d="M8 35q5.5-5 10.5 0t10.5 0 10.5 0"/>`,
  'first-clear:squirrel-go-nuts':
    `<path ${F} stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" d="M24 21c6 0 10 5 9 11-1 5-5 8-9 8s-8-3-9-8c-1-6 3-11 9-11z"/>` +
    `<path ${F} stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" d="M12.5 21c0-5 5-8 11.5-8s11.5 3 11.5 8z"/>` +
    `<path ${S} d="M24 13c0-2 1-4 3-5"/>`,
  'first-clear:sudoku':
    `<rect ${S} x="8" y="8" width="32" height="32" rx="2"/>` +
    `<path ${S} d="M18.7 8v32M29.3 8v32M8 18.7h32M8 29.3h32"/>` +
    `<path stroke="currentColor" stroke-width="4.2" stroke-linecap="round" d="M8 24h32M24 8v32"/>` +
    `<circle ${F} cx="13.3" cy="13.3" r="2.1"/>`,
  'first-clear:quiz-dash':
    `<path ${S} d="M9 11a3 3 0 0 1 3-3h24a3 3 0 0 1 3 3v16a3 3 0 0 1-3 3H21l-7 6v-6h-2a3 3 0 0 1-3-3z"/>` +
    `<path ${S} d="M20 17.5a4 4 0 1 1 5.5 3.7c-1.2.5-1.5 1.3-1.5 2.6"/>` +
    `<circle ${F} cx="24" cy="27" r="1.6"/>` +
    `<path ${S} d="M33 36l3 3 6-7"/>`,
  'first-clear:star-spin':
    `<circle ${S} cx="24" cy="23" r="15"/>` +
    `<path ${S} d="M24 8v30M9 23h30M13.4 12.4l21.2 21.2M34.6 12.4L13.4 33.6"/>` +
    `<path ${F} d="M24 17.5l1.8 3.7 4 .6-2.9 2.8.7 4-3.6-1.9-3.6 1.9.7-4-2.9-2.8 4-.6z"/>` +
    `<path ${F} d="M20 4h8l-4 6z"/>`,
  'first-clear:cross':
    `<rect ${S} x="8" y="8" width="32" height="32" rx="3"/><path ${S} d="M8 19h32M8 29h32M19 8v32M29 8v32"/>` +
    `<path ${F} d="M19 8h10v11H19zM8 29h11v11H8zM29 29h11v11H29z"/>`,
  'first-clear:jig':
    `<path ${F} stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" d="M10 16h8a4 4 0 1 1 8 0h8v8a4 4 0 1 1 0 8v8H10V32a4 4 0 1 0 0-8z" transform="translate(24 24) scale(.82) translate(-22 -24)"/>`,
  'first-clear:slide':
    `<rect ${S} x="8" y="8" width="32" height="32" rx="4"/>` +
    `<path ${F} d="M11 11h8.5v8.5H11zM28.5 11H37v8.5h-8.5zM11 28.5h8.5V37H11zM19.5 19.5H28v8.5h-8.5z"/>`,
};

/** Add (or replace) a glyph: `svgInner` is SVG markup for a 48x48 board using `currentColor` only. */
export function registerAchievementIcon(id: string, svgInner: string): void {
  GLYPHS[id] = svgInner;
}

export const achievementIconIds = (): string[] => Object.keys(GLYPHS);

/** Glyph markup for an icon id; unknown ids fall back along `a:b-c` to `a:b`, `a`, then the medal. */
export function glyphFor(id: string): string {
  if (GLYPHS[id]) return GLYPHS[id]!;
  const base = id.startsWith('first-clear:') ? 'first-clear' : id.replace(/-\d+$/, '');
  return GLYPHS[base] ?? GLYPHS['first-clear']!;
}

/** Icon id of a metric tier. */
export const tierIconId = (metricKey: string, threshold: number): string => `${metricKey}-${threshold}`;
/** Icon id of a game's first clear. */
export const firstClearIconId = (game: string): string => `first-clear:${game}`;
