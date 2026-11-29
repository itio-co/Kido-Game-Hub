// Typist random-quote picker and a smoke check on the moved parser/catalog.
import { pickRandomDrill, allDrills } from '../src/modules/typist/shuffle.ts';
import { parseTypist } from '../src/modules/typist/sources/typParser.ts';
import { MINI_TYP } from './fixtures/typistMini.ts';
import { findPortrait } from '../src/modules/typist/portrait.ts';
import { pickStockPhoto, stockCategoryKey, stockPhotosFor } from '../src/modules/typist/stock.ts';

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

const lessons = parseTypist(MINI_TYP).lessons;
test('mini typist file has drills in more than one lesson', () => {
  ok(lessons.length >= 2, `lessons ${lessons.length}`);
  ok(allDrills(lessons).length >= 3, `drills ${allDrills(lessons).length}`);
});

test('pickRandomDrill uses the full pool and can avoid the current drill', () => {
  const all = allDrills(lessons);
  const first = pickRandomDrill(lessons, { random: () => 0 });
  ok(!!first && first.drill.id === all[0]!.drill.id, 'index 0');
  const last = pickRandomDrill(lessons, { random: () => 0.999 });
  ok(!!last && last.drill.id === all[all.length - 1]!.drill.id, 'last index');
  const avoid = all[0]!.drill.id;
  const ids = new Set<string>();
  for (let i = 0; i < 40; i++) {
    const got = pickRandomDrill(lessons, { avoid, random: () => (i + 0.5) / 40 });
    ok(!!got && got.drill.id !== avoid, `avoid failed on ${got?.drill.id}`);
    if (got) ids.add(got.drill.id);
  }
  ok(ids.size >= 2, `should cover more than one other drill, got ${[...ids]}`);
});

test('pickRandomDrill returns the only drill when avoid would empty the pool', () => {
  const onlyDrill = allDrills(lessons)[0]!;
  const one = [{ ...onlyDrill.lesson, drills: [onlyDrill.drill] }];
  const only = onlyDrill.drill.id;
  const got = pickRandomDrill(one, { avoid: only, random: () => 0.5 });
  ok(!!got && got.drill.id === only, 'falls back to the only drill');
  ok(pickRandomDrill([]) === null, 'empty lessons');
});


test('stockCategoryKey groups numbered lesson titles onto the base category', () => {
  ok(stockCategoryKey('General Wisdoms') === 'general-wisdoms', stockCategoryKey('General Wisdoms'));
  ok(stockCategoryKey('General Wisdoms #7') === 'general-wisdoms', stockCategoryKey('General Wisdoms #7'));
  ok(stockCategoryKey('C, C++, Objective-C') === 'c-cpp-objective-c', stockCategoryKey('C, C++, Objective-C'));
  ok(stockCategoryKey('Facts & Funny') === 'facts-and-funny', stockCategoryKey('Facts & Funny'));
  ok(stockCategoryKey('Java and C#') === 'java-and-csharp', stockCategoryKey('Java and C#'));
});

test('each typist category has a pack of 20 stock photos', () => {
  const titles = [
    'General Wisdoms',
    'Philosophy of Computing',
    'Machine Intelligence',
    'Software Engineering',
    'Optimization',
    'Elements of Programming Style',
    'The Art of Unix Programming',
    'Lisp and FP',
    'C, C++, Objective-C',
    'Java and C#',
    'Dynamic Scripting',
    'Object-Oriented',
    'Older, Legacy Languages',
    'Facts & Funny',
  ];
  for (const title of titles) {
    const list = stockPhotosFor(title);
    ok(list.length === 20, `${title} has ${list.length} photos`);
    const files = new Set(list.map((photo) => photo.file));
    ok(files.size === 20, `${title} should have unique files`);
    for (const photo of list) {
      ok(!!photo.sourceUrl && !!photo.photographer && !!photo.license, `${photo.id} missing credit`);
      ok(photo.file.includes(`/typist/stock/${stockCategoryKey(title)}/`), `${photo.id} path ${photo.file}`);
    }
  }
});

test('pickStockPhoto is stable for a roll and can change when the roll changes', () => {
  const a = pickStockPhoto('Optimization', 3);
  const b = pickStockPhoto('Optimization', 3);
  ok(!!a && a.id === b?.id && a.file === b?.file, 'same roll stays on the same photo');
  ok(!!pickStockPhoto('Optimization', 4), 'another roll still returns a photo');
  const ids = new Set<string>();
  for (let i = 0; i < 40; i++) ids.add(pickStockPhoto('Optimization', i)!.id);
  ok(ids.size === 20, `rolls should cover the pack, got ${ids.size}`);
});

test('a real author portrait takes priority over category stock', () => {
  const person = findPortrait('Bjarne Stroustrup');
  ok(!!person, 'Bjarne should have a person image');
  const stock = pickStockPhoto('C, C++, Objective-C', 1);
  ok(!!stock, 'category still has stock for quotes without a person image');
  ok(person!.file !== stock!.file, 'portrait and stock are different files');
  ok(findPortrait('Zara Noportrait') === null, 'unknown author has no person image');
});

console.log(`typist: ${passed} passed, ${failed} failed`);
if (failed) process.exitCode = 1;
