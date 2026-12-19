/**
 * Pure server-authoritative Live Room state machine (module `rooms` 0.1.0).
 */
import {
  ROOM_HOST_DISCONNECT_GRACE_MS,
  ROOM_IDLE_CLOSE_MS,
  ROOM_MAX_PLAYERS,
  ROOM_NETWORK_GRACE_MS,
  sanitizeRoomNickname,
  type AnswerSubmission,
  type PublicParticipant,
  type PublicQuestionPayload,
  type RevealPayload,
  type RoomConfig,
  type RoomParticipant,
  type RoomPhase,
  type RoomQuestion,
  type RoomSnapshot,
} from './protocol.ts';

export interface RoomState {
  code: string;
  hostId: string;
  hostToken: string;
  phase: RoomPhase;
  config: RoomConfig;
  questions: RoomQuestion[];
  questionIndex: number;
  questionStartedAtMs: number;
  questionEndsAtMs: number;
  revealAtMs: number;
  participants: Record<string, RoomParticipant>;
  answers: Record<string, AnswerSubmission>;
  createdAtMs: number;
  lastActivityMs: number;
  hostDisconnectedAtMs: number | null;
  closedReason: string | null;
}

export interface CreateRoomInput {
  code: string;
  hostId: string;
  hostToken: string;
  hostNickname: string;
  config: RoomConfig;
  questions: RoomQuestion[];
  nowMs: number;
}

export function createRoomState(input: CreateRoomInput): RoomState {
  const hostNick = sanitizeRoomNickname(input.hostNickname) || 'Host';
  const maxPlayers = Math.max(2, Math.min(ROOM_MAX_PLAYERS, input.config.maxPlayers || ROOM_MAX_PLAYERS));
  const host: RoomParticipant = {
    id: input.hostId,
    token: input.hostToken,
    nickname: hostNick,
    isHost: true,
    connected: false,
    score: 0,
    correctCount: 0,
    streak: 0,
    bestStreak: 0,
    totalAnswerMs: 0,
    joinedAtMs: input.nowMs,
    lastSeenMs: input.nowMs,
  };
  return {
    code: input.code,
    hostId: input.hostId,
    hostToken: input.hostToken,
    phase: 'lobby',
    config: { ...input.config, maxPlayers },
    questions: input.questions,
    questionIndex: -1,
    questionStartedAtMs: 0,
    questionEndsAtMs: 0,
    revealAtMs: 0,
    participants: { [host.id]: host },
    answers: {},
    createdAtMs: input.nowMs,
    lastActivityMs: input.nowMs,
    hostDisconnectedAtMs: null,
    closedReason: null,
  };
}

export function computeQuestionPoints(
  cfg: Pick<RoomConfig, 'pointsMode' | 'maxPoints' | 'streakBonus' | 'streakBonusPoints' | 'streakBonusCap'>,
  correct: boolean,
  elapsedMs: number,
  limitMs: number,
  newStreak: number,
): { points: number; streakBonus: number } {
  if (!correct || cfg.pointsMode === 'accuracy') return { points: 0, streakBonus: 0 };
  const safeLimit = Math.max(1000, limitMs);
  const clamped = Math.max(0, Math.min(safeLimit, elapsedMs));
  const base =
    cfg.pointsMode === 'fixed'
      ? cfg.maxPoints
      : Math.round(cfg.maxPoints * (1 - clamped / safeLimit / 2));
  const bonus =
    cfg.streakBonus && newStreak >= 2
      ? Math.min(cfg.streakBonusCap, (newStreak - 1) * cfg.streakBonusPoints)
      : 0;
  return { points: base, streakBonus: bonus };
}

export function rankedParticipants(state: RoomState): PublicParticipant[] {
  const list = Object.values(state.participants).filter((p) => !p.isHost || state.config.hostPlays);
  list.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
    if (a.totalAnswerMs !== b.totalAnswerMs) return a.totalAnswerMs - b.totalAnswerMs;
    return a.joinedAtMs - b.joinedAtMs;
  });
  return list.map((p, idx) => ({
    id: p.id,
    nickname: p.nickname,
    isHost: p.isHost,
    connected: p.connected,
    score: p.score,
    correctCount: p.correctCount,
    streak: p.streak,
    bestStreak: p.bestStreak,
    totalAnswerMs: p.totalAnswerMs,
    rank: idx + 1,
  }));
}

