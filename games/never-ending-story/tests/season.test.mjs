// Core season (season 0.1.0) and season fish collection (season-fish 0.1.0): season lookup, reset boundary,
// seasonal-reset registry, positive-only fish rewards, deterministic drops, album progress, device cache and season reset.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import {
  SEASONS, bangkokDay, currentSeason, nextSeason, seasonResetMs, seasonStartMs,
} from '../src/modules/season/calendar.ts';
import {
  clearSeasonalResetItems, isSeasonScopeStale, listSeasonalResetItems, registerSeasonalResetItem, seasonScopeKey,
} from '../src/modules/season/resetItems.ts';
import { SEASON_FISH_CATALOGS, currentFishSeason, fishSeasonById } from '../src/modules/season-fish/catalog.ts';
import {
  SEASON_FISH_GAMES, addDrops, albumProgress, awardRandomUnit, drawRightsFromLives, drawSeasonFishBatch, dropsFor, fishRewardFor, seasonFishSlices, validateAwardRequest,
} from '../src/modules/season-fish/domain.ts';
import { pickWeightedIndex } from '../src/modules/star-spin/engine.ts';
import { applyLocalAward, emptyCache, mergeServerSnapshot, parseCache, seasonCounts } from '../src/modules/season-fish/store.ts';

const at = (iso) => Date.parse(iso);
let n = 0;
const test = (name, fn) => { fn(); n++; console.log('ok', name); };

test('season lookup uses Bangkok dates', () => {
  assert.equal(bangkokDay(at('2026-11-30T16:59:00Z')), '2026-11-30');
  assert.equal(bangkokDay(at('2026-11-30T17:00:00Z')), '2026-12-01');
  assert.equal(currentSeason(at('2026-12-27T00:00:00Z')).id, 's1');
  assert.equal(currentSeason(at('2026-12-27T00:00:00Z')).phase, 'active');
  assert.equal(currentSeason(at('2027-02-28T16:59:00Z')).id, 's1');
  assert.equal(currentSeason(at('2027-02-28T17:00:00Z')).id, 's2');
  assert.equal(currentSeason(at('2026-10-01T00:00:00Z')).phase, 'before-first');
  assert.equal(nextSeason('s1').id, 's2');
  assert.equal(nextSeason('s2'), null);
});

test('reset boundary is the start of the next season', () => {
  const s1 = SEASONS.find((s) => s.id === 's1');
  assert.equal(seasonResetMs(s1), seasonStartMs(nextSeason('s1')));
  assert.equal(seasonResetMs(s1), at('2027-02-28T17:00:00Z'));
});

test('core season carries no fish data', () => {
  for (const s of SEASONS) { assert.equal('species' in s, false); assert.equal('milestones' in s, false); }
  const src = readdirSync('src/modules/season').filter((f) => /\.(ts|svelte)$/.test(f)).map((f) => readFileSync('src/modules/season/' + f, 'utf8')).join('\n');
  assert.doesNotMatch(src, /goldfish|ปลาทอง|species/i);
});

test('seasonal-reset registry: season-fish registers itself from its own seasonItems.ts', async () => {
  clearSeasonalResetItems();
  await import('../src/modules/season-fish/seasonItems.ts');
  const items = listSeasonalResetItems();
  assert.deepEqual(items.map((i) => [i.id, i.owner]), [['season-fish', 'season-fish']]);
  registerSeasonalResetItem({ id: 'BAD ID', owner: 'x', label: { th: '', en: '' } });
  assert.equal(listSeasonalResetItems().length, 1);
  const owners = readdirSync('src/modules').filter((d) => { try { readFileSync(`src/modules/${d}/seasonItems.ts`); return true; } catch { return false; } });
  assert.ok(owners.includes('season-fish'));
  assert.equal(seasonScopeKey('season-fish', 's2'), 'season-fish:s2');
  assert.equal(isSeasonScopeStale('s1', at('2027-03-02T00:00:00Z')), true);
  assert.equal(isSeasonScopeStale('s1', at('2026-12-27T00:00:00Z')), false);
});

