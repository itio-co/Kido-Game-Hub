/**
 * Stir-Fry with Grandma: theme-agnostic story stage on the rhythm engine.
 * A theme (themes.json) supplies every visual, string prefix, chart seed, win rule and reveal;
 * the stage logic here never names an event, a case or a lock digit.
 */
/**
 * Game id for the first-clear rule (minigame-core `recordClear`, gamification `first-clear:stirfry-grandma`).
 * Same as the module id, so it matches the module's `tags.isLab`: while that tag is set the clear is stored but the
 * game is never listed in the player's minigame menu (lib/labGames `isLabGame`); GOD replays it from the Lab menu.
 * Removing the tag and adding a practice card with this game id graduates it, and GOD saves with the clear arrive unlocked.
 */
export const GAME_ID = 'stirfry-grandma';

export type StageDifficulty = 'easy' | 'normal' | 'hard';
export const STAGE_DIFFICULTIES: StageDifficulty[] = ['easy', 'normal', 'hard'];

/** What Grandma's recipe card shows on a win. Fixed per theme, never derived from the score. */
export type StoryReveal =
  | { kind: 'text'; key: string }
  | { kind: 'number'; value: number }
  | { kind: 'image'; src: string; altKey: string };

export type StageTheme = {
  /** i18n prefix for theme lines: invite1, invite2, accept, rim, cardTitle, win, lose (and reveal for kind text). */
  copy: string;
  /** Image paths under public/img. */
  background: string;
  portrait: string;
  dish: string;
  /** localStorage key for this theme's run and bests (kept apart from practice `#/play/stirfry`). */
  storageKey: string;
  /** Fixed chart seed per difficulty: the same chart every time this theme is played. */
  seeds: Record<StageDifficulty, number>;
  /** Minimum stars (1..3) that count as a win. */
  winStars: 1 | 2 | 3;
  /** Grandma's taps on the wok rim before the card flips (story beat, not a counter). */
  rimTaps: number;
  reveal: StoryReveal;
};

/** What the stage hands back to whoever opened it (a lab today, an event later). */
export type StageResult = {
  theme: string;
  won: boolean;
  difficulty: StageDifficulty;
  seed: number;
  score: number;
  stars: 1 | 2 | 3;
  progress: number;
  reveal: StoryReveal | null;
};

/** Look up a theme in a theme table (themes.ts passes themes.json). */
export function pickTheme(themes: Record<string, StageTheme>, id: string): StageTheme {
  const theme = themes[id];
  if (!theme) throw new Error(`unknown stirfry-grandma theme ${id}`);
  return theme;
}

export const seedFor = (theme: StageTheme, diff: StageDifficulty): number => theme.seeds[diff];

/** A run wins when it reaches the theme's star bar. The reveal is attached only on a win. */
export function stageResult(
  themeId: string,
  theme: StageTheme,
  run: { difficulty: StageDifficulty; seed: number; score: number; stars: 1 | 2 | 3; progress: number },
): StageResult {
  const won = run.stars >= theme.winStars;
  return { theme: themeId, won, ...run, reveal: won ? theme.reveal : null };
}

const SEED_MAX = 2 ** 31;
/** Problems with a theme entry (empty list = valid). Checked by tests for every theme in themes.json. */
export function themeErrors(id: string, theme: StageTheme): string[] {
  const errors: string[] = [];
  for (const key of ['copy', 'background', 'portrait', 'dish', 'storageKey'] as const) {
    if (typeof theme[key] !== 'string' || !theme[key]) errors.push(`${id}.${key} missing`);
  }
  if (theme.storageKey === 'nesg.stirfry.v1') errors.push(`${id}.storageKey must not reuse the practice store`);
  const seeds = STAGE_DIFFICULTIES.map((d) => theme.seeds?.[d]);
  seeds.forEach((s, i) => {
    if (!Number.isInteger(s) || (s as number) <= 0 || (s as number) >= SEED_MAX) errors.push(`${id}.seeds.${STAGE_DIFFICULTIES[i]} invalid`);
  });
  if (new Set(seeds).size !== seeds.length) errors.push(`${id}.seeds must differ per difficulty`);
  if (![1, 2, 3].includes(theme.winStars)) errors.push(`${id}.winStars must be 1, 2 or 3`);
  if (!Number.isInteger(theme.rimTaps) || theme.rimTaps < 1 || theme.rimTaps > 6) errors.push(`${id}.rimTaps must be 1..6`);
  const r = theme.reveal;
  if (!r || !['text', 'number', 'image'].includes(r.kind)) errors.push(`${id}.reveal.kind invalid`);
  else if (r.kind === 'text' && !r.key) errors.push(`${id}.reveal.key missing`);
  else if (r.kind === 'number' && !Number.isInteger(r.value)) errors.push(`${id}.reveal.value must be an integer`);
  else if (r.kind === 'image' && (!r.src || !r.altKey)) errors.push(`${id}.reveal.src/altKey missing`);
  return errors;
}
