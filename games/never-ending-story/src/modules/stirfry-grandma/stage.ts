/**
 * Stir-Fry with Grandma: theme-agnostic story stage on the rhythm engine.
 * A theme (themes.json) supplies every visual, string prefix, chart seed, win rule and reveal;
 * the stage logic here never names an event, a case or a lock digit.
 */
import { defineMinigame } from '../minigame-core/define.ts';
import { appStorage } from '../../lib/deployment.ts';
import { stirfryStars } from './ruleSets.ts';
/**
 * Game id for the first-clear rule (minigame-core `recordClear`, gamification `first-clear:stirfry-grandma`).
 * Same as the module id, so it matches the module's `tags.isLab`: while that tag is set the clear is stored but the
 * game is never listed in the player's minigame menu (lib/labGames `isLabGame`); GOD replays it from the Lab menu.
 * Removing the tag and adding a practice card with this game id graduates it, and GOD saves with the clear arrive unlocked.
 */
export const GAME_ID = 'stirfry-grandma';
defineMinigame({ id: GAME_ID, kind: 'minigame', modes: ['practice', 'story'] });

export type StageDifficulty = 'easy' | 'normal' | 'hard';
export const STAGE_DIFFICULTIES: StageDifficulty[] = ['easy', 'normal', 'hard'];

/** What Grandma's recipe card shows on a win. Fixed per theme, never derived from the score. */
export type StoryReveal =
  | { kind: 'text'; key: string }
  | { kind: 'number'; value: number }
  | { kind: 'image'; src: string; altKey: string };

/** Lab rule: the intro is a short how-to (these three lines), never story. */
export const HOWTO_LINES = ['howto1', 'howto2', 'howto3'] as const;
/** Theme lines every theme must have (plus invite1..N when `invite` > 0, and reveal for kind text). */
export const THEME_LINES = [...HOWTO_LINES, 'accept', 'rim', 'cardTitle', 'win', 'lose'] as const;
export const INVITE_MAX = 4;

export type StageTheme = {
  /** i18n prefix for theme lines: howto1..3, accept, rim, cardTitle, win, lose, invite1..N (and reveal for kind text). */
  copy: string;
  /** Optional story lines (invite1..N) shown with Grandma's portrait above the how-to. Event themes only; the lab has none. */
  invite?: number;
  /** Image paths under public/img. */
  background: string;
  portrait: string;
  dish: string;
  /** localStorage key for this theme's run and bests (kept apart from practice `#/play/stirfry`). */
  storageKey: string;
  /** Fixed chart seed per difficulty: the same chart every time this theme is played. */
  seeds: Record<StageDifficulty, number>;
  /** Minimum stars (1..3) that count as a win. 1 = every finished chart wins (the pack has no lose threshold, GDP-0006 §4.3). */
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

/**
 * Where the stage keeps the theme's best stars per difficulty (`{ easy: { bestScore, bestStars }, ... }`).
 * Not the engine's run store (`storageKey`): rhythm 1.4.0 story mode rewrites that store on teardown with the state from
 * before the finish (Svelte teardown reads pre-update state), which drops the bests. Kept apart from the practice store too.
 */
export const bestsKey = (theme: StageTheme): string => `${theme.storageKey}.bests`;

/** i18n keys of the theme's invite lines (empty for the lab theme). */
export const inviteKeys = (theme: StageTheme): string[] => Array.from({ length: theme.invite ?? 0 }, (_, i) => `${theme.copy}.invite${i + 1}`);

/** Every i18n key a theme needs (tests check th and en have them all). */
export function themeKeys(theme: StageTheme): string[] {
  const keys = [...THEME_LINES.map((k) => `${theme.copy}.${k}`), ...inviteKeys(theme)];
  if (theme.reveal?.kind === 'text') keys.push(theme.reveal.key);
  if (theme.reveal?.kind === 'image') keys.push(theme.reveal.altKey);
  return keys;
}

/** A run wins when it reaches the theme's star bar. The reveal is attached only on a win. */
export function stageResult(
  themeId: string,
  theme: StageTheme,
  run: { difficulty: StageDifficulty; seed: number; score: number; stars: 1 | 2 | 3; progress: number },
): StageResult {
  // Star rule `stars:stirfry-grandma` (ruleSets.ts, God-tunable on the Rules page; default = the pack's own rule, same as the engine's).
  const stars = stirfryStars(run.score, run.progress, run.difficulty);
  const won = stars >= theme.winStars;
  return { theme: themeId, won, ...run, stars, reveal: won ? theme.reveal : null };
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
  if (theme.invite !== undefined && (!Number.isInteger(theme.invite) || theme.invite < 0 || theme.invite > INVITE_MAX)) errors.push(`${id}.invite must be 0..${INVITE_MAX}`);
  if (!Number.isInteger(theme.rimTaps) || theme.rimTaps < 1 || theme.rimTaps > 6) errors.push(`${id}.rimTaps must be 1..6`);
  const r = theme.reveal;
  if (!r || !['text', 'number', 'image'].includes(r.kind)) errors.push(`${id}.reveal.kind invalid`);
  else if (r.kind === 'text' && !r.key) errors.push(`${id}.reveal.key missing`);
  else if (r.kind === 'number' && !Number.isInteger(r.value)) errors.push(`${id}.reveal.value must be an integer`);
  else if (r.kind === 'image' && (!r.src || !r.altKey)) errors.push(`${id}.reveal.src/altKey missing`);
  return errors;
}

export type RunStorage = {
  getItem(key: string): string | null;
  removeItem(key: string): void;
};

/** True when there is no in-progress run to resume (missing, empty, or already a fresh ready run). */
export function isFreshRunPayload(raw: string | null): boolean {
  if (!raw) return true;
  try {
    const data = JSON.parse(raw) as Record<string, unknown>;
    if (!data || typeof data !== 'object') return true;
    const num = (k: string) => (typeof data[k] === 'number' ? (data[k] as number) : 0);
    return (
      (data.phase === 'ready' || data.phase == null) &&
      num('score') === 0 &&
      num('combo') === 0 &&
      num('progress') === 0 &&
      num('ingredientHits') === 0 &&
      num('ingredientMiss') === 0 &&
      num('cue') === 0 &&
      num('stirBeat') === 0 &&
      data.ingredientDue == null &&
      data.startedAt == null
    );
  } catch {
    return true;
  }
}

/**
 * Drop the theme's in-progress run (score, combo, timers, ingredients, phase, resume snapshot).
 * Keeps `<storageKey>.bests` (local best stars) and first-clear / server rewards, which are not stored on this key.
 */
export function resetRunState(theme: StageTheme, storage: RunStorage = appStorage): void {
  storage.removeItem(theme.storageKey);
}

/** Score summary popup data (0.4.2, t1112u): pass = the theme's star bar (winStars). The lab theme needs 2 stars:
 *  the dish filled to 100% or score >= the pack's 2-star score (default 900), per the stars:stirfry-grandma rule. */
export function summaryOf(result: Pick<StageResult, 'won' | 'stars'>, theme: Pick<StageTheme, 'winStars'>): { pass: boolean; need: 1 | 2 | 3 } {
  return { pass: result.won, need: theme.winStars };
}
