// Local stats ledger: record once, merge pending runs into a board and pending wins into the streak view, never twice.
import assert from 'node:assert/strict';
import { markStat, mergeBoard, pendingStats, pendingWinsToday, recordStat, localTotals, withPendingWins, _resetStatsForTest } from '../src/lib/offlineStats.ts';
import { bangkokDay, dayLabel, emptyRecord, viewOf } from '../src/lib/streak.ts';

const ME = 'player-aaaaaaaa';
const now = Date.now();
const today = dayLabel(bangkokDay(now));

_resetStatsForTest();
// recording is idempotent per id
recordStat({ id: 's1', playerId: ME, kind: 'run', game: 'cross', difficulty: 'easy', score: 800, timeMs: 40000, nickname: 'me' });
recordStat({ id: 's1', playerId: ME, kind: 'run', game: 'cross', difficulty: 'easy', score: 999, timeMs: 1, nickname: 'me' });
assert.equal(pendingStats(ME).length, 1);
assert.equal(pendingStats(ME)[0].score, 800, 'second record of the same id is ignored');
recordStat({ id: 's2', playerId: ME, kind: 'run', game: 'cross', difficulty: 'easy', score: 900, timeMs: 50000, nickname: 'me' });
recordStat({ id: 'w1', playerId: ME, kind: 'win', game: 'jig' });
recordStat({ id: 'other', playerId: 'someone-else-1', kind: 'run', game: 'cross', difficulty: 'easy', score: 5000, timeMs: 1 });

// board merge: pending best beats a worse server row, other players keep their rows, sorted
const server = [
  { playerId: 'p-top', nickname: 'top', score: 1000, timeMs: 30000 },
  { playerId: ME, nickname: 'me', score: 500, timeMs: 60000 },
  { playerId: 'p-low', nickname: 'low', score: 100, timeMs: 90000 },
];
let merged = mergeBoard(server, ME, 'cross', 'easy', undefined);
assert.deepEqual(merged.map((r) => [r.playerId, r.score, !!r.pending]), [['p-top', 1000, false], [ME, 900, true], ['p-low', 100, false]]);
assert.equal(mergeBoard(server, ME, 'cross', 'hard', undefined), server, 'other boards untouched');
// a server row that is already better is kept, no pending marker
const better = [{ playerId: ME, nickname: 'me', score: 2000, timeMs: 1 }];
assert.equal(mergeBoard(better, ME, 'cross', 'easy', undefined)[0].pending, undefined);
// delivered entries stop being merged: no double count
markStat('s1', { synced: true }); markStat('s2', { synced: true });
assert.equal(mergeBoard(server, ME, 'cross', 'easy', undefined), server);
assert.equal(pendingStats(ME, 'run').length, 0);

// streak view
const open = { ...viewOf({ ...emptyRecord(), count: 4, best: 6, totalWins: 20, lastDay: bangkokDay(now) - 1 }, bangkokDay(now)) };
assert.equal(open.state, 'open');
assert.equal(pendingWinsToday(ME, now), 1, 'one pending win (the delivered runs no longer count)');
const lifted = withPendingWins(open, 1, today);
assert.equal(lifted.count, 5);
assert.equal(lifted.totalWins, 21);
assert.equal(lifted.state, 'done');
assert.equal(lifted.best, 6);
const done = viewOf({ ...emptyRecord(), count: 4, best: 4, totalWins: 9, lastDay: bangkokDay(now) }, bangkokDay(now));
const again = withPendingWins(done, 2, today);
assert.equal(again.count, 4, 'the streak moves once a day');
assert.equal(again.totalWins, 11, 'every win still raises total wins');
assert.equal(withPendingWins(open, 0, today), open);
markStat('w1', { synced: true });
assert.equal(pendingWinsToday(ME, now), 0);

// wins from an earlier day are expired, not pending
recordStat({ id: 'old', playerId: ME, kind: 'win', game: 'cross', at: now - 3 * 86_400_000 });
markStat('old', { expired: true });
assert.equal(pendingStats(ME).length, 0);
assert.equal(localTotals(ME).plays, 4, 'history keeps every entry');
console.log('offlineStats ok');
