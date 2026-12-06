// stirfry-grandma (GDP-0006 lab): every difficulty ("level") of every theme has a fixed story chart that can be finished.
// Charts are built exactly as RhythmGame builds them for the stirfry pack (pack params at the current stirfry version,
// current engine tuning). Runs under vitest because the engine modules import JSON rulesets without file extensions.
import { describe, expect, it } from 'vitest';
import { buildChart, paramsFor } from '../src/modules/rhythm/chart';
import { STIRFRY_VERSION, stirfryRuleset } from '../src/modules/stirfry/ruleset';
import { MASH_DURATION_MS } from '../src/modules/stirfry-grandma/mash';
import { STAGE_DIFFICULTIES, seedFor, stageResult } from '../src/modules/stirfry-grandma/stage';
import { STAGE_THEMES } from '../src/modules/stirfry-grandma/themes';

const rules = stirfryRuleset(STIRFRY_VERSION);
const chartOf = (d, seed) => {
  const p = paramsFor(rules.params, d);
  return { p, cues: buildChart('stirfry', d, seed, p) };
};

describe('stirfry-grandma story charts', () => {
  it('has pack rules for the current stirfry version', () => {
    expect(rules).toBeTruthy();
    expect(rules.params.durationSec).toBeGreaterThan(0);
  });
  for (const [id, theme] of Object.entries(STAGE_THEMES)) {
    for (const d of STAGE_DIFFICULTIES) {
      it(`${id}/${d}: fixed chart that can be finished`, () => {
        const { p, cues } = chartOf(d, seedFor(theme, d));
        const end = p.durationSec * 1000;
        // finite round: it always ends when the song ends, there is no lose timer
        expect(p.durationSec).toBeLessThanOrEqual(120);
        // same chart every time (fixed seed, GDP-0006 §6)
        expect(chartOf(d, seedFor(theme, d)).cues).toEqual(cues);
        // at least one ingredient cue, ordered, inside the chart, and the first mash ring closes before the end
        expect(cues.length).toBeGreaterThan(0);
        cues.forEach((c, i) => {
          expect(c).toBeGreaterThan(0);
          expect(c).toBeLessThan(end);
          if (i) expect(c).toBeGreaterThan(cues[i - 1]);
        });
        expect(cues[0] + MASH_DURATION_MS).toBeLessThanOrEqual(end);
        // a story chart is a new chart, not one a practice seed gives (GDP-0006 §2)
        expect(chartOf(d, 123456).cues).not.toEqual(cues);
        // finishing it counts: in a theme with winStars 1 even a 1-star finish wins
        if (theme.winStars === 1) expect(stageResult(id, theme, { difficulty: d, seed: seedFor(theme, d), score: 0, stars: 1, progress: 0 }).won).toBe(true);
      });
    }
    it(`${id}: each difficulty has its own chart`, () => {
      const all = STAGE_DIFFICULTIES.map((d) => chartOf(d, seedFor(theme, d)).cues.join());
      expect(new Set(all).size).toBe(STAGE_DIFFICULTIES.length);
    });
  }
});
