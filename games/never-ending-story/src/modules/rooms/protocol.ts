/**
 * Shared Live Room protocol (module `rooms` 0.1.0). Pure TypeScript, zero DOM/browser imports.
 */

export type RoomPhase = 'lobby' | 'question' | 'reveal' | 'board' | 'podium' | 'closed';

export type RoomPointsMode = 'speed' | 'fixed' | 'accuracy';

export interface RoomQuestionAnswer {
  id: string;
  text: { th?: string; en?: string };
  /** Server-only; NEVER included in client question payloads before reveal. */
  correct: boolean;
}

export interface RoomQuestion {
  id: string;
  type: 'choice' | 'truefalse';
  prompt: { th?: string; en?: string };
  image?: string | null;
  story?: { th?: string; en?: string } | null;
  answers: RoomQuestionAnswer[];
  timeSec: number;
  explain?: { th?: string; en?: string } | null;
  difficulty?: 'easy' | 'normal' | 'hard';
}

export interface PublicQuestionPayload {
  index: number;
  total: number;
  id: string;
  type: 'choice' | 'truefalse';
  prompt: { th?: string; en?: string };
  image?: string | null;
  story?: { th?: string; en?: string } | null;
  answers: { id: string; text: { th?: string; en?: string } }[];
  timeSec: number;
  startedAtMs: number;
  endsAtMs: number;
}

export interface RoomConfig {
  game: string;
  deckId: string;
  deckTitle: { th?: string; en?: string };
  profileId: string;
  questionTimeSec: number;
  pointsMode: RoomPointsMode;
  maxPoints: number;
  streakBonus: boolean;
  streakBonusPoints: number;
  streakBonusCap: number;
  showLeaderboard: boolean;
  showAnswersOnPlayer: boolean;
  allowLateJoin: boolean;
  revealSec: number;
  autoAdvance: boolean;
  hostPlays: boolean;
  showExplain: boolean;
  maxPlayers: number;
}

export interface RoomParticipant {
  id: string;
  token: string;
  nickname: string;
  isHost: boolean;
  connected: boolean;
  score: number;
  correctCount: number;
  streak: number;
  bestStreak: number;
  totalAnswerMs: number;
  joinedAtMs: number;
  lastSeenMs: number;
}

export interface PublicParticipant {
  id: string;
  nickname: string;
  isHost: boolean;
  connected: boolean;
  score: number;
  correctCount: number;
  streak: number;
  bestStreak: number;
  totalAnswerMs: number;
  rank: number;
}

export interface AnswerSubmission {
  participantId: string;
  answerIndex: number;
  submittedAtMs: number;
  elapsedMs: number;
  correct: boolean;
  pointsAwarded: number;
  streakBonusAwarded: number;
}

export interface RevealPayload {
  questionIndex: number;
  correctIndex: number;
  counts: number[];
  explain?: { th?: string; en?: string } | null;
  leaderboard: PublicParticipant[];
  self?: {
    answered: boolean;
    answerIndex: number | null;
    correct: boolean;
    pointsAwarded: number;
    streakBonusAwarded: number;
    totalScore: number;
    streak: number;
    rank: number;
  };
}

export interface RoomSnapshot {
  code: string;
  phase: RoomPhase;
  config: RoomConfig;
  hostConnected: boolean;
  questionIndex: number;
  totalQuestions: number;
  participants: PublicParticipant[];
  answeredCount: number;
  eligibleCount: number;
  currentQuestion: PublicQuestionPayload | null;
  reveal: RevealPayload | null;
  closedReason?: string | null;
  selfId?: string;
  selfIsHost?: boolean;
  selfAnswered?: boolean;
  selfAnswerIndex?: number | null;
}

export type ClientMessage =
  | { type: 'ping'; at?: number }
  | { type: 'start' }
  | { type: 'answer'; questionIndex: number; answerIndex: number }
  | { type: 'reveal' }
  | { type: 'board' }
  | { type: 'next' }
  | { type: 'restart' }
  | { type: 'close'; reason?: string };

export type ServerMessage =
  | { type: 'pong'; at: number; serverTimeMs: number }
  | { type: 'snapshot'; snapshot: RoomSnapshot }
  | { type: 'answer_ack'; questionIndex: number; answerIndex: number }
  | { type: 'error'; code: string; message?: string };

export const ROOM_MAX_PLAYERS = 30;
export const ROOM_IDLE_CLOSE_MS = 30 * 60 * 1000;
export const ROOM_HOST_DISCONNECT_GRACE_MS = 5 * 60 * 1000;
export const ROOM_NETWORK_GRACE_MS = 500;
export const ROOM_NICKNAME_MAX = 24;

export function sanitizeRoomNickname(raw: unknown): string {
  return String(raw ?? '')
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, ROOM_NICKNAME_MAX);
}
