// LINE return path helpers (t904u). No network, no tokens printed.
import { callbackReturnPath, safeAppPath } from '../src/lib/lineReturn.ts';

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

const base = '/never';

test('safeAppPath allows same-app God and game paths', () => {
  eq(safeAppPath('/never/god.html', base), '/never/god.html', 'god.html');
  eq(safeAppPath('/never/god.html#/', base), '/never/god.html#/', 'god.html hash');
  eq(safeAppPath('/never/god', base), '/never/god', 'god');
  eq(safeAppPath('/never/', base), '/never/', 'base slash');
  eq(safeAppPath('/never', base), '/never', 'base');
});

test('safeAppPath rejects open redirects and the callback path', () => {
  eq(safeAppPath('/never/callback', base), null, 'callback');
  eq(safeAppPath('/never/callback?code=x', base), null, 'callback query');
  eq(safeAppPath('https://evil.example/never/god', base), null, 'absolute url');
  eq(safeAppPath('//evil.example/never/god', base), null, 'protocol-relative');
  eq(safeAppPath('/never/../evil', base), null, 'dot-dot');
  eq(safeAppPath('/other/god.html', base), null, 'other app');
  eq(safeAppPath(undefined, base), null, 'missing');
});

test('callbackReturnPath prefers a safe returnTo and otherwise uses the game hash', () => {
  eq(callbackReturnPath({ returnTo: '/never/god.html', hash: '#/room' }, base), '/never/god.html', 'returnTo');
  eq(callbackReturnPath({ hash: '#/room' }, base), '/never/#/room', 'hash');
  eq(callbackReturnPath({ returnTo: 'https://evil.example/', hash: '#/' }, base), '/never/#/', 'unsafe returnTo');
  eq(callbackReturnPath(null, base), '/never/#/', 'empty');
});

if (failed) process.exitCode = 1;
else console.log('lineAuthClient ok');
