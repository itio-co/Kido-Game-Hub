import {
  NEW_PLAYER_WINDOW_MS,
  playerFilterBinds,
  playerFilterSql,
  playerOrderSql,
  playerPageParams,
} from '../src/modules/user-admin/playerQuery.ts';
import { relAge } from '../src/lib/relTime.ts';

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

test('playerPageParams defaults to page 1, 20 per page, all, last_seen', () => {
  eq(
    playerPageParams(new URL('https://games.itio.space/never/api/god/players')),
    { q: '', page: 1, pageSize: 20, filter: 'all', sort: 'last_seen' },
    'defaults',
  );
});

test('playerPageParams keeps search and a valid page', () => {
  eq(
    playerPageParams(new URL('https://games.itio.space/never/api/god/players?q=mali&page=3')),
    { q: 'mali', page: 3, pageSize: 20, filter: 'all', sort: 'last_seen' },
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
  eq(playerPageParams(new URL('https://x/players?filter=new')).filter, 'new', 'new');
  eq(playerPageParams(new URL("https://x/players?filter=1'%20OR%201=1")).filter, 'all', 'junk');
});

test('playerPageParams accepts known sorts only', () => {
  eq(playerPageParams(new URL('https://x/players?sort=created')).sort, 'created', 'created');
  eq(playerPageParams(new URL('https://x/players?sort=runs')).sort, 'runs', 'runs');
  eq(playerPageParams(new URL('https://x/players?sort=best')).sort, 'best', 'best');
  eq(playerPageParams(new URL('https://x/players?sort=last_seen')).sort, 'last_seen', 'last_seen');
  eq(playerPageParams(new URL('https://x/players?sort=created_at%3BDROP')).sort, 'last_seen', 'junk');
});

test('playerFilterSql maps filters to constant conditions', () => {
  eq(playerFilterSql('all'), '', 'all');
  eq(playerFilterSql('god'), " AND p.role IN ('god','super_god')", 'god');
  eq(playerFilterSql('line').includes('EXISTS(SELECT 1 FROM player_line_links'), true, 'line');
  eq(playerFilterSql('unlinked').startsWith(' AND NOT EXISTS('), true, 'unlinked');
  eq(playerFilterSql('new'), ' AND p.created_at >= ?', 'new');
});

test('playerFilterBinds only supplies a 7-day cutoff for new', () => {
  const now = 1_800_000_000_000;
  eq(playerFilterBinds('all', now), [], 'all');
  eq(playerFilterBinds('new', now), [now - NEW_PLAYER_WINDOW_MS], 'new');
  eq(NEW_PLAYER_WINDOW_MS, 7 * 86400_000, 'window');
});

test('playerOrderSql is allowlisted and ignores unknown keys at the type boundary', () => {
  eq(playerOrderSql('last_seen').startsWith('p.last_seen DESC'), true, 'last_seen');
  eq(playerOrderSql('created').startsWith('p.created_at DESC'), true, 'created');
  eq(playerOrderSql('runs').startsWith('runs DESC'), true, 'runs');
  eq(playerOrderSql('best').startsWith('best DESC'), true, 'best');
  eq(Object.values({
    last_seen: playerOrderSql('last_seen'),
    created: playerOrderSql('created'),
    runs: playerOrderSql('runs'),
    best: playerOrderSql('best'),
  }).every((sql) => !sql.includes('?') && !sql.includes(';')), true, 'no placeholders or stacking');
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
