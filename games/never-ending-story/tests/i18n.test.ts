// Locale parity, glossary, detection, difficulty migration, and hard-coded Thai scan.
// Run as part of `npm test` in games/never-ending-story/.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { detectLocale, isLocale, lookup, type Locale, type Tables } from '../src/lib/i18nCore.ts';
import { flowDifficulty } from '../src/lib/flowDifficulty.ts';

declare const process: { exitCode?: number };

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const THAI = /[\u0E00-\u0E7F]/;
const HOLES = (s: string): string => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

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

type Glossary = {
  terms: Array<{ id: string; en: string; th: string; forbiddenTh?: string[] }>;
};

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

function localeFiles(): Array<{ locale: Locale; source: string; table: Record<string, string> }> {
  const out: Array<{ locale: Locale; source: string; table: Record<string, string> }> = [];
  const coreDir = join(ROOT, 'src/locales');
  for (const locale of ['th', 'en'] as const) {
    out.push({ locale, source: `src/locales/${locale}.json`, table: readJson(join(coreDir, `${locale}.json`)) });
  }
  const modulesDir = join(ROOT, 'src/modules');
  for (const name of readdirSync(modulesDir)) {
    const locDir = join(modulesDir, name, 'locales');
    try {
      if (!statSync(locDir).isDirectory()) continue;
    } catch {
      continue;
    }
    for (const locale of ['th', 'en'] as const) {
      const file = join(locDir, `${locale}.json`);
      try {
        out.push({ locale, source: relative(ROOT, file), table: readJson(file) });
      } catch {
        throw new Error(`missing ${relative(ROOT, file)}`);
      }
    }
  }
  return out;
}

const OWNER: Record<string, string> = {
  share: 'share',
  invite: 'invite',
  challenge: 'challenge',
  minigame: 'minigame-core',
  ruleset: 'minigame-core',
  stirfry: 'stirfry',
  stirfryGrandma: 'stirfry-grandma',
  connectingStar: 'connecting-star',
  lanternShadow: 'lantern-shadow',
  case02: 'event-02',
  riverCrossing: 'river-crossing',
  knotUntangle: 'knot-untangle',
  colorPaths: 'color-paths',
  squirrelNuts: 'squirrel-go-nuts',
  sudoku: 'sudoku',
  meawdoku: 'meawdoku',
  sound: 'sound',
  quizDash: 'quiz-dash',
  starSpin: 'star-spin',
  piano: 'piano',
  typing: 'typing',
  typist: 'typist',
  books: 'books',
  jigsaw: 'jigsaw',
  event: 'event-core',
  trip: 'event-core',
  note: 'event-core',
  case: 'event-core',
  evidence: 'event-core',
  box: 'event-core',
  character: 'character',
  god: 'god',
  storage: 'item-box',
  itemBag: 'item-bag',
  listview: 'list-view',
  gam: 'gamification',
  gdp: 'gdp',
  rules: 'rules',
  stars: 'star-rules',
  cfg: 'settings',
  prf: 'profile',
  corp: 'corporate-connect',
  kidoUi: 'kido-ui-bridge',
  seasonFish: 'season-fish',
};

