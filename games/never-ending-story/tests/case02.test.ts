// event-02 Case 02 «ลิ้นชักหมายเลข 7»: round roll, unit-digit dial, zodiac month table, steps, collection, save parsing.
import { ZODIAC, STEPS, codeMatches, codeOf, collectionProgress, newRun, nextStep, readSave, rollRound, starId, unitDigit, zodiacOf, clockAngles } from '../src/modules/event-02/code.ts';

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
if (failed) process.exitCode = 1; else console.log('case02: ok');
