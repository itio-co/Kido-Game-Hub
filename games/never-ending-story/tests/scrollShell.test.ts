import { centeredScrollTop } from '../src/modules/event-core/scrollShell.ts';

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
  const left = JSON.stringify(a);
  const right = JSON.stringify(b);
  if (left !== right) throw new Error(`${msg}: ${left} !== ${right}`);
}

test('centers a node below the fold in the scroller only', () => {
  eq(centeredScrollTop(0, 0, 400, 800, 80), 640, '800px-down node, 80px tall, 400px view');
});

test('is idempotent once the node is already centered', () => {
  eq(centeredScrollTop(640, 0, 400, 160, 80), 640, 'node already in the vertical middle');
});

test('accounts for current scrollTop and scroller offset', () => {
  eq(centeredScrollTop(100, 50, 200, 200, 40), 170, 'offset scroller');
});

if (failed) process.exitCode = 1;
else console.log('ok scrollShell');
