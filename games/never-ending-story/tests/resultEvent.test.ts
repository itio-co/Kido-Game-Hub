import { setFirstClearStore } from '../src/modules/minigame-core/firstClear.ts';
import { sharedSlot } from '../src/modules/minigame-core/shared.ts';
import { clearMinigameResultHandlers, onMinigameResult, publishResult } from '../src/modules/minigame-core/resultEvent.ts';

declare const process: { exitCode?: number };
let failed = 0;
function test(name: string, fn: () => void): void {
  try { fn(); console.log(`ok ${name}`); }
  catch (e) { failed++; console.error(`FAIL ${name}: ${(e as Error).message}`); }
}
function ok(c: boolean, msg: string): void { if (!c) throw new Error(msg); }

test('publishResult delivers to subscribers and swallows handler errors', () => {
  clearMinigameResultHandlers();
  const seen: string[] = [];
  const stop = onMinigameResult((e) => { seen.push(`${e.game}:${e.puzzle}:${e.won}`); });
  onMinigameResult(() => { throw new Error('subscriber failed'); });
  publishResult({ game: 'connecting-star', won: true, puzzle: 'house', theme: 'lab' });
  ok(seen[0] === 'connecting-star:house:true', 'first handler ran');
  publishResult({ game: '', won: true });
  ok(seen.length === 1, 'empty game is ignored');
  stop();
  publishResult({ game: 'connecting-star', won: true, puzzle: 'fish' });
  ok(seen.length === 1, 'unsubscribe works');
  clearMinigameResultHandlers();
});

test('publishResult derives the first clear once, never on a loss', () => {
  const held: string[] = [];
  setFirstClearStore({ has: (id) => held.includes(id), add: (g) => { held.push(g.achievementId); } });
  ok(publishResult({ game: 'sudoku', won: false }) === null && held.length === 0, 'loss');
  ok(publishResult({ game: 'sudoku', won: true })?.achievementId === 'first-clear:sudoku', 'first win');
  ok(publishResult({ game: 'sudoku', won: true }) === null && held.length === 1, 'repeat');
  setFirstClearStore(null);
});

test('core state lives in one page-wide slot', () => {
  const a = sharedSlot('probe', () => ({ n: 1 }));
  ok(sharedSlot('probe', () => ({ n: 2 })) === a, 'second copy gets the same slot');
  for (const name of ['first-clear', 'results']) ok(Symbol.for('nes.minigame-core.' + name) in globalThis, name);
});

if (failed) process.exitCode = 1;
