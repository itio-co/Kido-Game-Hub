import type { Component } from 'svelte';
import { rhythmRuleset, RHYTHM_VERSION, type RhythmRulesetParams } from './ruleset';
import type { RhythmMash } from './mash';

/** Tunable timing knobs. Every pack supplies its own values (see its ruleset registry). */
export type RhythmParams = RhythmRulesetParams;

/** Engine defaults for the current rhythm version. Packs snapshot their own copy. */
export const DEFAULT_PARAMS: RhythmParams = rhythmRuleset(RHYTHM_VERSION)!.params;

export type Judgement = 'perfect' | 'good' | 'miss' | 'extra-hit' | 'extra-miss';

/** What the pack's stage component receives every frame. */
export type StageProps = {
  progress: number; // 0..100 dish/song progress
  pressure: number; // 0..100 meter (heat)
  pressureZone: [number, number];
  combo: number;
  beat: number; // 0..1 proximity to the next beat
  extraDue: boolean;
  /** Last judgement + a counter that changes on every judgement (use with {#key}). */
  last: Judgement | null;
  pulse: number;
  /** Active pack ruleset version, so the stage can pick versioned visuals. */
  packVersion: string;
};

export type RhythmPack = {
  /** Pack module id, also the leaderboard key ("game" on the server). */
  id: string;
  leaderboardId: string;
  /** i18n key prefix for all copy, e.g. "stirfry" -> "stirfry.title", "stirfry.stir". */
  copy: string;
  /** localStorage key for the run/best store (kept per pack for save compatibility). */
  storageKey: string;
  /** Hash route that opens this pack (share link). */
  route: string;
  /** Pack module version (module.json). */
  version: string;
  /** Version played by versionless links from app 0.6.10. */
  legacyVersion: string;
  rulesets: Record<string, { params: RhythmParams }>;
  theme: { background: string; accent?: string };
  /**
   * Optional hit-zone rim as fractions of the pack's stage image (cx, cy, r).
   * The engine maps this through the rendered image (object-fit: cover) so the
   * target ring sits on the real subject — for stir-fry, the wok centre and rim.
   * Absent: the ring is centred on the stage box at the default inset.
   */
  hitRim?: { cx: number; cy: number; r: number };
  /** Visual inside the play area, driven by StageProps. */
  Stage: Component<StageProps>;
  hooks?: {
    onBeat?: () => void;
    onJudge?: (j: Judgement, state: StageProps) => void;
    onFinish?: (score: number, progress: number) => void;
  };
};

/**
 * Story mode (optional): a host such as a lab or event stage owns the chart and the result screen.
 * The engine starts at once on `difficulty` + `seed`, skips its menu, links, online submit and win dialog,
 * and reports the finished run through `onResult`. Without it the engine behaves exactly as before.
 */
export type RhythmStory = {
  difficulty: 'easy' | 'normal' | 'hard';
  seed: number;
  onResult: (result: RhythmStoryResult) => void;
  /**
   * Optional mash beat (1.4.0). Present = single input: the two buttons are replaced by one tap target and a play helper,
   * each ingredient cue opens a timed ring where tapping adds the ingredient, and the ingredient button is gone.
   * Absent = the classic stir / add-ingredient buttons.
   */
  mash?: RhythmMash;
};

export type RhythmStoryResult = {
  difficulty: 'easy' | 'normal' | 'hard';
  seed: number;
  score: number;
  stars: 1 | 2 | 3;
  progress: number;
  endReason: 'done' | 'time';
};
