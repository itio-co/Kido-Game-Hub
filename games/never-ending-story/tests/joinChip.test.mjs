// The hub "เข้าห้อง" chip must sit above the bottom-left back button (0.7.1 bug: it sat under it).
import assert from 'node:assert/strict';
import fs from 'node:fs';
const src = fs.readFileSync(new URL('../src/App.svelte', import.meta.url), 'utf8');
const rule = /\.join-chip\s*\{([^}]*)\}/.exec(src)?.[1] ?? '';
assert.match(rule, /left:\s*12px/);
assert.match(rule, /bottom:\s*calc\(var\(--hud-btn-bottom\)\s*\+\s*var\(--hud-btn-size\)\s*\+\s*\d+px\s*\+\s*var\(--safe-bottom\)\)/, 'join chip must clear the back button');
console.log('joinChip ok');
