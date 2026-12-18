// nes-flow-editor-mobile: the Flow Editor opens on any screen width (no desktop-only notice below 1000px) and
// below 1000px shows one pane at a time with a pane switcher. Source check, plain Node: node tests/flowEditorMobile.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';

const dir = new URL('../src/modules/flow-editor/', import.meta.url);
const editor = fs.readFileSync(new URL('Editor.svelte', dir), 'utf8');
const manifest = JSON.parse(fs.readFileSync(new URL('module.json', dir), 'utf8'));
let n = 0;
const ok = (name) => { n++; console.log(`ok ${n} - ${name}`); };

assert.ok(!editor.includes('fe-desktop-only'), 'no desktop-only notice element or style');
assert.ok(!/ใช้ได้บนคอมพิวเตอร์เท่านั้น/.test(editor), 'no desktop-only message');
assert.ok(!/\.fe-app\s*\{[^}]*display:\s*none/.test(editor), 'the editor is never hidden by a media query');
ok('no desktop-only blocker');

assert.ok(editor.includes('data-testid="fe-mpanes"'), 'pane switcher exists');
for (const p of ['tree', 'view', 'insp']) assert.ok(editor.includes(`data-testid="fe-mpane-${p}"`), `pane button ${p}`);
assert.ok(editor.includes('data-mpane={shownPane}'), 'main area carries the shown pane');
const mobile = editor.slice(editor.indexOf('@media (max-width: 999px)'));
assert.ok(mobile.includes('.fe-mpanes { flex: none; display: flex;'), 'switcher shown below 1000px');
assert.ok(mobile.includes(".fe-main[data-mpane='insp'] .fe-centre { display: none; }"), 'only one pane below 1000px');
ok('mobile single-pane layout with pane switcher');

assert.ok(/\.fe-mpanes \{ display: none; \}/.test(editor), 'switcher hidden on desktop');
ok('desktop layout keeps the switcher hidden');

assert.equal(manifest.version, '0.1.4');
assert.ok(!manifest.description.includes('Desktop only'), 'manifest no longer says desktop only');
ok('flow-editor 0.1.4');
