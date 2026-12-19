// Static published-games list generator for มุมฝึกเล่น (practice corner).
// Reads src/modules/<id>/module.json (plus optional module locales) so new Lab minigames
// appear automatically in มุมฝึกเล่น without manually editing public/data/case-flow.json.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readManifests } from './modules.mjs';

const DEFAULT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Older hub games that were on the public practice menu before 0.9.2 (visible locked until first clear). */
export const HUB_LAB_GAME_IDS = ['stirfry', 'piano', 'typing', 'typist'];

/**
 * Stable defaults for existing games so saved `seen` / `played` state, card IDs, icons,
 * Thai/English titles, and ordering remain 100% compatible with existing saves.
 * Any new Lab game can declare a `practice` block in its module.json or rely on automatic defaults.
 */
const KNOWN_PRACTICE_META = {
  stirfry: {
    id: 'a4c0e001-0000-4000-8000-0000000000b0',
    title: 'ผัดกับย่า',
    titleEn: 'Stir-fry with Grandma',
    icon: '🍳',
    group: 'skill',
    caseNo: 'hub',
    order: 10,
  },
  piano: {
    id: 'a4c0e001-0000-4000-8000-0000000000c0',
    title: 'เปียโน',
    titleEn: 'Piano',
    icon: '🎹',
    group: 'skill',
    caseNo: 'hub',
    order: 20,
  },
  typing: {
    id: 'a4c0e001-0000-4000-8000-0000000000c1',
    title: 'พิมพ์ดีด',
    titleEn: 'Typing',
    icon: '⌨️',
    group: 'skill',
    caseNo: 'hub',
    order: 30,
  },
  typist: {
    id: 'a4c0e001-0000-4000-8000-0000000000c2',
    title: 'คำคมโปรแกรมมิ่ง',
    titleEn: 'Programming quotes',
    icon: '💬',
    group: 'skill',
    caseNo: 'hub',
    order: 40,
  },
  'stirfry-grandma': {
    id: 'a4c0e001-0000-4000-8000-0000000000c3',
    title: 'ผัดกับย่า',
    titleEn: 'Stir-Fry with Grandma',
    icon: '🍳',
    group: 'skill',
    caseNo: 'lab',
    order: 50,
  },
  'connecting-star': {
    id: 'a4c0e001-0000-4000-8000-0000000000c4',
    title: 'โยงดาว',
    titleEn: 'Connecting Star',
    icon: '⭐',
    group: 'pictures',
    caseNo: 'lab',
    order: 60,
  },
  'lantern-shadow': {
    id: 'a4c0e001-0000-4000-8000-0000000000c5',
    title: 'เงาโคม',
    titleEn: 'Lantern Shadow',
    icon: '🏮',
    group: 'pictures',
    caseNo: 'lab',
    order: 70,
  },
  'river-crossing': {
    id: 'a4c0e001-0000-4000-8000-0000000000c6',
    title: 'ข้ามแม่น้ำ',
    titleEn: 'River Crossing',
    icon: '⛵',
    group: 'logic',
    caseNo: 'lab',
    order: 80,
  },
  'knot-untangle': {
    id: 'a4c0e001-0000-4000-8000-0000000000c7',
    title: 'คลายปมเชือก',
    titleEn: 'Knot Untangle',
    icon: '🪢',
    group: 'logic',
    caseNo: 'lab',
    order: 90,
  },
  'color-paths': {
    id: 'a4c0e001-0000-4000-8000-0000000000c8',
    title: 'ทางใครทางมัน',
    titleEn: 'Color Paths',
    icon: '🌈',
    group: 'logic',
    caseNo: 'lab',
    order: 100,
  },
  'squirrel-go-nuts': {
    id: 'a4c0e001-0000-4000-8000-0000000000c9',
    title: 'กระรอกเก็บลูกไม้',
    titleEn: 'Squirrel Go Nuts',
    icon: '🐿️',
    group: 'logic',
    caseNo: 'lab',
    order: 110,
  },
  sudoku: {
    id: 'a4c0e001-0000-4000-8000-0000000000ca',
    title: 'ซูโดกุ',
    titleEn: 'Sudoku',
    icon: '🔢',
    group: 'logic',
    caseNo: 'lab',
    order: 120,
  },
  meawdoku: {
    id: 'a4c0e001-0000-4000-8000-0000000000cd',
    title: 'เหมียวดูกุ',
    titleEn: 'Meawdoku',
    icon: '🐱',
    group: 'logic',
    caseNo: 'lab',
    order: 125,
  },
  'quiz-dash': {
    id: 'a4c0e001-0000-4000-8000-0000000000cb',
    title: 'ศึกตอบไว',
    titleEn: 'Quiz Dash',
    icon: '❓',
    group: 'words',
    caseNo: 'lab',
    order: 130,
  },
  'star-spin': {
    id: 'a4c0e001-0000-4000-8000-0000000000cc',
    title: 'วงล้อลุ้นดาว',
    titleEn: 'Star Spin',
    icon: '🎡',
    group: 'skill',
    caseNo: 'lab',
    order: 140,
  },
};

