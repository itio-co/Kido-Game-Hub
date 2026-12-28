import { palette } from '../theme/palette.ts';
/**
 * Pure engine for Star Spin (GAME-0013): weighted RNG, probability calculation, slice arcs,
 * deterministic landing angle physics (visuals separated from outcome), party removal helpers,
 * preset/slice validation, and Bangkok-day quota period keys.
 */

export type WheelKind = 'prize' | 'party';
export type OutcomeType = 'star' | 'item' | 'streak_coin' | 'free_spin' | 'nothing' | 'text';
export type QuotaMode = 'daily' | 'perEvent' | 'ticket' | 'unlimited';
export type SliceSizeMode = 'equal' | 'byWeight';
export type AnimationStyle = 'classic' | 'bouncy' | 'slowReveal';

export type WheelSlice = {
  id: string;
  ordinal: number;
  label: string;
  color: string;
  icon: string;
  outcomeType: OutcomeType;
  outcomeValue: string;
  weight: number;
  /** null = unlimited stock. */
  stock: number | null;
  /** null = unlimited stock; 0 = depleted (excluded from weighted pick). */
  stockRemaining: number | null;
};

export type WheelPreset = {
  id: string;
  ownerPlayerId: string | null;
  titleTh: string;
  titleEn: string;
  kind: WheelKind;
  theme: string;
  profileId: string | null;
  eventTag: string | null;
  active: boolean;
  startsAt: number | null;
  endsAt: number | null;
  quotaMode: QuotaMode;
  quotaLimit: number;
  cooldownSec: number;
  slices: WheelSlice[];
  updatedBy?: string | null;
  createdAt?: number;
  updatedAt?: number;
};

export type SliceArc = {
  index: number;
  slice: WheelSlice;
  startDeg: number;
  endDeg: number;
  midDeg: number;
  sweepDeg: number;
  /** Exact probability percentage (0..100) based on eligible weights. */
  pct: number;
};

export type ValidationProblem = {
  field: string;
  code: string;
  message: string;
  severity: 'error' | 'warning';
};

export type SpinRecord = {
  id?: number;
  presetId: string;
  sliceId: string;
  sliceOrdinal: number;
  sliceLabel: string;
  outcomeType: OutcomeType;
  outcomeValue: string;
  starsGranted: number;
  starBalance: number | null;
  itemEntitlement: string | null;
  requestId: string;
  createdAt: number;
};

export const MIN_SLICES = 2;
export const MAX_SLICES = 24;
export const OUTCOME_TYPES: readonly OutcomeType[] = ['star', 'item', 'streak_coin', 'free_spin', 'nothing', 'text'];
export const QUOTA_MODES: readonly QuotaMode[] = ['daily', 'perEvent', 'ticket', 'unlimited'];
export const DEFAULT_SLICE_COLORS: readonly string[] = palette.starSpin.slices;

/** Cryptographically uniform float in [0, 1). */
export function cryptoRandomUnit(): number {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0]! / 0x100000000;
}

/** True when a slice can currently be picked (positive weight and not out of stock). */
export function isSliceEligible(s: WheelSlice): boolean {
  if (!Number.isFinite(s.weight) || s.weight <= 0) return false;
  if (s.stock !== null && s.stockRemaining !== null && s.stockRemaining <= 0) return false;
  return true;
}

/** Exact probability (%) of each slice based on eligible weights (sum = 100 when any slice is eligible). */
export function sliceProbabilities(slices: readonly WheelSlice[]): number[] {
  let total = 0;
  for (const s of slices) {
    if (isSliceEligible(s)) total += Math.floor(s.weight);
  }
  if (total <= 0) return slices.map(() => 0);
  return slices.map((s) => (isSliceEligible(s) ? (Math.floor(s.weight) / total) * 100 : 0));
}