test('fish catalog is distinct ornamental fish, 8 species with rarities', () => {
  const s = currentFishSeason(at('2026-12-27T00:00:00Z'));
  assert.equal(s.id, 's1');
  assert.equal(s.species.length, 8);
  const names = s.species.map((f) => f.name.th);
  for (const want of ['ปลาทอง', 'ปลากัด', 'ปลาคาร์ฟ', 'ปลาหางนกยูง', 'ปลาคราฟจักรพรรดิ']) assert.ok(names.includes(want), want);
  assert.ok(!names.includes('ปลาทู'));
  assert.equal(new Set(s.species.map((f) => f.id)).size, 8);
  assert.ok(new Set(s.species.map((f) => f.rarity)).size >= 3);
  assert.equal(SEASON_FISH_CATALOGS[0].seasonId, 's1');
  assert.equal(fishSeasonById('s2').species.length, 8);
});

test('rewards are positive-only', () => {
  assert.deepEqual(fishRewardFor({ won: true, firstClear: true }), { base: 1, bonus: 1, count: 2, firstClear: true });
  assert.deepEqual(fishRewardFor({ won: true, firstClear: false }), { base: 1, bonus: 0, count: 1, firstClear: false });
  assert.equal(fishRewardFor({ won: false, firstClear: true }).count, 0);
  for (const won of [true, false]) for (const firstClear of [true, false]) assert.ok(fishRewardFor({ won, firstClear }).count >= 0);
});

test('drops are deterministic and from the catalog', () => {
  const s = currentFishSeason(at('2026-12-27T00:00:00Z'));
  const a = dropsFor(s, 'meawdoku:abc12345', 2);
  assert.deepEqual(a, dropsFor(s, 'meawdoku:abc12345', 2));
  assert.equal(a.length, 2);
  for (const id of a) assert.ok(s.species.some((f) => f.id === id));
  const seen = new Set();
  for (let i = 0; i < 400; i++) seen.add(dropsFor(s, 'award-' + i, 1)[0]);
  assert.ok(seen.size >= 6, 'drops spread over species: ' + seen.size);
});

test('album progress counts species, fish and milestones', () => {
  const s = currentFishSeason(at('2026-12-27T00:00:00Z'));
  let p = albumProgress(s, {});
  assert.equal(p.unlocked, 0); assert.equal(p.totalSpecies, 8); assert.equal(p.totalFish, 0);
  assert.equal(p.nextMilestone.species, 3);
  p = albumProgress(s, { goldfish: 3, betta: 1, koi: 2, unknown: 9 });
  assert.equal(p.unlocked, 3); assert.equal(p.totalFish, 6);
  assert.equal(p.milestones[0].reached, true);
  assert.equal(p.nextMilestone.species, 6);
  const all = Object.fromEntries(s.species.map((f) => [f.id, 1]));
  p = albumProgress(s, all);
  assert.equal(p.complete, true); assert.equal(p.nextMilestone, null);
  assert.deepEqual(addDrops({ goldfish: 1 }, ['goldfish', 'koi']), { goldfish: 2, koi: 1 });
});