export function eligibleParticipants(state: RoomState): RoomParticipant[] {
  return Object.values(state.participants).filter((p) => !p.isHost || state.config.hostPlays);
}

export function joinRoom(
  state: RoomState,
  opts: { participantId: string; token: string; nickname: string; nowMs: number },
): { ok: true; participant: RoomParticipant; reconnected: boolean } | { ok: false; error: string } {
  if (state.phase === 'closed') return { ok: false, error: 'room_closed' };
  const existing =
    state.participants[opts.participantId] ??
    Object.values(state.participants).find((p) => p.token === opts.token);
  if (existing) {
    existing.connected = true;
    existing.lastSeenMs = opts.nowMs;
    if (existing.isHost) state.hostDisconnectedAtMs = null;
    state.lastActivityMs = opts.nowMs;
    return { ok: true, participant: existing, reconnected: true };
  }
  if (state.phase !== 'lobby' && !state.config.allowLateJoin) {
    return { ok: false, error: 'game_already_started' };
  }
  const nonHostCount = Object.values(state.participants).filter((p) => !p.isHost).length;
  if (nonHostCount >= state.config.maxPlayers) {
    return { ok: false, error: 'room_full' };
  }
  const nick = sanitizeRoomNickname(opts.nickname);
  if (!nick) return { ok: false, error: 'invalid_nickname' };
  const participant: RoomParticipant = {
    id: opts.participantId,
    token: opts.token,
    nickname: nick,
    isHost: false,
    connected: true,
    score: 0,
    correctCount: 0,
    streak: 0,
    bestStreak: 0,
    totalAnswerMs: 0,
    joinedAtMs: opts.nowMs,
    lastSeenMs: opts.nowMs,
  };
  state.participants[participant.id] = participant;
  state.lastActivityMs = opts.nowMs;
  return { ok: true, participant, reconnected: false };
}

export function setParticipantConnected(state: RoomState, participantId: string, connected: boolean, nowMs: number): void {
  const p = state.participants[participantId];
  if (!p) return;
  p.connected = connected;
  p.lastSeenMs = nowMs;
  if (p.isHost) state.hostDisconnectedAtMs = connected ? null : nowMs;
  if (connected) state.lastActivityMs = nowMs;
}

export function startRoomGame(state: RoomState, actorId: string, nowMs: number): { ok: true } | { ok: false; error: string } {
  if (actorId !== state.hostId) return { ok: false, error: 'host_only' };
  if (state.phase === 'closed') return { ok: false, error: 'room_closed' };
  if (state.phase !== 'lobby') return { ok: false, error: 'invalid_phase' };
  if (!state.questions.length) return { ok: false, error: 'no_questions' };
  return openQuestion(state, 0, nowMs);
}

export function restartRoomGame(state: RoomState, actorId: string, nowMs: number): { ok: true } | { ok: false; error: string } {
  if (actorId !== state.hostId) return { ok: false, error: 'host_only' };
  if (state.phase === 'closed') return { ok: false, error: 'room_closed' };
  for (const p of Object.values(state.participants)) {
    p.score = 0;
    p.correctCount = 0;
    p.streak = 0;
    p.bestStreak = 0;
    p.totalAnswerMs = 0;
  }
  state.answers = {};
  state.questionIndex = -1;
  state.phase = 'lobby';
  state.lastActivityMs = nowMs;
  return { ok: true };
}

export function openQuestion(state: RoomState, index: number, nowMs: number): { ok: true } | { ok: false; error: string } {
  if (index < 0 || index >= state.questions.length) {
    state.phase = 'podium';
    state.lastActivityMs = nowMs;
    return { ok: true };
  }
  const q = state.questions[index];
  const limitSec = Math.max(5, Math.min(120, q.timeSec || state.config.questionTimeSec));
  state.questionIndex = index;
  state.questionStartedAtMs = nowMs;
  state.questionEndsAtMs = nowMs + limitSec * 1000;
  state.revealAtMs = 0;
  state.answers = {};
  state.phase = 'question';
  state.lastActivityMs = nowMs;
  return { ok: true };
}

