/** Lab boards: board n of a difficulty is the seeded board boardSeed(d, n). The pack says which attempt finds it fast. */
import { BOARD_PACK } from './boardPack.generated.ts';
import { MIN_REGION_SIZE, boardSeed, generate, tutorialPuzzle, type Difficulty, type Puzzle } from './generator.ts';
import { settingsFor } from './profiles.ts';

const FROM: Record<Difficulty, number[]> = BOARD_PACK.from;
export const PACKED_BOARDS = BOARD_PACK.count;

/** Attempt index stored for board n (0 when the board is past the stored list: built at play time). */
export const packedFrom = (d: Difficulty, n: number): number => FROM[d]?.[n - 1] ?? 0;

/**
 * Board n of a difficulty, built with the `minRegionSize` of the profile in force (the lab's pick, else the one for
 * the difficulty: easy 1, normal 2, hard 3). The stored attempt is for the default policy; another value just keeps
 * searching from there, and the same seed, attempt and policy always return the same board.
 */
export function labPuzzle(d: Difficulty, n: number, profileId?: string | null): Puzzle & { board: number } {
  const { minRegionSize } = settingsFor(d, profileId).values;
  const seed = boardSeed(d, n);
  const from = packedFrom(d, n);
  try {
    return { ...generate(seed, d, from, undefined, { minRegionSize }), board: n };
  } catch (err) {
    // A profile can ask for a minimum this difficulty cannot reach (easy above 1, for one). Build the board with the
    // difficulty default instead of leaving the stage stuck on "building".
    if (minRegionSize === MIN_REGION_SIZE[d]) throw err;
    return { ...generate(seed, d, from), board: n };
  }
}

export { tutorialPuzzle };
