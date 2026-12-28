// Star Spin (GAME-0013, star-spin 0.1.0 + gamification 1.5.0 star currency):
// Covers: weighted RNG & probabilities, landing angle physics & reduced motion, party remove-on-win,
// God editor validation, 13-field / 4-preset profiles, real SQLite D1 atomic prize spin (quota, stock,
// idempotency, free_spin bonus, star wallet/ledger + bag visibility with streak_coin hidden),
// player party wheel D1 save + share link + copy + revoke, and God Wheel Editor API + test spin + audit log.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { rolldown } from 'rolldown';

async function load(input) {
  const bundle = await rolldown({ input, platform: 'neutral' });
  const { output } = await bundle.generate({ format: 'esm' });
  await bundle.close();
  return import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));
}

const engine = await load('src/modules/star-spin/engine.ts');
const presets = await load('src/modules/star-spin/presets.ts');
const profiles = await load('src/modules/star-spin/profiles.ts');
const server = await load('src/modules/star-spin/server.ts');
const gamSrv = await load('src/modules/gamification/server.ts');

function d1(db) {
  const norm = (a) => a.map((v) => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v));
  const prepare = (sql) => {
    let args = [];
    const s = {
      bind(...a) { args = norm(a); return s; },
      async first() { return db.prepare(sql).get(...args) ?? null; },
      async all() { return { results: db.prepare(sql).all(...args) }; },
      async run() { const r = db.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; },
    };
    return s;
  };
  return {
    prepare,
    async batch(list) {
      db.exec('SAVEPOINT b');
      try { const out = []; for (const s of list) out.push(await s.run()); db.exec('RELEASE b'); return out; }
      catch (e) { db.exec('ROLLBACK TO b'); db.exec('RELEASE b'); throw e; }
    },
  };
}

// --- 1. Weighted RNG & probabilities ---
{
  const slices = [
    { id: 'a', ordinal: 0, label: 'A', color: '#111', icon: '', outcomeType: 'star', outcomeValue: '1', weight: 70, stock: null, stockRemaining: null },
    { id: 'b', ordinal: 1, label: 'B', color: '#222', icon: '', outcomeType: 'star', outcomeValue: '5', weight: 30, stock: null, stockRemaining: null },
    { id: 'c', ordinal: 2, label: 'C', color: '#333', icon: '', outcomeType: 'star', outcomeValue: '10', weight: 50, stock: 1, stockRemaining: 0 },
  ];
  const pcts = engine.sliceProbabilities(slices);
  assert.equal(pcts[0], 70, 'A is 70%');
  assert.equal(pcts[1], 30, 'B is 30%');
  assert.equal(pcts[2], 0, 'depleted stock slice C has 0%');

  assert.equal(engine.pickWeightedIndex(slices, () => 0.0), 0);
  assert.equal(engine.pickWeightedIndex(slices, () => 0.699), 0);
  assert.equal(engine.pickWeightedIndex(slices, () => 0.701), 1);
  assert.equal(engine.pickWeightedIndex(slices, () => 0.999), 1);
}

// --- 2. Wheel geometry & landing angle calculation ---
{
  const prize = presets.builtinPresetById('prize-lab');
  assert.ok(prize && prize.slices.length === 7, 'prize-lab built-in has 7 slices');

  const arcsEqual = engine.computeSliceArcs(prize.slices, 'equal');
  const arcsWeight = engine.computeSliceArcs(prize.slices, 'byWeight');
  assert.equal(arcsEqual.length, 7);
  assert.ok(Math.abs(arcsEqual[arcsEqual.length - 1].endDeg - 360) < 1e-6);
  assert.ok(arcsWeight[0].sweepDeg > arcsWeight[3].sweepDeg, 'byWeight gives larger arc to higher weight');

  // Verify every slice lands strictly inside its own arc for both normal & nearMiss & reducedMotion
  for (const arc of arcsWeight) {
    for (const nearMiss of [false, true]) {
      const res = engine.computeLandingAngle({ currentDeg: 123, targetArc: arc, fullTurns: 5, nearMiss, randomUnit: () => 0.5 }, 5);
      const landedIdx = engine.arcIndexAtRotation(arcsWeight, res.targetDeg);
      assert.equal(landedIdx, arc.index, `landing must hit target arc ${arc.index} (nearMiss=${nearMiss})`);
      assert.ok(res.pointerAngle > arc.startDeg && res.pointerAngle < arc.endDeg, 'never on divider');
      assert.equal(res.durationMs, 5000);
    }
    const reduced = engine.computeLandingAngle({ currentDeg: 0, targetArc: arc, reducedMotion: true, randomUnit: () => 0.5 }, 5);
    assert.equal(engine.arcIndexAtRotation(arcsWeight, reduced.targetDeg), arc.index);
    assert.ok(reduced.durationMs <= 800, 'reducedMotion shortens spin duration');
  }
}

