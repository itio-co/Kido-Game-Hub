// Locked house-map panel must not render the plan image. Run from npm test.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
if (!existsSync(join(ROOT, 'src/modules/event-core/MapPanel.svelte'))) {
  throw new Error(`game root not found at ${ROOT}`);
}

let failed = 0;
function test(name, fn) {
  try {
    fn();
    console.log(`ok ${name}`);
  } catch (e) {
    failed += 1;
    console.error(`FAIL ${name}: ${e.message}`);
  }
}
function ok(c, msg) {
  if (!c) throw new Error(msg);
}

function between(src, start, end) {
  const i = src.indexOf(start);
  const j = src.indexOf(end, i + start.length);
  if (i < 0 || j < 0) throw new Error(`block ${start} .. ${end} missing`);
  return src.slice(i, j);
}

const panelSrc = readFileSync(join(ROOT, 'src/modules/event-core/MapPanel.svelte'), 'utf8');
const flowSrc = readFileSync(join(ROOT, 'src/modules/event-core/FlowView.svelte'), 'utf8');
const placeholderSrc = readFileSync(join(ROOT, 'src/modules/event-core/MapLockedPlaceholder.svelte'), 'utf8');
const th = JSON.parse(readFileSync(join(ROOT, 'src/modules/event-core/locales/th.json'), 'utf8'));
const en = JSON.parse(readFileSync(join(ROOT, 'src/modules/event-core/locales/en.json'), 'utf8'));

test('a locked map panel does not mount the floor plan or floor toggle', () => {
  ok(panelSrc.includes('{#if session.mapUnlocked}'), 'ImageScene is gated');
  const unlocked = between(panelSrc, '{#if session.mapUnlocked}', '{:else}');
  const locked = between(panelSrc, '{:else}', '{/if}');
  ok(unlocked.includes('<ImageScene'), 'unlocked shows the plan');
  ok(!locked.includes('<ImageScene'), 'locked does not mount ImageScene');
  ok(locked.includes('MapLockedPlaceholder'), 'locked shows the placeholder');
  ok(locked.includes('dock-map-locked'), 'locked keeps the dock test id');
  ok(!locked.includes('onFloor'), 'locked hides the floor toggle');
  ok(!placeholderSrc.includes('<img'), 'placeholder has no image tag');
  ok(!placeholderSrc.includes('house-map'), 'placeholder does not name the plan file');
  ok(placeholderSrc.includes('ec-map-locked'), 'prefixed classes');
  ok(placeholderSrc.includes('var(--surface)'), 'theme token background');
  ok(th['event.mapLockedHint'].includes('จิ๊กซอว์แผนผังบ้าน'), th['event.mapLockedHint']);
  ok(en['event.mapLockedHint'].toLowerCase().includes('jigsaw'), en['event.mapLockedHint']);
});

test('a locked full-screen house-map scene also hides the plan', () => {
  ok(flowSrc.includes("session.screen === 'house-map' && !session.mapUnlocked"), 'FlowView gates house-map');
  const locked = between(flowSrc, "{#if session.screen === 'house-map' && !session.mapUnlocked}", '{:else}');
  const rest = flowSrc.slice(flowSrc.indexOf("{#if session.screen === 'house-map' && !session.mapUnlocked}"));
  const unlocked = between(rest, '{:else}', '{/if}');
  ok(locked.includes('MapLockedPlaceholder'), 'locked placeholder');
  ok(!locked.includes('<ImageScene'), 'locked does not mount ImageScene');
  ok(unlocked.includes('<ImageScene'), 'unlocked still shows the scene');
  ok(flowSrc.includes("scene.screen === 'house-map' && !session.mapUnlocked) return ''"), 'sceneImage does not return the plan file while locked');
});

if (failed) process.exitCode = 1;
