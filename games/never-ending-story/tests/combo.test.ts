// combo module: decay window, positive-only bonus curves, tiers, cap, pause/resume, multiplier,
// restore, and equivalence of Meawdoku's combo adapter with the behaviour Meawdoku shipped.
const assert = {
  equal(a: unknown, b: unknown, m?: string) { if (a !== b) throw new Error((m ? m + ': ' : '') + JSON.stringify(a) + ' !== ' + JSON.stringify(b)); },
  deepEqual(a: unknown, b: unknown, m?: string) { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error((m ? m + ': ' : '') + x + ' !== ' + y); },
  ok(v: unknown, m?: string) { if (!v) throw new Error(m ?? 'expected truthy'); },
};
import {
  ARCADE_TIERS, comboBonusFor, comboBreak, comboEnabled, comboFraction, comboHit, comboLabelFor, comboLeftMs,
  comboMultiplier, comboTierFor, expireCombo, newCombo, pauseCombo, restoreCombo, resumeCombo,
  type ComboConfig, type ComboState,
} from '../src/modules/combo/combo.ts';
import * as mwd from '../src/modules/meawdoku/combo.ts';

let failed = 0;
function test(name: string, fn: () => void): void {
  try { fn(); console.log('ok ' + name); } catch (e) { failed++; console.error('FAIL ' + name + ': ' + (e as Error).message); }
}

const step50: ComboConfig = { decaySec: 12, bonus: { mode: 'step', stepPoints: 50 } };

test('step bonus: x1 +0, x2 +50, x3 +100, best combo tracked', () => {
  let c = comboHit(newCombo(), step50, 1000);
  assert.deepEqual([c.combo, c.lastBonus, c.bonusTotal, c.expiresAtMs], [1, 0, 0, 13000], 'x1');
  c = comboHit(c, step50, 3000);
  assert.deepEqual([c.combo, c.lastBonus, c.bonusTotal], [2, 50, 50], 'x2');
  c = comboHit(c, step50, 6000);
  assert.deepEqual([c.combo, c.lastBonus, c.bonusTotal, c.maxCombo], [3, 100, 150, 3], 'x3');
});

test('decay running out or a break drops the combo but keeps bonus and best combo', () => {
  let c = comboHit(comboHit(newCombo(), step50, 0), step50, 1000);
  assert.equal(expireCombo(c, 12999).combo, 2, 'alive just before');
  c = expireCombo(c, 13000);
  assert.deepEqual([c.combo, c.expiresAtMs, c.bonusTotal, c.maxCombo], [0, null, 50, 2], 'expired');
  c = comboHit(c, step50, 14000);
  assert.deepEqual([c.combo, c.bonusTotal], [1, 50], 'restart at x1');
  const b = comboBreak(comboHit(c, step50, 15000));
  assert.deepEqual([b.combo, b.bonusTotal, b.maxCombo], [0, 100, 2], 'break keeps bonus');
  const late = comboHit(comboHit(comboHit(newCombo(), step50, 0), step50, 1000), step50, 20000);
  assert.deepEqual([late.combo, late.bonusTotal], [1, 50], 'late hit is x1');
});

test('pause holds the decay, resume continues from the time left', () => {
  let c = comboHit(newCombo(), step50, 0);
  c = pauseCombo(c, 4000);
  assert.equal(c.pausedLeftMs, 8000, 'left when paused');
  assert.equal(expireCombo(c, 999999), c, 'paused never expires');
  assert.equal(comboLeftMs(c, 999999), 8000, 'left while paused');
  c = resumeCombo(c, 20000);
  assert.deepEqual([c.expiresAtMs, c.pausedLeftMs], [28000, null], 'resumed');
  const gone = pauseCombo(comboHit(newCombo(), step50, 0), 12000);
  assert.equal(gone.combo, 0, 'pause after the end drops');
});

test('off, skip, identity when unchanged', () => {
  const s = newCombo();
  assert.equal(comboHit(s, { decaySec: 0 }, 0), s, 'decay 0 = off');
  assert.equal(comboEnabled({ decaySec: 0 }), false);
  assert.equal(comboHit(s, step50, 0, true), s, 'skip');
  assert.equal(expireCombo(s, 5), s, 'no combo: same object');
  assert.equal(comboBreak(s), s, 'break with no combo: same object');
});

