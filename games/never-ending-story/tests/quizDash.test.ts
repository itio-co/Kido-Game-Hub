const assert = {
  ok(v: unknown, msg = 'expected truthy') { if (!v) throw new Error(msg); },
  equal<T>(a: T, b: T, msg?: string) { if (a !== b) throw new Error(msg ?? `expected ${JSON.stringify(a)} === ${JSON.stringify(b)}`); },
  deepEqual(a: unknown, b: unknown, msg?: string) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(msg ?? `expected ${JSON.stringify(a)} == ${JSON.stringify(b)}`); },
};
import {
  STARTER_DECKS,
  exportDeckJson,
  importDeckJson,
  validateDeck,
  type QuizDeck,
} from '../src/modules/quiz-dash/decks.ts';
import {
  createPassPlayRun,
  createSoloRun,
  nextPassTurn,
  nextSoloQuestion,
  passPlayStandings,
  prepareQuestions,
  scoreAnswer,
  soloRunFacts,
  startPassTurn,
  submitPassAnswer,
  submitSoloAnswer,
  toRoomQuestions,
} from '../src/modules/quiz-dash/engine.ts';
import {
  DEFAULT_QUIZ_DASH_SETTINGS,
  QUIZ_DASH_PROFILE_FIELDS,
  quizDashProfiles,
  settingsFor,
} from '../src/modules/quiz-dash/profiles.ts';
import { createLiveReporter, onQuizDashEvent, type QuizDashEvent } from '../src/modules/quiz-dash/events.ts';
import { clearMinigameResultHandlers, onMinigameResult } from '../src/modules/minigame-core/resultEvent.ts';
import { starsFor, tierFor } from '../src/modules/quiz-dash/ruleSets.ts';
import {
  ROOM_HOST_DISCONNECT_GRACE_MS,
  ROOM_IDLE_CLOSE_MS,
  sanitizeRoomNickname,
} from '../src/modules/rooms/protocol.ts';
import {
  advanceRoom,
  buildRoomSnapshot,
  closeRoom,
  createRoomState,
  evaluateAlarms,
  joinRoom,
  restartRoomGame,
  revealCurrentQuestion,
  setParticipantConnected,
  startRoomGame,
  submitRoomAnswer,
} from '../src/modules/rooms/state.ts';

// --- 1. Profiles (16 fields, 4 default profiles) ---
assert.equal(QUIZ_DASH_PROFILE_FIELDS.length, 16, 'must register all 16 profile fields');
assert.deepEqual(
  quizDashProfiles.list().map((p) => p.id),
  ['quiz-dash-solo', 'quiz-dash-family', 'quiz-dash-live', 'quiz-dash-kids'],
);
assert.equal(settingsFor({ mode: 'solo' }).id, 'quiz-dash-solo');
assert.equal(settingsFor({ mode: 'solo' }).values.showLeaderboard, false);
assert.equal(settingsFor({ mode: 'live' }).id, 'quiz-dash-live');
assert.equal(settingsFor({ mode: 'live', pace: 'relaxed' }).id, 'quiz-dash-family');
assert.equal(settingsFor({ mode: 'live', pace: 'relaxed' }).values.pointsMode, 'fixed');
assert.equal(settingsFor({ difficulty: 'easy' }).id, 'quiz-dash-kids');
assert.equal(settingsFor({ difficulty: 'easy' }).values.questionCount, 5);

// --- 2. Rules (quiz-dash:stars & quiz-dash:tier) ---
assert.equal(starsFor({ finished: false, accuracyPct: 100 }), 0);
assert.equal(starsFor({ finished: true, accuracyPct: 90 }), 3);
assert.equal(starsFor({ finished: true, accuracyPct: 89 }), 2);
assert.equal(starsFor({ finished: true, accuracyPct: 70 }), 2);
assert.equal(starsFor({ finished: true, accuracyPct: 40 }), 1);
assert.equal(starsFor({ finished: true, accuracyPct: 0 }), 1);

