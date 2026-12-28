/** Turn a finished run into the protobuf token and queue it for the leaderboard API. */
import { reportStreakWin, submitRun, type WinDetail } from '../../lib/cloudSync';

export type { WinDetail };
import { packRun, type ChallengeRunPb } from './runProto';
import { publishResult } from './resultEvent';

export type { ChallengeRunPb };

/** Same token the client has always queued. `mine` runs are ranked; challenger copies are not. */
export async function submitFinishedRun(run: ChallengeRunPb, mine = true): Promise<string> {
  const token = await packRun(run).catch(() => '');
  // A finished run is a clear (callers submit only when stars >= 1). Challenger copies (mine=false) are not the player's clear.
  if (mine) publishResult({ game: run.game, won: true, ms: run.timeMs });
  if (token) submitRun(token, mine, { id: run.sessionId, game: run.game, difficulty: run.difficulty, ruleset: run.ruleset || undefined, score: run.score, timeMs: run.timeMs });
  return token;
}

/**
 * A minigame outside ranked runs (story or practice) was won: count it for the daily streak.
 * Ranked runs already count when `submitFinishedRun` reaches the server. Best-effort, never throws.
 */
export function reportWin(game: string, detail?: WinDetail): void {
  publishResult({ game, won: true });
  void reportStreakWin(game, detail).catch(() => undefined);
}
