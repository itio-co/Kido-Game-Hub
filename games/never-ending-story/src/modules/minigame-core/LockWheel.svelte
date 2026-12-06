<script lang="ts">
  /**
   * Side-view combination-lock wheel: a vertical drum with ridges and ticks.
   * Swipe up/down, tap the lower/upper half, or use ArrowUp/ArrowDown.
   * Momentum coasts then snaps; prefers-reduced-motion jumps with no coast.
   */
  import { onDestroy } from 'svelte';
  import { readSave } from '../../lib/save';
  import {
    DEFAULT_DETENT_PX, dragPosition, indexToValue, nearestIndex, settleFromFlick,
    shortestDelta, snapIndex, stepIndex, wrapIndex, wrapPosition,
  } from './lockWheel';

  let {
    value,
    detents = 10,
    step = 1,
    origin = 0,
    disabled = false,
    highlight = false,
    label,
    valueText,
    sound,
    testId = 'mgc-lock-wheel',
    onChange,
    onPreview,
    onSettle,
    ...rest
  }: {
    value: number;
    detents?: number;
    step?: number;
    origin?: number;
    disabled?: boolean;
    highlight?: boolean;
    label: string;
    valueText?: string;
    sound?: boolean;
    testId?: string;
    onChange?: (value: number) => void;
    onPreview?: (value: number) => void;
    onSettle?: (value: number) => void;
    [key: string]: unknown;
  } = $props();

  const detentPx = DEFAULT_DETENT_PX;
  const visible = 5;
  const height = visible * detentPx;

  let pos = $state(0);
  let dragging = false;
  let busy = false;
  let lastClick = -1;
  let anim = 0;
  let audioCtx: AudioContext | null = null;
  let gesture: { id: number; startY: number; startPos: number; lastY: number; lastT: number; vel: number; moved: boolean } | null = null;

  const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  $effect.pre(() => {
    if (dragging || busy) return;
    pos = nearestIndex(value, detents, step, origin);
  });

  function soundOn(): boolean {
    if (sound !== undefined) return sound;
    try { return readSave().player.soundEnabled === true; } catch { return false; }
  }

  function click(): void {
    try { navigator.vibrate?.(10); } catch { /* no haptic */ }
    if (!soundOn() || typeof window === 'undefined') return;
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      audioCtx ??= new AC();
      if (audioCtx.state === 'suspended') void audioCtx.resume();
      const t0 = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'square';
      osc.frequency.value = 1900;
      gain.gain.setValueAtTime(0.045, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.025);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.03);
    } catch { /* no audio */ }
  }

  function previewAt(next: number): void {
    const prev = snapIndex(pos, detents);
    pos = next;
    const now = snapIndex(pos, detents);
    onPreview?.(origin + wrapPosition(pos, detents) * step);
    if (now !== prev && now !== lastClick) {
      lastClick = now;
      onChange?.(indexToValue(now, detents, step, origin));
      click();
    }
  }

  function finish(target: number): void {
    pos = wrapIndex(target, detents);
    busy = false;
    dragging = false;
    lastClick = pos;
    const v = indexToValue(pos, detents, step, origin);
    onChange?.(v);
    onSettle?.(v);
  }

  function animateTo(target: number): void {
    if (anim) cancelAnimationFrame(anim);
    busy = true;
    if (reduced()) { finish(target); return; }
    const start = pos;
    const delta = shortestDelta(start, target, detents);
    if (Math.abs(delta) < 0.001) { finish(target); return; }
    const ms = Math.min(240, Math.max(80, Math.abs(delta) * 70));
    const t0 = performance.now();
    const tick = (now: number) => {
      const u = Math.min(1, (now - t0) / ms);
      const eased = 1 - (1 - u) * (1 - u);
      previewAt(start + delta * eased);
      if (u < 1) anim = requestAnimationFrame(tick);
      else finish(target);
    };
    anim = requestAnimationFrame(tick);
  }

  function down(e: PointerEvent): void {
    if (disabled) return;
    if (anim) cancelAnimationFrame(anim);
    dragging = true;
    busy = true;
    lastClick = snapIndex(pos, detents);
    gesture = {
      id: e.pointerId,
      startY: e.clientY,
      startPos: lastClick,
      lastY: e.clientY,
      lastT: e.timeStamp,
      vel: 0,
      moved: false,
    };
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
  }

  function move(e: PointerEvent): void {
    if (!gesture || e.pointerId !== gesture.id) return;
    const dy = e.clientY - gesture.startY;
    if (Math.abs(dy) > 5) gesture.moved = true;
    const dt = Math.max(8, e.timeStamp - gesture.lastT);
    const inst = -(e.clientY - gesture.lastY) / dt / detentPx;
    gesture.vel = gesture.vel * 0.55 + inst * 0.45;
    gesture.lastY = e.clientY;
    gesture.lastT = e.timeStamp;
    previewAt(dragPosition(gesture.startPos, dy, detentPx));
  }

  function up(e: PointerEvent): void {
    if (!gesture || e.pointerId !== gesture.id) return;
    const g = gesture;
    gesture = null;
    if (disabled) { busy = false; dragging = false; return; }
    if (!g.moved) {
      const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
      const dir: 1 | -1 = g.startY < box.top + box.height / 2 ? -1 : 1;
      dragging = false;
      animateTo(stepIndex(snapIndex(pos, detents), dir, detents));
      return;
    }
    dragging = false;
    animateTo(settleFromFlick(pos, g.vel, detents, { reducedMotion: reduced() }));
  }

  function onKey(e: KeyboardEvent): void {
    if (disabled) return;
    if (e.key === 'ArrowUp') { e.preventDefault(); animateTo(stepIndex(snapIndex(pos, detents), 1, detents)); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); animateTo(stepIndex(snapIndex(pos, detents), -1, detents)); }
  }

  const items = $derived.by(() => {
    const base = Math.floor(pos);
    const frac = pos - base;
    const mid = height / 2;
    const out: { index: number; y: number; opacity: number }[] = [];
    for (let k = -3; k <= 3; k++) {
      const dist = Math.abs(k - frac);
      out.push({
        index: wrapIndex(base + k, detents),
        y: mid + (k - frac) * detentPx - detentPx / 2,
        opacity: Math.max(0, 1 - dist / 2.35),
      });
    }
    return out;
  });

  const nowIndex = $derived(snapIndex(pos, detents));
  const text = $derived(valueText ?? String(indexToValue(nowIndex, detents, step, origin)));
  const knurl = $derived(`0 ${-((pos * detentPx) % 6)}px`);

  onDestroy(() => { if (anim) cancelAnimationFrame(anim); gesture = null; });
