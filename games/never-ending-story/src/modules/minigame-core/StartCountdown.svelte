<script lang="ts">
  /**
   * Theme-agnostic start countdown: 3, 2, 1, then a short go word (localized).
   * About one second per step. Pauses when the tab is hidden or the host
   * compatibility box is not ok. Soft tick when the player's sound is on.
   * Prefers-reduced-motion uses a fade instead of a scale.
   */
  import { getContext, onDestroy } from 'svelte';
  import { t } from '../../lib/i18n';
  import { readSave } from '../../lib/save';
  import { COMPAT_KEY, type CompatStatus } from './host';
  import {
    START_COUNTDOWN_STEP_MS,
    countdownStep,
    startCountdown,
    tickCountdown,
    type StartCountdownState,
  } from './startCountdown';

  let {
    active = true,
    stepMs = START_COUNTDOWN_STEP_MS,
    onDone,
  }: { active?: boolean; stepMs?: number; onDone: () => void } = $props();

  const compat = getContext<CompatStatus>(COMPAT_KEY);

  let state = $state<StartCountdownState>(startCountdown());
  const step = $derived(countdownStep(state));
  const label = $derived(step === 'go' ? t('minigame.countdown.go') : step == null ? '' : String(step));

  let raf = 0;
  let last = 0;
  let dead = false;
  let audioCtx: AudioContext | null = null;

  function paused(): boolean {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return true;
    if (compat && compat.ok === false) return true;
    return false;
  }

  function soundOn(): boolean {
    try {
      return readSave().player.soundEnabled === true;
    } catch {
      return false;
    }
  }

  function tickSound(which: ReturnType<typeof countdownStep>): void {
    if (!soundOn() || typeof window === 'undefined' || which == null) return;
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      audioCtx ??= new AC();
      if (audioCtx.state === 'suspended') void audioCtx.resume();
      const t0 = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = which === 'go' ? 660 : which === 1 ? 520 : which === 2 ? 440 : 392;
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.05, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.14);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.16);
      osc.onended = () => {
        try {
          gain.disconnect();
          osc.disconnect();
        } catch {
          /* already gone */
        }
      };
    } catch {
      /* no audio */
    }
  }

  function loop(ts: number): void {
    if (dead || !active) return;
    if (paused()) {
      last = 0;
    } else {
      if (!last) last = ts;
      const dt = Math.min(100, ts - last);
      last = ts;
      const prev = countdownStep(state);
      state = tickCountdown(state, dt, stepMs);
      const next = countdownStep(state);
      if (next != null && next !== prev) tickSound(next);
      if (state.done) {
        onDone();
        return;
      }
    }
    raf = requestAnimationFrame(loop);
  }

  $effect(() => {
    if (!active) return;
    const ms = stepMs;
    const initial = startCountdown(ms);
    state = initial;
    last = 0;
    tickSound(countdownStep(initial));
    raf = requestAnimationFrame(loop);
    const onVis = () => {
      last = 0;
    };
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVis);
    return () => {
      cancelAnimationFrame(raf);
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVis);
    };
  });

  onDestroy(() => {
    dead = true;
    cancelAnimationFrame(raf);
  });
</script>

{#if active && step != null}
  <div
    class="mgc-cd"
    data-testid="mgc-countdown"
    data-step={step}
    role="status"
    aria-live="assertive"
    aria-label={label}
  >
    {#key step}
      <span class="mgc-cd-value">{label}</span>
    {/key}
  </div>
{/if}

<style>
  .mgc-cd {
    position: absolute;
    inset: 0;
    z-index: 6;
    display: flex;
    align-items: center;
    justify-content: center;
    background: color-mix(in srgb, var(--surface) 42%, transparent);
    pointer-events: auto;
  }
  .mgc-cd-value {
    font-size: clamp(64px, 22vw, 128px);
    font-weight: 900;
    color: var(--text);
    line-height: 1;
    text-shadow: 0 2px 16px var(--surface);
    animation: mgc-cd-pop var(--mgc-cd-step, 1s) ease-out;
  }
  @keyframes mgc-cd-pop {
    0% { transform: scale(1.18); opacity: 0.35; }
    18% { transform: scale(1); opacity: 1; }
    100% { transform: scale(0.94); opacity: 0.88; }
  }
  @media (prefers-reduced-motion: reduce) {
    .mgc-cd-value {
      animation: mgc-cd-fade var(--mgc-cd-step, 1s) ease-out;
    }
    @keyframes mgc-cd-fade {
      0% { opacity: 0.3; }
      18% { opacity: 1; }
      100% { opacity: 0.88; }
    }
  }
</style>