test('bonuses are positive only', () => {
  const neg: ComboConfig = { decaySec: 5, bonus: { mode: 'step', stepPoints: -50 } };
  let c = comboHit(comboHit(newCombo(), neg, 0), neg, 100);
  assert.deepEqual([c.combo, c.lastBonus, c.bonusTotal], [2, 0, 0], 'negative step counts as 0');
  const tiers: ComboConfig = { decaySec: 5, bonus: { mode: 'tiers', tiers: [{ min: 2, label: 'A', bonus: 10 }, { min: 4, label: 'B', bonus: -99 }, { min: 6, label: 'C', bonus: 80 }] } };
  assert.deepEqual([1, 2, 3, 4, 5, 6, 9].map((n) => comboBonusFor(n, tiers)), [0, 10, 10, 0, 0, 80, 80], 'tier bonus, negative -> 0');
  c = newCombo();
  for (let i = 0; i < 6; i++) c = comboHit(c, tiers, i * 100);
  assert.equal(c.bonusTotal, 10 + 10 + 0 + 0 + 80, 'tier total');
});

test('cap, per-combo decay window, fraction', () => {
  const capped: ComboConfig = { ...step50, cap: 3 };
  let c = newCombo();
  for (let i = 0; i < 5; i++) c = comboHit(c, capped, i * 100);
  assert.deepEqual([c.combo, c.maxCombo, c.bonusTotal], [3, 3, 50 + 100 + 100 + 100], 'cap holds at 3');
  const shrink: ComboConfig = { decaySec: 10, decaySecFor: (n) => Math.max(2, 10 - n) };
  c = comboHit(newCombo(), shrink, 0);
  assert.equal(c.expiresAtMs, 9000, 'x1 window 9 s');
  c = comboHit(c, shrink, 100);
  assert.equal(c.expiresAtMs, 8100, 'x2 window 8 s');
  assert.ok(Math.abs(comboFraction(c, shrink, 4100) - 0.5) < 1e-9, 'half of the x2 window');
  assert.equal(comboFraction(newCombo(), shrink, 0), 0, 'no combo');
  const fallback = comboHit(newCombo(), { decaySec: 4, decaySecFor: () => 0 }, 0);
  assert.equal(fallback.expiresAtMs, 4000, 'decaySecFor <= 0 falls back to decaySec');
});

test('tiers and labels', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 12].map((n) => comboLabelFor(n)), [null, 'Great', 'Perfect', 'Excellent', 'Unbelievable', 'Unreal', 'Insane', 'Insane']);
  assert.equal(comboTierFor(3)?.min, 3);
  assert.equal(comboLabelFor(2, [{ min: 2, label: 'Nice' }]), 'Nice', 'custom tiers');
  assert.equal(ARCADE_TIERS.length, 6);
});

test('multiplier is never below 1 and respects max', () => {
  assert.deepEqual([0, 1, 2, 3].map((n) => comboMultiplier(n)), [1, 1, 1.5, 2]);
  assert.equal(comboMultiplier(5, -1), 1, 'negative perStep -> 1');
  assert.equal(comboMultiplier(10, 0.5, 3), 3, 'max');
});

test('restoreCombo keeps saved bonus and best combo with no live combo', () => {
  assert.deepEqual(restoreCombo({ bonusTotal: 150, maxCombo: 3 }), { combo: 0, expiresAtMs: null, pausedLeftMs: null, bonusTotal: 150, maxCombo: 3, lastBonus: 0 });
  assert.deepEqual([restoreCombo({ bonusTotal: -5, maxCombo: -1 }).bonusTotal, restoreCombo({}).maxCombo], [0, 0], 'bad saved values -> 0');
});

