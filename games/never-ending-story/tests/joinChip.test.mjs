// The hub "แข่งขัน" chip sits on the bottom-left HUD row. The back button
// moved to the shared top status bar in 0.9.1, so the chip no longer needs
// to clear a bottom-left back button.
import assert from 'node:assert/strict';
import fs from 'node:fs';
const src = fs.readFileSync(new URL('../src/App.svelte', import.meta.url), 'utf8');
const rule = /\.join-chip\s*\{([^}]*)\}/.exec(src)?.[1] ?? '';
assert.match(rule, /left:\s*12px/);
assert.match(rule, /bottom:\s*calc\(var\(--hud-btn-bottom\)\s*\+\s*var\(--safe-bottom\)\)/, 'join chip sits on the bottom HUD row');
assert.doesNotMatch(rule, /var\(--hud-btn-size\)/, 'join chip does not reserve space for a bottom back button');
console.log('joinChip ok');
