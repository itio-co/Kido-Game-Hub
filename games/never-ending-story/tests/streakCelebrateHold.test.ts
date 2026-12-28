// Daily check-in celebration hold (nes-streak-daily-checkin, PR #222 review).
// The app-level "not in My Room yet" hold must also stop the MinigameHost next-round path (playHeldCelebrate),
// while the existing round-gate behavior stays the same when the app hold is off.

declare const process: { getBuiltinModule(id: 'node:fs'): { readFileSync(p: URL, enc: 'utf8'): string } };
const { readFileSync } = process.getBuiltinModule('node:fs');
import {
  beginRoundGate, dismissCelebrate, endRoundGate, offerCelebrate, playHeldCelebrate, resetStreakGate,
  setCelebrateRoomHold, subscribeCelebrate,
} from '../src/lib/streakGate.ts';

function ok(c: unknown, msg: string): void { if (!c) throw new Error(msg); }
function eq(a: unknown, b: unknown, msg = 'not equal'): void {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg}: ${JSON.stringify(a)} !== ${JSON.stringify(b)}`);
}
const view = { count: 3, best: 3, batteries: 2, today: '2026-12-28' } as never;
const offer = { view, batteryGranted: true };

// 1. Held by the app: neither the pump nor playHeldCelebrate shows it.
resetStreakGate();
let shown: unknown = null;
subscribeCelebrate((c) => (shown = c));
setCelebrateRoomHold(true);
offerCelebrate(offer);
eq(shown, null, 'app hold: offer stays hidden');
beginRoundGate(); // next-round transition opens its gate
eq(await playHeldCelebrate(), false, 'app hold: next round does not show the check-in celebration');
eq(shown, null, 'app hold: still hidden inside the game');
endRoundGate();
eq(shown, null, 'app hold: still hidden after the round gate ends');

// 2. Back in My Room: the held celebration appears.
setCelebrateRoomHold(false);
eq(shown, offer, 'released: celebration shows in My Room');
dismissCelebrate();
eq(shown, null);

// 3. Existing minigame behavior without the app hold: the round gate blocks the pump, playHeldCelebrate shows it.
resetStreakGate();
shown = null;
subscribeCelebrate((c) => (shown = c));
beginRoundGate();
offerCelebrate(offer);
eq(shown, null, 'round gate: pump waits');
const playing = playHeldCelebrate();
eq(shown, offer, 'round gate: playHeldCelebrate still shows the held screen');
dismissCelebrate();
eq(await playing, true);
endRoundGate();

// 4. Regression: the hold code must live at the App top level, not inside the createFlow save callback
// (there $derived/$effect are invalid and saving flow progress throws).
const app = readFileSync(new URL('../../src/App.svelte', import.meta.url), 'utf8');
const start = app.indexOf('const session = createFlow(');
ok(start > 0, 'createFlow call found');
let depth = 0;
let end = start;
for (let i = app.indexOf('(', start); i < app.length; i++) {
  if (app[i] === '(') depth++;
  else if (app[i] === ')' && --depth === 0) { end = i; break; }
}
const callback = app.slice(start, end);
ok(!/\$effect|\$derived|celebrateHold|CelebrateRoomHold/.test(callback), 'createFlow save callback has no runes or hold code');
ok(/save\.flow = progress;/.test(callback), 'createFlow save callback keeps its original body');
const topLevel = app.slice(end);
ok(/const celebrateHold = \$derived\(/.test(topLevel), 'celebrateHold declared after session');
ok(/fullscreenGame/.test(topLevel.slice(topLevel.indexOf('const celebrateHold'), topLevel.indexOf('const celebrateHold') + 600)), 'hold includes fullscreenGame');
ok(/setCelebrateRoomHold\(celebrateHold\)/.test(topLevel), 'App uses the app-level hold');
ok(/return \(\) => setCelebrateRoomHold\(false\)/.test(topLevel), 'hold released on teardown');
console.log('streak celebration hold: app hold blocks pump and next round, released in My Room, round gate unchanged, hold code at App top level');
