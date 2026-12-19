// check:modules tag validation, registry tags, and the lab precache rule.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CORE_LAB_GAMES, buildRegistry, readManifests, tagErrors } from '../scripts/modules.mjs';
import { precacheIncludes } from '../scripts/precache.mjs';

assert.deepEqual(tagErrors({ id: 'a' }), [], 'tags are optional');
assert.deepEqual(tagErrors({ id: 'a', tags: { isLab: true, engine: 'yailang' } }), []);
assert.equal(tagErrors({ id: 'a', tags: [] }).length, 1, 'array rejected');
assert.equal(tagErrors({ id: 'a', tags: { n: 1 } }).length, 1, 'number rejected');
assert.equal(tagErrors({ id: 'a', tags: { o: { x: 1 } } }).length, 1, 'object rejected');
for (const m of readManifests()) assert.deepEqual(tagErrors(m), [], `${m.id} tags`);

const reg = buildRegistry();
for (const m of reg.modules) assert.equal(typeof m.tags, 'object', `${m.id} has tags in the registry`);
const labs = reg.modules.filter((m) => m.tags.isLab === true).map((m) => m.id);
assert.deepEqual(labs, ['color-paths', 'connecting-star', 'knot-untangle', 'lantern-shadow', 'meawdoku', 'piano', 'quiz-dash', 'river-crossing', 'squirrel-go-nuts', 'star-spin', 'stirfry', 'stirfry-grandma', 'sudoku', 'typing', 'typist'], 'lab modules come from tags.isLab');
assert.deepEqual(reg.modules.find((m) => m.id === 'crossword').tags, {}, 'default {}');
// The four hub games are Lab games through core (src/lib/coreLabGames.json); their module.json stays untagged so they need no bump.
assert.deepEqual([...CORE_LAB_GAMES].sort(), ['piano', 'stirfry', 'typing', 'typist']);
for (const id of CORE_LAB_GAMES) {
  const raw = JSON.parse(readFileSync(new URL(`../src/modules/${id}/module.json`, import.meta.url), 'utf8'));
  assert.equal(raw.tags, undefined, `${id}/module.json carries no tags`);
}

assert.equal(precacheIncludes('index-abc.js'), true);
assert.equal(precacheIncludes('lab-Ab_1.js'), false, 'lab chunk is not precached');
assert.equal(precacheIncludes('yai-123.wasm'), false, 'wasm is not precached');
console.log('ok moduleTags (check:modules, registry, precache)');
