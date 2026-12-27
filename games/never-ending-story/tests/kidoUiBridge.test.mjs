import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  KIDO_UI_SCREENS_FLAG,
  NES_COMPONENT_TYPES,
  NES_DOMAIN_COMPONENTS,
  createNesComponentRegistry,
  createNesKidoEngine,
  hasNesDomainDescendant,
} from '../src/modules/kido-ui-bridge/engine.ts';
import { BUILTIN_ACTIONS, FEATURE_ACTIONS } from '../src/lib/policies.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

// 1. Registry extends @itio/kido-ui built-ins with NES domain components
const registry = createNesComponentRegistry();
assert.equal(NES_DOMAIN_COMPONENTS.length, 9);
for (const type of ['nes-case-header', 'nes-stat-strip', 'nes-evidence-card', 'nes-action-bar', 'nes-textarea', 'nes-wish-card-list', 'nes-image-annotator', 'nes-image-lightbox']) {
  assert.ok(registry.has(type), `registry has ${type}`);
  assert.ok(NES_COMPONENT_TYPES.has(type), `NES_COMPONENT_TYPES has ${type}`);
}
for (const builtin of ['page', 'panel', 'tabs', 'table', 'button', 'text']) {
  assert.ok(registry.has(builtin), `registry keeps built-in ${builtin}`);
}

// 2. Real God Admin Playgrounds screen (.ui.yaml + .schema.yaml)
const pgUi = readFileSync(join(root, 'src/modules/god/screens/playgrounds.ui.yaml'), 'utf8');
const pgSchema = readFileSync(join(root, 'src/modules/god/screens/playgrounds.schema.yaml'), 'utf8');
const pgActions = [];

const pgEngine = createNesKidoEngine({
  uiSchema: pgUi,
  dataSchema: pgSchema,
  data: {
    header: {
      title: 'Playgrounds',
      subtitle: 'God-only demo pages',
      badge: 'Kido UI YAML',
      progressText: 'Rendered via kido-ui-bridge',
      status: 'active',
    },
    stats: [
      { id: 'count', label: 'Playgrounds', value: 1, tone: 'accent' },
      { id: 'adapter', label: 'Adapter', value: 'css-vars' },
    ],
    quickActions: [
      { id: 'open-modules', label: 'Modules', variant: 'ghost', action: 'navigateSection', payload: 'modules' },
    ],
    playgroundCards: [
      {
        id: 'kido-ui',
        title: 'Kido UI Playground',
        description: 'YAML UI Schema demo',
        badge: 'Demo',
        meta: '/never/playgrounds/kido-ui/',
        actionLabel: 'Open',
        href: '/never/playgrounds/kido-ui/',
        external: true,
      },
    ],
    playgroundRows: [
      { id: 'kido-ui', name: 'Kido UI Playground', badge: 'Demo', href: '/never/playgrounds/kido-ui/', target: 'New tab' },
    ],
  },
  onAction: (ev) => pgActions.push(ev),
});

const pgSnap = pgEngine.getSnapshot();
assert.equal(pgSnap.schemaId, 'nes-god-playgrounds');
assert.equal(pgSnap.styleAdapterId, 'css-vars');
assert.equal(pgSnap.theme.id, 'nes-parchment');
assert.equal(pgSnap.errors.length, 0, `playgrounds data schema errors: ${JSON.stringify(pgSnap.errors)}`);
assert.equal(hasNesDomainDescendant(pgSnap.tree[0]), true, 'root page has NES domain descendants');

// Table panel has no NES domain components -> delegates whole subtree to @itio/kido-ui/svelte KidoNode
const tablePanel = pgSnap.tree[0].children.find((c) => c.id === 'god-pg-table-panel');
assert.ok(tablePanel, 'table panel exists');
assert.equal(hasNesDomainDescendant(tablePanel), false, 'pure built-in subtree delegates directly');

pgEngine.dispatch({ type: 'navigateSection', nodeId: 'god-pg-actions', component: 'nes-action-bar', payload: 'modules' });
assert.equal(pgActions.length, 1);
assert.equal(pgActions[0].payload, 'modules');

