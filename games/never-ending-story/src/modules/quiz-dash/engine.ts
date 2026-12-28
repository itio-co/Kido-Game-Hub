/**
 * Pure Quiz Dash game engine (GAME-0012 §5-6, §10):
 * - Deterministic seeded PRNG (mulberry32) so async challenge links replay identical questions & choice order.
 * - Speed / fixed / accuracy scoring + streak bonus with cap.
 * - Solo run state machine + Pass-and-Play turn-based state machine.
 * - Color + shape badges for 4 answer slots (accessible, non-Kahoot brand).
 */
import type { QuizAnswer, QuizDeck, QuizDifficulty, QuizQuestion } from './decks.ts';
import type { QuizDashSettings } from './profiles.ts';
import type { RoomQuestion } from '../rooms/protocol.ts';

export interface AnswerBadge {
  slot: number;
  shape: string;
  key: 'lotus' | 'lantern' | 'star' | 'leaf';
}

export const ANSWER_BADGES: readonly AnswerBadge[] = [
  { slot: 0, shape: '●', key: 'lotus' },
  { slot: 1, shape: '◆', key: 'lantern' },
  { slot: 2, shape: '★', key: 'star' },
  { slot: 3, shape: '⬢', key: 'leaf' },
];

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seededShuffle<T>(items: readonly T[], rng: () => number): T[] {
  const arr = items.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export interface PreparedQuestion {
  id: string;
  type: 'choice' | 'truefalse';
  prompt: QuizQuestion['prompt'];
  image?: string | null;
  story?: QuizQuestion['story'];
  answers: QuizAnswer[];
  correctIndex: number;
  timeSec: number;
  explain?: QuizQuestion['explain'];
  difficulty: QuizDifficulty;
}

export function prepareQuestions(
  deck: QuizDeck,
  settings: QuizDashSettings,
  opts: { difficulty?: QuizDifficulty | 'all'; seed?: number } = {},
): PreparedQuestion[] {
  const diff = opts.difficulty ?? 'all';
  const pool =
    diff === 'all'
      ? deck.questions.slice()
      : deck.questions.filter((q) => q.difficulty === diff);
  const source = pool.length ? pool : deck.questions.slice();
  const rng = mulberry32(opts.seed ?? 1);
  const ordered = settings.shuffleQuestions ? seededShuffle(source, rng) : source;
  const limited = ordered.slice(0, Math.max(1, Math.min(settings.questionCount, ordered.length)));

  return limited.map((q) => {
    const ans =
      settings.shuffleAnswers && q.type !== 'truefalse'
        ? seededShuffle(q.answers, rng)
        : q.answers.slice();
    const correctIndex = ans.findIndex((a) => a.correct);
    return {
      id: q.id,
      type: q.type,
      prompt: q.prompt,
      image: q.image ?? null,
      story: q.story ?? null,
      answers: ans,
      correctIndex,
      timeSec: q.timeSec ?? settings.questionTimeSec,
      explain: q.explain ?? null,
      difficulty: q.difficulty,
    };
  });
}

export function toRoomQuestions(prepared: readonly PreparedQuestion[]): RoomQuestion[] {
  return prepared.map((q) => ({
    id: q.id,
    type: q.type,
    prompt: q.prompt,
    image: q.image ?? null,
    story: q.story ?? null,
    answers: q.answers.map((a, idx) => ({
      id: `${q.id}-a${idx}`,
      text: a.text,
      correct: a.correct,
    })),
    timeSec: q.timeSec,
    explain: q.explain ?? null,
    difficulty: q.difficulty,
  }));
}

export function scoreAnswer(
  settings: Pick<QuizDashSettings, 'pointsMode' | 'maxPoints' | 'streakBonus' | 'streakBonusPoints' | 'streakBonusCap'>,
  correct: boolean,
  elapsedMs: number,
  limitMs: number,
  newStreak: number,
): { points: number; streakBonus: number; total: number } {
  if (!correct || settings.pointsMode === 'accuracy') {
    return { points: 0, streakBonus: 0, total: 0 };
  }
  const safeLimit = Math.max(1000, limitMs);
  const clamped = Math.max(0, Math.min(safeLimit, elapsedMs));
  const points =
    settings.pointsMode === 'fixed'
      ? settings.maxPoints
      : Math.round(settings.maxPoints * (1 - clamped / safeLimit / 2));
  const streakBonus =
    settings.streakBonus && newStreak >= 2
      ? Math.min(settings.streakBonusCap, (newStreak - 1) * settings.streakBonusPoints)
      : 0;
  return { points, streakBonus, total: points + streakBonus };
}

export function maxPossibleScore(settings: Pick<QuizDashSettings, 'pointsMode' | 'maxPoints' | 'streakBonus' | 'streakBonusPoints' | 'streakBonusCap'>, questionCount: number): number {
  if (settings.pointsMode === 'accuracy' || questionCount <= 0) return 0;
  let sum = 0;
  for (let i = 1; i <= questionCount; i++) {
    sum += settings.maxPoints;
    if (settings.streakBonus && i >= 2) {
      sum += Math.min(settings.streakBonusCap, (i - 1) * settings.streakBonusPoints);
    }
  }
  return sum;
}

export interface SoloAnswerRecord {
  questionId: string;
  answerIndex: number | null;
  correct: boolean;
  elapsedMs: number;
  points: number;
  streakBonus: number;
}

export interface SoloRun {
  deckId: string;
  profileId: string;
  seed: number;
  difficulty: QuizDifficulty | 'all';
  settings: QuizDashSettings;
  questions: PreparedQuestion[];
  index: number;
  phase: 'question' | 'reveal' | 'done';
  score: number;
  correct: number;
  streak: number;
  bestStreak: number;
  records: SoloAnswerRecord[];
}

export function createSoloRun(
  deck: QuizDeck,
  settings: QuizDashSettings,
  opts: { profileId: string; difficulty?: QuizDifficulty | 'all'; seed?: number },
): SoloRun {
  const seed = opts.seed ?? ((Date.now() & 0x7fffffff) || 1);
  const difficulty = opts.difficulty ?? 'all';
  const questions = prepareQuestions(deck, settings, { difficulty, seed });
  return {
    deckId: deck.id,
    profileId: opts.profileId,
    seed,
    difficulty,
    settings,
    questions,
    index: 0,
    phase: questions.length ? 'question' : 'done',
    score: 0,
    correct: 0,
    streak: 0,
    bestStreak: 0,
    records: [],
  };
}

export function submitSoloAnswer(run: SoloRun, answerIndex: number | null, elapsedMs: number): SoloRun {
  if (run.phase !== 'question') return run;
  const q = run.questions[run.index];
  if (!q) return { ...run, phase: 'done' };
  const limitMs = q.timeSec * 1000;
  const clampedMs = Math.max(0, Math.min(limitMs, Math.round(elapsedMs)));
  const correct = answerIndex !== null && answerIndex === q.correctIndex;
  const nextStreak = correct ? run.streak + 1 : 0;
  const { points, streakBonus, total } = scoreAnswer(run.settings, correct, clampedMs, limitMs, nextStreak);
  const record: SoloAnswerRecord = {
    questionId: q.id,
    answerIndex,
    correct,
    elapsedMs: clampedMs,
    points,
    streakBonus,
  };
  return {
    ...run,
    phase: 'reveal',
    score: run.score + total,
    correct: run.correct + (correct ? 1 : 0),
    streak: nextStreak,
    bestStreak: Math.max(run.bestStreak, nextStreak),
    records: [...run.records, record],
  };
}

export function nextSoloQuestion(run: SoloRun): SoloRun {
  if (run.phase !== 'reveal') return run;
  const nextIdx = run.index + 1;
  if (nextIdx >= run.questions.length) {
    return { ...run, phase: 'done' };
  }
  return { ...run, index: nextIdx, phase: 'question' };
}

export interface QuizRunFacts {
  finished: boolean;
  mode: 'solo' | 'live' | 'pass';
  correct: number;
  total: number;
  accuracyPct: number;
  score: number;
  scorePct: number;
  bestStreak: number;
  avgAnswerMs: number;
  profile: string;
  deck: string;
  rank: number;
  players: number;
}

export function soloRunFacts(run: SoloRun, finished = run.phase === 'done'): QuizRunFacts {
  const total = Math.max(1, run.questions.length);
  const accuracyPct = Math.round((run.correct / total) * 100);
  const maxScore = maxPossibleScore(run.settings, run.questions.length);
  const scorePct = maxScore > 0 ? Math.min(100, Math.round((run.score / maxScore) * 100)) : accuracyPct;
  const avgAnswerMs = run.records.length
    ? Math.round(run.records.reduce((s, r) => s + r.elapsedMs, 0) / run.records.length)
    : 0;
  return {
    finished,
    mode: 'solo',
    correct: run.correct,
    total: run.questions.length,
    accuracyPct,
    score: run.score,
    scorePct,
    bestStreak: run.bestStreak,
    avgAnswerMs,
    profile: run.profileId,
    deck: run.deckId,
    rank: 1,
    players: 1,
  };
}

// --- Pass-and-Play (multi-player on one device, GAME-0012 §5.4) ---

export interface PassPlayer {
  id: string;
  name: string;
  score: number;
  correct: number;
  streak: number;
  bestStreak: number;
  totalAnswerMs: number;
}

export interface PassPlayRun {
  deckId: string;
  profileId: string;
  settings: QuizDashSettings;
  questions: PreparedQuestion[];
  players: PassPlayer[];
  questionIndex: number;
  playerIndex: number;
  phase: 'handoff' | 'question' | 'reveal' | 'done';
  lastAnswer: { answerIndex: number | null; correct: boolean; points: number; streakBonus: number } | null;
}

export function createPassPlayRun(
  deck: QuizDeck,
  settings: QuizDashSettings,
  playerNames: readonly string[],
  opts: { profileId: string; difficulty?: QuizDifficulty | 'all'; seed?: number },
): PassPlayRun {
  const clean = playerNames.map((n) => n.trim()).filter(Boolean).slice(0, 6);
  const names = clean.length >= 2 ? clean : ['Player 1', 'Player 2'];
  const questions = prepareQuestions(deck, settings, { difficulty: opts.difficulty, seed: opts.seed });
  return {
    deckId: deck.id,
    profileId: opts.profileId,
    settings,
    questions,
    players: names.map((name, i) => ({
      id: `pp-${i + 1}`,
      name,
      score: 0,
      correct: 0,
      streak: 0,
      bestStreak: 0,
      totalAnswerMs: 0,
    })),
    questionIndex: 0,
    playerIndex: 0,
    phase: questions.length ? 'handoff' : 'done',
    lastAnswer: null,
  };
}

export function startPassTurn(run: PassPlayRun): PassPlayRun {
  if (run.phase !== 'handoff') return run;
  return { ...run, phase: 'question', lastAnswer: null };
}

export function submitPassAnswer(run: PassPlayRun, answerIndex: number | null, elapsedMs: number): PassPlayRun {
  if (run.phase !== 'question') return run;
  const q = run.questions[run.questionIndex];
  const p = run.players[run.playerIndex];
  if (!q || !p) return { ...run, phase: 'done' };
  const limitMs = q.timeSec * 1000;
  const clampedMs = Math.max(0, Math.min(limitMs, Math.round(elapsedMs)));
  const correct = answerIndex !== null && answerIndex === q.correctIndex;
  const nextStreak = correct ? p.streak + 1 : 0;
  const { points, streakBonus, total } = scoreAnswer(run.settings, correct, clampedMs, limitMs, nextStreak);
  const players = run.players.map((item, idx) =>
    idx === run.playerIndex
      ? {
          ...item,
          score: item.score + total,
          correct: item.correct + (correct ? 1 : 0),
          streak: nextStreak,
          bestStreak: Math.max(item.bestStreak, nextStreak),
          totalAnswerMs: item.totalAnswerMs + clampedMs,
        }
      : item,
  );
  return {
    ...run,
    players,
    phase: 'reveal',
    lastAnswer: { answerIndex, correct, points, streakBonus },
  };
}

export function nextPassTurn(run: PassPlayRun): PassPlayRun {
  if (run.phase !== 'reveal') return run;
  const nextPlayer = run.playerIndex + 1;
  if (nextPlayer < run.players.length) {
    return { ...run, playerIndex: nextPlayer, phase: 'handoff', lastAnswer: null };
  }
  const nextQ = run.questionIndex + 1;
  if (nextQ >= run.questions.length) {
    return { ...run, phase: 'done', lastAnswer: null };
  }
  return { ...run, questionIndex: nextQ, playerIndex: 0, phase: 'handoff', lastAnswer: null };
}

export function passPlayStandings(run: PassPlayRun): (PassPlayer & { rank: number })[] {
  return run.players
    .slice()
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.correct !== a.correct) return b.correct - a.correct;
      return a.totalAnswerMs - b.totalAnswerMs;
    })
    .map((p, i) => ({ ...p, rank: i + 1 }));
}
