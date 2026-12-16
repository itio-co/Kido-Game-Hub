/** Lab boards: board n of a difficulty is the seeded board boardSeed(d, n); boardPack.generated.ts says which attempt finds it fast. */
import { BOARD_PACK } from './boardPack.generated.ts';
import { CLASSIC } from './engine.ts';
import { boardSeed, generate, type Difficulty, type Puzzle } from './generator.ts';

const FROM: Record<Difficulty, number[]> = BOARD_PACK.from;
export const PACKED_BOARDS = BOARD_PACK.count;

/** Attempt index stored for board n (0 when the board is past the stored list: built at play time, slower on hard). */
export const packedFrom = (d: Difficulty, n: number): number => FROM[d]?.[n - 1] ?? 0;

export function labPuzzle(d: Difficulty, n: number): Puzzle {
  return generate(CLASSIC, boardSeed(d, n), d, packedFrom(d, n));
}