test('device cache: first clear bonus, replay drop, idempotent award, never negative', () => {
  const s = currentFishSeason(at('2026-12-27T00:00:00Z'));
  let cache = emptyCache();
  let r = applyLocalAward(cache, s, { awardId: 'meawdoku:aaaa0001', gameId: 'meawdoku', levelId: 'easy-1', won: true });
  cache = r.cache;
  assert.equal(r.award.count, 2); assert.equal(r.award.firstClear, true); assert.equal(r.award.bonus, 1);
  r = applyLocalAward(cache, s, { awardId: 'meawdoku:aaaa0002', gameId: 'meawdoku', levelId: 'easy-1', won: true });
  cache = r.cache;
  assert.equal(r.award.count, 1); assert.equal(r.award.firstClear, false);
  const before = albumProgress(s, seasonCounts(cache, 's1')).totalFish;
  assert.equal(before, 3);
  r = applyLocalAward(cache, s, { awardId: 'meawdoku:aaaa0002', gameId: 'meawdoku', levelId: 'easy-1', won: true });
  assert.equal(r.award.duplicate, true);
  assert.equal(albumProgress(s, seasonCounts(r.cache, 's1')).totalFish, 3);
  r = applyLocalAward(cache, s, { awardId: 'meawdoku:aaaa0003', gameId: 'meawdoku', levelId: 'easy-2', won: false });
  assert.equal(r.award.count, 0);
  assert.equal(albumProgress(s, seasonCounts(r.cache, 's1')).totalFish, 3);
  assert.equal(cache.pending.length, 2);
  assert.deepEqual(parseCache(JSON.stringify(cache)), cache);
  assert.deepEqual(parseCache('{bad'), emptyCache());
});

test('a new season starts a fresh album and keeps the old season bucket', () => {
  const s1 = currentFishSeason(at('2026-12-27T00:00:00Z'));
  let cache = applyLocalAward(emptyCache(), s1, { awardId: 'meawdoku:bbbb0001', gameId: 'meawdoku', levelId: 'easy-1', won: true }).cache;
  const s2 = currentFishSeason(at('2027-03-02T00:00:00Z'));
  assert.equal(s2.id, 's2');
  assert.equal(albumProgress(s2, seasonCounts(cache, 's2')).totalFish, 0);
  const r = applyLocalAward(cache, s2, { awardId: 'meawdoku:bbbb0002', gameId: 'meawdoku', levelId: 'easy-1', won: true });
  assert.equal(r.award.firstClear, true, 'first clear resets per season');
  assert.equal(albumProgress(s1, seasonCounts(r.cache, 's1')).totalFish, 2);
});

test('server snapshot merges without losing unsynced local awards', () => {
  const s = currentFishSeason(at('2026-12-27T00:00:00Z'));
  let cache = applyLocalAward(emptyCache(), s, { awardId: 'meawdoku:cccc0001', gameId: 'meawdoku', levelId: 'easy-1', won: true }).cache;
  cache = applyLocalAward(cache, s, { awardId: 'meawdoku:cccc0002', gameId: 'meawdoku', levelId: 'easy-2', won: true }).cache;
  const merged = mergeServerSnapshot(cache, s, { counts: { goldfish: 2 }, cleared: ['meawdoku:easy-1'], awardIds: ['meawdoku:cccc0001'] });
  assert.deepEqual(merged.pending.map((p) => p.awardId), ['meawdoku:cccc0002']);
  assert.equal(albumProgress(s, seasonCounts(merged, 's1')).totalFish, 4);
});

test('award request validation', () => {
  const now = at('2026-12-27T00:00:00Z');
  assert.equal(validateAwardRequest(null, now).ok, false);
  assert.equal(validateAwardRequest({ awardId: 'short', gameId: 'meawdoku', levelId: 'easy-1' }, now).error, 'bad-award-id');
  assert.equal(validateAwardRequest({ awardId: 'meawdoku:dddd0001', gameId: 'sudoku', levelId: 'easy-1' }, now).error, 'game-not-eligible');
  assert.equal(validateAwardRequest({ awardId: 'meawdoku:dddd0001', gameId: 'meawdoku', levelId: 'bad id!' }, now).error, 'bad-level-id');
  assert.equal(validateAwardRequest({ awardId: 'meawdoku:dddd0001', gameId: 'meawdoku', levelId: 'easy-1', seasonId: 's2' }, now).error, 'season-not-active');
  const ok = validateAwardRequest({ awardId: 'meawdoku:dddd0001', gameId: 'meawdoku', levelId: 'easy-1' }, now);
  assert.equal(ok.ok, true); assert.equal(ok.value.seasonId, 's1');
  assert.deepEqual([...SEASON_FISH_GAMES], ['meawdoku']);
});

