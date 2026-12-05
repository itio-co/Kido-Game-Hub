// Case board Q1 names sit below portraits; selected state uses an accent highlight.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const src = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '../src/modules/event-core/FlowView.svelte'),
  'utf8',
);

assert.match(src, /class="por-name"/, 'suspect names use a .por-name label');
assert.match(src, /class="por-face"/, 'avatar face is a separate .por-face');
assert.match(src, /class="por-check"/, 'selected portrait has a check badge');
assert.doesNotMatch(
  src,
  /\.por span\s*\{[^}]*position:\s*absolute[^}]*var\(--scrim\)/,
  'names must not sit in a scrim overlay on the avatar',
);
assert.match(src, /\.por\.sel \.por-face[\s\S]*?border-color:\s*var\(--accent\)/, 'selected face uses an accent ring');
assert.match(src, /\.por\.sel \.por-name[\s\S]*?font-weight:\s*800/, 'selected name is bold');
assert.match(src, /\.ch\.sel,\s*\.evc\.sel[\s\S]*?border-color:\s*var\(--accent\)/, 'chips and evidence share the accent ring');
assert.match(src, /role="radiogroup"/, 'choice groups are radiogroups');
assert.match(src, /role="radio"/, 'choices are radios');
assert.match(src, /aria-checked=\{selected\}/, 'selected choice sets aria-checked');
assert.match(src, /data-testid="case-suspect"/, 'suspect buttons are testable');

console.log('caseBoardSuspect: source contract passed');
