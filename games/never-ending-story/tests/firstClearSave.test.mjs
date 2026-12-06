// First-clear achievements live in flow.achievements and are unioned on a LINE merge; the 1.1.0 definition is one client-held entry for every game.
import assert from 'node:assert/strict';
import { rolldown } from 'rolldown';

async function load(input) {
  const bundle = await rolldown({ input, platform: 'neutral' });
  const { output } = await bundle.generate({ format: 'esm' });
  await bundle.close();
  return import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));
}
const merge = await load('src/lib/lineMerge.ts');
const rules = await load('src/modules/gamification/rules.ts');

// LINE merge: union of both devices
const merged = merge.mergeSave({ version: 1, flow: { achievements: ['first-clear:cross'] } }, { version: 1, flow: { achievements: ['first-clear:jig', 'first-clear:cross'] } });
assert.deepEqual([...merged.flow.achievements].sort(), ['first-clear:cross', 'first-clear:jig'], 'merge unions achievements');
const defs = rules.definitionsFor('1.1.0').achievements.filter((a) => a.kind === 'first-clear');
assert.equal(defs.length, 1, 'one first-clear definition covers every game');
assert.equal(defs[0].reward, null, 'no coins');
assert.equal(defs[0].authority, 'client', 'client-held, not a server ledger row');
assert.equal(rules.definitionsFor('1.0.0').achievements.length, 1, '1.0.0 stays as published');
assert.equal(rules.streakBlockDef('1.1.0').id, 'streak-7-row', 'streak award unchanged');
console.log('firstClearSave ok');
