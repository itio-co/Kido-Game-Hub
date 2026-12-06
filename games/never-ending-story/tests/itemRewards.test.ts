import {
  allItems,
  clearItems,
  clearKinds,
  itemBySlug,
  registerItems,
  registerKinds,
  type Item,
  type ItemKindRecord,
} from '../src/modules/item/catalog.ts';
import {
  awardFromResult,
  clearRewardMemory,
  clearRewardRules,
  registerRewardRule,
  rewardsFor,
  setRewardStore,
} from '../src/modules/item/rewards.ts';
import builtInKinds from '../src/modules/item/kinds.json' with { type: 'json' };
import starItems from '../src/modules/connecting-star/items.json' with { type: 'json' };

declare const process: { exitCode?: number; getBuiltinModule(id: 'node:fs'): { readdirSync(p: string, opts?: { withFileTypes: true }): { isDirectory(): boolean; name: string }[] } };
const { readdirSync } = process.getBuiltinModule('node:fs');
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
function ok(c: boolean, msg: string): void {
  if (!c) throw new Error(msg);
}

const stickerKind = (builtInKinds as ItemKindRecord[]).find((k) => k.slug === 'sticker')!;

const house: Item = {
  id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeee1',
  kind: 'sticker',
  title: 'ได้สติกเกอร์กลุ่มดาวบ้าน',
  titleEn: 'House constellation sticker',
  slug: 'cs-house',
  description: 'test',
};

const fish: Item = {
  id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeee2',
  kind: 'sticker',
  title: 'ได้สติกเกอร์กลุ่มดาวปลา',
  titleEn: 'Fish constellation sticker',
  slug: 'cs-fish',
  description: 'test',
};

function setup(items: Item[] = [house, fish]): void {
  clearRewardRules();
  clearRewardMemory();
  setRewardStore(null);
  clearItems();
  clearKinds();
  registerKinds([stickerKind]);
  registerItems(items);
  registerRewardRule({
    game: 'connecting-star',
    item: (event) => (event.puzzle ? `cs-${event.puzzle}` : null),
    once: 'puzzle',
  });
}

test('a win awards the registered sticker once', () => {
  setup();
  const bag: string[] = [];
  setRewardStore({ has: (id) => bag.includes(id), add: (id) => { bag.push(id); } });
  const first = awardFromResult({ game: 'connecting-star', won: true, puzzle: 'house', theme: 'lab' });
  ok(first.length === 1 && first[0].granted && first[0].slug === 'cs-house', 'first win grants house');
  ok(bag[0] === 'cs-house', 'store received the slug');
  const again = awardFromResult({ game: 'connecting-star', won: true, puzzle: 'house', theme: 'lab' });
  ok(again.length === 1 && again[0].granted === false && bag.length === 1, 'second win of the same puzzle does not double-award');
  const other = awardFromResult({ game: 'connecting-star', won: true, puzzle: 'fish', theme: 'lab' });
  ok(other.length === 1 && other[0].granted && other[0].slug === 'cs-fish' && bag.length === 2, 'a different puzzle still grants');
});

test('a loss awards nothing', () => {
  setup();
  const granted = awardFromResult({ game: 'connecting-star', won: false, puzzle: 'house' });
  ok(granted.length === 0, 'loss is empty');
  ok(rewardsFor({ game: 'connecting-star', won: false, puzzle: 'house' }).length === 0, 'rewardsFor ignores a loss');
});

test('a theme filter is honoured', () => {
  setup();
  clearRewardRules();
  registerRewardRule({ game: 'connecting-star', theme: 'lab', item: 'cs-house', once: 'puzzle' });
  registerRewardRule({ game: 'connecting-star', theme: 'case02-porch', item: 'cs-fish', once: 'puzzle' });
  const lab = awardFromResult({ game: 'connecting-star', won: true, theme: 'lab', puzzle: 'house' });
  ok(lab.length === 1 && lab[0].slug === 'cs-house', 'lab theme matches the lab rule');
  const ev = awardFromResult({ game: 'connecting-star', won: true, theme: 'case02-porch', puzzle: 'house' });
  ok(ev.length === 1 && ev[0].slug === 'cs-fish', 'event theme uses its own rule');
});

test('rewardsFor shows an owned sticker after a grant', () => {
  setup();
  awardFromResult({ game: 'connecting-star', won: true, puzzle: 'house' });
  const shown = rewardsFor({ game: 'connecting-star', won: true, puzzle: 'house' });
  ok(shown.length === 1 && shown[0].slug === 'cs-house' && shown[0].granted, 'card data is the grant just made');
});

test('pending grants flush when a store is attached', () => {
  setup();
  const first = awardFromResult({ game: 'connecting-star', won: true, puzzle: 'house' });
  ok(first[0].granted, 'awarded into memory before a store exists');
  const bag: string[] = [];
  setRewardStore({ has: (id) => bag.includes(id), add: (id) => { bag.push(id); } });
  ok(bag[0] === 'cs-house', 'attaching a store flushes the pending slug');
});

test('consumers register in their own rewards.ts (convention scan)', () => {
  const dir = new URL('../../src/modules/', import.meta.url);
  const found: string[] = [];
  for (const d of readdirSync(dir.pathname, { withFileTypes: true })) {
    if (!d.isDirectory()) continue;
    try {
      const files = readdirSync(new URL(d.name + '/', dir).pathname, { withFileTypes: true });
      if (files.some((f) => !f.isDirectory() && f.name === 'rewards.ts')) found.push(d.name);
    } catch { /* ignore */ }
  }
  ok(found.includes('connecting-star'), `connecting-star/rewards.ts should exist, got ${found.join(',')}`);
});

test('connecting-star catalog has 19 constellation stickers and awards cs-house', () => {
  setup(starItems as Item[]);
  ok(allItems().filter((i) => i.kind === 'sticker' && i.slug.startsWith('cs-')).length === 19, '19 constellation stickers');
  ok(!!itemBySlug('cs-house')?.title.includes('บ้าน'), 'house sticker title uses the constellation name');
  const bag: string[] = [];
  setRewardStore({ has: (id) => bag.includes(id), add: (id) => { bag.push(id); } });
  const grant = awardFromResult({ game: 'connecting-star', won: true, theme: 'lab', puzzle: 'house' });
  ok(grant[0]?.granted === true && grant[0].slug === 'cs-house' && bag[0] === 'cs-house', 'lab win of house awards cs-house');
});

test('items.json ids are UUID v4 and slugs are unique', () => {
  const rows = starItems as Item[];
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const slugs = new Set<string>();
  const ids = new Set<string>();
  for (const row of rows) {
    ok(uuid.test(row.id), `bad id ${row.id}`);
    ok(row.kind === 'sticker' && row.slug.startsWith('cs-'), `bad slug ${row.slug}`);
    ok(!slugs.has(row.slug) && !ids.has(row.id), `duplicate ${row.slug}`);
    slugs.add(row.slug);
    ids.add(row.id);
  }
  ok(rows.length === 19, '19 rows');
});

if (failed) process.exitCode = 1;
