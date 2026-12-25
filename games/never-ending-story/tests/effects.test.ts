// effects module: exports, reduced-motion / disabled no-ops, theme token colour resolution,
// composition presets, wave ordering and center-out grid stagger delays.
declare const process: { exitCode?: number; getBuiltinModule(id: 'node:fs'): { readFileSync(p: URL, enc?: 'utf8'): string } };
const { readFileSync } = process.getBuiltinModule('node:fs');
const assert = {
  equal(a: unknown, b: unknown, m?: string) { if (a !== b) throw new Error((m ? m + ': ' : '') + JSON.stringify(a) + ' !== ' + JSON.stringify(b)); },
  deepEqual(a: unknown, b: unknown, m?: string) { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error((m ? m + ': ' : '') + x + ' !== ' + y); },
  ok(v: unknown, m?: string) { if (!v) throw new Error(m ?? 'expected truthy'); },
};
import { wave, waveOrder } from '../src/modules/effects/wave.ts';
import { gridStagger, centerOutDelays, radialDistance } from '../src/modules/effects/gridStagger.ts';
import { starReveal } from '../src/modules/effects/starReveal.ts';
import { confettiBurst } from '../src/modules/effects/confetti.ts';
import { sparkleLayout } from '../src/modules/effects/sparkles.ts';
import { resolveTokenColors, toHexColor } from '../src/modules/effects/colors.ts';
import { motionAllowed, prefersReducedMotion } from '../src/modules/effects/motionPref.ts';
import { resolveCelebration, CELEBRATION_PRESETS } from '../src/modules/effects/composition.ts';

let failed = 0;
function test(name: string, fn: () => void): void {
  try { fn(); console.log('ok ' + name); } catch (e) { failed++; console.error('FAIL ' + name + ': ' + (e as Error).message); }
}
const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

function setReduced(on: boolean): void {
  (globalThis as unknown as { matchMedia?: unknown }).matchMedia = () => ({ matches: on });
}

test('manifest and public entry', () => {
  const mod = JSON.parse(read('../../src/modules/effects/module.json'));
  assert.equal(mod.id, 'effects');
  assert.equal(mod.version, '0.1.0');
  assert.deepEqual(mod.publicEntries, ['src/modules/effects/index.ts']);
  const index = read('../../src/modules/effects/index.ts');
  for (const name of ['wave', 'gridStagger', 'starReveal', 'confettiBurst', 'sparkleLayout', 'resolveCelebration', 'SparkleStars', 'WinCelebration']) {
    assert.ok(new RegExp('\\b' + name + '\\b').test(index), name + ' exported');
  }
});

test('meawdoku depends on effects and uses the composed celebration', () => {
  const mod = JSON.parse(read('../../src/modules/meawdoku/module.json'));
  assert.equal(mod.dependsOn.effects, '^0.1.0');
  const stage = read('../../src/modules/meawdoku/MeawdokuStage.svelte');
  assert.ok(stage.includes("from '../effects'"));
  assert.ok(stage.includes('preset="board"') && stage.includes('preset="dialog"'));
  assert.ok(stage.includes('gridStagger('));
  assert.ok(!stage.includes('class="mwd-spark"'), 'old polka-dot overlay removed');
  assert.ok(!stage.includes('.mwd-board.win .mwd-cat'), 'old flat win wave removed');
});

test('reduced motion and disabled are no-ops', () => {
  setReduced(false);
  assert.equal(prefersReducedMotion(), false);
  assert.equal(motionAllowed(false), true);
  assert.equal(motionAllowed(true), false);
  assert.equal(wave('.x', { disabled: true }).skipped, true);
  assert.equal(gridStagger('.x', { disabled: true }).skipped, true);
  assert.equal(starReveal('.x', { disabled: true }).skipped, true);
  assert.equal(confettiBurst(null, { disabled: true }).skipped, true);
  setReduced(true);
  assert.equal(prefersReducedMotion(), true);
  assert.equal(wave('.x').skipped, true);
  assert.equal(gridStagger('.x').skipped, true);
  assert.equal(starReveal('.x').skipped, true);
  assert.equal(confettiBurst({} as HTMLElement).skipped, true);
  setReduced(false);
  // No DOM in node: nothing to animate, still a safe no-op.
  assert.equal(wave('.x').skipped, true);
  assert.equal(gridStagger(null).skipped, true);
});