// Revision 2: leftover ปลาทู lives -> one headless batch draw with the star-spin weighted pick.
test('draw rights are leftover lives clamped to 0..maxLives', () => {
  assert.equal(drawRightsFromLives(3, 3), 3);
  assert.equal(drawRightsFromLives(1, 3), 1);
  assert.equal(drawRightsFromLives(0, 3), 0);
  assert.equal(drawRightsFromLives(-2, 3), 0);
  assert.equal(drawRightsFromLives(4, 3), 3);
  assert.equal(drawRightsFromLives(9, 5), 5);
  assert.equal(drawRightsFromLives(9), 5);
  assert.equal(drawRightsFromLives(2.9, 3), 2);
  assert.equal(drawRightsFromLives(null, 3), 0, 'lives off = no rights');
  assert.equal(drawRightsFromLives(undefined), 0);
  assert.equal(drawRightsFromLives(Number.NaN), 0);
});

test('batch draw of N fish uses the star-spin weighted selection', () => {
  const s = currentFishSeason(at('2026-12-27T00:00:00Z'));
  const slices = seasonFishSlices(s);
  assert.equal(slices.length, 8);
  assert.deepEqual(slices.map((x) => x.weight), s.species.map((x) => x.weight));
  // Fixed rolls land in the cumulative weight bands of the star-spin pick (total 122).
  const total = s.species.reduce((a, x) => a + x.weight, 0);
  let acc = 0;
  for (const sp of s.species) {
    const mid = (acc + sp.weight / 2) / total;
    assert.equal(slices[pickWeightedIndex(slices, () => mid)].id, sp.id);
    acc += sp.weight;
  }
  const rolls = [0.01, 0.5, 0.99];
  let k = 0;
  const drawn = drawSeasonFishBatch(s, 3, () => rolls[k++]);
  assert.equal(drawn.length, 3);
  assert.deepEqual(drawn, rolls.map((u) => slices[pickWeightedIndex(slices, () => u)].id));
  assert.deepEqual(drawSeasonFishBatch(s, 0, () => 0.5), [], 'N = 0 draws nothing');
  assert.deepEqual(drawSeasonFishBatch(s, 5, awardRandomUnit('meawdoku:batch0001')), drawSeasonFishBatch(s, 5, awardRandomUnit('meawdoku:batch0001')), 'same award id, same batch');
  // Distribution follows weights: goldfish (30) far more often than emperor koi (2).
  const counts = {};
  const rnd = awardRandomUnit('dist');
  for (const id of drawSeasonFishBatch(s, 20000, rnd)) counts[id] = (counts[id] ?? 0) + 1;
  assert.ok(counts.goldfish > counts['emperor-koi'] * 5, JSON.stringify(counts));
});