</script>

<div class="mgc-lw">
  <div
    class="mgc-lw-drum"
    class:is-locked={disabled}
    class:is-blink={highlight}
    role="spinbutton"
    aria-label={label}
    aria-valuemin={0}
    aria-valuemax={detents - 1}
    aria-valuenow={nowIndex}
    aria-valuetext={text}
    aria-disabled={disabled}
    tabindex={disabled ? -1 : 0}
    data-testid={testId}
    style="height: {height}px"
    onpointerdown={down}
    onpointermove={move}
    onpointerup={up}
    onpointercancel={up}
    onkeydown={onKey}
    {...rest}
  >
    <span class="mgc-lw-knurl l" style="background-position: {knurl}"></span>
    <span class="mgc-lw-knurl r" style="background-position: {knurl}"></span>
    {#each items as it, i (i)}
      <span class="mgc-lw-item" style="top: {it.y}px; opacity: {it.opacity}">
        <span class="mgc-lw-tick"></span>
      </span>
    {/each}
    <span class="mgc-lw-window" aria-hidden="true"></span>
    <span class="mgc-lw-mask" aria-hidden="true"></span>
  </div>
  <span class="mgc-lw-label">{label}</span>
</div>

<style>
  .mgc-lw {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    min-width: 0;
    flex: 1 1 0;
    max-width: 88px;
  }
  .mgc-lw-drum {
    position: relative;
    width: 100%;
    border-radius: 12px;
    border: 2px solid var(--border);
    background: var(--surface-2);
    overflow: hidden;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    cursor: ns-resize;
    color: var(--text);
    box-sizing: border-box;
  }
  .mgc-lw-drum.is-locked {
    cursor: not-allowed;
    opacity: 0.55;
    border-style: dashed;
  }
  .mgc-lw-drum.is-blink { animation: mgc-lw-blink 0.8s ease-in-out infinite; }
  .mgc-lw-drum:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .mgc-lw-knurl {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 9px;
    background-image: repeating-linear-gradient(180deg, var(--border) 0 2px, var(--surface) 2px 6px);
    background-size: 9px 6px;
    pointer-events: none;
    z-index: 1;
  }
  .mgc-lw-knurl.l { left: 0; border-right: 1px solid var(--border); }
  .mgc-lw-knurl.r { right: 0; border-left: 1px solid var(--border); }
  .mgc-lw-item {
    position: absolute;
    left: 12px;
    right: 12px;
    height: 28px;
    display: flex;
    align-items: center;
    justify-content: center;
    pointer-events: none;
  }
  .mgc-lw-tick {
    display: block;
    height: 2px;
    width: 56%;
    border-radius: 1px;
    background: var(--text);
    opacity: 0.85;
  }
  .mgc-lw-window {
    position: absolute;
    left: 0;
    right: 0;
    top: 50%;
    height: 28px;
    transform: translateY(-50%);
    border-top: 2px solid var(--accent);
    border-bottom: 2px solid var(--accent);
    background: color-mix(in srgb, var(--accent) 16%, transparent);
    pointer-events: none;
    z-index: 2;
    box-sizing: border-box;
  }
  .mgc-lw-mask {
    position: absolute;
    inset: 0;
    pointer-events: none;
    z-index: 3;
    background: linear-gradient(180deg, var(--surface-2) 0%, transparent 26%, transparent 74%, var(--surface-2) 100%);
  }
  .mgc-lw-label {
    font-size: var(--fs-sm, 13px);
    font-weight: 700;
    color: var(--text);
    text-align: center;
    line-height: 1.25;
  }
  @keyframes mgc-lw-blink { 0%, 100% { opacity: 0.45; } 50% { opacity: 1; } }
  @media (prefers-reduced-motion: reduce) {
    .mgc-lw-drum.is-blink { animation: none; }
  }
</style>
