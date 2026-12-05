// Practice levels advance only on solve: no "clear level" skip button (t676u).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { crossCorrect, freshCross, CROSS_SOLUTION } from '../src/modules/crossword/puzzle.ts';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const ui = read('src/modules/event-core/Minigames.svelte');
const session = read('src/modules/event-core/session.svelte.ts');

assert.ok(!ui.includes('clearLevel'), 'no skip label in minigame UI');
assert.match(ui, /\{#if !session\.practice\}[\s\S]*crossword-submit/, 'practice crossword has no submit/skip button');
assert.ok(!/session\.practice \|\| jigComplete/.test(ui), 'jigsaw done button needs a complete board');
assert.match(session, /if \(!crossCorrect\(cross\.fill, puzzleOf\(cross\)\)\)/, 'crossword submit checks the answer in every mode');
assert.doesNotMatch(session, /if \(!practice && !crossCorrect/, 'practice cannot skip a wrong crossword');
assert.match(session, /if \(practice && crossCorrect\(next\.fill, puzzleOf\(next\)\)\) void this\.submitCross\(\)/, 'practice crossword advances when the grid is solved');

const empty = freshCross();
assert.equal(crossCorrect(empty.fill), false, 'an empty start is not a complete solution');
assert.equal(crossCorrect({ ...empty.fill, ...CROSS_SOLUTION }), true);

for (const l of ['th', 'en']) {
  assert.ok(!('event.clearLevel' in JSON.parse(read(`src/modules/event-core/locales/${l}.json`))), `${l} orphan key removed`);
}
const board = read('src/modules/crossword/CrosswordBoard.svelte');
assert.match(board, /event\.cross\.across/, 'across heading');
assert.match(board, /event\.cross\.down/, 'down heading');
assert.match(board, /clue-h/, 'clue group headings are their own element');
for (const l of ['th', 'en']) {
  const loc = JSON.parse(read(`src/modules/event-core/locales/${l}.json`));
  for (const key of ['event.cross.clue1', 'event.cross.clue2', 'event.cross.clue3']) {
    assert.doesNotMatch(loc[key], /[✓←]/, `${l} ${key} has no stray mark`);
  }
  assert.equal(loc['event.cross.across'], l === 'th' ? 'แนวนอน' : 'Across');
  assert.equal(loc['event.cross.down'], l === 'th' ? 'แนวตั้ง' : 'Down');
}

console.log('practiceNoSkip: ok');
