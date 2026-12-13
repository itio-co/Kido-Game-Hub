import { path3d, pathLength, exitsOf, PROPS3D, ROOMS3D } from '../src/modules/event-02/house3d.ts';
// event-02 Case 02 «ลิ้นชักหมายเลข 7»: round roll, unit-digit dial, zodiac month table, steps, collection, save parsing.
import { setFirstClearStore } from '../src/modules/minigame-core/firstClear.ts';
import { CASE02_GAMES, recordCaseClear } from '../src/modules/event-02/clears.ts';
import { buildLantern } from '../src/modules/lantern-shadow/puzzle.ts';
import { case02Cleared, mergeCase02Save } from '../src/lib/case02Merge.ts';
import { ZODIAC, STEPS, codeMatches, codeOf, collectionProgress, newRun, nextStep, readSave, rollRound, starId, unitDigit, zodiacOf, clockAngles, roomOf, walkPath, HOUSE } from '../src/modules/event-02/code.ts';

declare const process: { exitCode?: number; getBuiltinModule(id: 'node:fs'): { readFileSync(p: URL, enc?: 'utf8'): any } };
const { readFileSync } = process.getBuiltinModule('node:fs');
const STAR_THEMES = JSON.parse(readFileSync(new URL('../../src/modules/connecting-star/themes.json', import.meta.url), 'utf8')) as Record<string, { puzzles: string[] }>;
let failed = 0;
function ok(cond: unknown, msg: string) { if (!cond) { failed++; console.error('FAIL', msg); } }

ok(unitDigit(10) === 0 && unitDigit(11) === 1 && unitDigit(12) === 2 && unitDigit(7) === 7, 'unit digit 10→0 11→1 12→2');
ok(zodiacOf(8).id === 'leo' && starId(8) === 'Z08', 'Leo is month 8 (สิงหาคม) and star Z08');
ok(zodiacOf(1).id === 'capricorn' && zodiacOf(12).id === 'sagittarius', 'มกร = 1, ธนู = 12');
ok(ZODIAC.every((z, i) => z.month === i + 1), 'zodiac table ordered by month');
for (const z of ZODIAC) ok(STAR_THEMES['case02-' + z.id]?.puzzles.join() === z.id, 'connecting-star theme case02-' + z.id);
const seen = new Set<string>();
for (let s = 1; s <= 400; s++) {
  const r = rollRound(s);
  ok([r.page, r.zodiac, r.hour].every((v) => v >= 1 && v <= 12), 'values 1–12');
  ok(JSON.stringify(rollRound(s)) === JSON.stringify(r), 'same seed, same round');
  seen.add(r.page + ':' + r.zodiac + ':' + r.hour);
}
ok(seen.size > 200, 'rounds vary between plays');
const ex = { page: 4, zodiac: 8, hour: 11, seed: 0 };
ok(codeOf(ex).join('') === '481', 'GDP example 4-8-1');
ok(codeMatches(ex, [4, 8, 1]) && !codeMatches(ex, [4, 8, 11]) && !codeMatches(ex, [4, 1, 8]), 'dial match');
ok(codeOf({ page: 10, zodiac: 1, hour: 6, seed: 0 }).join('') === '016', 'GDP example 0-1-6');
ok(clockAngles(3).hour === 90 && clockAngles(12).hour === 0, 'clock hand angle');
ok(nextStep('dial') === 'socket' && nextStep('done') === 'done' && STEPS[0] === 'opening', 'step order');
ok(STEPS.indexOf('knot') < STEPS.indexOf('lantern') && STEPS.indexOf('lantern') < STEPS.indexOf('connecting-star'), 'porch order: knot → lantern → stars');
const c = collectionProgress(['Z08', 'Z01', 'Z08']);
ok(c.have === 2 && c.total === 12 && c.slots[7]!.owned, 'collection x/12');
const run = newRun(5, { ...newRun(1), stars: ['Z03'], cleared: 2 });
ok(run.stars.join() === 'Z03' && run.cleared === 2 && run.step === 'opening', 'replay keeps stars, new round');
ok(readSave('{bad') === null && readSave(JSON.stringify({ v: 2 })) === null, 'bad save ignored');
ok(readSave(JSON.stringify({ ...run, stars: ['Z03', 'Z99', 'x'] }))!.stars.join() === 'Z03', 'save stars filtered');