// ---- Meawdoku adapter equivalence: replay random sequences and compare with a reference copy of the old engine ----
type Old = { combo: number; expiresAtMs: number | null; pausedLeftMs: number | null; comboBonusTotal: number; maxCombo: number; lastStepBonus: number };
type Pol = { comboDecaySec: number; comboStepPoints: number };
const oNew = (): Old => ({ combo: 0, expiresAtMs: null, pausedLeftMs: null, comboBonusTotal: 0, maxCombo: 0, lastStepBonus: 0 });
const oDrop = (s: Old): Old => (s.combo === 0 && s.expiresAtMs === null && s.pausedLeftMs === null && s.lastStepBonus === 0 ? s : { ...s, combo: 0, expiresAtMs: null, pausedLeftMs: null, lastStepBonus: 0 });
const oLeft = (s: Old, now: number) => (s.combo <= 0 ? 0 : s.pausedLeftMs !== null ? Math.max(0, s.pausedLeftMs) : s.expiresAtMs === null ? 0 : Math.max(0, s.expiresAtMs - now));
const oExpire = (s: Old, now: number): Old => (s.combo <= 0 || s.pausedLeftMs !== null || s.expiresAtMs === null ? s : now >= s.expiresAtMs ? oDrop(s) : s);
function oCat(s: Old, p: Pol, now: number, tut = false): Old {
  if (tut || !(p.comboDecaySec > 0)) return s;
  const live = oExpire(s, now);
  const combo = live.combo > 0 && oLeft(live, now) > 0 ? live.combo + 1 : 1;
  const bonus = combo >= 2 ? (combo - 1) * Math.max(0, p.comboStepPoints) : 0;
  return { combo, expiresAtMs: now + p.comboDecaySec * 1000, pausedLeftMs: null, comboBonusTotal: live.comboBonusTotal + bonus, maxCombo: Math.max(live.maxCombo, combo), lastStepBonus: bonus };
}
function oPause(s: Old, now: number): Old {
  if (s.combo <= 0 || s.pausedLeftMs !== null || s.expiresAtMs === null) return s;
  const left = s.expiresAtMs - now;
  return left <= 0 ? oDrop(s) : { ...s, expiresAtMs: null, pausedLeftMs: left };
}
function oResume(s: Old, now: number): Old {
  if (s.pausedLeftMs === null) return s;
  return s.combo <= 0 || s.pausedLeftMs <= 0 ? oDrop(s) : { ...s, expiresAtMs: now + s.pausedLeftMs, pausedLeftMs: null };
}

test('meawdoku adapter matches the old Meawdoku combo engine, including identity when nothing changes', () => {
  let seed = 12345;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const policies: Pol[] = [{ comboDecaySec: 15, comboStepPoints: 50 }, { comboDecaySec: 8, comboStepPoints: 50 }, { comboDecaySec: 0, comboStepPoints: 50 }, { comboDecaySec: 5, comboStepPoints: -3 }];
  let checks = 0;
  for (const p of policies) {
    let o = oNew();
    let m: mwd.ComboState = mwd.newCombo();
    let now = 0;
    for (let i = 0; i < 3000; i++) {
      now += Math.floor(rnd() * 6000);
      const op = Math.floor(rnd() * 7);
      const oBefore = o, mBefore = m;
      if (op === 0 || op === 1) { const tut = rnd() < 0.1; o = oCat(o, p, now, tut); m = mwd.comboOnCat(m, p, now, tut); }
      else if (op === 2) { o = oDrop(o); m = mwd.comboOnMistake(m); }
      else if (op === 3) { o = oExpire(o, now); m = mwd.expireCombo(m, now); }
      else if (op === 4) { o = oPause(o, now); m = mwd.pauseCombo(m, now); }
      else if (op === 5) { o = oResume(o, now); m = mwd.resumeCombo(m, now); }
      else { o = oNew(); m = mwd.newCombo(); }
      assert.deepEqual(m, o, 'state differs at step ' + i + ' op ' + op + ' policy ' + JSON.stringify(p));
      if (op !== 6) assert.equal(m === mBefore, o === oBefore, 'identity differs at step ' + i + ' op ' + op);
      assert.equal(mwd.comboFraction(m, p, now), p.comboDecaySec > 0 ? Math.max(0, Math.min(1, oLeft(o, now) / (p.comboDecaySec * 1000))) : 0, 'fraction');
      checks++;
    }
    assert.equal(mwd.comboOn(p), p.comboDecaySec > 0);
  }
  assert.equal(checks, 12000);
  for (let n = 0; n < 10; n++) assert.equal(mwd.comboLabelFor(n), comboLabelFor(n), 'label ' + n);
  for (const n of [1, 2, 5]) assert.equal(mwd.comboStepBonus(n, 50), n >= 2 ? (n - 1) * 50 : 0);
});

if (failed) { console.error(failed + ' failed'); (globalThis as unknown as { process: { exitCode: number } }).process.exitCode = 1; }