// --- 3. Party mode remove-on-win & reset ---
{
  const party = presets.builtinPresetById('party-dishes');
  assert.equal(party.slices.length, 5);
  const afterRemove = engine.removeSliceAt(party.slices, 2);
  assert.equal(afterRemove.length, 4);
  assert.deepEqual(afterRemove.map((s) => s.ordinal), [0, 1, 2, 3]);
  assert.ok(!afterRemove.some((s) => s.label === 'ลุงเมฆ'));
  const restored = engine.resetPartySlices(party.slices);
  assert.equal(restored.length, 5);
}

// --- 4. God editor validation ---
{
  const knownItems = new Set(['fan-sticker', 'star']);
  const validPreset = presets.builtinPresetById('prize-lab');
  assert.equal(engine.validatePreset(validPreset, knownItems).filter((p) => p.severity === 'error').length, 0);

  // Too few slices
  const tooFew = { ...validPreset, slices: [validPreset.slices[0]] };
  assert.ok(engine.validatePreset(tooFew, knownItems).some((p) => p.code === 'slice-count'));

  // Invalid star amount, unknown item, negative stock, zero weight, streak_coin warning
  const bad = {
    ...validPreset,
    titleTh: '',
    slices: [
      { ...validPreset.slices[0], label: '', outcomeType: 'star', outcomeValue: '0', weight: 0, stock: -1 },
      { ...validPreset.slices[1], outcomeType: 'item', outcomeValue: 'no-such-item', weight: 10 },
      { ...validPreset.slices[2], outcomeType: 'streak_coin', outcomeValue: '1', weight: 10 },
    ],
  };
  const probs = engine.validatePreset(bad, knownItems);
  const codes = new Set(probs.map((p) => p.code));
  assert.ok(codes.has('required'), 'empty title/label caught');
  assert.ok(codes.has('weight-positive'), 'zero weight caught');
  assert.ok(codes.has('star-positive'), 'zero star caught');
  assert.ok(codes.has('item-unknown'), 'unknown item slug caught');
  assert.ok(codes.has('stock-non-negative'), 'negative stock caught');
  assert.ok(probs.some((p) => p.code === 'streak-coin-disabled' && p.severity === 'warning'), 'streak_coin produces warning');
}

// --- 5. Profiles (13 fields, 4 presets, party never shows %) ---
{
  assert.equal(profiles.STAR_SPIN_PROFILE_FIELDS.length, 13, '13 profile fields per GAME-0013');
  const list = profiles.starSpinProfiles.list();
  assert.deepEqual(
    list.map((p) => p.id),
    ['star-spin-prize-lab', 'star-spin-prize-daily', 'star-spin-party', 'star-spin-party-elimination'],
  );
  const labPrize = profiles.settingsForWheel('prize');
  assert.equal(labPrize.id, 'star-spin-prize-lab');
  assert.equal(labPrize.settings.showProbabilities, true);
  assert.equal(labPrize.settings.quotaMode, 'unlimited');

  const partySet = profiles.settingsForWheel('party', 'star-spin-prize-lab');
  assert.equal(partySet.settings.showProbabilities, false, 'party wheel never shows probabilities');
}

