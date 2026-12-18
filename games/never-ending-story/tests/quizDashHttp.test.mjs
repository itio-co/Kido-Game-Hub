import assert from 'node:assert/strict';
import { publicQuizDecks, quizDecksGodApi } from '../src/modules/quiz-dash/server.ts';
import { STARTER_DECKS } from '../src/modules/quiz-dash/decks.ts';
import { roomsApi } from '../src/modules/rooms/server.ts';
import { LiveRoomDO } from '../src/modules/rooms/durableObject.ts';

// --- In-memory D1 mock for quiz_dash_decks & quiz_dash_deck_audit ---
function mockDb({ hasTables = true } = {}) {
  const decks = new Map();
  const audit = [];
  return {
    prepare(sql) {
      let args = [];
      const stmt = {
        bind(...a) { args = a; return stmt; },
        async all() {
          if (!hasTables) throw new Error('no such table');
          if (sql.includes('FROM quiz_dash_decks')) {
            return { results: [...decks.values()] };
          }
          if (sql.includes('FROM quiz_dash_deck_audit')) {
            const limit = Number(args[0] ?? 50);
            return { results: audit.slice().sort((a, b) => b.at - a.at).slice(0, limit) };
          }
          return { results: [] };
        },
        async run() {
          if (!hasTables) throw new Error('no such table');
          if (sql.startsWith('INSERT INTO quiz_dash_decks')) {
            const [id, deck_json, hidden, updated_at, updated_by] = args;
            const prev = decks.get(id);
            if (prev && sql.includes('DO UPDATE SET hidden=')) {
              decks.set(id, { ...prev, hidden, updated_at, updated_by });
            } else {
              decks.set(id, { id, deck_json, hidden, updated_at, updated_by });
            }
          } else if (sql.startsWith('DELETE FROM quiz_dash_decks')) {
            decks.delete(args[0]);
          } else if (sql.startsWith('INSERT INTO quiz_dash_deck_audit')) {
            const [id, at, actor, deck_id, action, prev_json, next_json] = args;
            audit.push({ id, at, actor, deck_id, action, prev_json, next_json });
          }
          return { success: true };
        },
      };
      return stmt;
    },
  };
}

const superGod = { kind: 'player', playerId: 'god-1', role: 'super_god' };
const allowAll = async () => true;
const denyAll = async () => false;

// 1. Public GET works even before D1 migration 031 is applied
{
  const res = await publicQuizDecks(mockDb({ hasTables: false }));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'public, max-age=30');
  const data = await res.json();
  assert.equal(data.ok, true);
  assert.equal(data.decks.length, STARTER_DECKS.length);
}

// 2. God CRUD + auth + validation + audit
{
  const db = mockDb({ hasTables: true });

  // Denied without minigame:configure
  const forbidden = await quizDecksGodApi(new Request('https://x/quiz-decks'), db, '/quiz-decks', superGod, denyAll);
  assert.equal(forbidden.status, 403);

  // Validation error on bad deck
  const badRes = await quizDecksGodApi(
    new Request('https://x/quiz-decks/custom-1', { method: 'PUT', body: JSON.stringify({ deck: { id: 'custom-1', title: {}, theme: 'lab', questions: [] } }) }),
    db,
    '/quiz-decks/custom-1',
    superGod,
    allowAll,
  );
  assert.equal(badRes.status, 400);

  // Create valid custom deck
  const customDeck = {
    id: 'custom-1',
    title: { th: 'ชุดทดสอบ', en: 'Test Deck' },
    theme: 'lab',
    tags: ['test'],
    questions: [
      {
        id: 'q1',
        type: 'truefalse',
        prompt: { th: '1+1=2', en: '1+1=2' },
        answers: [
          { text: { th: 'ถูก', en: 'True' }, correct: true },
          { text: { th: 'ผิด', en: 'False' }, correct: false },
        ],
        difficulty: 'easy',
      },
    ],
  };
  const putRes = await quizDecksGodApi(
    new Request('https://x/quiz-decks/custom-1', { method: 'PUT', body: JSON.stringify({ deck: customDeck }) }),
    db,
    '/quiz-decks/custom-1',
    superGod,
    allowAll,
  );
  assert.equal(putRes.status, 200);

  // Public GET includes custom deck
  const pub1 = await (await publicQuizDecks(db)).json();
  assert.equal(pub1.decks.some((d) => d.id === 'custom-1'), true);

  // Hide custom deck -> excluded from public GET, still visible in God GET
  const hideRes = await quizDecksGodApi(
    new Request('https://x/quiz-decks/custom-1/hidden', { method: 'PATCH', body: JSON.stringify({ hidden: true }) }),
    db,
    '/quiz-decks/custom-1/hidden',
    superGod,
    allowAll,
  );
  assert.equal(hideRes.status, 200);
  const pub2 = await (await publicQuizDecks(db)).json();
  assert.equal(pub2.decks.some((d) => d.id === 'custom-1'), false);

  // Duplicate starter deck
  const dupRes = await quizDecksGodApi(
    new Request('https://x/quiz-decks/quiz-dash-family-01/duplicate', { method: 'POST', body: JSON.stringify({ newId: 'family-copy-1' }) }),
    db,
    '/quiz-decks/quiz-dash-family-01/duplicate',
    superGod,
    allowAll,
  );
  assert.equal(dupRes.status, 201);

  // God GET returns all decks + audit entries
  const godList = await (await quizDecksGodApi(new Request('https://x/quiz-decks'), db, '/quiz-decks', superGod, allowAll)).json();
  assert.equal(godList.ok, true);
  assert.ok(godList.audit.length >= 3);

  // Delete custom deck
  const delRes = await quizDecksGodApi(
    new Request('https://x/quiz-decks/custom-1', { method: 'DELETE' }),
    db,
    '/quiz-decks/custom-1',
    superGod,
    allowAll,
  );
  assert.equal(delRes.status, 200);
}

