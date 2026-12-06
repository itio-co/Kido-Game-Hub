// Pull-to-refresh (0.7.0): allowed on the game page outside gameplay, off while [data-gameplay] is mounted
// or where the built-in gesture runs (html.pull-custom). The god admin page also allows the browser gesture
// (0.8.8): html/body/#god scroll as the document (height auto, overscroll auto). Inner lists still contain.
//   node tests/overscroll.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');

const appCss = read('src/app.css');
assert.doesNotMatch(appCss, /^html,\s*body,\s*#app\s*\{[^}]*overscroll-behavior-y:\s*none/m, 'html/body/#app allow pull-to-refresh by default');
assert.doesNotMatch(appCss, /^\.phone\s*\{[^}]*overscroll-behavior-y:\s*none/m, '.phone allows pull-to-refresh by default');
const gate = appCss.match(/html:has\(\[data-gameplay\]\)[^{]*\{[^}]*\}/)?.[0] ?? '';
assert.match(gate, /overscroll-behavior-y:\s*none/, 'gameplay turns pull-to-refresh off');
for (const sel of ['html:has([data-gameplay]) body', 'html:has([data-gameplay]) .phone', 'html:has([data-gameplay]) .applab', 'html:has([data-gameplay]) [data-gameplay]', 'html.pull-custom', 'html.pull-custom .phone']) assert.ok(gate.includes(sel), `gate covers ${sel}`);
assert.match(read('src/modules/minigame-core/MinigameHost.svelte'), /data-gameplay="minigame"/, 'minigame host marks gameplay');
assert.match(read('src/modules/event-core/Minigames.svelte'), /data-gameplay="story"/, 'story minigames mark gameplay');
assert.match(read('src/App.svelte'), /practice-lab-host"[^>]*data-gameplay="minigame"/, 'shared lab shell marks gameplay');
assert.match(read('src/modules/river-crossing/RiverCrossingStage.svelte'), /data-gameplay="minigame"/, 'river-crossing marks gameplay');
assert.match(read('src/modules/lantern-shadow/LanternShadowStage.svelte'), /data-gameplay="minigame"/, 'lantern-shadow marks gameplay');
assert.match(read('src/modules/knot-untangle/KnotUntangleStage.svelte'), /data-gameplay="minigame"/, 'knot-untangle marks gameplay so a downward drag cannot pull-to-refresh');
assert.match(appCss, /\.sheet\s*\{[^}]*overscroll-behavior-y:\s*contain/, 'dialogs/sheets still scroll locally');

const flow = read('src/modules/event-core/FlowView.svelte');
assert.match(flow, /\.deduce[^}]*overscroll-behavior-y:\s*contain/, 'case board list still scrolls');
assert.match(flow, /\.note-list[^}]*overscroll-behavior-y:\s*contain/, 'notebook list still scrolls');
assert.match(flow, /\.time-sheet[^}]*overscroll-behavior-y:\s*contain/, 'clock/calendar sheet still scrolls');

assert.match(appCss, /\.phone\s*\{[^}]*overflow:\s*clip/, '.phone uses overflow:clip so the frame cannot be programmatically scrolled');
assert.match(appCss, /\.room\s*\{[^}]*overflow:\s*hidden/, '.room contains the scaled bleed image');
assert.doesNotMatch(flow, /\.scrollIntoView\s*\(/, 'level map must not call scrollIntoView (it scrolls .phone)');
assert.match(flow, /scrollChildToCenter/, 'level map scrolls only the map scroller');
console.log('ok overscroll: practice map does not scroll the phone frame');

const god = read('src/modules/god/God.svelte');
assert.match(god, /:global\(html\)[^{]*\{[^}]*overscroll-behavior-y:\s*auto/, 'god html allows pull-to-refresh');
assert.match(god, /:global\(body\)[^{]*\{[^}]*overscroll-behavior-y:\s*auto/, 'god body allows pull-to-refresh');
assert.match(god, /:global\(#god\)[^}]*overscroll-behavior-y:\s*auto/, 'god root allows pull-to-refresh');
assert.match(god, /:global\(html\)[^{]*\{[^}]*height:\s*auto/, 'god html is document-height so the root scroller can overscroll');
assert.doesNotMatch(god, /\.content\s*\{[^}]*overscroll-behavior-y:\s*(?:none|contain)/, 'god content does not block page pull-to-refresh');
assert.match(god, /table\.wide[^}]*overscroll-behavior:\s*contain/, 'god admin tables still scroll locally');
assert.match(god, /pre\s*\{[^}]*overscroll-behavior-y:\s*contain/, 'god pre blocks still scroll locally');
assert.match(god, /grid-template-columns:\s*repeat\(auto-fit,\s*minmax\(0,\s*1fr\)\)/, 'god tabs shrink to fit the viewport');
assert.match(god, /--god-tabs-clear/, 'god content padding tracks the compact tab bar');
assert.match(god, /scroll-padding-bottom:\s*var\(--god-tabs-clear\)/, 'god scroll-padding clears the tab bar');

const bag = read('src/modules/item-box/ItemBox.svelte');
assert.match(bag, /overscroll-behavior-y:\s*contain/, 'bag/item-box list still scrolls locally');

console.log('ok overscroll: pull-to-refresh outside gameplay and on god admin; inner lists contain');

const godModule = read('src/modules/god/GodModule.svelte');
assert.match(godModule, /\.gdd :global\(th\), \.gdd :global\(td\)[^}]*white-space:\s*normal/, 'GDD table cells wrap on all viewports');
assert.match(godModule, /\.gdd :global\(table\)[^}]*white-space:\s*normal/, 'GDD tables do not inherit nowrap on small screens');
assert.match(godModule, /data-testid="god-gdd"/, 'GDD article is testable');

const gdd = read('src/modules/god/GDD.md');
assert.match(gdd, /## การแยก deployment space/, 'god GDD still has the final section');
assert.match(gdd, /ต้องตั้ง secret แยกกัน/, 'god GDD still has the final paragraph');
assert.doesNotMatch(gdd, /ไม่แก้ kido-auth \|\s*\n\s*\n\| 2\.6\.0/, 'changelog table is not split by a blank line');

console.log('ok overscroll: god GDD wraps and stays complete');

const play = read('src/modules/god/God.svelte');
assert.match(play, /data-testid="god-back-to-game"/, 'admin nav has a back-to-game control');
assert.match(play, /appBase\(\) \+ '\/'/, 'back-to-game uses appBase()');
assert.match(read('src/modules/god/locales/th.json'), /"god\.backToGame": "กลับไปเล่นเกม"/, 'Thai back-to-game label');
assert.match(read('src/modules/god/locales/en.json'), /"god\.backToGame": "Back to the game"/, 'English back-to-game label');
console.log('ok overscroll: admin back-to-game link respects APP_BASE');

const godFloat = read('src/modules/god-mode/GodFloat.svelte');
assert.match(godFloat, /class="bubble"[\s\S]*touch-action:\s*none/, 'GOD bubble disables browser pan');
assert.match(godFloat, /data-no-pull/, 'GOD bubble is excluded from the built-in pull-to-refresh');
assert.match(godFloat, /passive:\s*false/, 'touch listeners are non-passive so preventDefault can run');
assert.match(godFloat, /guardFloatGesture/, 'bubble drag cancels the browser default');
assert.match(godFloat, /setPointerCapture/, 'bubble drag captures the pointer');

console.log('ok overscroll: GOD bubble drag does not leak to pull-to-refresh');
