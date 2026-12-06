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

if (failed) process.exitCode = 1;