// --- 6. Real SQLite D1 tests: atomic prize spin, idempotency, star wallet/ledger, quota, stock, party save/share, God API ---
{
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE players (playerId TEXT PRIMARY KEY, nickname TEXT, token_hash TEXT, created_at INTEGER, last_seen INTEGER);
    CREATE TABLE runs (sessionId TEXT PRIMARY KEY, playerId TEXT);
    CREATE TABLE win_reports (id INTEGER PRIMARY KEY AUTOINCREMENT, playerId TEXT);
    CREATE TABLE share_conversions (id INTEGER PRIMARY KEY AUTOINCREMENT);
    CREATE TABLE player_events (playerId TEXT, eventId TEXT, PRIMARY KEY (playerId, eventId));
    CREATE TABLE player_merges (id TEXT PRIMARY KEY);
  `);
  sqlite.exec(readFileSync('worker/migrations/015a_gam_evidence.sql', 'utf8'));
  sqlite.exec(readFileSync('worker/migrations/031_star_spin.sql', 'utf8'));

  const GOD = '11111111-1111-4111-8111-111111111111';
  const P2 = '22222222-2222-4222-8222-222222222222';
  sqlite.prepare('INSERT INTO players (playerId, nickname, created_at, last_seen) VALUES (?,?,0,0)').run(GOD, 'God');
  sqlite.prepare('INSERT INTO players (playerId, nickname, created_at, last_seen) VALUES (?,?,0,0)').run(P2, 'Player2');

  const db = d1(sqlite);
  gamSrv.setCoinsPaid(false); // streak_coin is OFF — star MUST still pay!

  // Auth gating on POST /api/wheel/spin
  const anonRes = await server.starSpinApi(
    new Request('https://x/api/wheel/spin', { method: 'POST', body: JSON.stringify({ presetId: 'prize-lab', requestId: 'r0' }) }),
    db, '/spin', { playerId: null, canLab: false },
  );
  assert.equal(anonRes.status, 401);

  const playerRes = await server.starSpinApi(
    new Request('https://x/api/wheel/spin', { method: 'POST', body: JSON.stringify({ presetId: 'prize-lab', requestId: 'r0' }) }),
    db, '/spin', { playerId: P2, canLab: false },
  );
  assert.equal(playerRes.status, 403, 'non-God player rejected on Lab prize spin');

  // Prize spin + atomic star wallet credit (pick slice 0: +1 ดาว via randomUnit = 0)
  const spin1 = await server.executePrizeSpin(db, GOD, 'prize-lab', 'req-star-1', { now: 1_766_000_000_000, randomUnit: () => 0.0 });
  assert.equal(spin1.status, 200);
  assert.equal(spin1.body.ok, true);
  assert.equal(spin1.body.idempotent, false);
  assert.equal(spin1.body.spin.starsGranted, 1);
  assert.equal(spin1.body.starBalance, 1);

  // Idempotent retry with SAME requestId -> returns same spin, does NOT double-credit!
  const spin1Retry = await server.executePrizeSpin(db, GOD, 'prize-lab', 'req-star-1', { now: 1_766_000_005_000, randomUnit: () => 0.5 });
  assert.equal(spin1Retry.status, 200);
  assert.equal(spin1Retry.body.idempotent, true);
  assert.equal(spin1Retry.body.starBalance, 1);
  assert.equal(sqlite.prepare('SELECT count(*) n FROM coin_ledger WHERE player_id=? AND currency=?').get(GOD, 'star').n, 1);

  // Second distinct spin (+3 ดาว via randomUnit = 0.40)
  const spin2 = await server.executePrizeSpin(db, GOD, 'prize-lab', 'req-star-2', { now: 1_766_000_010_000, randomUnit: () => 0.40 });
  assert.equal(spin2.status, 200);
  assert.equal(spin2.body.spin.starsGranted, 3);
  assert.equal(spin2.body.starBalance, 4);

  const wallet = await gamSrv.walletOf(db, GOD);
  assert.equal(wallet.balances.star, 4, 'walletOf returns accumulated star balance = 4');

  // Daily quota enforcement (prize-daily: 1 spin per Bangkok day)
  const daily1 = await server.executePrizeSpin(db, GOD, 'prize-daily', 'req-daily-1', { now: 1_766_000_020_000, randomUnit: () => 0.0 });
  assert.equal(daily1.status, 200);
  assert.equal(daily1.body.quotaRemaining, 0);

  const daily2 = await server.executePrizeSpin(db, GOD, 'prize-daily', 'req-daily-2', { now: 1_766_000_030_000, randomUnit: () => 0.0 });
  assert.equal(daily2.status, 429);
  assert.equal(daily2.body.error, 'quota-exhausted');

  // Next Bangkok day resets daily quota!
  const dailyNextDay = await server.executePrizeSpin(db, GOD, 'prize-daily', 'req-daily-3', { now: 1_766_000_020_000 + 86_400_000, randomUnit: () => 0.0 });
  assert.equal(dailyNextDay.status, 200);

  // Free spin outcome grants +1 bonus spin so daily quota is NOT exhausted!
  // In prize-daily: weights are 35, 24, 12, 4, 8, 10 (free_spin at 83..93/100), 7
  const freeSpinDay = await server.executePrizeSpin(db, P2, 'prize-daily', 'req-p2-free', { now: 1_766_000_020_000, randomUnit: () => 0.85 });
  assert.equal(freeSpinDay.status, 200);
  assert.equal(freeSpinDay.body.spin.outcomeType, 'free_spin');
  assert.equal(freeSpinDay.body.quotaRemaining, 1, 'free_spin leaves 1 spin remaining');
  const afterFree = await server.executePrizeSpin(db, P2, 'prize-daily', 'req-p2-after-free', { now: 1_766_000_025_000, randomUnit: () => 0.0 });
  assert.equal(afterFree.status, 200);
  assert.equal(afterFree.body.quotaRemaining, 0);

  // God Wheel Editor API: create finite-stock prize wheel, test spin (no stock/star change!), then real spin depletes stock
  const createStockRes = await server.wheelGodApi(
    new Request('https://x/api/god/wheels', {
      method: 'POST',
      body: JSON.stringify({
        id: 'prize-stock-test',
        titleTh: 'ทดสอบสต็อก',
        kind: 'prize',
        quotaMode: 'unlimited',
        quotaLimit: 0,
        cooldownSec: 0,
        slices: [
          { id: 'st-1', label: 'รางวัลใหญ่', color: '#f6c453', icon: '🌟', outcomeType: 'star', outcomeValue: '10', weight: 90, stock: 1 },
          { id: 'st-2', label: 'ดาวน้อย', color: '#7bc4a4', icon: '⭐', outcomeType: 'star', outcomeValue: '1', weight: 10, stock: null },
        ],
      }),
    }),
    db, '/wheels', 'god:11111111',
  );
  assert.equal(createStockRes.status, 201);

  // Test spin must NOT change stock or wallet!
  const testSpinRes = await server.wheelGodApi(
    new Request('https://x/api/god/wheels/prize-stock-test/test-spin', { method: 'POST' }),
    db, '/wheels/prize-stock-test/test-spin', 'god:11111111',
  );
  assert.equal(testSpinRes.status, 200);
  assert.equal(sqlite.prepare('SELECT stock_remaining r FROM wheel_slices WHERE id=?').get('st-1').r, 1, 'test spin never decrements stock');
  assert.equal((await gamSrv.walletOf(db, GOD)).balances.star, 6, 'test spin never credits stars');

  // Real spin hits st-1 -> stock drops 1 -> 0 -> next spin MUST pick st-2 even at randomUnit=0!
  const s1 = await server.executePrizeSpin(db, GOD, 'prize-stock-test', 'req-st-1', { randomUnit: () => 0.0 });
  assert.equal(s1.body.spin.sliceId, 'st-1');
  assert.equal(sqlite.prepare('SELECT stock_remaining r FROM wheel_slices WHERE id=?').get('st-1').r, 0);

  const s2 = await server.executePrizeSpin(db, GOD, 'prize-stock-test', 'req-st-2', { randomUnit: () => 0.0 });
  assert.equal(s2.body.spin.sliceId, 'st-2', 'depleted slice excluded from weighted RNG');

  // God spin log & audit log
  const logRes = await server.wheelGodApi(new Request('https://x/api/god/wheels/spins'), db, '/wheels/spins', 'god:11111111');
  const logBody = await logRes.json();
  assert.equal(logBody.ok, true);
  assert.ok(logBody.totalStars >= 17, 'totalStars aggregates all granted stars');
  assert.ok(sqlite.prepare('SELECT count(*) n FROM wheel_audit').get().n >= 1, 'audit row recorded');

  // Player Party wheel D1 save + share link + public read-only view + copy + revoke
  const saveParty = await server.starSpinApi(
    new Request('https://x/api/wheel/party', {
      method: 'POST',
      body: JSON.stringify({
        titleTh: 'มื้อเที่ยงวันนี้',
        kind: 'party',
        slices: [
          { label: 'ก๋วยเตี๋ยว', color: '#f6c453', weight: 1 },
          { label: 'ข้าวมันไก่', color: '#7bc4a4', weight: 1 },
        ],
      }),
    }),
    db, '/party', { playerId: GOD, canLab: true },
  );
  assert.equal(saveParty.status, 201);
  const partyId = (await saveParty.json()).preset.id;

  const shareRes = await server.starSpinApi(
    new Request(`https://x/api/wheel/party/${partyId}/share`, { method: 'POST' }),
    db, `/party/${partyId}/share`, { playerId: GOD, canLab: true },
  );
  assert.equal(shareRes.status, 201);
  const shareCode = (await shareRes.json()).code;

  const pubShare = await server.starSpinApi(
    new Request(`https://x/api/wheel/share/${shareCode}`, { method: 'GET' }),
    db, `/share/${shareCode}`, { playerId: null, canLab: false },
  );
  assert.equal(pubShare.status, 200);
  assert.equal((await pubShare.json()).preset.titleTh, 'มื้อเที่ยงวันนี้');

  const copyShare = await server.starSpinApi(
    new Request(`https://x/api/wheel/share/${shareCode}/copy`, { method: 'POST' }),
    db, `/share/${shareCode}/copy`, { playerId: P2, canLab: false },
  );
  assert.equal(copyShare.status, 201);
  assert.equal((await copyShare.json()).preset.ownerPlayerId, P2);

  // Revoke share link -> 404 on subsequent GET
  const revokeRes = await server.starSpinApi(
    new Request(`https://x/api/wheel/party/${partyId}/share`, { method: 'DELETE' }),
    db, `/party/${partyId}/share`, { playerId: GOD, canLab: true },
  );
  assert.equal(revokeRes.status, 200);
  const afterRevoke = await server.starSpinApi(
    new Request(`https://x/api/wheel/share/${shareCode}`, { method: 'GET' }),
    db, `/share/${shareCode}`, { playerId: null, canLab: false },
  );
  assert.equal(afterRevoke.status, 404, 'revoked share link returns 404');
}

