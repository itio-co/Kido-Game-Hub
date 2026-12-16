// nes-god-event-detail: God Events list = every kind `event` module of the registry, joined with D1 play stats.
// Status and flags come from the event module manifest (registry fields), not from the case YAML.
import assert from 'node:assert/strict';
import { eventModules, mergeEvents, eventIdOfModule } from '../src/modules/god/eventsCatalog.ts';
import { eventFieldErrors } from '../scripts/modules.mjs';

const registry = { modules: [
  { id: 'event-02', name: 'Event 02', kind: 'event', version: '0.2.3', status: 'god-only', flags: ['feature:case-02'], dependsOn: [{ id: 'event-core', range: '^1.10.0', version: '1.10.1', ok: true }], gdd: 'src/modules/event-02/GDD.md' },
  { id: 'event-01', name: 'Event 01', kind: 'event', version: '1.1.5', status: 'public', flags: [], dependsOn: [], gdd: 'src/modules/event-01/GDD.md' },
  { id: 'event-core', name: 'core', kind: 'event-core', version: '1.10.1' },
  { id: 'god', name: 'god', kind: 'admin', version: '2.24.0' },
] };
const flow = [{ id: 'case-02', event: 'event-02', flag: 'feature:other', visibility: 'public' }];
const mods = eventModules(registry, flow);
assert.deepEqual(mods.map((m) => [m.moduleId, m.eventId]), [['event-01', 'case-01'], ['event-02', 'case-02']]);
assert.equal(mods[1].flow, true);
assert.equal(mods[0].flow, false);
assert.deepEqual(mods[1].flags, ['feature:case-02']);
assert.equal(mods[1].status, 'god-only');
assert.deepEqual(mods[0].flags, []);
assert.equal(mods[0].status, 'public');
assert.equal(eventIdOfModule({ id: 'event-03' }), 'case-03');
const empty = { started: 0 };
const rows = mergeEvents(mods, [{ eventId: 'case-01', started: 6, completed: 3, funnel: { started: 6 } }, { eventId: 'legacy', started: 1, completed: 0, funnel: {} }], empty);
assert.deepEqual(rows.map((r) => [r.eventId, r.started, r.module?.moduleId ?? null]), [['case-01', 6, 'event-01'], ['case-02', 0, 'event-02'], ['legacy', 1, null]]);
assert.deepEqual(eventModules(null), []);

// check:modules validation of the new event fields
const known = new Set(['feature:case-02']);
assert.deepEqual(eventFieldErrors({ id: 'event-01', kind: 'event', status: 'public', flags: [] }, known), []);
assert.deepEqual(eventFieldErrors({ id: 'event-02', kind: 'event', status: 'god-only', flags: ['feature:case-02'] }, known), []);
assert.equal(eventFieldErrors({ id: 'e', kind: 'event', flags: [] }, known).length, 1);
assert.equal(eventFieldErrors({ id: 'e', kind: 'event', status: 'live', flags: [] }, known).length, 1);
assert.equal(eventFieldErrors({ id: 'e', kind: 'event', status: 'public' }, known).length, 1);
assert.equal(eventFieldErrors({ id: 'e', kind: 'event', status: 'public', flags: ['feature:nope'] }, known).length, 1);
assert.equal(eventFieldErrors({ id: 'g', kind: 'admin', status: 'public' }, known).length, 1);
assert.deepEqual(eventFieldErrors({ id: 'g', kind: 'admin' }, known), []);
console.log('godEventsCatalog ok');