/**
 * Pick one winning slice index using weighted RNG (crypto.getRandomValues by default).
 * Excludes depleted slices (stockRemaining === 0). Returns -1 if no eligible slice exists.
 */
export function pickWeightedIndex(slices: readonly WheelSlice[], randomUnit: () => number = cryptoRandomUnit): number {
  const eligible: { idx: number; weight: number }[] = [];
  let total = 0;
  for (let i = 0; i < slices.length; i++) {
    const s = slices[i]!;
    if (!isSliceEligible(s)) continue;
    const w = Math.floor(s.weight);
    eligible.push({ idx: i, weight: w });
    total += w;
  }
  if (total <= 0 || eligible.length === 0) return -1;
  const r = Math.min(Math.max(randomUnit(), 0), 0.999999999999) * total;
  let acc = 0;
  for (const item of eligible) {
    acc += item.weight;
    if (r < acc) return item.idx;
  }
  return eligible[eligible.length - 1]!.idx;
}

/**
 * Compute clockwise angular arcs starting from 0 deg (12 o'clock / top pointer).
 * In 'equal' mode every slice gets 360 / n deg; in 'byWeight' mode sweep is proportional to weight
 * (with a small floor of 6 deg so narrow slices remain legible).
 */
export function computeSliceArcs(slices: readonly WheelSlice[], sizeMode: SliceSizeMode = 'equal'): SliceArc[] {
  const n = slices.length;
  if (n === 0) return [];
  const pcts = sliceProbabilities(slices);
  let sweeps: number[];
  if (sizeMode === 'byWeight') {
    const weights = slices.map((s) => Math.max(1, Math.floor(s.weight) || 1));
    const total = weights.reduce((a, b) => a + b, 0);
    const minSweep = Math.min(6, 360 / n);
    const raw = weights.map((w) => (w / total) * 360);
    const clamped = raw.map((deg) => Math.max(minSweep, deg));
    const sumClamped = clamped.reduce((a, b) => a + b, 0);
    sweeps = clamped.map((deg) => (deg / sumClamped) * 360);
  } else {
    sweeps = slices.map(() => 360 / n);
  }
  const arcs: SliceArc[] = [];
  let cursor = 0;
  for (let i = 0; i < n; i++) {
    const sweepDeg = sweeps[i]!;
    const startDeg = cursor;
    const endDeg = i === n - 1 ? 360 : cursor + sweepDeg;
    arcs.push({
      index: i,
      slice: slices[i]!,
      startDeg,
      endDeg,
      midDeg: startDeg + sweepDeg / 2,
      sweepDeg,
      pct: pcts[i] ?? 0,
    });
    cursor = endDeg;
  }
  return arcs;
}

/**
 * Given the wheel's clockwise rotation angle (deg), return which arc sits under the top pointer (0 deg).
 * Wheel point at angle `theta` sits under 0 deg when rotated clockwise by `(360 - theta) % 360`.
 */
export function arcIndexAtRotation(arcs: readonly SliceArc[], rotationDeg: number): number {
  if (arcs.length === 0) return -1;
  const pointerAngle = ((360 - (rotationDeg % 360)) % 360 + 360) % 360;
  for (const arc of arcs) {
    if (pointerAngle >= arc.startDeg && pointerAngle < arc.endDeg) return arc.index;
  }
  return arcs[arcs.length - 1]!.index;
}

export type LandingCalcInput = {
  currentDeg: number;
  targetArc: SliceArc;
  fullTurns?: number;
  nearMiss?: boolean;
  reducedMotion?: boolean;
  randomUnit?: () => number;
};

export type LandingCalcResult = {
  /** Final cumulative clockwise rotation (deg) guaranteed to land inside targetArc. */
  targetDeg: number;
  /** Exact pointer angle within [targetArc.startDeg, targetArc.endDeg) (away from dividers). */
  pointerAngle: number;
  /** Suggested visual duration (ms), shortened when reducedMotion is true. */
  durationMs: number;
};

