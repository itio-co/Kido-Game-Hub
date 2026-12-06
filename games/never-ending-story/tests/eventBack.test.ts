import { isEventSceneBackScreen, showEventSceneBack, EVENT_SCENE_BACK_SCREENS } from '../src/modules/event-core/eventBack.ts';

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
function ok(c: boolean, msg: string): void {
  if (!c) throw new Error(msg);
}

test('event rooms, zooms, cutscenes and the case board use the event back', () => {
  for (const screen of EVENT_SCENE_BACK_SCREENS) {
    ok(isEventSceneBackScreen(screen), screen);
    ok(showEventSceneBack({ screen }), `${screen} visible by default`);
  }
});

test('hub, practice and minigames keep the status-bar back', () => {
  for (const screen of ['player-room', 'event-select', 'practice', 'level-map', 'crossword', 'jigsaw', 'slide']) {
    ok(!isEventSceneBackScreen(screen), screen);
    ok(!showEventSceneBack({ screen }), `${screen} hidden`);
  }
});

test('hide the event back while a dialogue, sheet, or modal is open', () => {
  const screen = 'grandma';
  ok(!showEventSceneBack({ screen, talk: true }), 'talk');
  ok(!showEventSceneBack({ screen, overlay: 'calendar' }), 'overlay');
  ok(!showEventSceneBack({ screen, overlay: 'bag' }), 'bag');
  ok(!showEventSceneBack({ screen, leaveConfirm: true }), 'leave confirm');
  ok(!showEventSceneBack({ screen, winResult: true }), 'win');
  ok(!showEventSceneBack({ screen, note: true }), 'note');
  ok(!showEventSceneBack({ screen, eggReveal: true }), 'egg');
});

if (failed) process.exitCode = 1;
