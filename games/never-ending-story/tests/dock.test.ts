import { isDockWide } from '../src/modules/dock/breakpoint.ts';
import { defaultEventDock } from '../src/modules/dock/fluent.ts';
import { applyPreset, normalizeDockPrefs, panelsForPreset } from '../src/modules/dock/presets.ts';
import { parseDockConfigYaml } from '../src/modules/dock/yaml.ts';

declare const process: { exitCode?: number };
let failed = 0;
function test(name: string, fn: () => void): void {
  try {
    fn();
    console.log(`ok ${name}`);
  } catch (e) {
    failed++;
    console.error(`FAIL ${name}: ${(e as Error).message}`);
  }
}
function eq(a: unknown, b: unknown, msg: string): void {
  if (a !== b) throw new Error(`${msg}: ${String(a)} !== ${String(b)}`);
}

const EVENT_YAML = `screen: event
breakpoint:
  minWidth: 900
  minAspect: 1.2
panels:
  - id: map
    side: left
    order: 0
    pinned: true
  - id: helper
    side: left
    order: 1
    pinned: true
  - id: notebook
    side: right
    order: 0
    pinned: true
  - id: bag
    side: right
    order: 1
    pinned: true
`;

test('breakpoint', () => {
  eq(isDockWide(1280, 800), true, 'desktop');
  eq(isDockWide(900, 750), true, 'edge');
  eq(isDockWide(899, 700), false, 'narrow');
  eq(isDockWide(1280, 1200), false, 'portrait-ish');
  eq(isDockWide(844, 390), false, 'phone land');
  eq(isDockWide(390, 844), false, 'phone');
});

test('variant B standard and kids presets', () => {
  const standard = panelsForPreset('standard');
  eq(standard.map.side, 'left', 'map');
  eq(standard.helper.side, 'left', 'helper');
  eq(standard.notebook.side, 'right', 'notebook');
  eq(standard.bag.side, 'right', 'bag');
  eq(standard.map.pinned, true, 'pinned');
  const kids = panelsForPreset('kids');
  eq(kids.map.pinned, false, 'kids map');
  eq(kids.bag.pinned, false, 'kids bag');
  eq(kids.helper.pinned, true, 'kids helper');
  eq(kids.notebook.pinned, true, 'kids notebook');
  eq(applyPreset('elders').preset, 'elders', 'elders');
  eq(normalizeDockPrefs({ preset: 'nope' }).preset, 'standard', 'fallback');
  eq(normalizeDockPrefs({ preset: 'custom', panels: { bag: { side: 'left', order: 0 } } }).panels.bag?.side, 'left', 'custom');
});

test('event YAML matches the fluent default', () => {
  const fromYaml = parseDockConfigYaml(EVENT_YAML);
  const fromFluent = defaultEventDock();
  eq(JSON.stringify(fromYaml), JSON.stringify(fromFluent), 'yaml vs fluent');
  eq(fromYaml.breakpoint.minWidth, 900, 'width');
  eq(fromYaml.breakpoint.minAspect, 1.2, 'aspect');
  eq(fromYaml.panels.length, 4, 'panels');
});

if (failed) process.exitCode = 1;
else console.log('dock: ok');
