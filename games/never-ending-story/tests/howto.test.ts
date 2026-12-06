// minigame-core how-to cards: first level shows all, same rules skip, a new rule shows only that rule, reopen is the full list.
import {
  cardForLevel,
  fullRulesForLevel,
  howtoCard,
  newRuleIds,
  registerHowTo,
  ruleFamily,
  rememberRuleIds,
  resetHowToRegistry,
  resolveRules,
  type HowToRule,
} from '../src/modules/minigame-core/howto.ts';
import { mergeHowtoSeen, parseHowtoSeen } from '../src/lib/howtoSeen.ts';
import { RIVER_HOWTO, RIVER_HOWTO_LEVELS } from '../src/modules/river-crossing/howto.ts';
declare const process: { getBuiltinModule(id: 'node:fs'): { readFileSync(p: URL, enc?: 'utf8'): string } };

let failed = 0;
function test(name: string, fn: () => void): void {
  try { fn(); console.log(`ok ${name}`); } catch (e) { failed++; console.error(`FAIL ${name}: ${(e as Error).message}`); }
}
function ok(c: boolean, msg: string): void { if (!c) throw new Error(msg); }
function eq(a: unknown, b: unknown, msg: string): void {
  const as = JSON.stringify(a), bs = JSON.stringify(b);
  if (as !== bs) throw new Error(`${msg}: ${as} !== ${bs}`);
}

const a: HowToRule = { id: 'alpha', text: { th: 'เอ', en: 'A' }, icon: 'A' };
const b: HowToRule = { id: 'beta', text: { th: 'บี', en: 'B' }, icon: 'B' };
const c: HowToRule = { id: 'gamma', text: { th: 'ซี', en: 'C' }, icon: 'C' };
const catalog = { alpha: a, beta: b, gamma: c };

test('first level (seen empty) shows the full how-to', () => {
  const card = howtoCard(['alpha', 'beta'], [], catalog);
  ok(card.kind === 'full', card.kind);
  eq(card.kind === 'full' ? card.rules.map((r) => r.id) : [], ['alpha', 'beta'], 'all rules');
});

test('same rules on a later level skip the card', () => {
  const seen = rememberRuleIds([], ['alpha', 'beta']);
  eq(seen, ['alpha', 'beta'], 'remember unions');
  eq(howtoCard(['alpha', 'beta'], seen, catalog), { kind: 'skip' }, 'skip');
  eq(newRuleIds(['alpha', 'beta'], seen), [], 'no new');
});

test('a new rule shows only that rule on a กติกาใหม่ card', () => {
  const seen = rememberRuleIds([], ['alpha', 'beta']);
  const card = howtoCard(['alpha', 'beta', 'gamma'], seen, catalog);
  ok(card.kind === 'new', card.kind);
  eq(card.kind === 'new' ? card.rules.map((r) => r.id) : [], ['gamma'], 'only new');
  eq(card.kind === 'new' ? card.changed.map((r) => r.id) : [], [], 'no changed');
});

test('reopen is the full current-level list, even after some rules were seen', () => {
  resetHowToRegistry();
  registerHowTo('demo', { catalog, levels: { l1: ['alpha', 'beta'], l2: ['alpha', 'beta', 'gamma'] } });
  const seen = rememberRuleIds([], ['alpha', 'beta']);
  ok(cardForLevel('demo', 'l2', seen).kind === 'new', 'l2 is new');
  eq(fullRulesForLevel('demo', 'l2').map((r) => r.id), ['alpha', 'beta', 'gamma'], 'reopen full');
  resetHowToRegistry();
});

test('unknown catalog ids and junk are dropped; empty first card skips', () => {
  eq(resolveRules(['alpha', 'nope', 'alpha', 'Bad', ''], catalog).map((r) => r.id), ['alpha'], 'drop');
  eq(howtoCard([], [], catalog), { kind: 'skip' }, 'empty full');
  eq(howtoCard(['nope'], ['alpha'], catalog), { kind: 'skip' }, 'unknown only');
});

test('player.howtoSeen parse and merge: union per game, ignore bad data', () => {
  eq(parseHowtoSeen(null), {}, 'null');
  eq(parseHowtoSeen({ 'river-crossing': ['carry-all', 1, 'carry-all', 'Nope'], other: 'x' }), { 'river-crossing': ['carry-all'] }, 'clean');
  const merged = mergeHowtoSeen(
    { 'river-crossing': ['carry-all'], 'other-game': ['x'] },
    { 'river-crossing': ['tap-load', 'carry-all'] },
  );
  eq(merged['river-crossing'].sort(), ['carry-all', 'tap-load'], 'union');
  eq(merged['other-game'], ['x'], 'keep primary-only game');
});