function ownerFromSource(source: string): string {
  const m = source.match(/src\/modules\/([^/]+)\/locales\//);
  return m ? m[1] : 'core';
}

function ownerFromKey(key: string): string {
  return OWNER[key.split('.')[0]] ?? 'core';
}

function merge(files: ReturnType<typeof localeFiles>): Tables {
  const tables: Tables = { th: {}, en: {} };
  for (const file of files) {
    for (const [key, value] of Object.entries(file.table)) {
      if (tables[file.locale][key] !== undefined) {
        throw new Error(`duplicate key ${key} in ${file.source}`);
      }
      tables[file.locale][key] = value;
    }
  }
  return tables;
}

const files = localeFiles();
const tables = merge(files);
const glossary = readJson<Glossary>(join(ROOT, 'src/locales/glossary.json'));

const ALLOW_THAI_IN_EN = /^(challenge\.word\.|challenge\.decoys$|typing\.thai\.|event\.cross\.|settings\.lang\.th$|god\.lang\.th$)/;

test('every locale file has a matching partner and no empty values', () => {
  const bySource = new Map<string, string[]>();
  for (const file of files) {
    const base = file.source.replace(/\/(th|en)\.json$/, '');
    bySource.set(base, [...(bySource.get(base) ?? []), file.locale]);
    for (const [key, value] of Object.entries(file.table)) {
      ok(typeof value === 'string' && value.length > 0, `empty value ${key} in ${file.source}`);
    }
  }
  for (const [base, locales] of bySource) {
    ok(locales.includes('th') && locales.includes('en'), `missing th or en under ${base}`);
  }
});

test('keys match between th and en, and placeholders match', () => {
  const thKeys = Object.keys(tables.th).sort();
  const enKeys = Object.keys(tables.en).sort();
  ok(thKeys.length === enKeys.length, `th ${thKeys.length} vs en ${enKeys.length}`);
  const onlyTh = thKeys.filter((k) => !tables.en[k]);
  const onlyEn = enKeys.filter((k) => !tables.th[k]);
  ok(onlyTh.length === 0, `only in th: ${onlyTh.slice(0, 8).join(', ')}`);
  ok(onlyEn.length === 0, `only in en: ${onlyEn.slice(0, 8).join(', ')}`);
  for (const key of thKeys) {
    ok(HOLES(tables.th[key]) === HOLES(tables.en[key]), `placeholders differ ${key}`);
    if (!ALLOW_THAI_IN_EN.test(key)) {
      ok(!THAI.test(tables.en[key]), `Thai in en value ${key}`);
    }
  }
});

test('each key lives in the module that owns its prefix', () => {
  for (const file of files) {
    const sourceOwner = ownerFromSource(file.source);
    for (const key of Object.keys(file.table)) {
      ok(ownerFromKey(key) === sourceOwner, `${key} in ${file.source} should belong to ${ownerFromKey(key)}`);
    }
  }
});

test('god English values are real copy, not key stubs', () => {
  for (const [key, value] of Object.entries(tables.en)) {
    if (!key.startsWith('god.')) continue;
    const last = key.split('.').pop() ?? '';
    ok(value !== last && value !== key, `god stub ${key} = ${value}`);
  }
});

test('glossary forbids transliterations of Challenge in player Thai UI', () => {
  const challenge = glossary.terms.find((term) => term.id === 'challenge');
  ok(!!challenge, 'challenge term');
  ok(challenge!.th === 'แข่งขัน', `glossary th is ${challenge!.th}`);
  const forbidden = challenge!.forbiddenTh ?? [];
  for (const [key, value] of Object.entries(tables.th)) {
    if (ALLOW_THAI_IN_EN.test(key)) continue;
    for (const word of forbidden) {
      ok(!value.includes(word), `${key} uses forbidden ${word}: ${value}`);
    }
  }
  ok(tables.th['challenge.title'] === 'แข่งขัน', 'challenge.title');
  ok(tables.th['share.room.chip'] === 'แข่งขัน', 'share.room.chip');
  ok(tables.en['challenge.title'] === 'Challenge', 'challenge.title en');
});

test('detectLocale uses navigator language', () => {
  ok(detectLocale() === 'th', 'empty → th');
  ok(detectLocale({ language: 'th-TH' }) === 'th', 'th-TH');
  ok(detectLocale({ language: 'th' }) === 'th', 'th');
  ok(detectLocale({ language: 'en-US' }) === 'en', 'en-US');
  ok(detectLocale({ language: 'en' }) === 'en', 'en');
  ok(detectLocale({ language: 'ja-JP' }) === 'en', 'ja-JP');
  ok(detectLocale({ languages: ['th-TH', 'en'], language: 'en' }) === 'th', 'languages prefers th');
  ok(isLocale('th') && isLocale('en') && !isLocale('fr'), 'isLocale');
});

test('lookup falls back to en, then the key, and fills placeholders', () => {
  ok(lookup(tables, 'th', 'settings.title') === 'ตั้งค่า', 'th title');
  ok(lookup(tables, 'en', 'settings.title') === 'Settings', 'en title');
  ok(lookup(tables, 'th', 'settings.language') === 'ภาษา', 'language key');
  const filled = lookup(tables, 'en', 'god.login.bad', { n: 2 });
  ok(filled.includes('2') && !filled.includes('{n}'), `bad login en: ${filled}`);
  ok(lookup(tables, 'th', 'no.such.key') === 'no.such.key', 'missing key');
});

test('flowDifficulty migrates stored Thai labels', () => {
  ok(flowDifficulty('ปานกลาง') === 'medium', 'medium thai');
  ok(flowDifficulty('ง่าย') === 'easy', 'easy thai');
  ok(flowDifficulty('ยาก') === 'hard', 'hard thai');
  ok(flowDifficulty('medium') === 'medium', 'medium id');
  ok(flowDifficulty('normal') === 'medium', 'normal alias');
  ok(flowDifficulty('nope') === 'medium', 'unknown → medium');
  ok(flowDifficulty(undefined) === 'medium', 'empty → medium');
});

const SCAN_SKIP_DIR = new Set(['locales', 'vendor', 'fonts', 'editor']);
const SCAN_SKIP_FILE = [
  /\/editor\//,
  /EditorView\.svelte$/,
  /AssetBrowser\.svelte$/,
  /CameraPanel\.svelte$/,
  /CompareSlider\.svelte$/,
  /CompareDivider\.svelte$/,
  /GuideOverlay\.svelte$/,
  /ShowcaseView\.svelte$/,
  /catalog\.ts$/,
  /loadRoom\.ts$/,
  /nickname\.ts$/,
  /crossword\/puzzle\.ts$/,
  /event-core\/puzzles\.ts$/,
  /event-core\/types\.ts$/,
  /showcaseAssets\.ts$/,
  /scene\.ts$/,
  /decor\.ts$/,
  /flowDifficulty\.ts$/,
  /minigame-core\/result\.ts$/,
  /jigsaw\/ruleset\.ts$/,
  /assetCatalog\.ts$/,
  /props\/registry\.ts$/,
  /props\/bookshelf\.ts$/,
  /character\/registry\.ts$/,
  /share\/contract\.ts$/,
  /share\/ogAtlas\.ts$/,
  /share\/ogFont\.ts$/,
  /gdp\/seeds\.generated\.ts$/,
  // rule registrations carry their own {th,en} labels so a new game needs no locale change (docs: rules / star-rules GDD §8)
  /\/ruleSets\.ts$/,
  // profile registrations carry their own {th,en} field and profile labels the same way (profile GDD, first consumer sudoku)
  /\/profiles\.ts$/,
  // starter quiz decks carry bilingual {th,en} question content data (GAME-0012 §7)
  /quiz-dash\/decks\.ts$/,
  // star-spin 0.1.0 starter wheel preset data (contains both titleTh and titleEn)
  /star-spin\/presets\.ts$/,
  // season 0.1.0 season definitions and season-fish 0.1.0 catalog / registration carry their own {th,en} content labels
  /season\/calendar\.ts$/,
  /season-fish\/catalog\.ts$/,
  /season-fish\/seasonItems\.ts$/,
  // how-to catalogs carry their own {th,en} rule lines (minigame-core 1.13.0)
  /\/howto\.ts$/,
  // Meawdoku hint steps carry their own {th,en} explanations
  /meawdoku\/hintEngine\.ts$/,
  /rules\/describe\.ts$/,
  /star-rules\/api\.ts$/,
  // flow-editor 0.1.0: God-only desktop viewer of the Thai design data (case YAML, world library); no player strings
  /\/flow-editor\//,
];
const QUOTED_THAI = /(['"`])((?:\\.|[\s\S])*?[\u0E00-\u0E7F](?:\\.|[\s\S])*?)\1/;

function shouldScan(path: string): boolean {
  const rel = relative(ROOT, path).replaceAll('\\', '/');
  if (!rel.startsWith('src/')) return false;
  if (SCAN_SKIP_DIR.has(rel.split('/')[1])) return false;
  if (SCAN_SKIP_FILE.some((re) => re.test(rel))) return false;
  return extname(path) === '.ts' || extname(path) === '.js' || extname(path) === '.svelte' || extname(path) === '.mjs';
}

function walk(dir: string, acc: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (SCAN_SKIP_DIR.has(name)) continue;
    const path = join(dir, name);
    const st = statSync(path);
    if (st.isDirectory()) walk(path, acc);
    else if (shouldScan(path)) acc.push(path);
  }
  return acc;
}

test('no hard-coded Thai player strings outside locales (allowlisted files skipped)', () => {
  const hits: string[] = [];
  for (const file of walk(join(ROOT, 'src'))) {
    const rel = relative(ROOT, file);
    const lines = readFileSync(file, 'utf8').split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const trimmed = line.trim();
      if (!THAI.test(line)) continue;
      if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*') || trimmed.startsWith('<!--')) continue;
      if (QUOTED_THAI.test(line) || THAI.test(line)) {
        // Allow CSS comments that mention a Thai phrase.
        if (trimmed.startsWith('/*') || trimmed.includes('/*')) continue;
        hits.push(`${rel}:${i + 1}: ${trimmed.slice(0, 160)}`);
      }
    }
  }
  ok(hits.length === 0, `hard-coded Thai still present:\n${hits.slice(0, 40).join('\n')}${hits.length > 40 ? `\n… +${hits.length - 40}` : ''}`);
});

console.log(`i18n: ${passed} passed, ${failed} failed (${Object.keys(tables.th).length} keys)`);
if (failed) process.exitCode = 1;