assert.equal(tierFor({ finished: true, accuracyPct: 95 }), 'brilliant');
assert.equal(tierFor({ finished: true, accuracyPct: 75 }), 'great');
assert.equal(tierFor({ finished: true, accuracyPct: 50 }), 'good');
assert.equal(tierFor({ finished: true, accuracyPct: 20 }), 'tryAgain');
assert.equal(tierFor({ finished: false, accuracyPct: 100 }), 'tryAgain');

// --- 3. Decks & Validation ---
assert.ok(STARTER_DECKS.length >= 3, 'at least 3 starter decks');
for (const deck of STARTER_DECKS) {
  assert.deepEqual(validateDeck(deck), [], `starter deck ${deck.id} must be valid`);
  const exported = exportDeckJson(deck);
  const reimported = importDeckJson(exported);
  assert.equal(reimported.ok, true, `roundtrip ${deck.id}`);
}
const badDeck: QuizDeck = {
  id: 'BAD ID',
  title: {},
  theme: '',
  tags: [],
  questions: [
    {
      id: 'q1',
      type: 'choice',
      prompt: {},
      answers: [
        { text: { th: 'A' }, correct: true },
        { text: { th: 'B' }, correct: true },
      ],
      difficulty: 'easy',
    },
  ],
};
assert.ok(validateDeck(badDeck).length >= 4, 'invalid deck caught');
assert.equal(importDeckJson('{broken json').ok, false);

// --- 4. Scoring & Solo Engine ---
assert.deepEqual(scoreAnswer(DEFAULT_QUIZ_DASH_SETTINGS, false, 1000, 20000, 0), { points: 0, streakBonus: 0, total: 0 });
assert.equal(scoreAnswer(DEFAULT_QUIZ_DASH_SETTINGS, true, 0, 20000, 1).points, 1000);
assert.equal(scoreAnswer(DEFAULT_QUIZ_DASH_SETTINGS, true, 20000, 20000, 1).points, 500);
assert.equal(scoreAnswer(DEFAULT_QUIZ_DASH_SETTINGS, true, 0, 20000, 3).streakBonus, 200);
assert.equal(scoreAnswer(DEFAULT_QUIZ_DASH_SETTINGS, true, 0, 20000, 20).streakBonus, 500, 'streak bonus capped at 500');
assert.equal(scoreAnswer({ ...DEFAULT_QUIZ_DASH_SETTINGS, pointsMode: 'fixed' }, true, 19000, 20000, 1).points, 1000);
assert.equal(scoreAnswer({ ...DEFAULT_QUIZ_DASH_SETTINGS, pointsMode: 'accuracy' }, true, 0, 20000, 5).total, 0);

// Deterministic seeded shuffle
const qA = prepareQuestions(STARTER_DECKS[0]!, DEFAULT_QUIZ_DASH_SETTINGS, { seed: 42 });
const qB = prepareQuestions(STARTER_DECKS[0]!, DEFAULT_QUIZ_DASH_SETTINGS, { seed: 42 });
assert.deepEqual(qA.map((q) => q.id), qB.map((q) => q.id), 'same seed produces identical order');

// Solo run flow
let solo = createSoloRun(STARTER_DECKS[0]!, { ...DEFAULT_QUIZ_DASH_SETTINGS, questionCount: 2 }, { profileId: 'quiz-dash-solo', seed: 7 });
assert.equal(solo.questions.length, 2);
solo = submitSoloAnswer(solo, solo.questions[0]!.correctIndex, 2000);
assert.equal(solo.phase, 'reveal');
assert.equal(solo.correct, 1);
assert.equal(solo.streak, 1);
solo = nextSoloQuestion(solo);
assert.equal(solo.phase, 'question');
solo = submitSoloAnswer(solo, solo.questions[1]!.correctIndex, 2000);
solo = nextSoloQuestion(solo);
assert.equal(solo.phase, 'done');
const facts = soloRunFacts(solo, true);
assert.equal(facts.accuracyPct, 100);
assert.equal(starsFor(facts as unknown as Record<string, string | number | boolean>), 3);