test('river-crossing declares tags per level; l2 matches l1; l3 and l5 add weight caps', () => {
  eq(RIVER_HOWTO_LEVELS.l1, RIVER_HOWTO_LEVELS.l2, 'l2 same as l1');
  eq(RIVER_HOWTO_LEVELS.l3, RIVER_HOWTO_LEVELS.l4, 'l4 same as l3');
  const l1 = RIVER_HOWTO_LEVELS.l1;
  ok(l1.includes('boat-capacity-2') && !l1.includes('weight-cap-4'), 'l1 no weight');
  const families = RIVER_HOWTO.families ?? [];
  eq(ruleFamily('boat-capacity-2', families), 'boat-capacity', 'cap family');
  eq(ruleFamily('weight-cap-3', families), 'weight-cap', 'weight family');
  const seen = rememberRuleIds([], l1);
  eq(howtoCard(RIVER_HOWTO_LEVELS.l2, seen, RIVER_HOWTO.catalog, l1, families), { kind: 'skip' }, 'l2 skip');
  const l3 = howtoCard(RIVER_HOWTO_LEVELS.l3, seen, RIVER_HOWTO.catalog, l1, families);
  ok(l3.kind === 'new', 'l3 new');
  eq(l3.kind === 'new' ? l3.rules.map((r) => r.id) : [], ['boat-capacity-3', 'weight-cap-4', 'item-weight'], 'l3 only new');
  eq(l3.kind === 'new' ? l3.changed.map((r) => r.id) : [], [], 'l3 no reminder');
  const afterL3 = rememberRuleIds(seen, RIVER_HOWTO_LEVELS.l3);
  eq(howtoCard(RIVER_HOWTO_LEVELS.l4, afterL3, RIVER_HOWTO.catalog, RIVER_HOWTO_LEVELS.l3, families), { kind: 'skip' }, 'l4 skip');
  const l5 = howtoCard(RIVER_HOWTO_LEVELS.l5, afterL3, RIVER_HOWTO.catalog, RIVER_HOWTO_LEVELS.l4, families);
  ok(l5.kind === 'new', 'l5 new');
  eq(l5.kind === 'new' ? l5.rules.map((r) => r.id) : [], ['weight-cap-3'], 'l5 new weight cap');
  eq(l5.kind === 'new' ? l5.changed.map((r) => r.id) : [], ['boat-capacity-2'], 'l5 capacity change-back reminder');
});

test('a family value that changes back is a reminder, not skipped, even if already seen', () => {
  const cap2: HowToRule = { id: 'boat-capacity-2', text: { th: 'สอง', en: 'two' } };
  const cap3: HowToRule = { id: 'boat-capacity-3', text: { th: 'สาม', en: 'three' } };
  const cat = { 'boat-capacity-2': cap2, 'boat-capacity-3': cap3 };
  const families = ['boat-capacity'];
  const seen = rememberRuleIds([], ['boat-capacity-2', 'boat-capacity-3']);
  const card = howtoCard(['boat-capacity-2'], seen, cat, ['boat-capacity-3'], families);
  ok(card.kind === 'new', card.kind);
  eq(card.kind === 'new' ? card.rules.map((r) => r.id) : [], [], 'already seen is not new');
  eq(card.kind === 'new' ? card.changed.map((r) => r.id) : [], ['boat-capacity-2'], 'changed back');
  eq(howtoCard(['boat-capacity-3'], seen, cat, ['boat-capacity-3'], families), { kind: 'skip' }, 'same as previous skips');
});

test('river rule copy is how-to only: no story, stars, hints or no-lose line', () => {
  const bad = /[123] ดาว|คำใบ้|ไม่มีแพ้|story|star|hint/i;
  for (const rule of Object.values(RIVER_HOWTO.catalog)) {
    ok(!bad.test(rule.text.th) && !bad.test(rule.text.en), rule.id);
    ok(!!rule.text.th && !!rule.text.en, `copy ${rule.id}`);
  }
  ok(RIVER_HOWTO.catalog['boat-capacity-2'].text.th === 'เรือรับได้ 2 ชิ้น', 'cap 2 th');
  ok(RIVER_HOWTO.catalog['weight-cap-4'].text.th.includes('ไม่เกิน 4'), 'weight 4');
});

test('a new game needs only its own howto.ts — core does not name river-crossing', () => {
  const { readFileSync } = process.getBuiltinModule('node:fs');
  const core = readFileSync(new URL('../../src/modules/minigame-core/howto.ts', import.meta.url), 'utf8');
  ok(!core.includes('river-crossing'), 'core is game-agnostic');
});

if (failed) throw new Error(`${failed} failed`);
console.log('ok howto');
