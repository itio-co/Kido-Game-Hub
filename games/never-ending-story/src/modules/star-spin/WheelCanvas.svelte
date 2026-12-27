<script lang="ts">
  import { palette } from '../theme/palette';
  import { onDestroy } from 'svelte';
  import {
    arcIndexAtRotation,
    computeLandingAngle,
    planLandingAfterWait,
    decelTravelDeg,
    hermiteLandingDeg,
    computeSliceArcs,
    type AnimationStyle,
    type SliceArc,
    type SliceSizeMode,
    type WheelSlice,
  } from './engine';

  let {
    slices,
    sizeMode = 'equal',
    showProbabilities = false,
    spinDurationSec = 4.5,
    animationStyle = 'classic',
    nearMiss = false,
    sound = true,
    haptics = true,
    disabled = false,
    size = 320,
    onFlick,
    onStop,
  }: {
    slices: readonly WheelSlice[];
    sizeMode?: SliceSizeMode;
    showProbabilities?: boolean;
    spinDurationSec?: number;
    animationStyle?: AnimationStyle;
    nearMiss?: boolean;
    sound?: boolean;
    haptics?: boolean;
    disabled?: boolean;
    size?: number;
    /** Fired when user flicks the wheel clockwise; caller decides winner and calls spinTo(index, turns). */
    onFlick?: (extraTurns: number) => void;
    /** Fired when wheel stops on a slice. */
    onStop?: (sliceIndex: number) => void;
  } = $props();

  const arcs = $derived<SliceArc[]>(computeSliceArcs(slices, sizeMode));
  let rotationDeg = $state(0);
  let spinning = $state(false);
  let highlightIdx = $state<number | null>(null);
  let pointerKick = $state(false);
  let confetti = $state<{ id: number; x: number; y: number; color: string; rot: number }[]>([]);

  let rafId: number | null = null;
  let holdTimer: ReturnType<typeof setTimeout> | null = null;
  /** performance.now() when the waiting turn began (prize mode starts it on tap). */
  let waitStartedAt: number | null = null;
  /** Waiting-turn speed: clearly moving, below the landing animation's fast start (~1000+ deg/s). */
  const WAIT_SPEED_DEG_PER_SEC = 540;
  let audioCtx: AudioContext | null = null;
  let lastPegIdx = -1;

  // Flick gesture tracking
  let dragStartAngle: number | null = null;
  let dragStartTime = 0;
  let wheelEl = $state<SVGSVGElement | null>(null);

  function prefersReducedMotion(): boolean {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function playTick(): void {
    if (haptics && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try { navigator.vibrate(10); } catch { /* ignore */ }
    }
    if (!sound || typeof window === 'undefined') return;
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === 'suspended') void audioCtx.resume();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(680, audioCtx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(220, audioCtx.currentTime + 0.03);
      gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.035);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.04);
    } catch { /* audio blocked */ }
  }

  function playWinChime(): void {
    if (!sound || typeof window === 'undefined') return;
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === 'suspended') void audioCtx.resume();
      const notes = [523.25, 659.25, 783.99];
      notes.forEach((freq, i) => {
        if (!audioCtx) return;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        const start = audioCtx.currentTime + i * 0.08;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.09, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.25);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(start);
        osc.stop(start + 0.26);
      });
    } catch { /* audio blocked */ }
  }

  function burstConfetti(): void {
    if (prefersReducedMotion()) return;
    const colors = palette.starSpin.confetti;
    confetti = Array.from({ length: 18 }, (_, i) => ({
      id: Date.now() + i,
      x: 15 + ((i * 37) % 70),
      y: 10 + ((i * 23) % 35),
      color: colors[i % colors.length]!,
      rot: (i * 45) % 360,
    }));
    setTimeout(() => { confetti = []; }, 1400);
  }

  function ease(t: number, style: AnimationStyle, reduced: boolean): number {
    if (reduced) return 1 - Math.pow(1 - t, 2);
    if (style === 'slowReveal') return 1 - Math.pow(1 - t, 4.2);
    if (style === 'bouncy') {
      // Smooth decel with tiny gentle settle (never reverses past a divider)
      const base = 1 - Math.pow(1 - t, 3.2);
      const settle = t > 0.88 ? Math.sin(((t - 0.88) / 0.12) * Math.PI) * 0.008 : 0;
      return Math.min(1, base + settle);
    }
    return 1 - Math.pow(1 - t, 3.2);
  }

  function clearHold(): void {
    if (holdTimer !== null) clearTimeout(holdTimer);
    holdTimer = null;
  }

  /**
   * Start turning right away without a known result (prize mode, while the server decides).
   * Keeps turning until spinTo / landAfterWait hands over to the landing, or stopWaitingSpin stops it.
   */
  export function startWaitingSpin(): void {
    clearHold();
    if (rafId !== null) cancelAnimationFrame(rafId);
    const reduced = prefersReducedMotion();
    const speed = reduced ? WAIT_SPEED_DEG_PER_SEC / 3 : WAIT_SPEED_DEG_PER_SEC;
    waitStartedAt = performance.now();
    let last = waitStartedAt;
    spinning = true;
    highlightIdx = null;
    lastPegIdx = arcIndexAtRotation(arcs, rotationDeg);
    const tick = (now: number) => {
      const dt = Math.min(64, Math.max(0, now - last));
      last = now;
      rotationDeg = rotationDeg + (speed * dt) / 1000;
      const curIdx = arcIndexAtRotation(arcs, rotationDeg);
      if (curIdx !== lastPegIdx && curIdx >= 0) {
        lastPegIdx = curIdx;
        pointerKick = true;
        playTick();
        setTimeout(() => { pointerKick = false; }, 55);
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
  }

  /**
   * Result is known after a waiting turn: land on targetIndex, but never stop before the minimum spin
   * duration (the profile's spinDurationSec) counted from the tap. Time already spent turning counts
   * toward that minimum. An early result keeps the waiting turn, then a short deceleration ends at the
   * minimum. A late result starts a short deceleration right away. The deceleration begins at the
   * waiting speed and the current angle, so the handoff does not jump.
   */
  export function landAfterWait(targetIndex: number, extraTurns = 0): void {
    if (waitStartedAt === null) {
      spinTo(targetIndex, extraTurns);
      return;
    }
    const reduced = prefersReducedMotion();
    if (reduced) {
      // Reduced motion keeps its short spin; the minimum applies to normal motion.
      spinTo(targetIndex, extraTurns);
      return;
    }
    const clampedBase = Math.min(10, Math.max(2, spinDurationSec));
    const minMs = Math.round(clampedBase * 1000);
    const plan = planLandingAfterWait(performance.now() - waitStartedAt, minMs);
    if (plan.holdMs > 16) {
      clearHold();
      holdTimer = setTimeout(() => {
        holdTimer = null;
        decelerateTo(targetIndex, extraTurns, plan.decelMs);
      }, plan.holdMs);
      return;
    }
    decelerateTo(targetIndex, extraTurns, plan.decelMs);
  }

  /**
   * Smooth deceleration from the waiting turn onto targetIndex.
   * Starts at the current angle and the waiting-turn speed, ends at rest inside the slice.
   */
  function decelerateTo(targetIndex: number, extraTurns: number, decelMs: number): void {
    const arc = arcs[targetIndex];
    if (!arc) return;
    clearHold();
    if (rafId !== null) cancelAnimationFrame(rafId);
    waitStartedAt = null;

    const landing = computeLandingAngle(
      {
        currentDeg: rotationDeg,
        targetArc: arc,
        fullTurns: 5 + Math.max(0, Math.min(4, extraTurns)),
        nearMiss,
        reducedMotion: false,
      },
      spinDurationSec,
    );
    const targetMod = ((360 - landing.pointerAngle) % 360 + 360) % 360;
    const startDeg = rotationDeg;
    const speed = WAIT_SPEED_DEG_PER_SEC;
    const travel = decelTravelDeg(startDeg, targetMod, speed, decelMs, extraTurns);
    const endDeg = startDeg + travel;
    const startTime = performance.now();
    spinning = true;
    highlightIdx = null;
    lastPegIdx = arcIndexAtRotation(arcs, startDeg);

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / Math.max(120, decelMs));
      rotationDeg = hermiteLandingDeg(startDeg, travel, speed, decelMs, elapsed);

      const curIdx = arcIndexAtRotation(arcs, rotationDeg);
      if (curIdx !== lastPegIdx && curIdx >= 0) {
        lastPegIdx = curIdx;
        pointerKick = true;
        playTick();
        setTimeout(() => { pointerKick = false; }, 55);
      }

      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        rafId = null;
        rotationDeg = endDeg;
        spinning = false;
        highlightIdx = targetIndex;
        playWinChime();
        burstConfetti();
        onStop?.(targetIndex);
      }
    };
    rafId = requestAnimationFrame(tick);
  }

  /** Server refused or failed before a result: stop the waiting turn where it is. */
  export function stopWaitingSpin(): void {
    clearHold();
    if (rafId !== null) cancelAnimationFrame(rafId);
    rafId = null;
    waitStartedAt = null;
    spinning = false;
    pointerKick = false;
  }

  /** Spin smoothly to land strictly inside targetIndex. */
  export function spinTo(targetIndex: number, extraTurns = 0): void {
    const arc = arcs[targetIndex];
    if (!arc) return;
    clearHold();
    if (rafId !== null) cancelAnimationFrame(rafId);
    waitStartedAt = null;

    const reduced = prefersReducedMotion();
    const landing = computeLandingAngle(
      {
        currentDeg: rotationDeg,
        targetArc: arc,
        fullTurns: 5 + Math.max(0, Math.min(4, extraTurns)),
        nearMiss,
        reducedMotion: reduced,
      },
      spinDurationSec,
    );

    const startDeg = rotationDeg;
    const totalDelta = landing.targetDeg - startDeg;
    const startTime = performance.now();
    spinning = true;
    highlightIdx = null;
    lastPegIdx = arcIndexAtRotation(arcs, startDeg);

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / Math.max(120, landing.durationMs));
      const e = ease(t, animationStyle, reduced);
      rotationDeg = startDeg + totalDelta * e;

      const curIdx = arcIndexAtRotation(arcs, rotationDeg);
      if (curIdx !== lastPegIdx && curIdx >= 0) {
        lastPegIdx = curIdx;
        pointerKick = true;
        playTick();
        setTimeout(() => { pointerKick = false; }, 55);
      }

      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        rafId = null;
        rotationDeg = landing.targetDeg;
        spinning = false;
        highlightIdx = targetIndex;
        playWinChime();
        burstConfetti();
        onStop?.(targetIndex);
      }
    };
    rafId = requestAnimationFrame(tick);
  }

  export function isSpinning(): boolean {
    return spinning;
  }

  function pointerAngleFromEvent(ev: PointerEvent): number | null {
    if (!wheelEl) return null;
    const rect = wheelEl.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    return (Math.atan2(ev.clientY - cy, ev.clientX - cx) * 180) / Math.PI;
  }

  function onPointerDown(ev: PointerEvent): void {
    if (disabled || spinning || !onFlick) return;
    dragStartAngle = pointerAngleFromEvent(ev);
    dragStartTime = performance.now();
  }

  function onPointerUp(ev: PointerEvent): void {
    if (dragStartAngle === null || disabled || spinning || !onFlick) {
      dragStartAngle = null;
      return;
    }
    const endAngle = pointerAngleFromEvent(ev);
    const dt = Math.max(16, performance.now() - dragStartTime);
    if (endAngle !== null) {
      let diff = endAngle - dragStartAngle;
      if (diff < -180) diff += 360;
      if (diff > 180) diff -= 360;
      // Clockwise flick >= 18 deg triggers spin; speed adds 0..3 visual extra turns
      if (diff >= 18) {
        const velocity = diff / dt; // deg/ms
        const extraTurns = Math.min(3, Math.floor(velocity * 5));
        onFlick(extraTurns);
      }
    }
    dragStartAngle = null;
  }

  function polar(cx: number, cy: number, r: number, deg: number): { x: number; y: number } {
    const rad = ((deg - 90) * Math.PI) / 180;
    return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
  }

  function wedgePath(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
    const s = polar(cx, cy, r, startDeg);
    const e = polar(cx, cy, r, endDeg);
    const large = endDeg - startDeg > 180 ? 1 : 0;
    return `M ${cx} ${cy} L ${s.x.toFixed(2)} ${s.y.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${e.x.toFixed(2)} ${e.y.toFixed(2)} Z`;
  }

  function shortLabel(arc: SliceArc): string {
    const s = arc.slice;
    if (arc.sweepDeg < 22) return s.icon || s.label.slice(0, 4);
    const maxLen = arc.sweepDeg < 34 ? 8 : 13;
    const text = s.label.length > maxLen ? s.label.slice(0, maxLen - 1) + '…' : s.label;
    return s.icon ? `${s.icon} ${text}` : text;
  }

  onDestroy(() => {
    clearHold();
    if (rafId !== null) cancelAnimationFrame(rafId);
    if (audioCtx) void audioCtx.close().catch(() => {});
  });