export function submitRoomAnswer(
  state: RoomState,
  participantId: string,
  questionIndex: number,
  answerIndex: number,
  nowMs: number,
): { ok: true; allAnswered: boolean } | { ok: false; error: string } {
  if (state.phase !== 'question') return { ok: false, error: 'not_in_question' };
  if (questionIndex !== state.questionIndex) return { ok: false, error: 'wrong_question' };
  const p = state.participants[participantId];
  if (!p) return { ok: false, error: 'unknown_participant' };
  if (p.isHost && !state.config.hostPlays) return { ok: false, error: 'host_not_playing' };
  if (state.answers[participantId]) return { ok: false, error: 'already_answered' };
  const q = state.questions[state.questionIndex];
  if (!q || answerIndex < 0 || answerIndex >= q.answers.length) return { ok: false, error: 'invalid_answer' };
  if (nowMs > state.questionEndsAtMs + ROOM_NETWORK_GRACE_MS) return { ok: false, error: 'time_expired' };

  const limitMs = Math.max(1000, state.questionEndsAtMs - state.questionStartedAtMs);
  const elapsedMs = Math.max(0, Math.min(limitMs, nowMs - state.questionStartedAtMs));
  const correct = q.answers[answerIndex]?.correct === true;
  const newStreak = correct ? p.streak + 1 : 0;
  const { points, streakBonus } = computeQuestionPoints(state.config, correct, elapsedMs, limitMs, newStreak);

  state.answers[participantId] = {
    participantId,
    answerIndex,
    submittedAtMs: nowMs,
    elapsedMs,
    correct,
    pointsAwarded: points,
    streakBonusAwarded: streakBonus,
  };
  p.lastSeenMs = nowMs;
  state.lastActivityMs = nowMs;

  const activeEligible = eligibleParticipants(state).filter((x) => x.connected);
  const allAnswered = activeEligible.length > 0 && activeEligible.every((x) => !!state.answers[x.id]);
  return { ok: true, allAnswered };
}

export function revealCurrentQuestion(state: RoomState, nowMs: number, actorId?: string): { ok: true } | { ok: false; error: string } {
  if (actorId && actorId !== state.hostId) return { ok: false, error: 'host_only' };
  if (state.phase !== 'question') return { ok: false, error: 'not_in_question' };
  for (const p of eligibleParticipants(state)) {
    const sub = state.answers[p.id];
    if (sub && sub.correct) {
      p.streak += 1;
      if (p.streak > p.bestStreak) p.bestStreak = p.streak;
      p.correctCount += 1;
      p.score += sub.pointsAwarded + sub.streakBonusAwarded;
      p.totalAnswerMs += sub.elapsedMs;
    } else {
      p.streak = 0;
      if (sub) p.totalAnswerMs += sub.elapsedMs;
    }
  }
  state.phase = 'reveal';
  state.revealAtMs = nowMs;
  state.lastActivityMs = nowMs;
  return { ok: true };
}

export function advanceRoom(state: RoomState, nowMs: number, actorId?: string): { ok: true } | { ok: false; error: string } {
  if (actorId && actorId !== state.hostId) return { ok: false, error: 'host_only' };
  if (state.phase === 'closed') return { ok: false, error: 'room_closed' };
  if (state.phase === 'question') return revealCurrentQuestion(state, nowMs);
  if (state.phase === 'reveal') {
    const hasMore = state.questionIndex + 1 < state.questions.length;
    if (state.config.showLeaderboard && hasMore) {
      state.phase = 'board';
      state.lastActivityMs = nowMs;
      return { ok: true };
    }
    return openQuestion(state, state.questionIndex + 1, nowMs);
  }
  if (state.phase === 'board') return openQuestion(state, state.questionIndex + 1, nowMs);
  return { ok: false, error: 'invalid_phase' };
}

export function closeRoom(state: RoomState, reason: string, nowMs: number, actorId?: string): { ok: true } | { ok: false; error: string } {
  if (actorId && actorId !== state.hostId) return { ok: false, error: 'host_only' };
  state.phase = 'closed';
  state.closedReason = reason;
  state.lastActivityMs = nowMs;
  return { ok: true };
}

