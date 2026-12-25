/**
 * Cumulative star bank of Meawdoku (nes-meawdoku-star-checklist-bank). Each (difficulty, board) keeps its best
 * star count (0–3). A replay adds only the positive difference to the bank, so a board never gives more than
 * 3 stars in total, however often it is replayed. The lesson board (board 0) is never recorded. Pure data.
 */
import { DIFFICULTIES, type Difficulty } from './generator.ts';

/** Best stars per board, keyed by the board number as a string. */
export type StarBank = Record<Difficulty, Record<string, number>>;

export const emptyStarBank = (): StarBank => ({ easy: {}, normal: {}, hard: {} });

const clampStars = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(3, Math.floor(v))) : 0);

/** Reads a stored bank. Anything missing or malformed is dropped, so older saves without a bank start empty. */
export function parseStarBank(raw: unknown): StarBank {
  const bank = emptyStarBank();
  if (!raw || typeof raw !== 'object') return bank;
  for (const d of DIFFICULTIES) {
    const boards = (raw as Record<string, unknown>)[d];
    if (!boards || typeof boards !== 'object') continue;
    for (const [k, v] of Object.entries(boards as Record<string, unknown>)) {
      const n = Number(k);
      const stars = clampStars(v);
      if (Number.isInteger(n) && n >= 1 && stars > 0) bank[d][String(n)] = stars;
    }
  }
  return bank;
}

export function bestStars(bank: StarBank, d: Difficulty, board: number): number {
  return clampStars(bank[d]?.[String(board)]);
}

export type StarRecord = { bank: StarBank; prevBest: number; best: number; delta: number };

/**
 * Records a finished board. delta = max(0, newStars - prevBest) is what the bank gains.
 * A loss (0 stars), the lesson (board 0) or a worse replay leaves the bank as it was.
 */
export function recordBoardStars(bank: StarBank, d: Difficulty, board: number, stars: number, tutorial = false): StarRecord {
  const prevBest = bestStars(bank, d, board);
  if (tutorial || !Number.isInteger(board) || board < 1 || !DIFFICULTIES.includes(d)) return { bank, prevBest, best: prevBest, delta: 0 };
  const next = clampStars(stars);
  const delta = Math.max(0, next - prevBest);
  if (delta === 0) return { bank, prevBest, best: prevBest, delta: 0 };
  return { bank: { ...bank, [d]: { ...bank[d], [String(board)]: next } }, prevBest, best: next, delta };
}

export function starsOfDifficulty(bank: StarBank, d: Difficulty): number {
  return Object.values(bank[d] ?? {}).reduce((sum, v) => sum + clampStars(v), 0);
}

export function starsByDifficulty(bank: StarBank): Record<Difficulty, number> {
  return { easy: starsOfDifficulty(bank, 'easy'), normal: starsOfDifficulty(bank, 'normal'), hard: starsOfDifficulty(bank, 'hard') };
}

export function totalStars(bank: StarBank): number {
  return DIFFICULTIES.reduce((sum, d) => sum + starsOfDifficulty(bank, d), 0);
}
