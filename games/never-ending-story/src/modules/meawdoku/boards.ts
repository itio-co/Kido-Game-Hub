/** Lab boards: board n of a difficulty is the seeded board boardSeed(d, n). The pack says which attempt finds it fast. */
import { BOARD_PACK } from './boardPack.generated.ts';
import { boardSeed, generate, tutorialPuzzle, type Difficulty, type Puzzle } from './generator.ts';

const FROM: Record<Difficulty, number[]> = BOARD_PACK.from;
export const PACKED_BOARDS = BOARD_PACK.count;

/** Attempt index stored for board n (0 when the board is past the stored list: built at play time). */
export const packedFrom = (d: Difficulty, n: number): number => FROM[d]?.[n - 1] ?? 0;

export function labPuzzle(d: Difficulty, n: number): Puzzle & { board: number } {
  return { ...generate(boardSeed(d, n), d, packedFrom(d, n)), board: n };
}

export { tutorialPuzzle };
