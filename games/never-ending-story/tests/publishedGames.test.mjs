import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPublishedGames, HUB_LAB_GAME_IDS } from '../scripts/publishedGames.mjs';

const NES_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const pub = buildPublishedGames(NES_ROOT);
assert.equal(pub.schema, 1);
assert.ok(Array.isArray(pub.games) && pub.games.length >= 14, `expected >= 14 published games, got ${pub.games.length}`);

const byGame = new Map(pub.games.map((g) => [g.game, g]));

// All 4 Hub lab games present and NOT godOnly
for (const id of HUB_LAB_GAME_IDS) {
  const g = byGame.get(id);
  assert.ok(g, `hub game "${id}" missing from published-games`);
  assert.equal(g.godOnly, false, `hub game "${id}" must not be godOnly`);
  assert.equal(g.caseNo, 'hub');
  assert.equal(g.route, `#/play/${id}`);
}

// All GOD-only lab games (including quiz-dash, star-spin and meawdoku) present and godOnly
const expectedGodLabs = [
  'stirfry-grandma',
  'connecting-star',
  'lantern-shadow',
  'river-crossing',
  'knot-untangle',
  'color-paths',
  'squirrel-go-nuts',
  'sudoku',
  'meawdoku',
  'quiz-dash',
  'star-spin',
];
for (const id of expectedGodLabs) {
  const g = byGame.get(id);
  assert.ok(g, `lab game "${id}" missing from published-games`);
  assert.equal(g.godOnly, true, `lab game "${id}" must be godOnly`);
  assert.equal(g.isLab, true);
  assert.equal(g.caseNo, 'lab');
  assert.equal(g.route, `#/play/${id}`);
  assert.ok(g.title && g.title.length > 0, `lab game "${id}" has Thai title`);
  assert.ok(g.titleEn && g.titleEn.length > 0, `lab game "${id}" has English title`);
  assert.ok(g.icon && g.icon.length > 0, `lab game "${id}" has icon`);
}

// Verify case-flow.json story entries (cross, jig, slide, future) still merge cleanly without duplicates
const caseFlow = JSON.parse(fs.readFileSync(path.join(NES_ROOT, 'public/data/case-flow.json'), 'utf8'));
const seenSlugs = new Set();
const seenGames = new Set();
const merged = [];
for (const item of pub.games) {
  seenSlugs.add(item.slug);
  seenGames.add(item.game);
  merged.push(item);
}
for (const item of caseFlow.practice) {
  if (seenSlugs.has(item.slug) || (!item.future && seenGames.has(item.game))) continue;
  seenSlugs.add(item.slug);
  if (!item.future) seenGames.add(item.game);
  merged.push(item);
}

// No duplicate slugs
assert.equal(new Set(merged.map((x) => x.slug)).size, merged.length, 'merged practice list has no duplicate slugs');
// Case puzzles & future cards preserved
for (const keep of ['cross', 'jig', 'slide', 'fan', 'photobox']) {
  assert.ok(merged.some((x) => x.game === keep), `story/future entry "${keep}" preserved after merge`);
}
// New lab games appear automatically
assert.ok(merged.some((x) => x.game === 'quiz-dash'), 'quiz-dash appears in merged practice list');
assert.ok(merged.some((x) => x.game === 'star-spin'), 'star-spin appears in merged practice list');

console.log(`publishedGames.test.mjs ok (${pub.games.length} published, ${merged.length} merged)`);
