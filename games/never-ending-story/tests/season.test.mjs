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
  SEASON_FISH_GAMES, addDrops, albumProgress, dropsFor, fishRewardFor, validateAwardRequest,
} from '../src/modules/season-fish/domain.ts';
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

console.log(`season tests: ${n} passed`);