export function evaluateAlarms(state: RoomState, nowMs: number): { changed: boolean; nextAlarmMs: number | null } {
  if (state.phase === 'closed') return { changed: false, nextAlarmMs: null };
  let changed = false;
  if (nowMs - state.lastActivityMs >= ROOM_IDLE_CLOSE_MS) {
    closeRoom(state, 'idle_timeout', nowMs);
    return { changed: true, nextAlarmMs: null };
  }
  if (state.hostDisconnectedAtMs !== null && nowMs - state.hostDisconnectedAtMs >= ROOM_HOST_DISCONNECT_GRACE_MS) {
    closeRoom(state, 'host_disconnected', nowMs);
    return { changed: true, nextAlarmMs: null };
  }
  if (state.phase === 'question' && nowMs >= state.questionEndsAtMs) {
    revealCurrentQuestion(state, nowMs);
    changed = true;
  }
  if (state.phase === 'reveal' && state.config.autoAdvance && state.revealAtMs > 0) {
    const advanceAt = state.revealAtMs + Math.max(2, Math.min(15, state.config.revealSec)) * 1000;
    if (nowMs >= advanceAt) {
      advanceRoom(state, nowMs);
      changed = true;
    }
  }
  const candidates: number[] = [state.lastActivityMs + ROOM_IDLE_CLOSE_MS];
  if (state.hostDisconnectedAtMs !== null) candidates.push(state.hostDisconnectedAtMs + ROOM_HOST_DISCONNECT_GRACE_MS);
  if (state.phase === 'question') candidates.push(state.questionEndsAtMs);
  else if (state.phase === 'reveal' && state.config.autoAdvance && state.revealAtMs > 0) {
    candidates.push(state.revealAtMs + Math.max(2, Math.min(15, state.config.revealSec)) * 1000);
  }
  return { changed, nextAlarmMs: Math.min(...candidates) };
}

export function buildRoomSnapshot(state: RoomState, viewerId?: string): RoomSnapshot {
  const ranked = rankedParticipants(state);
  const q = state.questionIndex >= 0 ? state.questions[state.questionIndex] : undefined;
  const host = state.participants[state.hostId];
  const viewer = viewerId ? state.participants[viewerId] : undefined;

  let currentQuestion: PublicQuestionPayload | null = null;
  if (q && (state.phase === 'question' || state.phase === 'reveal')) {
    currentQuestion = {
      index: state.questionIndex,
      total: state.questions.length,
      id: q.id,
      type: q.type,
      prompt: q.prompt,
      image: q.image ?? null,
      story: q.story ?? null,
      answers: q.answers.map((a) => ({ id: a.id, text: a.text })),
      timeSec: q.timeSec || state.config.questionTimeSec,
      startedAtMs: state.questionStartedAtMs,
      endsAtMs: state.questionEndsAtMs,
    };
  }

  let reveal: RevealPayload | null = null;
  if (q && (state.phase === 'reveal' || state.phase === 'board' || state.phase === 'podium')) {
    const correctIndex = q.answers.findIndex((a) => a.correct);
    const counts = q.answers.map(() => 0);
    for (const sub of Object.values(state.answers)) {
      if (sub.answerIndex >= 0 && sub.answerIndex < counts.length) counts[sub.answerIndex] += 1;
    }
    const selfSub = viewerId ? state.answers[viewerId] : undefined;
    const selfRank = viewerId ? ranked.find((r) => r.id === viewerId)?.rank ?? 0 : 0;
    reveal = {
      questionIndex: state.questionIndex,
      correctIndex,
      counts,
      explain: state.config.showExplain ? q.explain ?? null : null,
      leaderboard: ranked,
      ...(viewer && (!viewer.isHost || state.config.hostPlays)
        ? {
            self: {
              answered: !!selfSub,
              answerIndex: selfSub ? selfSub.answerIndex : null,
              correct: selfSub?.correct === true,
              pointsAwarded: selfSub?.pointsAwarded ?? 0,
              streakBonusAwarded: selfSub?.streakBonusAwarded ?? 0,
              totalScore: viewer.score,
              streak: viewer.streak,
              rank: selfRank,
            },
          }
        : {}),
    };
  }

  const selfSub = viewerId ? state.answers[viewerId] : undefined;
  return {
    code: state.code,
    phase: state.phase,
    config: state.config,
    hostConnected: !!host?.connected,
    questionIndex: state.questionIndex,
    totalQuestions: state.questions.length,
    participants: ranked,
    answeredCount: Object.keys(state.answers).length,
    eligibleCount: eligibleParticipants(state).length,
    currentQuestion,
    reveal,
    closedReason: state.closedReason,
    selfId: viewer?.id,
    selfIsHost: viewer?.isHost ?? false,
    selfAnswered: !!selfSub,
    selfAnswerIndex: selfSub ? selfSub.answerIndex : null,
  };
}
