// The client gates call can() and nothing re-checks God actions by hand. Run by `npm test`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
const float = read('src/modules/god-mode/GodFloat.svelte');
const app = read('src/App.svelte');
const th = JSON.parse(read('src/modules/god/locales/th.json'));

for (const perm of ['admin:access', 'inspect:use', 'wishes:create', 'wishes:read']) assert.ok(float.includes(`may('${perm}')`), `menu gates on ${perm}`);
assert.ok(!float.includes('god-float-lab') && !float.includes('LabSheet'), 'no Lab button in the God menu');
assert.ok(!('god.float.lab' in th), 'the Lab menu string is gone');
assert.match(app, /can\(effective\.role, 'lab:view', effective\.actions\)/, 'practice list uses lab:view for the acting role');
assert.match(float, /data-testid="god-float-act"[^>]*aria-haspopup="menu"/, 'act-as is one submenu entry');
const flow = read('src/modules/event-core/FlowView.svelte');
assert.match(flow, /\{#if labChip\}<button[^>]*data-testid="practice-chip-lab"/, 'the Lab filter chip only exists for a role with lab.view');
assert.match(flow, /session\.labAccess/, 'the chip follows the lab:view result the shell computed');
assert.match(flow, /session\.cardIsLab\(game\)/, 'the Lab filter keeps only LAB-badged cards');
console.log('ok policy wiring');
