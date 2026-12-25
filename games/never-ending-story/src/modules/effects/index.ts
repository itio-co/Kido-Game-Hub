/**
 * effects: small, reusable celebration effects (canvas-confetti + motion).
 * Each unit works on its own; WinCelebration composes them. Colours come from theme CSS tokens only.
 */
export { wave, waveOrder, type WaveOptions, type WaveOrder } from './wave.ts';
export { gridStagger, centerOutDelays, radialDistance, type GridStaggerOptions } from './gridStagger.ts';
export { starReveal, type StarRevealOptions } from './starReveal.ts';
export { confettiBurst, STAR4_PATH, type ConfettiOptions } from './confetti.ts';
export { sparkleLayout, STAR4_POINTS, STAR5_POINTS, type SparkleSpec, type SparkleLayoutOptions } from './sparkles.ts';
export { resolveTokenColors, tokenColors, toHexColor, styleReaderOf, DEFAULT_CONFETTI_TOKENS, type StyleReader } from './colors.ts';
export { prefersReducedMotion, motionAllowed, resolveTargets, NOOP_HANDLE, type EffectHandle, type Targets } from './motionPref.ts';
export { resolveCelebration, CELEBRATION_PRESETS, type CelebrationConfig, type CelebrationPreset } from './composition.ts';
export { default as SparkleStars } from './SparkleStars.svelte';
export { default as WinCelebration } from './WinCelebration.svelte';