// --- 7. Bag visibility & manifest checks ---
{
  const mod = JSON.parse(readFileSync('src/modules/star-spin/module.json', 'utf8'));
  assert.equal(mod.id, 'star-spin');
  assert.equal(mod.version, '0.1.1');
  assert.equal(mod.tags.isLab, true);

  // Star currency landed in gamification 1.5.0 and stays on the current definitions key.
  const gamMod = JSON.parse(readFileSync('src/modules/gamification/module.json', 'utf8'));
  assert.equal(gamMod.version, '1.5.2');
  const ach = JSON.parse(readFileSync('src/modules/gamification/achievements.json', 'utf8'));
  assert.ok(ach['1.5.0'].currencies.some((c) => c.id === 'star' && c.itemSlug === 'star'));
  assert.ok(ach[gamMod.version].currencies.some((c) => c.id === 'star' && c.itemSlug === 'star'));
  const items = JSON.parse(readFileSync('src/modules/gamification/items.json', 'utf8'));
  assert.ok(items.items.some((i) => i.slug === 'star' && i.kind === 'coin'));

  // Verify walletStacks hides streak-coin while showing star
  const gamIdxText = readFileSync('src/modules/gamification/index.ts', 'utf8');
  assert.ok(gamIdxText.includes("new Set(['streak-coin'])"), 'streak-coin hidden in walletStacks');
}