// --- 5. Pass-and-Play Engine ---
let pp = createPassPlayRun(STARTER_DECKS[0]!, { ...DEFAULT_QUIZ_DASH_SETTINGS, questionCount: 1 }, ['Alice', 'Bob'], { profileId: 'quiz-dash-solo', seed: 9 });
assert.equal(pp.phase, 'handoff');
pp = startPassTurn(pp);
pp = submitPassAnswer(pp, pp.questions[0]!.correctIndex, 1000);
pp = nextPassTurn(pp);
assert.equal(pp.playerIndex, 1);
pp = startPassTurn(pp);
pp = submitPassAnswer(pp, null, 20000);
pp = nextPassTurn(pp);
assert.equal(pp.phase, 'done');
const standings = passPlayStandings(pp);
assert.equal(standings[0]!.name, 'Alice');
assert.equal(standings[0]!.rank, 1);

// --- 6. Live Rooms State Machine & Anti-Cheat ---
assert.equal(sanitizeRoomNickname('  Grandma\u0000  Mali  '), 'Grandma Mali');
const roomQs = toRoomQuestions(prepareQuestions(STARTER_DECKS[0]!, { ...DEFAULT_QUIZ_DASH_SETTINGS, questionCount: 2 }, { seed: 3 }));
const room = createRoomState({
  code: 'ABC123',
  hostId: 'host-1',
  hostToken: 'htok',
  hostNickname: 'Host',
  config: {
    game: 'quiz-dash',
    deckId: STARTER_DECKS[0]!.id,
    deckTitle: STARTER_DECKS[0]!.title,
    profileId: 'quiz-dash-live',
    ...DEFAULT_QUIZ_DASH_SETTINGS,
    maxPlayers: 30,
  },
  questions: roomQs,
  nowMs: 1000,
});
setParticipantConnected(room, 'host-1', true, 1000);

const j1 = joinRoom(room, { participantId: 'p1', token: 't1', nickname: 'Nong', nowMs: 1100 });
assert.equal(j1.ok, true);
const j2 = joinRoom(room, { participantId: 'p2', token: 't2', nickname: 'Mek', nowMs: 1200 });
assert.equal(j2.ok, true);

// Non-host cannot start
assert.equal(startRoomGame(room, 'p1', 1500).ok, false);
// Host starts
assert.equal(startRoomGame(room, 'host-1', 2000).ok, true);
assert.equal(room.phase, 'question');

// Anti-cheat: snapshot during question MUST NOT include `correct` on answers or reveal
const playerSnap = buildRoomSnapshot(room, 'p1');
assert.equal(playerSnap.reveal, null);
assert.ok(playerSnap.currentQuestion);
for (const a of playerSnap.currentQuestion!.answers) {
  assert.equal('correct' in a, false, 'correct flag must never leak before reveal');
}

// Late join rejected when allowLateJoin=false
assert.equal(joinRoom(room, { participantId: 'p3', token: 't3', nickname: 'Late', nowMs: 2500 }).ok, false);

// Submit answers (server-side scoring + single-answer lock)
const correctIdx0 = room.questions[0]!.answers.findIndex((a) => a.correct);
const wrongIdx0 = (correctIdx0 + 1) % room.questions[0]!.answers.length;
const s1 = submitRoomAnswer(room, 'p1', 0, correctIdx0, 3000);
assert.equal(s1.ok, true);
// Duplicate answer rejected
assert.equal(submitRoomAnswer(room, 'p1', 0, wrongIdx0, 3100).ok, false);
const s2 = submitRoomAnswer(room, 'p2', 0, wrongIdx0, 4000);
assert.equal(s2.ok && s2.allAnswered, true);

// Reveal & check scores
assert.equal(revealCurrentQuestion(room, 4100, 'host-1').ok, true);
const revSnap = buildRoomSnapshot(room, 'p1');
assert.equal(revSnap.reveal?.correctIndex, correctIdx0);
assert.ok((revSnap.reveal?.self?.pointsAwarded ?? 0) > 0);
assert.equal(revSnap.reveal?.leaderboard[0]?.id, 'p1');