/**
 * Calculate the final clockwise rotation angle so the top pointer lands strictly inside `targetArc`
 * (never on a divider line). Near-miss nudges landing closer to one edge (still safely inside by >= 12% margin)
 * purely for visual tension without ever changing the winner.
 */
export function computeLandingAngle(input: LandingCalcInput, baseDurationSec = 4.5): LandingCalcResult {
  const rand = input.randomUnit ?? cryptoRandomUnit;
  const margin = Math.min(input.targetArc.sweepDeg * 0.14, 4);
  const safeSpan = Math.max(0.5, input.targetArc.sweepDeg - margin * 2);
  let offsetInArc: number;
  if (input.nearMiss && !input.reducedMotion) {
    // Land near the leading or trailing safe edge (within 15% of the safe span from either edge)
    const nearStart = rand() < 0.5;
    const t = rand() * 0.18;
    offsetInArc = margin + (nearStart ? t : 1 - t) * safeSpan;
  } else {
    // Comfortably inside the slice
    offsetInArc = margin + (0.15 + rand() * 0.7) * safeSpan;
  }
  const pointerAngle = input.targetArc.startDeg + offsetInArc;
  const desiredMod = ((360 - pointerAngle) % 360 + 360) % 360;
  const currentMod = ((input.currentDeg % 360) + 360) % 360;
  let delta = desiredMod - currentMod;
  if (delta <= 0) delta += 360;
  const turns = input.reducedMotion ? 1 : Math.max(3, Math.floor(input.fullTurns ?? 5));
  const targetDeg = input.currentDeg + turns * 360 + delta;
  const clampedBase = Math.min(10, Math.max(2, baseDurationSec));
  const durationMs = input.reducedMotion ? Math.min(800, Math.round(clampedBase * 180)) : Math.round(clampedBase * 1000);
  return { targetDeg, pointerAngle, durationMs };
}

/**
 * Prize spin start delay (nes-star-spin-start-delay): the wheel starts turning on tap and keeps turning
 * while POST /api/wheel/spin is pending. Time already spent turning since the tap counts toward the
 * minimum spin duration (the profile's spinDurationSec).
 *
 * Short deceleration used once the result is known and the minimum is already reached or close, ms.
 * Also the length of the final slow-down when the result arrived early.
 */
export const LATE_LANDING_MS = 2000;

export type LandingPlan = {
  /** Keep the constant-speed waiting turn this long before the deceleration starts. */
  holdMs: number;
  /** Length of the smooth deceleration that ends on the server slice. */
  decelMs: number;
  /** Expected stop time measured from the tap. Never below minMs. */
  stopAfterTapMs: number;
};

/**
 * Plan the landing after a waiting turn.
 * - Result early, with more than lateMs left before the minimum: keep turning at the waiting speed,
 *   then decelerate for lateMs so the wheel stops at the minimum.
 * - Result early but within lateMs of the minimum, or result late: start the deceleration now and
 *   run it for lateMs (a short slow-down, not another full spin duration).
 * The wheel never stops before minMs after the tap.
 */
export function planLandingAfterWait(elapsedMs: number, minMs: number, lateMs = LATE_LANDING_MS): LandingPlan {
  const elapsed = Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : 0;
  const min = Number.isFinite(minMs) ? Math.max(0, minMs) : 0;
  const late = Number.isFinite(lateMs) && lateMs > 0 ? lateMs : LATE_LANDING_MS;
  const remaining = min - elapsed;
  if (remaining > late) {
    return { holdMs: remaining - late, decelMs: late, stopAfterTapMs: min };
  }
  return { holdMs: 0, decelMs: late, stopAfterTapMs: elapsed + late };
}