test('device cache applies a whole batch once and keeps it while pending', () => {
  const s = currentFishSeason(at('2026-12-27T00:00:00Z'));
  const r1 = applyLocalAward(emptyCache(), s, { awardId: 'meawdoku:batch0001', gameId: 'meawdoku', levelId: 'easy-1', won: true, draws: 3 });
  assert.equal(r1.award.count, 3);
  assert.equal(r1.award.drops.length, 3);
  assert.equal(albumProgress(s, seasonCounts(r1.cache, s.id)).totalFish, 3);
  assert.equal(r1.cache.pending.length, 1);
  assert.equal(r1.cache.pending[0].draws, 3);
  assert.deepEqual(r1.cache.pending[0].drops, r1.award.drops);
  const again = applyLocalAward(r1.cache, s, { awardId: 'meawdoku:batch0001', gameId: 'meawdoku', levelId: 'easy-1', won: true, draws: 3 });
  assert.equal(again.award.duplicate, true);
  assert.equal(albumProgress(s, seasonCounts(again.cache, s.id)).totalFish, 3, 'same win is not drawn twice');
  const zero = applyLocalAward(r1.cache, s, { awardId: 'meawdoku:batch0002', gameId: 'meawdoku', levelId: 'easy-2', won: true, draws: 0 });
  assert.equal(zero.award.count, 0);
  assert.equal(zero.cache, r1.cache, 'N = 0 changes nothing');
  const merged = mergeServerSnapshot(parseCache(JSON.stringify(r1.cache)), s, { counts: {}, cleared: [], awardIds: [] });
  assert.equal(albumProgress(s, seasonCounts(merged, s.id)).totalFish, 3, 'pending batch keeps its locally drawn fish');
  const synced = mergeServerSnapshot(r1.cache, s, { counts: Object.fromEntries(r1.award.drops.map((d) => [d, r1.award.drops.filter((x) => x === d).length])), cleared: [], awardIds: ['meawdoku:batch0001'] });
  assert.equal(synced.pending.length, 0);
  assert.equal(albumProgress(s, seasonCounts(synced, s.id)).totalFish, 3);
});

test('award request with livesLeft is a clamped batch', () => {
  const now = at('2026-12-27T00:00:00Z');
  const v = validateAwardRequest({ awardId: 'meawdoku:batch0003', gameId: 'meawdoku', levelId: 'easy-1', livesLeft: 3, maxLives: 3 }, now);
  assert.equal(v.ok, true); assert.equal(v.value.draws, 3);
  assert.equal(validateAwardRequest({ awardId: 'meawdoku:batch0003', gameId: 'meawdoku', levelId: 'easy-1', livesLeft: 0 }, now).value.draws, 0);
  assert.equal(validateAwardRequest({ awardId: 'meawdoku:batch0003', gameId: 'meawdoku', levelId: 'easy-1', livesLeft: null }, now).value.draws, 0);
  assert.equal(validateAwardRequest({ awardId: 'meawdoku:batch0003', gameId: 'meawdoku', levelId: 'easy-1', livesLeft: 50 }, now).value.draws, 5);
  assert.equal(validateAwardRequest({ awardId: 'meawdoku:batch0003', gameId: 'meawdoku', levelId: 'easy-1' }, now).value.draws, null);
});

console.log(`season tests: ${n} passed`);

test('batch draws within one award are independent (season-fish 0.1.3 correlation fix)', () => {
  const s = currentFishSeason();
  let allSame3 = 0, consec = 0, pairs = 0;
  const N = 5000;
  const freq = {};
  for (let k = 0; k < N; k++) {
    const id = 'meawdoku:' + k.toString(36).padStart(4, '0') + 'x' + ((k * 7919) % 100000).toString(36);
    const d = drawSeasonFishBatch(s, 5, awardRandomUnit(id));
    if (d[0] === d[1] && d[1] === d[2]) allSame3++;
    for (let i = 1; i < d.length; i++) { pairs++; if (d[i] === d[i - 1]) consec++; }
    for (const x of d) freq[x] = (freq[x] ?? 0) + 1;
  }
  const tot = Object.values(freq).reduce((a, b) => a + b, 0);
  const pSame = Object.values(freq).reduce((a, b) => a + (b / tot) ** 2, 0);
  // Before the fix ~92% of batches had the first three fish identical; independent draws give ~3%.
  assert.ok(allSame3 / N < pSame * pSame * 2 + 0.01, `first three identical in ${allSame3}/${N}`);
  assert.ok(Math.abs(consec / pairs - pSame) < 0.03, `consecutive same ${consec}/${pairs}, expected ~${pSame.toFixed(3)}`);
  // Still deterministic per award id.
  assert.deepEqual(drawSeasonFishBatch(s, 5, awardRandomUnit('meawdoku:fixed-id')), drawSeasonFishBatch(s, 5, awardRandomUnit('meawdoku:fixed-id')));
});
