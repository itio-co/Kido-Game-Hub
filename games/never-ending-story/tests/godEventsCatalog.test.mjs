// nes-god-event-detail: God Events list = every kind `event` module of the registry, joined with D1 play stats.
import assert from 'node:assert/strict';
import { eventModules, mergeEvents, eventIdOfModule } from '../src/modules/god/eventsCatalog.ts';

const registry = { modules: [
  { id: 'event-02', name: 'Event 02', kind: 'event', version: '0.2.2', dependsOn: [{ id: 'event-core', range: '^1.10.0', version: '1.10.1', ok: true }], gdd: 'src/modules/event-02/GDD.md' },
  { id: 'event-01', name: 'Event 01', kind: 'event', version: '1.1.4', dependsOn: [], gdd: 'src/modules/event-01/GDD.md' },
  { id: 'event-core', name: 'core', kind: 'event-core', version: '1.10.1' },
  { id: 'god', name: 'god', kind: 'admin', version: '2.24.0' },
] };
const flow = [{ id: 'case-02', event: 'event-02', flag: 'feature:case-02', visibility: 'god-only' }];
const mods = eventModules(registry, flow);
assert.deepEqual(mods.map((m) => [m.moduleId, m.eventId]), [['event-01', 'case-01'], ['event-02', 'case-02']]);
assert.equal(mods[1].flow, true);
assert.equal(mods[0].flow, false);
assert.deepEqual(mods[1].flags, ['feature:case-02']);
assert.equal(mods[1].status, 'god-only');
assert.equal(mods[0].status, null);
assert.equal(eventIdOfModule({ id: 'event-03', event: { id: 'special' } }), 'special');
const empty = { started: 0 };
const rows = mergeEvents(mods, [{ eventId: 'case-01', started: 6, completed: 3, funnel: { started: 6 } }, { eventId: 'legacy', started: 1, completed: 0, funnel: {} }], empty);
assert.deepEqual(rows.map((r) => [r.eventId, r.started, r.module?.moduleId ?? null]), [['case-01', 6, 'event-01'], ['case-02', 0, 'event-02'], ['legacy', 1, null]]);
assert.deepEqual(eventModules(null), []);
console.log('godEventsCatalog ok');