/**
 * Forward clockwise travel (deg) from currentDeg to a rotation whose angle mod 360 equals targetMod,
 * landing inside the server slice, chosen so a Hermite deceleration from startSpeedDegPerSec to rest
 * neither reverses nor speeds up at the start.
 *
 * Cubic Hermite with end speed 0 stays non-reversing when travel >= v*T/3, and does not speed up
 * at the start when travel <= (2/3)*v*T. With a 2 s deceleration and the 540 deg/s waiting speed
 * that band is [360, 720], which always contains a forward landing.
 */
export function decelTravelDeg(
  currentDeg: number,
  targetMod: number,
  startSpeedDegPerSec: number,
  decelMs: number,
  extraTurns = 0,
): number {
  const currentMod = ((currentDeg % 360) + 360) % 360;
  const want = ((targetMod % 360) + 360) % 360;
  let delta = want - currentMod;
  if (delta <= 0) delta += 360;
  const T = Math.max(0.2, decelMs / 1000);
  const v = Math.max(0, startSpeedDegPerSec);
  const minD = (v * T) / 3;
  const maxD = (2 * v * T) / 3;
  let travel = delta;
  while (travel + 1e-6 < minD) travel += 360;
  let extra = Math.max(0, Math.min(4, Math.floor(extraTurns)));
  while (extra > 0 && travel + 360 <= maxD + 1e-6) {
    travel += 360;
    extra--;
  }
  return travel;
}

/**
 * Angle during the deceleration, elapsedMs after it starts.
 * Starts at startDeg with speed startSpeedDegPerSec and ends at startDeg + travelDeg with speed 0.
 */
export function hermiteLandingDeg(
  startDeg: number,
  travelDeg: number,
  startSpeedDegPerSec: number,
  decelMs: number,
  elapsedMs: number,
): number {
  const dur = Math.max(1, decelMs);
  const u = Math.min(1, Math.max(0, elapsedMs / dur));
  const T = dur / 1000;
  const h10 = u * u * u - 2 * u * u + u;
  const h01 = -2 * u * u * u + 3 * u * u;
  return startDeg + T * startSpeedDegPerSec * h10 + travelDeg * h01;
}

/** Party mode: remove one winning slice while preserving order and re-indexing ordinals. */
export function removeSliceAt(slices: readonly WheelSlice[], index: number): WheelSlice[] {
  if (index < 0 || index >= slices.length) return [...slices];
  return slices.filter((_, i) => i !== index).map((s, i) => ({ ...s, ordinal: i }));
}

/** Party mode: restore original slices. */
export function resetPartySlices(original: readonly WheelSlice[]): WheelSlice[] {
  return original.map((s, i) => ({ ...s, ordinal: i }));
}

/**
 * Validate a wheel preset + slices on save (GAME-0013 §11.2).
 * Returns errors (blocking) and warnings (non-blocking, e.g. streak_coin disabled).
 */