</script>

<div class="ssp-wheel-wrap" style="--ssp-wheel-size: {size}px" data-testid="star-spin-wheel">
  <!-- Top Pointer -->
  <div class="ssp-pointer" class:is-kick={pointerKick} aria-hidden="true">
    <svg viewBox="0 0 36 40" width="32" height="36">
      <path d="M18 38 L4 8 Q18 0 32 8 Z" fill="var(--accent)" stroke={palette.starSpin.rimStroke} stroke-width="2.5" stroke-linejoin="round" />
      <circle cx="18" cy="11" r="4" fill={palette.starSpin.cream} />
    </svg>
  </div>

  <!-- Confetti Burst -->
  {#if confetti.length}
    <div class="ssp-confetti" aria-hidden="true">
      {#each confetti as c (c.id)}
        <span class="ssp-conf-piece" style="left:{c.x}%; top:{c.y}%; background:{c.color}; --rot:{c.rot}deg"></span>
      {/each}
    </div>
  {/if}

  <!-- Wheel SVG -->
  <svg
    bind:this={wheelEl}
    class="ssp-wheel-svg"
    viewBox="0 0 320 320"
    role="img"
    aria-label="Star Spin Wheel"
    onpointerdown={onPointerDown}
    onpointerup={onPointerUp}
  >
    <!-- Wooden outer rim -->
    <circle cx="160" cy="160" r="156" fill={palette.starSpin.rimOuter} stroke={palette.starSpin.rimStroke} stroke-width="4" />
    <circle cx="160" cy="160" r="147" fill={palette.starSpin.rimInner} />

    <!-- Rotating group -->
    <g transform="rotate({rotationDeg} 160 160)">
      {#each arcs as arc (arc.slice.id + '-' + arc.index)}
        {@const isWin = highlightIdx === arc.index}
        {@const mid = arc.midDeg}
        {@const labelPos = polar(160, 160, 96, mid)}
        {@const pegPos = polar(160, 160, 143, arc.startDeg)}
        <path
          d={wedgePath(160, 160, 142, arc.startDeg, arc.endDeg)}
          fill={arc.slice.color || palette.starSpin.slices[0]}
          stroke={palette.starSpin.cream}
          stroke-width={isWin ? 3.5 : 2}
          class:ssp-slice-win={isWin}
        />
        <g transform="translate({labelPos.x.toFixed(1)} {labelPos.y.toFixed(1)}) rotate({(mid - 90).toFixed(1)})">
          <text
            x="0"
            y="0"
            text-anchor="middle"
            dominant-baseline="central"
            class="ssp-slice-text"
            font-size={arc.sweepDeg < 24 ? 11 : 13}
          >
            {shortLabel(arc)}
          </text>
          {#if showProbabilities && arc.sweepDeg >= 24}
            <text
              x="0"
              y="14"
              text-anchor="middle"
              dominant-baseline="central"
              class="ssp-slice-pct"
            >
              {arc.pct.toFixed(1)}%
            </text>
          {/if}
        </g>
        <!-- Brass peg on rim -->
        <circle cx={pegPos.x.toFixed(1)} cy={pegPos.y.toFixed(1)} r="3.6" fill={palette.starSpin.pegFill} stroke={palette.starSpin.pegStroke} stroke-width="1.2" />
      {/each}
    </g>

    <!-- Center wooden hub -->
    <circle cx="160" cy="160" r="24" fill={palette.starSpin.cream} stroke={palette.starSpin.rimOuter} stroke-width="4" />
    <text x="160" y="161" text-anchor="middle" dominant-baseline="central" font-size="18">⭐</text>
  </svg>
</div>

<style>
  .ssp-wheel-wrap {
    position: relative;
    width: min(100%, var(--ssp-wheel-size, 320px));
    aspect-ratio: 1 / 1;
    margin: 0 auto;
    user-select: none;
    touch-action: pan-y;
  }
  .ssp-pointer {
    position: absolute;
    top: -10px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 4;
    transform-origin: 50% 25%;
    transition: transform 0.06s ease-out;
    filter: drop-shadow(0 2px 3px color-mix(in srgb, var(--shade) 25%, transparent));
  }
  .ssp-pointer.is-kick {
    transform: translateX(-50%) rotate(-14deg);
  }
  .ssp-wheel-svg {
    width: 100%;
    height: 100%;
    display: block;
    cursor: grab;
    filter: drop-shadow(0 6px 14px color-mix(in srgb, var(--shade) 16%, transparent));
  }
  .ssp-wheel-svg:active {
    cursor: grabbing;
  }
  .ssp-slice-text {
    fill: var(--coin-ink);
    font-weight: 700;
    pointer-events: none;
  }
  .ssp-slice-pct {
    fill: var(--coin-ink);
    font-size: 9.5px;
    font-weight: 600;
    pointer-events: none;
  }
  .ssp-slice-win {
    filter: brightness(1.12) drop-shadow(0 0 6px var(--coin));
  }
  .ssp-confetti {
    position: absolute;
    inset: 0;
    pointer-events: none;
    z-index: 5;
    overflow: hidden;
  }
  .ssp-conf-piece {
    position: absolute;
    width: 9px;
    height: 9px;
    border-radius: 2px;
    animation: ssp-fall 1.2s ease-out forwards;
  }
  @keyframes ssp-fall {
    0% { opacity: 1; transform: translateY(0) rotate(0deg) scale(1); }
    100% { opacity: 0; transform: translateY(150px) rotate(var(--rot, 180deg)) scale(0.7); }
  }
</style>