// GDP 4.3 (t138u): a win inside the case records first-clear:<game> for each of the 4 minigames, once; non-case steps record nothing.
{
  const held: string[] = [];
  setFirstClearStore({ has: (id) => held.includes(id), add: (g) => { held.push(g.achievementId); } });
  for (const step of Object.keys(CASE02_GAMES)) ok(recordCaseClear(step)?.achievementId === 'first-clear:' + (CASE02_GAMES as Record<string, string>)[step], 'first clear recorded for ' + step);
  ok(held.join() === 'first-clear:stirfry-grandma,first-clear:knot-untangle,first-clear:lantern-shadow,first-clear:connecting-star', 'all four unlocks held');
  ok(recordCaseClear('lantern') === null && held.length === 4, 'second win does not grant again');
  ok(recordCaseClear('dial') === null, 'non-game step records nothing');
  setFirstClearStore(null);
}
// Lantern Shadow plays the round's zodiac
const LANTERN = JSON.parse(readFileSync(new URL('../../src/modules/lantern-shadow/themes.json', import.meta.url), 'utf8')) as Record<string, { puzzles: string[] }>;
for (const z of ZODIAC) ok(LANTERN['case02-' + z.id]?.puzzles.join() === 'z-' + z.id, 'lantern theme case02-' + z.id);
// The run save syncs (state key) and a LINE merge keeps the primary run and unions the stars
ok(/SYNC_KEYS = \[[^\]]*'nesg\.case02\.v1'/.test(readFileSync(new URL('../../src/lib/lineMerge.ts', import.meta.url), 'utf8')), 'case02 save is a synced state key');
ok(/mergeCase02Save\(p\['nesg\.case02\.v1'\]/.test(readFileSync(new URL('../../src/lib/lineMerge.ts', import.meta.url), 'utf8')), 'LINE merge uses mergeCase02Save');
{
  const a = { v: 1, step: 'dial', stars: ['Z08'], cleared: 1 }, b = { v: 1, step: 'opening', stars: ['Z03'], cleared: 2 };
  const m = mergeCase02Save(a, b) as { step: string; stars: string[]; cleared: number };
  ok(m.step === 'dial' && m.stars.join() === 'Z08,Z03' && m.cleared === 2, 'merge keeps primary run, unions stars');
  ok(mergeCase02Save(undefined, b) === b && mergeCase02Save(a, null) === a, 'source run kept when primary has none');
}

// t1115u: inside Case 02 Lantern Shadow always uses 3 plates, whatever the difficulty, and the target is the round's zodiac; every deal builds.
{
  const LT = JSON.parse(readFileSync(new URL('../../src/modules/lantern-shadow/themes.json', import.meta.url), 'utf8')) as Record<string, { puzzles: string[]; rules: Record<string, { plates: number }> }>;
  const FG = JSON.parse(readFileSync(new URL('../../src/modules/lantern-shadow/figures.json', import.meta.url), 'utf8')) as Record<string, { group: string; rows: string[] }>;
  let n = 0;
  for (const z of ZODIAC) {
    const t = LT['case02-' + z.id]!;
    ok(t.puzzles.join() === 'z-' + z.id, 'lantern target is zodiac ' + z.id);
    for (const d of ['easy', 'normal', 'hard']) { ok(t.rules[d]!.plates === 3, 'case02-' + z.id + ' ' + d + ' uses 3 plates'); n++; }
    try { const l = buildLantern('z-' + z.id, FG['z-' + z.id] as never, 3, 20101); ok(l.plates === 3 && new Set(l.plateOf).size === 3, 'z-' + z.id + ' deals across 3 plates'); } catch (e) { ok(false, 'z-' + z.id + ' build: ' + String(e)); }
  }
  ok(n === 36, '3 difficulties x 12 signs checked');
}
ok(!case02Cleared(null) && !case02Cleared('{bad') && !case02Cleared(JSON.stringify({ cleared: 0 })), 'case02Cleared false before a finish');
ok(case02Cleared(JSON.stringify({ cleared: 1 })) && case02Cleared(JSON.stringify(mergeCase02Save({ cleared: 0 }, { cleared: 2 }))), 'case02Cleared true after a finish, kept by sync merge');
{ // house walk (t1111u/t1118u)
  ok(roomOf('opening', 0) === null && roomOf('grandma-ask', 0) === 'kitchen' && roomOf('cabinet', 0) === 'study', 'rooms per scene');
  ok(roomOf('telescope', 0) === 'deck' && roomOf('telescope', 2) === 'mek', 'telescope on the deck, then Uncle Mek room');
  ok(STEPS.every((st) => roomOf(st, 0) !== 'grandma'), 'no scene in Grandma room');
  ok(HOUSE.find((r) => r.id === 'grandma')?.locked === true, 'Grandma room locked');
  ok(walkPath('living', 'kitchen').length === 1 && walkPath('kitchen', 'study').length === 2, 'same floor walks straight, floor change goes via the stairs');
}
{ // 3D house walk (t1119u)
  ok(ROOMS3D.length === 6 && ROOMS3D.find((r) => r.id === 'grandma')?.locked === true, '6 rooms, Grandma locked');
  const same = path3d('living', 'kitchen'), up = path3d('kitchen', 'study');
  ok(same.every((p) => p[1] === 0) && up.some((p) => p[1] === 0) && up.some((p) => p[1] === 3), 'floor change climbs the stairs');
  ok(pathLength(up) > pathLength(same), 'stairs walk is longer');
  const end = up[up.length - 1]!; ok(end[0] === 2 && end[1] === 3, 'ends inside the study');
  ok(exitsOf('living').includes('kitchen') && exitsOf('living').includes('study') && exitsOf('kitchen').includes('grandma'), 'door exits to adjacent rooms and the stairs');
  ok(PROPS3D.map((p) => p.room).join() === 'study,deck,deck,deck', 'cabinet in the study, lantern/chair/telescope on the deck');
}
if (failed) process.exitCode = 1; else console.log('case02: ok');
