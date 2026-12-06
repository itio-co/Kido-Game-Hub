/** Pure ranking + all-ruleset merge for the redesigned leaderboard. */
import assert from 'node:assert/strict';
import { rankRows, initialOf } from '../src/modules/challenge/boardRank.ts';

const ranked = rankRows([
  { name: 'a', score: 9200, timeMs: 40_000 },
  { name: 'b', score: 9100, timeMs: 41_000 },
  { name: 'c', score: 9100, timeMs: 41_000 },
  { name: 'd', score: 8000, timeMs: 30_000 },
  { name: 'e', score: 1200, timeMs: 58_000 },
]);
assert.deepEqual(ranked.map((r) => [r.name, r.rank]), [['a', 1], ['b', 2], ['c', 2], ['d', 4], ['e', 5]], 'competition ranks (1, 2, 2, 4)');

const sameScore = rankRows([
  { name: 'fast', score: 8000, timeMs: 10_000 },
  { name: 'slow', score: 8000, timeMs: 90_000 },
  { name: 'low', score: 1000, timeMs: 1_000 },
]);
assert.deepEqual(sameScore.map((r) => [r.name, r.rank]), [['fast', 1], ['slow', 1], ['low', 3]], 'same score shares a rank even when times differ');

assert.equal(initialOf('นฤมลพรรณวรัญญาแสงทอง'), 'น');
assert.equal(initialOf('  somchai'), 'S');
assert.equal(initialOf(''), '?');

console.log('leaderboardAll ok');