console.log('ok star-spin (engine, profiles, atomic D1 prize spin, star wallet, party share, God editor)');

// --- Prize spin landing timing after the waiting turn (nes-star-spin-start-delay) ---
{
  assert.equal(engine.LATE_LANDING_MS, 2000, 'late reply decelerates for about 2 s');

  const early = engine.planLandingAfterWait(300, 5000);
  assert.equal(early.holdMs, 2700, 'early result holds the waiting turn until 2 s before the minimum');
  assert.equal(early.decelMs, 2000);
  assert.equal(early.stopAfterTapMs, 5000, 'early result stops at the minimum');

  const mid = engine.planLandingAfterWait(3000, 5000);
  assert.equal(mid.holdMs, 0);
  assert.equal(mid.decelMs, 2000);
  assert.equal(mid.stopAfterTapMs, 5000);

  for (const elapsed of [3600, 4200, 4800]) {
    const plan = engine.planLandingAfterWait(elapsed, 5000);
    assert.equal(plan.holdMs, 0, 'slow reply decelerates immediately');
    assert.equal(plan.decelMs, 2000, 'slow reply uses a 2 s deceleration');
    assert.equal(plan.stopAfterTapMs, elapsed + 2000);
    assert.ok(plan.stopAfterTapMs >= 5000, 'never stops before the minimum');
    assert.ok(plan.stopAfterTapMs < elapsed + 5000, 'does not add another full spin duration');
  }

  const late = engine.planLandingAfterWait(9000, 5000);
  assert.equal(late.holdMs, 0);
  assert.equal(late.stopAfterTapMs, 11000, 'very late reply still uses the short deceleration');

  const neg = engine.planLandingAfterWait(-5, 5000);
  assert.equal(neg.stopAfterTapMs, 5000, 'negative elapsed treated as 0');
  const bad = engine.planLandingAfterWait(Number.NaN, 5000);
  assert.equal(bad.stopAfterTapMs, 5000, 'invalid elapsed treated as 0');

  const speed = 540;
  const decel = 2000;
  for (const current of [0, 17, 180, 359, 1234.5, -40]) {
    for (const targetMod of [0, 12, 90, 200, 350]) {
      const travel = engine.decelTravelDeg(current, targetMod, speed, decel, 0);
      const minD = (speed * (decel / 1000)) / 3;
      const maxD = (2 * speed * (decel / 1000)) / 3;
      assert.ok(travel + 1e-6 >= minD, 'travel stays above the no-reverse minimum');
      assert.ok(travel <= maxD + 1e-6, 'travel stays below the speed-up maximum');
      const endMod = (((current + travel) % 360) + 360) % 360;
      const want = ((targetMod % 360) + 360) % 360;
      const diff = Math.min(Math.abs(endMod - want), 360 - Math.abs(endMod - want));
      assert.ok(diff < 1e-6, 'lands on the target angle mod 360');
    }
  }

  const startDeg = 100;
  const travel = 540;
  const dur = 2000;
  assert.ok(Math.abs(engine.hermiteLandingDeg(startDeg, travel, speed, dur, 0) - startDeg) < 1e-9, 'no angle jump at handoff');
  assert.ok(Math.abs(engine.hermiteLandingDeg(startDeg, travel, speed, dur, dur) - (startDeg + travel)) < 1e-6, 'ends on target');
  const eps = 1;
  const vStart = (engine.hermiteLandingDeg(startDeg, travel, speed, dur, eps) - startDeg) / (eps / 1000);
  assert.ok(Math.abs(vStart - speed) < 8, 'handoff speed stays near waiting speed');
  const vEnd = (startDeg + travel - engine.hermiteLandingDeg(startDeg, travel, speed, dur, dur - eps)) / (eps / 1000);
  assert.ok(Math.abs(vEnd) < 8, 'ends nearly at rest');
  let prev = startDeg;
  for (let t = 0; t <= dur; t += 20) {
    const a = engine.hermiteLandingDeg(startDeg, travel, speed, dur, t);
    assert.ok(a + 1e-6 >= prev, 'deceleration never reverses');
    prev = a;
  }
  console.log('OK landing plan, travel and hermite handoff');
}
