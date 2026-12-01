import { isDockWide } from '../src/modules/dock/breakpoint.ts';
import { defaultEventDock } from '../src/modules/dock/fluent.ts';
import { dockLeftOffset, dockRightOffset, layoutPortraitDock } from '../src/modules/dock/layout.ts';
import { applyPreset, normalizeDockPrefs, panelsForPreset, pinnedSideCount } from '../src/modules/dock/presets.ts';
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
function near(a: number, b: number, msg: string, eps = 0.51): void {
  if (Math.abs(a - b) > eps) throw new Error(`${msg}: ${a} !== ${b}`);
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
  eq(isDockWide(1280, 1200), true, 'tall desktop still has leftover width');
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

test('portrait stage is contained at full height on a wide desktop', () => {
  const layout = layoutPortraitDock(1920, 1080);
  eq(layout.mode, 'sides', 'mode');
  near(layout.stageH, 1080, 'full height');
  near(layout.stageW, 1080 * 720 / 1280, '9:16 width');
  near(layout.panelW, 420, 'max width');
  eq(layout.stageW + 2 * layout.panelW + 2 * layout.padX, 1920, 'fills viewport');
  near(dockLeftOffset(layout, true), layout.padX + layout.panelW, 'left offset');
});

test('1440x900 and 1280x720 keep a contained stage with two sides', () => {
  for (const [w, h] of [[1440, 900], [1280, 720]] as const) {
    const layout = layoutPortraitDock(w, h);
    eq(layout.mode, 'sides', `${w}x${h} mode`);
    near(layout.stageH, h, `${w}x${h} height`);
    near(layout.stageW, h * 720 / 1280, `${w}x${h} width`);
  }
});

test('1000x800 collapses both sides into tabs', () => {
  const layout = layoutPortraitDock(1000, 800);
  eq(layout.mode, 'tabs', 'mode');
  near(layout.stageH, 800, 'height');
  near(layout.stageW, 800 * 720 / 1280, 'width');
  eq(layout.stageW + layout.panelW + 2 * layout.padX, 1000, 'fills viewport');
  near(dockLeftOffset(layout, true), layout.padX, 'tabs sit on the right');
  near(dockRightOffset(layout, true), layout.padX + layout.panelW, 'right offset');
});

test('phones stay hidden so the mobile overlay is unchanged', () => {
  eq(layoutPortraitDock(390, 844).mode, 'hidden', 'portrait phone');
  eq(layoutPortraitDock(844, 390).mode, 'hidden', 'landscape phone');
});

test('standard and kids presets both pin two sides', () => {
  eq(pinnedSideCount(applyPreset('standard')), 2, 'standard');
  eq(pinnedSideCount(applyPreset('kids')), 2, 'kids');
});


if (failed) process.exitCode = 1;
else console.log('dock: ok');
