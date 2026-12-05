// check:modules tag validation, registry tags, and the lab precache rule.
import assert from 'node:assert/strict';
import { buildRegistry, readManifests, tagErrors } from '../scripts/modules.mjs';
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
assert.deepEqual(labs, ['piano', 'stirfry', 'stirfry-grandma', 'typing', 'typist'], 'lab modules come from tags.isLab');
assert.deepEqual(reg.modules.find((m) => m.id === 'crossword').tags, {}, 'default {}');

assert.equal(precacheIncludes('index-abc.js'), true);
assert.equal(precacheIncludes('lab-Ab_1.js'), false, 'lab chunk is not precached');
assert.equal(precacheIncludes('yai-123.wasm'), false, 'wasm is not precached');
console.log('ok moduleTags (check:modules, registry, precache)');
