import { formatReleaseDate, listReleases, releaseText } from '../src/lib/releases.ts';

declare const process: { exitCode?: number };

let failed = 0;
let passed = 0;
function test(name: string, fn: () => void): void {
  try {
    fn();
    passed++;
  } catch (e) {
    failed++;
    console.error(`FAIL ${name}: ${(e as Error).message}`);
  }
}
function ok(c: boolean, msg: string): void {
  if (!c) throw new Error(msg);
}

const VERSION = /^\d+\.\d+\.\d+(?:\.\d+)?$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const URL = /^https:\/\/github\.com\/itio-co\/Kido-Game-Hub\/releases\/tag\/nes-v\d+\.\d+\.\d+(?:\.\d+)?$/;

test('catalog entries have the required fields and official URLs', () => {
  const releases = listReleases();
  ok(releases.length > 0, 'releases must not be empty');
  const seen = new Set<string>();
  for (const entry of releases) {
    ok(VERSION.test(entry.version), `bad version ${entry.version}`);
    ok(!seen.has(entry.version), `duplicate version ${entry.version}`);
    seen.add(entry.version);
    ok(DAY.test(entry.date), `bad date ${entry.version} ${entry.date}`);
    ok(typeof entry.title?.en === 'string' && entry.title.en.trim().length > 0, `missing title.en ${entry.version}`);
    ok(typeof entry.title?.th === 'string', `missing title.th ${entry.version}`);
    ok(typeof entry.body?.en === 'string', `missing body.en ${entry.version}`);
    ok(typeof entry.body?.th === 'string', `missing body.th ${entry.version}`);
    ok(entry.url === `https://github.com/itio-co/Kido-Game-Hub/releases/tag/nes-v${entry.version}`, `url mismatch ${entry.version}`);
    ok(URL.test(entry.url), `bad url ${entry.version}`);
    ok(!/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i.test(JSON.stringify(entry)), `secret-looking id in ${entry.version}`);
  }
});

test('listReleases is newest-first and includes 0.7.7', () => {
  const list = listReleases();
  ok(list.some((r) => r.version === '0.7.7'), `0.7.7 missing; newest is ${list[0]?.version}`);
  for (let i = 1; i < list.length; i++) {
    const prev = list[i - 1].version.split('.').map(Number);
    const cur = list[i].version.split('.').map(Number);
    const n = Math.max(prev.length, cur.length);
    let desc = false;
    for (let k = 0; k < n; k++) {
      const a = prev[k] ?? 0;
      const b = cur[k] ?? 0;
      if (a !== b) {
        desc = a > b;
        break;
      }
    }
    ok(desc, `not descending at ${list[i - 1].version} then ${list[i].version}`);
  }
});

test('releaseText falls back to English when Thai is empty', () => {
  const releases = listReleases();
  const englishOnly = releases.find((e) => !e.title.th.trim());
  ok(!!englishOnly, 'expected at least one English-only title in the historical catalog');
  ok(releaseText(englishOnly!.title, 'th') === englishOnly!.title.en, 'Thai fallback uses English title');
  const bilingual = releases.find((e) => e.title.th.trim() && e.title.th !== e.title.en);
  ok(!!bilingual, 'expected a bilingual entry');
  ok(releaseText(bilingual!.title, 'th') === bilingual!.title.th, 'Thai uses Thai title');
  ok(releaseText(bilingual!.title, 'en') === bilingual!.title.en, 'English uses English title');
});

test('formatReleaseDate uses the player locale and Bangkok calendar date', () => {
  const en = formatReleaseDate('2026-11-30', 'en');
  ok(/30/.test(en) && /2026/.test(en) && /Nov/i.test(en), `en date was ${en}`);
  const th = formatReleaseDate('2026-11-30', 'th');
  // th-TH may use the Buddhist year (2569) and a Thai month abbreviation.
  ok(/30/.test(th) && /พ\.ย/.test(th), `th date was ${th}`);
});

console.log(`${passed} passed, ${failed} failed`);
if (failed) process.exitCode = 1;
