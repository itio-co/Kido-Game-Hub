/**
 * Meawdoku Challenge links (nes-meawdoku-share-challenge-link).
 * A shared Meawdoku result links to the same difficulty and board:
 *   #/challenge/meawdoku/<easy|normal|hard>/<board>[?score=<pts>&time=<sec>&stars=<n>]
 * Pure: no DOM, no i18n. The share module builds the same hash in share/resultShare.ts.
 */
import { DIFFICULTIES, type Difficulty } from './generator.ts';

export type MeawdokuChallenge = {
  difficulty: Difficulty;
  board: number;
  /** Challenger's score / time (seconds) / stars, when the link carries them. */
  score: number | null;
  time: number | null;
  stars: number | null;
};

export const MEAWDOKU_CHALLENGE_PREFIX = '#/challenge/meawdoku/';
const MAX_BOARD = 100000;

const num = (v: string | null, max: number): number | null => {
  if (v == null || !/^\d{1,9}$/.test(v)) return null;
  const n = Number(v);
  return n <= max ? n : null;
};

/** Parse a Meawdoku Challenge hash, or null when the hash is not one (or names a bad difficulty / board). */
export function parseMeawdokuChallengeHash(hash: string): MeawdokuChallenge | null {
  const m = /^#\/challenge\/meawdoku\/([a-z]+)\/(\d{1,6})\/?(?:\?(.*))?$/.exec(hash ?? '');
  if (!m) return null;
  const difficulty = m[1] as Difficulty;
  if (!DIFFICULTIES.includes(difficulty)) return null;
  const board = Number(m[2]);
  if (!Number.isInteger(board) || board < 1 || board > MAX_BOARD) return null;
  const q = new URLSearchParams(m[3] ?? '');
  return { difficulty, board, score: num(q.get('score'), 1e8), time: num(q.get('time'), 1e7), stars: num(q.get('stars'), 3) };
}
/**
 * Leaderboard <-> Challenge -> (Stage | Game | Event): every leaderboard is keyed by a challengeId.
 * A normal board is its built-in challenge "meawdoku:<difficulty>:<board>"; a run opened from a shared Challenge
 * link competes on that link's own challenge "meawdoku:challenge:<difficulty>-<board>" (the link is self-contained
 * and names exactly one difficulty + board, so everyone opening the same link shares one challengeId).
 */
export function meawdokuChallengeId(difficulty: Difficulty, board: number, isChallenge: boolean): string {
  return isChallenge ? 'meawdoku:challenge:' + difficulty + '-' + board : 'meawdoku:' + difficulty + ':' + board;
}