test('theme token colours resolve at runtime, with fallbacks and no literals in the module', () => {
  const table: Record<string, string> = { '--a': ' #112233 ', '--b': 'rgb(10, 20, 30)', '--alias': 'var(--a)', '--empty': '', color: 'rgb(1, 2, 3)' };
  const readStyle = (p: string) => table[p] ?? '';
  assert.deepEqual(resolveTokenColors(readStyle, ['--a', '--b', '--alias', '--empty']), ['#112233', '#0a141e', '#112233']);
  assert.deepEqual(resolveTokenColors(readStyle, ['--empty', '--missing']), ['#010203'], 'falls back to the element color');
  assert.deepEqual(resolveTokenColors((p: string) => (p === '--accent' ? table['--b'] : ''), ['--missing']), ['#0a141e'], 'falls back to --accent');
  assert.deepEqual(resolveTokenColors((p: string) => (p === 'color' ? 'rgb(1, 2, 3)' : ''), ['--missing']), ['#010203']);
  assert.deepEqual(resolveTokenColors(() => '', ['--missing']), []);
  assert.equal(toHexColor('#abc'), '#aabbcc');
  assert.equal(toHexColor('nonsense'), null);
  // Colour literals are checked repo-wide by tests/themeColors.test.mjs.
});

test('composition presets and overrides', () => {
  setReduced(false);
  assert.deepEqual(resolveCelebration('board'), { confetti: true, sparkles: true, wave: true, starReveal: false, gridStagger: false });
  assert.deepEqual(resolveCelebration('dialog'), { confetti: false, sparkles: true, wave: false, starReveal: true, gridStagger: false });
  assert.deepEqual(resolveCelebration('dialog', { sparkles: false }), { confetti: false, sparkles: false, wave: false, starReveal: true, gridStagger: false });
  assert.deepEqual(resolveCelebration('board', { confetti: false, starReveal: true }).confetti, false);
  assert.deepEqual(resolveCelebration('all', {}, true), CELEBRATION_PRESETS.none);
  setReduced(true);
  assert.deepEqual(resolveCelebration('board'), CELEBRATION_PRESETS.none);
  setReduced(false);
});

test('wave order: diagonal runs top-left to bottom-right', () => {
  // 4×4 board, cats at (row, col): (0,2)=2, (1,0)=4, (2,3)=11, (3,1)=13
  const cells = [11, 2, 13, 4];
  assert.deepEqual(waveOrder(cells, 4, 'diagonal').map((i: number) => cells[i]), [4, 2, 13, 11]);
  assert.deepEqual(waveOrder(cells, 4, 'reading').map((i: number) => cells[i]), [2, 4, 11, 13]);
  assert.deepEqual(waveOrder(cells, 4, 'dom'), [0, 1, 2, 3]);
  const c2 = [5, 1]; // (1,1) and (0,1): same diagonal, upper row first
  assert.deepEqual(waveOrder(c2, 4, 'diagonal').map((i: number) => c2[i]), [1, 5]);
});

test('grid stagger: center cells start before corner cells', () => {
  for (const n of [4, 6, 8, 10]) {
    const d = centerOutDelays(n * n, n, 180);
    const corner = d[0];
    const mid = Math.floor((n - 1) / 2);
    const centerish = Math.min(...d);
    assert.equal(corner, 180, n + ' corner has the full spread');
    assert.ok(centerish < corner, n + ' centre before corner');
    if (n % 2 === 1) assert.equal(d[mid * n + mid], 0);
    for (let i = 0; i < n * n; i++) {
      const r = Math.floor(i / n), c = i % n;
      assert.ok(Math.abs(d[i] - (radialDistance(i, n) / Math.hypot((n - 1) / 2, (n - 1) / 2)) * 180) < 1e-9);
      // moving toward the centre never increases the delay
      if (r < mid) assert.ok(d[(r + 1) * n + c] <= d[i] + 1e-9);
    }
  }
  const d6 = centerOutDelays(36, 6, 180);
  assert.ok(d6[2 * 6 + 2] < d6[0 * 6 + 2], 'inner ring before edge middle');
  assert.ok(d6[0 * 6 + 2] < d6[0], 'edge middle before corner');
});

test('sparkle layout stays near the edges and is deterministic', () => {
  const a = sparkleLayout({ count: 14, seed: 3 });
  assert.deepEqual(a, sparkleLayout({ count: 14, seed: 3 }));
  assert.equal(a.length, 14);
  for (const s of a) {
    assert.ok(s.x >= 0 && s.x <= 100 && s.y >= 0 && s.y <= 100);
    const edge = Math.min(s.x, 100 - s.x, s.y, 100 - s.y);
    assert.ok(edge <= 20.1, 'near an edge: ' + edge);
    assert.ok(s.size >= 11 && s.size <= 22);
  }
  assert.ok(a.some((s: { points: number }) => s.points === 4) && a.some((s: { points: number }) => s.points === 5));
});

if (failed) { console.error(failed + ' failed'); process.exitCode = 1; }
if (!failed) console.log('effects: all ok');