const VALID_GROUPS = new Set(['words', 'pictures', 'logic', 'skill']);
const GROUP_EN = { words: 'Words', pictures: 'Pictures', logic: 'Logic', skill: 'Skill' };

function readModuleLocaleTitle(modDir, lang) {
  const file = path.join(modDir, 'locales', `${lang}.json`);
  if (!fs.existsSync(file)) return null;
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    for (const [k, v] of Object.entries(data)) {
      if (k.endsWith('.title') && typeof v === 'string' && v.trim()) return v.trim();
    }
  } catch { /* ignore malformed locale */ }
  return null;
}

function normalizeGroup(value) {
  return typeof value === 'string' && VALID_GROUPS.has(value) ? value : 'logic';
}

/**
 * Build the static published-games manifest from src/modules/<id>/module.json.
 * Every module that is a Hub lab game, has tags.isLab + lab.ts, or declares a `practice` block is included.
 */
export function buildPublishedGames(root = DEFAULT_ROOT) {
  const manifests = readManifests();
  const entries = [];

  for (const mod of manifests) {
    const isHub = HUB_LAB_GAME_IDS.includes(mod.id);
    const hasLabEntry = fs.existsSync(path.join(mod.dir, 'lab.ts'));
    const isLab = mod.tags?.isLab === true;
    const declared = mod.practice && typeof mod.practice === 'object' ? mod.practice : null;
    if (declared?.hidden === true) continue;
    if (!isHub && !(isLab && hasLabEntry) && !declared) continue;

    const known = KNOWN_PRACTICE_META[mod.id] ?? {};
    const group = normalizeGroup(declared?.group ?? known.group ?? 'logic');
    const title = declared?.title ?? known.title ?? readModuleLocaleTitle(mod.dir, 'th') ?? mod.name ?? mod.id;
    const titleEn = declared?.titleEn ?? known.titleEn ?? readModuleLocaleTitle(mod.dir, 'en') ?? mod.name ?? mod.id;
    const caseNo = declared?.caseNo ?? known.caseNo ?? (isHub ? 'hub' : 'lab');
    const order = typeof declared?.order === 'number' ? declared.order : (known.order ?? 1000);

    entries.push({
      id: declared?.id ?? known.id ?? `mod-practice-${mod.id}`,
      kind: 'practice-game',
      game: mod.id,
      slug: declared?.slug ?? `flow/practice/${mod.id}`,
      title,
      titleEn,
      icon: declared?.icon ?? known.icon ?? '🧪',
      group,
      groupEn: GROUP_EN[group],
      caseNo,
      future: false,
      route: declared?.route ?? `#/play/${mod.id}`,
      isLab: isLab || isHub,
      godOnly: isLab && !isHub,
      _order: order,
    });
  }

  entries.sort((a, b) => (a._order - b._order) || a.game.localeCompare(b.game));
  const games = entries.map(({ _order, ...card }) => card);

  return {
    schema: 1,
    generatedAt: new Date().toISOString(),
    games,
  };
}

/** Practice card array (without envelope) for Vite virtual module and runtime merging. */
export function publishedGameCards(root = DEFAULT_ROOT) {
  return buildPublishedGames(root).games;
}
