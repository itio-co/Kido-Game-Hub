// list-view 0.1.0 (nes-sticker-album-list-view): grouping, remembered view per list, and the item collections it groups by.
import { groupBy, isListView, loadView, saveView } from '../src/modules/list-view/listView.ts';
import { collectionTitle, registerCollections, validateItems, type Item } from '../src/modules/item/catalog.ts';
import starItems from '../src/modules/connecting-star/items.json' with { type: 'json' };
import caseItems from '../src/modules/event-01/items.json' with { type: 'json' };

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
  if (a !== b) throw new Error(`${msg}: ${String(a)} !== ${String(b)}`);
}

function memStore() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
}

test('groupBy keeps first-seen order and puts listed keys first', () => {
  const rows = [{ k: 'b', n: 1 }, { k: 'a', n: 2 }, { k: 'b', n: 3 }, { k: 'c', n: 4 }];
  const plain = groupBy(rows, (r) => r.k, (k) => k.toUpperCase());
  eq(plain.map((g) => g.id).join(), 'b,a,c', 'first-seen order');
  eq(plain[0].items.map((r) => r.n).join(), '1,3', 'items stay in input order');
  eq(plain[0].title, 'B', 'title from key');
  eq(groupBy(rows, (r) => r.k, (k) => k, ['c', 'a']).map((g) => g.id).join(), 'c,a,b', 'order list first, rest after');
  eq(groupBy([], (r: { k: string }) => r.k, (k) => k).length, 0, 'empty input');
});

test('view choice is remembered per list id and falls back on bad data', () => {
  const s = memStore();
  eq(loadView('album', 'grid', undefined, s), 'grid', 'unset -> fallback');
  saveView('album', 'list', s);
  eq(loadView('album', 'grid', undefined, s), 'list', 'remembered');
  eq(loadView('other', 'grid', undefined, s), 'grid', 'per id');
  eq(loadView('album', 'grid', ['grid'], s), 'grid', 'not allowed -> fallback');
  s.setItem('nesg.listView.v1:album', 'carousel');
  eq(loadView('album', 'grid', undefined, s), 'grid', 'unknown value -> fallback');
  eq(loadView('album', 'list', undefined, null), 'list', 'no storage');
  eq(isListView('grid') && isListView('list') && !isListView('x'), true, 'isListView');
});

test('every sticker belongs to a collection; collection titles resolve', () => {
  const stickers = [...(starItems as Item[]), ...(caseItems as Item[])].filter((i) => i.kind === 'sticker');
  eq(stickers.length, 20, '19 constellations + 1 secret sticker');
  eq(stickers.every((i) => typeof i.collection === 'string'), true, 'collection set');
  eq(stickers.filter((i) => i.collection === 'star-zodiac').length, 12, '12 zodiac');
  eq(stickers.filter((i) => i.collection === 'star-objects').length, 7, '7 objects');
  registerCollections([{ slug: 'star-zodiac', title: 'กลุ่มดาวจักรราศี', titleEn: 'Zodiac constellations' }]);
  eq(collectionTitle('star-zodiac'), 'กลุ่มดาวจักรราศี', 'th');
  eq(collectionTitle('star-zodiac', 'en'), 'Zodiac constellations', 'en');
  eq(collectionTitle('nope'), 'nope', 'unknown -> slug');
  let threw = false;
  try { registerCollections([{ slug: 'Bad Slug', title: 'x' }]); } catch { threw = true; }
  eq(threw, true, 'bad collection slug throws');
});

test('validateItems rejects a non-kebab collection', () => {
  const errs = validateItems([{ id: '2e6c5a74-390d-4942-88ff-717410b608ca', kind: 'sticker', title: 't', slug: 's', description: 'd', collection: 'Bad Slug' }]);
  eq(errs.some((e) => e.includes('collection must be kebab-case')), true, 'collection error');
});

if (failed) process.exitCode = 1;
