// Make-a-wish draft kept on the device: save, restore, expiry, damage, quota fallback.
import assert from 'node:assert/strict';
import { rolldown } from 'rolldown';

async function load(input) {
  const bundle = await rolldown({ input });
  const { output } = await bundle.generate({ format: 'esm' });
  await bundle.close();
  return import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));
}

const d = await load('src/modules/god-mode/wishDraft.ts');
const s = await load('src/modules/god-mode/wishDraftStore.ts');

function fakeStorage(limit = Infinity) {
  const map = new Map();
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => {
      if (String(v).length > limit) throw new Error('QuotaExceededError');
      map.set(k, String(v));
    },
    removeItem: (k) => void map.delete(k),
  };
}

const NOW = 1_800_000_000_000;
const store = fakeStorage();

assert.equal(s.loadWishDraft(NOW, store), null, 'nothing saved yet');
assert.equal(s.saveWishDraft(d.emptyDraft(), NOW, store), true);
assert.equal(store.map.has(s.WISH_DRAFT_KEY), false, 'an empty draft stores nothing');

let draft = d.setDraftText(d.emptyDraft(), 'ปุ่มเล็กไป');
draft = d.appendShot(draft, 'data:image/jpeg;base64,AAA');
draft = d.addPin(draft, 0.25, 0.5);
draft = d.confirmPin(draft, draft.selectedPinId, 'ใหญ่ขึ้น');
draft = d.addStroke(draft, [[0.1, 0.1], [0.4, 0.4]]);
draft = { ...draft, step: 'tag' };
draft = d.addPin(draft, 0.9, 0.9); // an open pin without a note
assert.equal(s.saveWishDraft(draft, NOW, store), true);
assert.ok(store.map.has(s.WISH_DRAFT_KEY), 'the draft is written to storage');

const back = s.loadWishDraft(NOW + 1000, store);
assert.equal(back.text, 'ปุ่มเล็กไป');
assert.equal(back.title, '');
assert.equal(back.shots.length, 1);
assert.equal(back.shots[0].src, 'data:image/jpeg;base64,AAA');
assert.deepEqual(back.shots[0].pins.map((p) => [p.x, p.y, p.comment]), [[0.25, 0.5, 'ใหญ่ขึ้น']], 'the empty open pin is not restored');
assert.equal(back.shots[0].strokes.length, 1, 'pen strokes are restored');
assert.equal(back.step, 'tag');
assert.equal(back.selectedPinId, null);

assert.ok(!store.map.get(s.WISH_DRAFT_KEY).includes('password') && !store.map.get(s.WISH_DRAFT_KEY).includes('token'), 'no secrets in the draft');

// Cleared on send / discard.
s.clearWishDraft(store);
assert.equal(s.loadWishDraft(NOW, store), null, 'cleared after a successful send');

// A saved empty draft (user deleted everything) removes the entry.
s.saveWishDraft(draft, NOW, store);
s.saveWishDraft(d.emptyDraft(), NOW, store);
assert.equal(store.map.has(s.WISH_DRAFT_KEY), false);

// Expiry.
s.saveWishDraft(draft, NOW, store);
assert.ok(s.loadWishDraft(NOW + s.WISH_DRAFT_TTL_MS - 1, store));
assert.equal(s.loadWishDraft(NOW + s.WISH_DRAFT_TTL_MS + 1, store), null, 'an old draft is dropped');
assert.equal(store.map.has(s.WISH_DRAFT_KEY), false, 'and removed');

// Damaged data never throws.
for (const bad of ['not json', '{}', '{"v":2}', '{"v":1,"savedAt":1}', 'null', '[]']) {
  store.map.set(s.WISH_DRAFT_KEY, bad);
  assert.equal(s.loadWishDraft(NOW, store), null, `bad entry ${bad} is ignored`);
}
store.map.set(s.WISH_DRAFT_KEY, JSON.stringify({ v: 1, savedAt: NOW, draft: { text: 'kept', index: 9, step: 'nope', shots: [{ id: 'x', src: 'javascript:alert(1)' }, 5, { id: 'ok', src: 'data:image/png;base64,AA', pins: [{ id: 'p', x: 'a', y: 1, comment: 'c' }], strokes: [{ id: 's', points: [[0, 0], 'x', [1, 1]] }] }] } }));
const partial = s.loadWishDraft(NOW, store);
assert.equal(partial.text, 'kept');
assert.equal(partial.title, '', 'a draft saved before titles existed loads with an empty title');
assert.equal(partial.shots.length, 1, 'only valid image shots survive');
assert.equal(partial.shots[0].pins.length, 0, 'a bad pin is skipped');
assert.deepEqual(partial.shots[0].strokes[0].points, [[0, 0], [1, 1]], 'bad stroke points are skipped');
assert.equal(partial.index, 0);
assert.equal(partial.step, 'write', 'an unknown step falls back to write');

// Quota: keep the words when the photos do not fit.
const tight = fakeStorage(400);
const big = d.appendShot(d.setDraftText(d.emptyDraft(), 'only words fit'), 'data:image/jpeg;base64,' + 'A'.repeat(2000));
assert.equal(s.saveWishDraft(big, NOW, tight), true);
const lean = s.loadWishDraft(NOW, tight);
assert.equal(lean.text, 'only words fit');
assert.equal(lean.shots.length, 0, 'photos are dropped when storage is full');

// Storage that throws on every call is harmless.
const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); }, removeItem() { throw new Error('denied'); } };
assert.equal(s.saveWishDraft(draft, NOW, broken), false);
assert.equal(s.loadWishDraft(NOW, broken), null);
s.clearWishDraft(broken);
assert.equal(s.saveWishDraft(draft, NOW, null), false);
assert.equal(s.loadWishDraft(NOW, null), null);

console.log('ok wishDraftStore');