// Reconnect preserves score
setParticipantConnected(room, 'p1', false, 4200);
const re = joinRoom(room, { participantId: 'p1', token: 't1', nickname: 'Nong', nowMs: 4300 });
assert.equal(re.ok && re.reconnected, true);
assert.equal(room.participants['p1']!.score, revSnap.reveal!.self!.totalScore);

// Advance to board -> Q2 -> reveal -> podium
assert.equal(advanceRoom(room, 5000, 'host-1').ok, true);
assert.equal(room.phase, 'board');
assert.equal(advanceRoom(room, 6000, 'host-1').ok, true);
assert.equal(room.phase, 'question');
assert.equal(room.questionIndex, 1);

// Alarm expires Q2 timer
const alarmRes = evaluateAlarms(room, room.questionEndsAtMs + 10);
assert.equal(alarmRes.changed, true);
assert.equal(room.phase, 'reveal');

// Host disconnect grace timeout closes room
setParticipantConnected(room, 'host-1', false, 100_000);
const dcAlarm = evaluateAlarms(room, 100_000 + ROOM_HOST_DISCONNECT_GRACE_MS + 1);
assert.equal(dcAlarm.changed, true);
assert.equal(room.phase, 'closed');
assert.equal(room.closedReason, 'host_disconnected');

// Idle auto-close check on fresh room
const idleRoom = createRoomState({
  code: 'IDL999',
  hostId: 'h2',
  hostToken: 'ht2',
  hostNickname: 'Host2',
  config: { ...room.config },
  questions: roomQs,
  nowMs: 1000,
});
assert.equal(evaluateAlarms(idleRoom, 1000 + ROOM_IDLE_CLOSE_MS + 1).changed, true);
assert.equal(idleRoom.phase, 'closed');
assert.equal(closeRoom(idleRoom, 'done', 2000, 'not-host').ok, false);

// Live room reports each player's finished round once.
for (const hostPlays of [false, true]) {
  const live = createRoomState({ code: 'LIV123', hostId: 'h', hostToken: 'ht', hostNickname: 'Host', config: { ...room.config, hostPlays, allowLateJoin: true }, questions: roomQs, nowMs: 1000 });
  joinRoom(live, { participantId: 'p1', token: 't1', nickname: 'Nong', nowMs: 1100 });
  const seen: QuizDashEvent[] = [];
  const core: string[] = [];
  const off = onQuizDashEvent((e) => seen.push(e));
  onMinigameResult((e) => core.push(e.game + ':' + e.won));
  const host = createLiveReporter();
  const player = createLiveReporter();
  const push = () => { host(buildRoomSnapshot(live, 'h')); player(buildRoomSnapshot(live, 'p1')); };
  for (let round = 0; round < 2; round++) {
    push();
    startRoomGame(live, 'h', 2000);
    push();
    submitRoomAnswer(live, 'p1', 0, live.questions[0]!.answers.findIndex((a) => a.correct), 2500);
    while (live.phase !== 'podium') { assert.ok(advanceRoom(live, 3000, 'h').ok); push(); }
    push();
    push();
    const done = seen.filter((e) => e.type === 'quiz-dash.run_finished');
    assert.equal(done.length, (round + 1) * (hostPlays ? 2 : 1), 'one report per player per round');
    const mine = done.find((e) => e.type === 'quiz-dash.run_finished' && e.correct === 1);
    assert.ok(mine && mine.type === 'quiz-dash.run_finished' && mine.mode === 'live' && mine.rank === 1 && mine.players === (hostPlays ? 2 : 1), 'own live facts');
    assert.equal(core.length, done.length);
    assert.ok(core.every((c) => c === 'quiz-dash:true'));
    joinRoom(live, { participantId: 'late' + round, token: 'l' + round, nickname: 'Late', nowMs: 4000 });
    assert.equal(createLiveReporter()(buildRoomSnapshot(live, 'late' + round)), false, 'arriving on the podium reports nothing');
    delete live.participants['late' + round];
    restartRoomGame(live, 'h', 5000);
  }
  off();
  clearMinigameResultHandlers();
}

console.log('ok quizDash (profiles, rules, decks, solo, pass-and-play, live rooms)');
