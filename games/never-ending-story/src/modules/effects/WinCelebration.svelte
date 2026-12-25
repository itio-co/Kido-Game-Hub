<script lang="ts">
  /**
   * WinCelebration composes the effect units: confetti + sparkles + wave on the board,
   * sparkles + starReveal on the win dialog. Place it inside a `position: relative` host.
   * Wave / star targets are looked up inside `scope` (default: this component's parent).
   */
  import { onDestroy, tick } from 'svelte';
  import SparkleStars from './SparkleStars.svelte';
  import { confettiBurst, type ConfettiOptions } from './confetti.ts';
  import { wave, type WaveOptions } from './wave.ts';
  import { starReveal, type StarRevealOptions } from './starReveal.ts';
  import { resolveCelebration, type CelebrationConfig, type CelebrationPreset } from './composition.ts';
  import type { EffectHandle } from './motionPref.ts';

  let {
    active = true,
    disabled = false,
    preset = 'board',
    effects = {},
    scope = null,
    waveSelector = '',
    starSelector = '',
    waveOptions = {},
    starOptions = {},
    confettiTokens,
    confettiOptions = {},
    sparkleCount = 12,
    sparkleSeed = 7,
    sparkleMargin = 4,
  }: {
    active?: boolean;
    disabled?: boolean;
    preset?: CelebrationPreset;
    effects?: CelebrationConfig;
    scope?: HTMLElement | null;
    waveSelector?: string;
    starSelector?: string;
    waveOptions?: WaveOptions;
    starOptions?: StarRevealOptions;
    confettiTokens?: readonly string[];
    confettiOptions?: ConfettiOptions;
    sparkleCount?: number;
    sparkleSeed?: number;
    sparkleMargin?: number;
  } = $props();

  let anchor = $state<HTMLSpanElement | null>(null);
  const plan = $derived(resolveCelebration(preset, effects, disabled));
  let handles: EffectHandle[] = [];

  function clear(): void {
    for (const h of handles) h.stop();
    handles = [];
  }

  $effect(() => {
    const on = active;
    const p = plan;
    const a = anchor;
    if (!on || !a) return;
    let cancelled = false;
    void tick().then(() => {
      if (cancelled) return;
      const host = (scope ?? a.parentElement) as HTMLElement | null;
      if (!host) return;
      clear();
      if (p.wave && waveSelector) handles.push(wave(waveSelector, { root: host, ...waveOptions }));
      if (p.starReveal && starSelector) handles.push(starReveal(starSelector, { root: host, ...starOptions }));
      if (p.confetti) handles.push(confettiBurst(host, { tokens: confettiTokens, ...confettiOptions }));
    });
    return () => { cancelled = true; clear(); };
  });

  onDestroy(clear);
</script>

<span class="fx-anchor" bind:this={anchor} aria-hidden="true" data-testid="fx-celebration"></span>
{#if active && plan.sparkles}
  <SparkleStars count={sparkleCount} seed={sparkleSeed} margin={sparkleMargin} {disabled} />
{/if}

<style>
  .fx-anchor { display: none; }
</style>
