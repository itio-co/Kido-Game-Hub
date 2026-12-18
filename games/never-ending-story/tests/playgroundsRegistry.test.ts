// nes-admin-playgrounds-menu: the God-only Admin "Playgrounds" registry and URL resolution.
import {
  PLAYGROUNDS,
  playgroundHref,
  playgroundTarget,
  visiblePlaygrounds,
  type PlaygroundEntry,
} from '../src/modules/god/playgroundsRegistry.ts';

declare const process: { exitCode?: number };
let failed = 0;
function test(name: string, fn: () => void): void {
  try {
    fn();
    console.log('ok ' + name);
  } catch (e) {
    failed++;
    console.error('FAIL ' + name, e);
  }
}
function eq(a: unknown, b: unknown, msg = ''): void {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(msg + ' expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a));
}

test('registry lists Kido UI Playground first, linking to playgrounds/kido-ui/', () => {
  const first = PLAYGROUNDS[0]!;
  eq(first.id, 'kido-ui');
  eq(first.name, 'Kido UI Playground');
  if (!/^playgrounds\/kido-ui\/$/.test(first.href)) throw new Error('href ' + first.href);
});

test('entries have unique ids and a description key', () => {
  const ids = PLAYGROUNDS.map((e) => e.id);
  eq(new Set(ids).size, ids.length);
  for (const e of PLAYGROUNDS) {
    if (!e.descriptionKey) throw new Error(e.id + ' missing descriptionKey');
  }
});

test('playgroundHref resolves relative to the app base', () => {
  eq(playgroundHref({ href: 'playgrounds/kido-ui/index.html' }, '/never'), '/never/playgrounds/kido-ui/index.html');
  eq(playgroundHref({ href: './playgrounds/kido-ui/' }, '/never/'), '/never/playgrounds/kido-ui/');
  eq(playgroundHref({ href: 'playgrounds/x/' }, '/dev/never'), '/dev/never/playgrounds/x/');
  eq(playgroundHref({ href: 'https://example.com/demo' }, '/never'), 'https://example.com/demo');
  eq(playgroundHref({ href: '/other/page' }, '/never'), '/other/page');
});

test('godOnly defaults to true; openInNewTab defaults to true', () => {
  const base: PlaygroundEntry = { id: 'a', name: 'A', descriptionKey: 'god.playgrounds.a.desc', href: 'playgrounds/a/' };
  const pub: PlaygroundEntry = { ...base, id: 'b', godOnly: false };
  eq(visiblePlaygrounds([base, pub], false).map((e) => e.id), ['b']);
  eq(visiblePlaygrounds([base, pub], true).map((e) => e.id), ['a', 'b']);
  eq(playgroundTarget(base), '_blank');
  eq(playgroundTarget({ ...base, openInNewTab: false }), '_self');
});

if (failed) process.exitCode = 1;
