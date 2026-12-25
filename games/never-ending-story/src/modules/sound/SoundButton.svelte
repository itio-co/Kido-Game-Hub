<script lang="ts">
  import { soundPrefs } from './engine.ts';
  let {
    open = false,
    label,
    testid = 'sound-button',
    onclick,
  }: { open?: boolean; label: string; testid?: string; onclick: () => void } = $props();
  const muted = $derived(!$soundPrefs.bgmEnabled && !$soundPrefs.sfxEnabled || ($soundPrefs.bgmVolume === 0 && $soundPrefs.sfxVolume === 0));
</script>

<button
  type="button"
  class="snd-btn"
  class:muted
  aria-label={label}
  title={label}
  aria-haspopup="dialog"
  aria-expanded={open}
  data-testid={testid}
  data-muted={muted ? 'yes' : 'no'}
  {onclick}
>
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z" fill="currentColor"/>
    {#if muted}
      <path d="M15.5 9.5l5 5M20.5 9.5l-5 5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>
    {:else}
      <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
    {/if}
  </svg>
</button>

<style>
  /* Inherits the host button look through --snd-btn-* so each game can match its own top bar. */
  .snd-btn {
    width: var(--snd-btn-size, 40px); height: var(--snd-btn-size, 40px); padding: 0; border-radius: 999px;
    display: grid; place-items: center; cursor: pointer; color: inherit;
    border: var(--snd-btn-border, 2px solid color-mix(in srgb, currentColor 25%, transparent));
    background: var(--snd-btn-bg, color-mix(in srgb, currentColor 8%, transparent));
    box-shadow: var(--snd-btn-shadow, none);
  }
  .snd-btn svg { width: 56%; height: 56%; }
  .snd-btn:active { transform: translateY(1px); }
  .snd-btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
</style>
