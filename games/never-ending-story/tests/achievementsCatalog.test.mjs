// Achievement page (gamification 1.3.1), unit level: the catalog that feeds it, the icon set, the flag, and the locale keys.
// Pure code only (no browser): `buildCatalog`, `icons.ts`, `FEATURE_ACTIONS`, th/en locale parity of the new keys. `npm test`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rolldown } from 'rolldown';

async function load(input) {
  const bundle = await rolldown({ input, platform: 'neutral' });
  const { output } = await bundle.generate({ format: 'esm' });
  await bundle.close();
  return import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));
}
const cat = await load('src/modules/gamification/catalog.ts');
const icons = await load('src/modules/gamification/icons.ts');
const pol = await load('src/lib/policies.ts');
const perm = await load('src/modules/policy/permissions.ts');

const row = (d, tier, value, earned = 0) => ({ key: `streak-${d}-row`, metricKey: 'streak_in_a_row', threshold: d, tier, value, earned });
const rows = (value, earned = {}) => [7, 14, 30, 60, 90].map((d, i) => row(d, i + 1, value, earned[d] ?? 0));
const games = [{ game: 'cross', title: 'Crossword' }, { game: 'jig', title: 'Jigsaw' }, { game: 'stirfry', title: 'Stir-fry' }];

// 1. Streak tiers + first clears: one entry per achievement, groups in order, progress, earned and the count.
{
  const c = cat.buildCatalog({ rows: rows(4), games, firstClears: ['first-clear:jig'] });
  assert.deepEqual(c.groups.map((g) => g.id), ['streak_in_a_row', 'first-clear']);
  assert.equal(c.total, 8);
  assert.equal(c.earned, 1, 'only the jigsaw first clear');
  const streak = c.groups[0].entries;
  assert.deepEqual(streak.map((e) => e.target), [7, 14, 30, 60, 90]);
  assert.ok(streak.every((e) => e.value === 4 && !e.earned && e.times === 0), 'four clean days: nothing earned yet, progress 4');
  assert.equal(streak[0].name.key, 'gam.ach.streak_in_a_row.name');
  assert.deepEqual(streak[0].name.params, { n: 7 });
  const fc = c.groups[1].entries;
  assert.deepEqual(fc.map((e) => [e.id, e.earned]), [['first-clear:cross', false], ['first-clear:jig', true], ['first-clear:stirfry', false]]);
  assert.equal(fc[1].times, 1);
  assert.deepEqual(fc[0].name.params, { game: 'Crossword' });
  assert.equal(c.groups[0].earned, 0);
  assert.equal(c.groups[1].earned, 1);
}

// 2. A streak tier stays earned after the run breaks (server `earned` is sticky), and it is earned live when the value reaches it.
{
  const broken = cat.buildCatalog({ rows: rows(0, { 7: 2 }), games: [], firstClears: [] });
  const e7 = broken.groups[0].entries[0];
  assert.equal(e7.earned, true);
  assert.equal(e7.times, 2);
  assert.equal(e7.value, 0, 'progress restarts');
  const live = cat.buildCatalog({ rows: rows(0), metricValues: { streak_in_a_row: 14 }, games: [], firstClears: [] });
  assert.deepEqual(live.groups[0].entries.map((e) => [e.value, e.earned]), [[7, true], [14, true], [14, false], [14, false], [14, false]], 'the live clean days beat the cached row; value is capped at the target');
  assert.equal(live.earned, 2);
}

// 3. Rewards never appear: coins are no longer paid or shown.
{
  const withReward = rows(7).map((r, i) => (i === 0 ? { ...r, reward: { type: 'streak_coin', amount: 1 } } : r));
  const c = cat.buildCatalog({ rows: withReward, games: [], firstClears: [] });
  for (const e of c.groups[0].entries) assert.ok(!('reward' in e) && !JSON.stringify(e).includes('coin'), 'no reward field on ' + e.id);
}

// 4. A new game or metric needs no edit here: unknown games get the medal; duplicates and bad ids are ignored; another metric gets its own group.
{
  const c = cat.buildCatalog({
    rows: [...rows(0), { key: 'play-10', metricKey: 'games_played', threshold: 10, tier: 1, value: 3, earned: 0 }],
    games: [...games, { game: 'cross', title: 'again' }, { game: 'Bad Id!', title: 'x' }, { game: 'brand-new', title: 'New' }],
    firstClears: ['first-clear:brand-new'],
  });
  assert.deepEqual(c.groups.map((g) => g.id), ['streak_in_a_row', 'games_played', 'first-clear']);
  assert.equal(c.groups[1].titleKey, 'gam.group.games_played');
  assert.equal(c.groups[1].entries[0].icon, 'games_played-10');
  const fc = c.groups[2].entries.map((e) => e.id);
  assert.deepEqual(fc, ['first-clear:cross', 'first-clear:jig', 'first-clear:stirfry', 'first-clear:brand-new']);
  assert.equal(icons.glyphFor('first-clear:brand-new'), icons.glyphFor('first-clear'), 'no glyph registered: the medal');
  assert.equal(icons.glyphFor('games_played-10'), icons.glyphFor('first-clear'));
  icons.registerAchievementIcon('first-clear:brand-new', '<circle cx="24" cy="24" r="6" fill="currentColor"/>');
  assert.ok(icons.glyphFor('first-clear:brand-new').includes('r="6"'), 'a game registers its own icon');
  assert.equal(cat.buildCatalog({ rows: [], games: [], firstClears: [] }).total, 0);
}

