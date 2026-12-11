// Scene swaps must not fade `.stage` with opacity.
// WebKit does not repaint a cached <img> when an ancestor animates from opacity 0
// to 1, so Continue after Jigsaw (map-piece tray) or Crossword (Uncle Mek) showed
// a beige scene with only the chrome. The veil covers the stage; the picture stays opaque.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/app.css', import.meta.url), 'utf8');
const session = readFileSync(new URL('../src/modules/event-core/session.svelte.ts', import.meta.url), 'utf8');
const win = readFileSync(new URL('../src/modules/minigame-core/WinResultDialog.svelte', import.meta.url), 'utf8');
const clear = readFileSync(new URL('../src/modules/minigame-core/FirstClearPage.svelte', import.meta.url), 'utf8');

function block(source, selector) {
  const start = source.indexOf(selector);
  assert.ok(start >= 0, `missing ${selector}`);
  const open = source.indexOf('{', start);
  const close = source.indexOf('}', open);
  return source.slice(open, close + 1);
}

const stage = block(css, '.stage {');
assert.match(stage, /isolation:\s*isolate/, 'stage keeps the veil inside itself');
assert.doesNotMatch(stage, /opacity\s*:/, 'stage itself is not faded with opacity');

const fading = block(css, '.stage.is-fading {');
assert.match(fading, /pointer-events:\s*none/);
assert.doesNotMatch(fading, /opacity\s*:\s*0/, 'is-fading must not set opacity 0 on the stage');

const veil = block(css, '.stage.is-fading::after');
assert.match(veil, /opacity\s*:\s*1/, 'the veil covers the scene while it swaps');

assert.match(session, /finally\s*\{[^}]*fading = false/s, 'go() always drops the veil');
assert.match(session, /resetShellScroll\(\)/, 'go() pins the phone frame after a scene swap');
assert.match(session, /async function confirmWin[\s\S]*await wait\(0\)/, 'win dialog unmounts before the next scene');

for (const [name, src] of [['jigsaw', 'finishJigsaw'], ['crossword', 'submitCross']]) {
  const fn = src;
  const body = session.slice(session.indexOf(`async ${fn}(`));
  assert.match(body, /await go\(/, `${name} Continue goes through go(), the shared scene swap`);
}

assert.match(win, /focus\(\{ preventScroll: true \}\)/, 'win Continue does not scroll the frame');
assert.match(clear, /focus\(\{ preventScroll: true \}\)/, 'first-clear Continue does not scroll the frame');

console.log('sceneFade: stage veil, not opacity; jigsaw and crossword share go()');
