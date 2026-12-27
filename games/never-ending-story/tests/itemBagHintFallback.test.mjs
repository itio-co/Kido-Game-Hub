// item-bag 0.1.0: Meawdoku and Sudoku hint engines keep the free per-board quota, and a bag hint (settingsForHint -> maxHints null)
// still works after the free hints are used up. The hint still counts in hintsUsed, so score / star rules are unchanged.
import assert from 'node:assert/strict';
import { rolldown } from 'rolldown';

async function load(input) {
  const bundle = await rolldown({ input, platform: 'neutral' });
  const { output } = await bundle.generate({ format: 'esm' });
  await bundle.close();
  return import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));
}
const fallback = await load('src/modules/item-bag/hintFallback.ts');

for (const game of ['meawdoku', 'sudoku']) {
  const g = await load(`src/modules/${game}/game.ts`);
  const boards = await load(`src/modules/${game}/boards.ts`);
  const profiles = await load(`src/modules/${game}/profiles.ts`);
  const settings = { ...profiles.settingsFor('hard').values, maxHints: 1 };
  let run = g.newRun(boards.labPuzzle('hard', 1), settings);
  // free hint
  let shown = g.showHint(run, settings);
  assert.ok(shown, `${game}: free hint available`);
  run = g.acceptHint(shown.run, settings, shown.hint);
  assert.equal(run.hintsUsed, 1, `${game}: free hint counted`);
  assert.equal(g.hintsLeft(run, settings), 0);
  // free quota used up: engine refuses with normal settings
  assert.equal(g.showHint(run, settings), null, `${game}: no free hint left`);
  // bag fallback
  const state = fallback.hintButtonState(g.hintsLeft(run, settings), settings.maxHints, 2);
  assert.equal(state.source, 'bag');
  assert.equal(state.badge, 2);
  const bagSettings = fallback.settingsForHint(settings, state.source);
  shown = g.showHint(run, bagSettings);
  assert.ok(shown, `${game}: bag hint can be previewed after free hints run out`);
  const next = g.acceptHint(shown.run, bagSettings, shown.hint);
  assert.equal(next.hintsUsed, 2, `${game}: bag hint counts as a used hint`);
  assert.notDeepEqual(next.marks ?? next.values, run.marks ?? run.values, `${game}: bag hint changed the board`);
  // empty bag -> disabled
  assert.equal(fallback.hintButtonState(g.hintsLeft(next, settings), settings.maxHints, 0).disabled, true);
  console.log(`ok ${game}: free hints unchanged, bag hint works after quota`);
}
console.log('itemBagHintFallback: all passed');
