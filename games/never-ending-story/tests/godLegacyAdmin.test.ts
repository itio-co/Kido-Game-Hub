// Wish #24: old top-level hashes land on the game admin page that now owns the editor.
import { legacyAdminHash } from '../src/modules/god/legacyNav.ts';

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
function eq(a: unknown, b: unknown): void {
  if (a !== b) throw new Error(`${JSON.stringify(a)} !== ${JSON.stringify(b)}`);
}

test('quiz decks bookmark opens Quiz Dash', () => {
  eq(legacyAdminHash('#/quiz-decks'), '#/games/quiz-dash/decks');
  eq(legacyAdminHash('#/quiz-decks/extra'), '#/games/quiz-dash/decks');
});

test('star rules bookmark opens the games list or that game', () => {
  eq(legacyAdminHash('#/stars'), '#/games');
  eq(legacyAdminHash('#/stars/river-crossing'), '#/games/river-crossing/stars');
  eq(legacyAdminHash('#/stars/connecting-star'), '#/games/connecting-star/stars');
  eq(legacyAdminHash('#/stars/hints'), '#/games/hints');
  eq(legacyAdminHash('#/stars/shared'), '#/games/hints');
  eq(legacyAdminHash('#/stars/color%2Dpaths'), '#/games/color-paths/stars');
});

test('current game admin hashes are left alone', () => {
  eq(legacyAdminHash('#/games'), null);
  eq(legacyAdminHash('#/games/quiz-dash/decks'), null);
  eq(legacyAdminHash('#/games/river-crossing/stars'), null);
  eq(legacyAdminHash('#/settings'), null);
  eq(legacyAdminHash(''), null);
});

process.exitCode = failed ? 1 : 0;