// 3. Live Rooms HTTP router + LiveRoomDO mock
function mockRoomsEnv() {
  const instances = new Map();
  return {
    LIVE_ROOMS: {
      idFromName(name) { return name; },
      get(id) {
        if (!instances.has(id)) {
          const store = new Map();
          const ctx = {
            storage: {
              async get(k) { return store.get(k); },
              async put(k, v) { store.set(k, v); },
              async deleteAll() { store.clear(); },
              async setAlarm() {},
            },
            acceptWebSocket() {},
            getWebSockets() { return []; },
          };
          instances.set(id, new LiveRoomDO(ctx));
        }
        return instances.get(id);
      },
    },
  };
}

{
  // Unavailable when binding omitted
  const r503 = await roomsApi(new Request('https://games.itio.space/never/api/rooms', { method: 'POST' }), {}, '', { playerId: 'g1', isGod: true });
  assert.equal(r503.status, 503);

  const env = mockRoomsEnv();
  const sampleQuestions = [
    {
      id: 'q1',
      type: 'truefalse',
      prompt: { th: 'Test?' },
      answers: [
        { id: 'a0', text: { th: 'True' }, correct: true },
        { id: 'a1', text: { th: 'False' }, correct: false },
      ],
      timeSec: 15,
    },
  ];

  // Anonymous 401, non-God 403
  const r401 = await roomsApi(new Request('https://games.itio.space/never/api/rooms', { method: 'POST', body: JSON.stringify({ questions: sampleQuestions }) }), env, '', { playerId: null, isGod: false });
  assert.equal(r401.status, 401);
  const r403 = await roomsApi(new Request('https://games.itio.space/never/api/rooms', { method: 'POST', body: JSON.stringify({ questions: sampleQuestions }) }), env, '', { playerId: 'p1', isGod: false });
  assert.equal(r403.status, 403);

  // God creates room
  const createdRes = await roomsApi(
    new Request('https://games.itio.space/never/api/rooms', { method: 'POST', body: JSON.stringify({ questions: sampleQuestions }) }),
    env,
    '',
    { playerId: 'god-1', isGod: true, nickname: 'GodHost' },
  );
  assert.equal(createdRes.status, 201);
  const created = await createdRes.json();
  assert.equal(created.ok, true);
  assert.equal(created.code.length, 6);
  assert.ok(created.wsUrl.startsWith('wss://'));

  // Summary GET
  const sumRes = await roomsApi(new Request(`https://games.itio.space/never/api/rooms/${created.code}`), env, `/${created.code}`, { playerId: null, isGod: false });
  assert.equal(sumRes.status, 200);
  const sum = await sumRes.json();
  assert.equal(sum.phase, 'lobby');

  // Join POST (Lab-only: God account succeeds)
  const joinRes = await roomsApi(
    new Request(`https://games.itio.space/never/api/rooms/${created.code}/join`, { method: 'POST', body: JSON.stringify({ nickname: 'PlayerOne' }) }),
    env,
    `/${created.code}/join`,
    { playerId: 'god-2', isGod: true, nickname: 'PlayerOne' },
  );
  assert.equal(joinRes.status, 200);
  const joined = await joinRes.json();
  assert.equal(joined.ok, true);
  assert.ok(joined.wsUrl.includes('/ws?token='));

  // Close room (God-only)
  const closeRes = await roomsApi(
    new Request(`https://games.itio.space/never/api/rooms/${created.code}/close`, { method: 'POST' }),
    env,
    `/${created.code}/close`,
    { playerId: 'god-1', isGod: true },
  );
  assert.equal(closeRes.status, 200);
}

console.log('ok quizDashHttp (decks D1 CRUD + audit + live rooms DO HTTP)');