export function validatePreset(
  preset: Pick<WheelPreset, 'titleTh' | 'kind' | 'quotaMode' | 'quotaLimit' | 'cooldownSec' | 'slices'>,
  knownItemSlugs?: ReadonlySet<string>,
): ValidationProblem[] {
  const problems: ValidationProblem[] = [];
  if (!String(preset.titleTh ?? '').trim()) {
    problems.push({ field: 'titleTh', code: 'required', message: 'Preset title is required', severity: 'error' });
  }
  if (preset.kind !== 'prize' && preset.kind !== 'party') {
    problems.push({ field: 'kind', code: 'invalid', message: 'Invalid wheel kind', severity: 'error' });
  }
  if (!QUOTA_MODES.includes(preset.quotaMode)) {
    problems.push({ field: 'quotaMode', code: 'invalid', message: 'Invalid quota mode', severity: 'error' });
  }
  if (!Number.isInteger(preset.quotaLimit) || preset.quotaLimit < 0) {
    problems.push({ field: 'quotaLimit', code: 'invalid', message: 'Quota limit must be a non-negative integer', severity: 'error' });
  }
  if (!Number.isInteger(preset.cooldownSec) || preset.cooldownSec < 0) {
    problems.push({ field: 'cooldownSec', code: 'invalid', message: 'Cooldown must be a non-negative integer', severity: 'error' });
  }

  const slices = Array.isArray(preset.slices) ? preset.slices : [];
  if (slices.length < MIN_SLICES || slices.length > MAX_SLICES) {
    problems.push({
      field: 'slices',
      code: 'slice-count',
      message: `Wheel must have between ${MIN_SLICES} and ${MAX_SLICES} slices`,
      severity: 'error',
    });
  }

  let totalWeight = 0;
  slices.forEach((s, i) => {
    const pfx = `slices[${i}]`;
    if (!String(s.label ?? '').trim()) {
      problems.push({ field: `${pfx}.label`, code: 'required', message: `Slice ${i + 1} needs a label`, severity: 'error' });
    }
    if (!Number.isInteger(s.weight) || s.weight <= 0) {
      problems.push({ field: `${pfx}.weight`, code: 'weight-positive', message: `Slice ${i + 1} weight must be a positive integer`, severity: 'error' });
    } else {
      totalWeight += s.weight;
    }
    if (!OUTCOME_TYPES.includes(s.outcomeType)) {
      problems.push({ field: `${pfx}.outcomeType`, code: 'invalid', message: `Slice ${i + 1} has unknown outcome type`, severity: 'error' });
    }
    if (s.outcomeType === 'star') {
      const amt = Number(s.outcomeValue);
      if (!Number.isInteger(amt) || amt <= 0) {
        problems.push({ field: `${pfx}.outcomeValue`, code: 'star-positive', message: `Slice ${i + 1} star amount must be a positive integer`, severity: 'error' });
      }
    }
    if (s.outcomeType === 'item') {
      const slug = String(s.outcomeValue ?? '').trim();
      if (!slug) {
        problems.push({ field: `${pfx}.outcomeValue`, code: 'item-required', message: `Slice ${i + 1} needs an item slug`, severity: 'error' });
      } else if (knownItemSlugs && !knownItemSlugs.has(slug)) {
        problems.push({ field: `${pfx}.outcomeValue`, code: 'item-unknown', message: `Slice ${i + 1} item slug "${slug}" not found`, severity: 'error' });
      }
    }
    if (s.outcomeType === 'streak_coin') {
      problems.push({
        field: `${pfx}.outcomeType`,
        code: 'streak-coin-disabled',
        message: `Slice ${i + 1}: streak coins are currently disabled (setCoinsPaid is false)`,
        severity: 'warning',
      });
    }
    if (s.stock !== null && s.stock !== undefined) {
      if (!Number.isInteger(s.stock) || s.stock < 0) {
        problems.push({ field: `${pfx}.stock`, code: 'stock-non-negative', message: `Slice ${i + 1} stock must be a non-negative integer`, severity: 'error' });
      }
    }
  });

  if (slices.length >= MIN_SLICES && totalWeight <= 0) {
    problems.push({ field: 'slices', code: 'weight-sum', message: 'Total slice weight must be greater than 0', severity: 'error' });
  }
  return problems;
}

/** Bangkok local date key YYYY-MM-DD (UTC+7) for daily prize spin quotas. */
export function bangkokDayKey(nowMs = Date.now()): string {
  const bkk = new Date(nowMs + 7 * 3600_000);
  const y = bkk.getUTCFullYear();
  const m = String(bkk.getUTCMonth() + 1).padStart(2, '0');
  const d = String(bkk.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Next Bangkok midnight timestamp (ms) for showing when a daily quota resets. */
export function nextBangkokMidnightMs(nowMs = Date.now()): number {
  const offset = 7 * 3600_000;
  const bkk = nowMs + offset;
  const dayMs = 86_400_000;
  return (Math.floor(bkk / dayMs) + 1) * dayMs - offset;
}