// 3. Real Player Case Dossier screen (.ui.yaml + .schema.yaml)
const dossierUi = readFileSync(join(root, 'src/modules/kido-ui-bridge/screens/player-dossier.ui.yaml'), 'utf8');
const dossierSchema = readFileSync(join(root, 'src/modules/kido-ui-bridge/screens/player-dossier.schema.yaml'), 'utf8');
const dossierActions = [];

const dossierEngine = createNesKidoEngine({
  uiSchema: dossierUi,
  dataSchema: dossierSchema,
  data: {
    activeTab: 'overview',
    summaryText: '3 items · 1 solved · 5-day streak',
    selectedCaseNote: 'Choose a case card',
    header: {
      title: 'NES Detective Dossier',
      subtitle: 'Player · god',
      badge: 'Kido UI YAML',
      progressText: '1/2 cases',
      status: 'active',
    },
    stats: [
      { id: 'streak', label: 'Streak', value: 5, tone: 'accent' },
      { id: 'stars', label: 'Stars', value: 12, tone: 'success' },
    ],
    quickActions: [
      { id: 'open-bag', label: 'Bag', variant: 'primary', action: 'openBag' },
    ],
    caseCards: [
      { id: 'case-01', title: 'Case 01', badge: 'Solved', action: 'inspectCase', payload: 'case-01' },
    ],
    bagRows: [
      { id: 'w-star', name: 'star', kind: 'currency', qty: 12 },
    ],
  },
  onAction: (ev) => dossierActions.push(ev),
});

const dSnap = dossierEngine.getSnapshot();
assert.equal(dSnap.schemaId, 'nes-player-dossier');
assert.equal(dSnap.errors.length, 0, `dossier data schema errors: ${JSON.stringify(dSnap.errors)}`);

dossierEngine.setValue('activeTab', 'cases');
assert.equal(dossierEngine.getState().activeTab, 'cases');

dossierEngine.dispatch({ type: 'openBag', nodeId: 'overview-actions', component: 'nes-action-bar' });
dossierEngine.dispatch({ type: 'inspectCase', nodeId: 'cases-cards', component: 'nes-evidence-card', payload: 'case-01' });
assert.deepEqual(dossierActions.map((a) => a.type), ['openBag', 'inspectCase']);

// 4. Policy flag & locale parity
assert.equal(KIDO_UI_SCREENS_FLAG, 'feature:kido-ui-screens');
assert.ok(FEATURE_ACTIONS.includes(KIDO_UI_SCREENS_FLAG), 'flag in FEATURE_ACTIONS');
assert.ok(BUILTIN_ACTIONS.god.includes(KIDO_UI_SCREENS_FLAG), 'flag ON for god');
assert.ok(!BUILTIN_ACTIONS.player.includes(KIDO_UI_SCREENS_FLAG), 'flag OFF for player');

const bridgeTh = JSON.parse(readFileSync(join(root, 'src/modules/kido-ui-bridge/locales/th.json'), 'utf8'));
const bridgeEn = JSON.parse(readFileSync(join(root, 'src/modules/kido-ui-bridge/locales/en.json'), 'utf8'));
assert.deepEqual(Object.keys(bridgeTh).sort(), Object.keys(bridgeEn).sort(), 'kido-ui-bridge th/en keys match');

const godTh = JSON.parse(readFileSync(join(root, 'src/modules/god/locales/th.json'), 'utf8'));
const godEn = JSON.parse(readFileSync(join(root, 'src/modules/god/locales/en.json'), 'utf8'));
assert.ok(godTh[`god.action.${KIDO_UI_SCREENS_FLAG}`], 'god th locale has flag label');
assert.ok(godEn[`god.action.${KIDO_UI_SCREENS_FLAG}`], 'god en locale has flag label');

console.log('kidoUiBridge: ok (registry, playgrounds & dossier YAML screens, actions, policy flag, locales)');
