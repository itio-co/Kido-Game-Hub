import { playerFilterSql, playerPageParams } from '../src/modules/god/playerQuery.ts';
import { relAge } from '../src/modules/god/relTime.ts';

declare const process: { exitCode?: number };
let failed = 0;
function test(name: string, fn: () => void): void {
  try {
    fn();
    console.log(`ok ${name}`);
  } catch (e) {
    failed++;
    console.error(`FAIL ${name}: ${(e as Error).message}`);
  }
}
function eq(a: unknown, b: unknown, msg: string): void {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg}: ${JSON.stringify(a)} !== ${JSON.stringify(b)}`);
}

test('playerPageParams defaults to page 1 and 20 per page', () => {
  eq(playerPageParams(new URL('https://games.itio.space/never/api/god/players')), { q: '', page: 1, pageSize: 20, filter: 'all' }, 'defaults');
});

test('playerPageParams keeps search and a valid page', () => {
  eq(
    playerPageParams(new URL('https://games.itio.space/never/api/god/players?q=mali&page=3')),
    { q: 'mali', page: 3, pageSize: 20, filter: 'all' },
    'search page',
  );
});

test('playerPageParams rejects non-positive pages', () => {
  eq(playerPageParams(new URL('https://x/players?page=0')).page, 1, 'zero');
  eq(playerPageParams(new URL('https://x/players?page=-2')).page, 1, 'negative');
  eq(playerPageParams(new URL('https://x/players?page=foo')).page, 1, 'junk');
});

test('playerPageParams accepts known filters only', () => {
  eq(playerPageParams(new URL('https://x/players?filter=god')).filter, 'god', 'god');
  eq(playerPageParams(new URL('https://x/players?filter=line')).filter, 'line', 'line');
  eq(playerPageParams(new URL('https://x/players?filter=unlinked')).filter, 'unlinked', 'unlinked');
  eq(playerPageParams(new URL("https://x/players?filter=1'%20OR%201=1")).filter, 'all', 'junk');
});

test('playerFilterSql maps filters to constant conditions', () => {
  eq(playerFilterSql('all'), '', 'all');
  eq(playerFilterSql('god'), " AND p.role IN ('god','super_god')", 'god');
  eq(playerFilterSql('line').includes('EXISTS(SELECT 1 FROM player_line_links'), true, 'line');
  eq(playerFilterSql('unlinked').startsWith(' AND NOT EXISTS('), true, 'unlinked');
});

test('relAge buckets ages and gives up after 30 days', () => {
  const now = 1_800_000_000_000;
  eq(relAge(now - 10e3, now), { unit: 'now', n: 0 }, 'seconds');
  eq(relAge(now - 5 * 60e3, now), { unit: 'min', n: 5 }, 'minutes');
  eq(relAge(now - 3 * 3600e3, now), { unit: 'hour', n: 3 }, 'hours');
  eq(relAge(now - 2 * 86400e3, now), { unit: 'day', n: 2 }, 'days');
  eq(relAge(now - 31 * 86400e3, now), null, 'old');
  eq(relAge(now + 60e3, now), { unit: 'now', n: 0 }, 'future clamps');
  eq(relAge(null, now), null, 'missing');
  eq(relAge(0, now), null, 'zero');
});

if (failed) process.exitCode = 1;
else console.log('godPlayers: all tests passed');