// 5. Icons: every achievement has its own drawing, no two alike, theme tokens only (currentColor), earned/locked share one drawing.
{
  const flow = JSON.parse(readFileSync('public/data/case-flow.json', 'utf8'));
  const gamesInMenu = [...new Set(flow.practice.filter((p) => !p.future).map((p) => p.game))];
  assert.ok(gamesInMenu.length >= 14);
  const ids = icons.achievementIconIds();
  for (const g of gamesInMenu) assert.ok(ids.includes(icons.firstClearIconId(g)), `icon for ${g}`);
  for (const d of [7, 14, 30, 60, 90]) assert.ok(ids.includes(icons.tierIconId('streak_in_a_row', d)), `icon for streak ${d}`);
  const own = [...gamesInMenu.map((g) => icons.firstClearIconId(g)), ...[7, 14, 30, 60, 90].map((d) => icons.tierIconId('streak_in_a_row', d)), 'first-clear'];
  const markup = own.map((id) => icons.glyphFor(id));
  assert.equal(new Set(markup).size, own.length, 'every achievement icon is distinct');
  for (const m of markup) {
    assert.ok(!/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i.test(m), 'no colour literals');
    assert.ok(!/<image|href=|url\(/i.test(m), 'no external assets');
    assert.ok(/currentColor/.test(m), 'drawn with currentColor');
  }
}

// 6. Flag: a registered feature action, on for God, off for players. No server route is gated by it (the page only reads the player's own list).
{
  assert.ok(pol.FEATURE_ACTIONS.includes('feature:achievements-page'));
  assert.ok(pol.BUILTIN_ACTIONS.god.includes('feature:achievements-page'));
  assert.ok(!pol.BUILTIN_ACTIONS.player.includes('feature:achievements-page'));
  assert.ok(perm.can('god', 'feature:achievements-page', pol.BUILTIN_ACTIONS.god), 'God sees it');
  assert.ok(!perm.can('player', 'feature:achievements-page', []), 'a player does not');
  assert.ok(!perm.can('god', 'feature:achievements-page', ['lab:view']), 'a God whose list lacks it does not (view-as-player hides it)');
  assert.equal(readFileSync('src/modules/gamification/flag.ts', 'utf8').match(/'(feature:[a-z-]+)'/)[1], 'feature:achievements-page');
}

// 7. Locale: th and en have every key the page uses, and the coin strings are gone.
{
  const th = JSON.parse(readFileSync('src/modules/gamification/locales/th.json', 'utf8'));
  const en = JSON.parse(readFileSync('src/modules/gamification/locales/en.json', 'utf8'));
  const need = ['gam.page.title', 'gam.page.button', 'gam.page.count', 'gam.page.open', 'gam.page.state.earned', 'gam.page.state.locked', 'gam.page.progress', 'gam.page.overall',
    'gam.group.streak_in_a_row', 'gam.group.first-clear', 'gam.ach.first-clear.gameName', 'gam.ach.first-clear.gameDesc', 'gam.row.earned', 'gam.toast.achieved'];
  for (const k of need) assert.ok(th[k] && en[k], `th+en ${k}`);
  assert.ok(th['gam.page.count'].includes('{done}') && th['gam.page.count'].includes('{total}'));
  for (const k of Object.keys({ ...th, ...en })) assert.ok(!/coin|streakRow/.test(k) || k.startsWith('gam.admin.'), `no player coin string left: ${k}`);
  const god = JSON.parse(readFileSync('src/modules/god/locales/th.json', 'utf8'));
  assert.ok(god['god.action.feature:achievements-page'], 'God policy page names the flag');
}


// 8. Streak sheet never lists milestone rows (1.3.1) and has no Achievement bar or link (1.3.2); there is no milestone fallback.
{
  const panel = readFileSync('src/components/StreakPanel.svelte', 'utf8');
  assert.ok(!panel.includes('streak-milestones') && !panel.includes('AchievementList'), 'no milestone list on the streak sheet');
  assert.ok(!panel.includes('streak-achv-link') && !panel.includes('st-achv'), 'gamification 1.3.2: no Achievement bar or link on the streak sheet');
  assert.ok(gddHas132(), 'GDD records 1.3.2');
  assert.ok(!/else if\s+tiers/.test(panel), 'no flag-off milestone fallback');
  const gdd = readFileSync('src/modules/gamification/GDD.md', 'utf8');
  assert.ok(gdd.includes('| 1.3.1 |'), 'GDD records 1.3.1');
}

console.log('achievements page: catalog (streak tiers + first clears, sticky earned, no rewards), icon set (one distinct glyph each, tokens only), flag, locales, streak sheet has no milestone fallback');

function gddHas132() {
  return readFileSync('src/modules/gamification/GDD.md', 'utf8').includes('| 1.3.2 |');
}
