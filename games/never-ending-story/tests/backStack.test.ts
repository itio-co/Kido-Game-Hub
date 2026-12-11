// feature:back-stack sentinel: the device back steps ONE level along what the player opened (A -> B -> C, back twice = C -> B -> A).
import { BACK_MARK, createBackSentinel, isBackSentinel, type BackWindow } from '../src/lib/backStack.ts';

function ok(v: unknown, msg?: string): void { if (!v) throw new Error(`assert: ${msg ?? 'not ok'}`); }
function equal<T>(a: T, b: T, msg?: string): void { if (a !== b) throw new Error(`assert: ${msg ?? ''} expected ${String(b)}, got ${String(a)}`); }
function deepEqual(a: unknown, b: unknown, msg?: string): void { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`assert: ${msg ?? ''} expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); }

type Entry = { state: unknown; href: string };

/** A tiny browser: a history list, pushState, back() (popstate fires synchronously here), and a hash navigation that also fires popstate. */
function fakeBrowser() {
  const entries: Entry[] = [{ state: null, href: 'https://x/never/' }];
  let idx = 0;
  let onPop: () => void = () => {};
  const win: BackWindow = {
    history: {
      get state() { return entries[idx].state; },
      pushState(state, _t, url) {
        entries.length = idx + 1;
        entries.push({ state, href: url ?? entries[idx].href });
        idx += 1;
      },
      back() { if (idx > 0) { idx -= 1; onPop(); } },
    },
    location: { get href() { return entries[idx].href; } },
  };
  return {
    win,
    entries,
    get idx() { return idx; },
    listen(fn: () => void) { onPop = fn; },
    hash(h: string) { entries.length = idx + 1; entries.push({ state: null, href: `https://x/never/${h}` }); idx += 1; onPop(); },
    deviceBack() { win.history.back(); },
  };
}

/** The app side: a stack of screens plus the sentinel wiring App.svelte does. */
function app() {
  const b = fakeBrowser();
  const sentinel = createBackSentinel(b.win);
  const stack = ['A'];
  const canStep = () => stack.length > 1;
  const sync = () => sentinel.sync(canStep());
  b.listen(() => {
    if (sentinel.popped()) { stack.pop(); sync(); } else if (sentinel.onSentinel()) sync();
  });
  return {
    b, stack, sentinel,
    open(name: string) { stack.push(name); sync(); },
    /** The in-app Back button: pops through history when the sentinel owns it. */
    button() { if (sentinel.onSentinel()) b.deviceBack(); else { stack.pop(); sync(); } },
    /** A window closed by its own X: only the app state changes. */
    closeTop() { stack.pop(); sync(); },
  };
}

// 1. A -> B -> C, device back twice: C -> B -> A, then history is back at the base entry (nothing left to trap)
{
  const a = app();
  a.open('B'); a.open('C');
  deepEqual(a.stack, ['A', 'B', 'C']);
  ok(isBackSentinel(a.b.win.history.state), 'one sentinel while there is something to step back to');
  equal(a.b.entries.length, 2, 'exactly one entry added, not one per screen');
  a.b.deviceBack();
  deepEqual(a.stack, ['A', 'B'], 'first back: C -> B');
  ok(isBackSentinel(a.b.win.history.state), 're-armed because B can still step back');
  a.b.deviceBack();
  deepEqual(a.stack, ['A'], 'second back: B -> A');
  equal(a.b.idx, 0, 'nothing left: the next device back leaves the page, no dead press');
}

// 2. the in-app Back button and the device gesture are the same single step
{
  const a = app();
  a.open('B'); a.open('C');
  a.button();
  deepEqual(a.stack, ['A', 'B']);
  a.button();
  deepEqual(a.stack, ['A']);
  equal(a.b.idx, 0);
  const before = a.b.entries.length;
  a.open('B'); a.button();
  ok(a.b.entries.length <= before + 1 && a.b.idx === 0, 'reopening and closing does not pile up entries');
}

// 3. a window closed by its own X drops the sentinel without stepping back
{
  const a = app();
  a.open('B');
  a.closeTop();
  deepEqual(a.stack, ['A'], 'closing B by its X leaves A');
  equal(a.b.idx, 0, 'the sentinel was dropped');
  a.b.deviceBack();
  deepEqual(a.stack, ['A'], 'a stray back does not pop below A');
}

// 4. a hash route (a lab) pushed on top of the sentinel is not mistaken for a step back; back from it lands on the sentinel
{
  const a = app();
  a.open('B');
  a.b.hash('#/play/lab');
  deepEqual(a.stack, ['A', 'B'], 'opening the hash route did not step back');
  a.b.deviceBack();
  deepEqual(a.stack, ['A', 'B'], 'back from the lab returns to B (the screen that opened it), not A');
  ok(isBackSentinel(a.b.win.history.state));
  a.b.deviceBack();
  deepEqual(a.stack, ['A']);
}

// 5. a stale sentinel (the stack emptied while another entry sat on top) heals itself instead of eating a back press
{
  const a = app();
  a.open('B');
  a.b.hash('#x');
  a.stack.pop();
  a.b.deviceBack(); // lands on the sentinel entry while nothing is left to step back to
  equal(a.b.idx, 0, 'the stale sentinel was dropped');
}

ok(BACK_MARK.length > 0);
console.log('backStack ok');
