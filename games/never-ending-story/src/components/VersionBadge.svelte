<script lang="ts">
  import { version } from '../../package.json';
  import { t } from '../lib/i18n';
  import { nextVersionTap, type TapClock } from '../modules/god-mode';

  let { onUnlock, inline = false }: { onUnlock: () => void; inline?: boolean } = $props();

  let clock = $state<TapClock | null>(null);
  let hint = $state(false);
  let remaining = $state(0);

  function tap(): void {
    const step = nextVersionTap(clock, Date.now());
    clock = step.clock;
    hint = step.hint;
    remaining = step.remaining;
    if (step.unlocked) onUnlock();
  }
</script>

<button type="button" class="ver" class:inline data-testid="version-badge" onclick={tap}>
  v{version}
  {#if hint}<i data-testid="version-hint">{t('god.float.tapHint', { n: remaining })}</i>{/if}
</button>

<style>
  /* Default (absolute) sits in the old HUD band. Inline sits just left of the settings gear in
     the shared status bar, after the settings gear, and keeps the 8-tap unlock. */
  .ver {
    position: absolute;
    z-index: 40;
    top: calc(8px + env(safe-area-inset-top));
    left: calc(10px + 40px + 8px);
    right: auto;
    bottom: auto;
    height: 40px;
    margin: 0;
    display: inline-flex;
    align-items: center;
    font-size: 10px;
    font-weight: 700;
    line-height: 1.2;
    color: var(--typist-on-photo-glow);
    background: color-mix(in srgb, var(--scrim) 80%, transparent);
    padding: 2px 6px;
    border-radius: 8px;
    border: 0;
    cursor: pointer;
    font-family: inherit;
  }
  i {
    display: block;
    font-style: normal;
    font-weight: 600;
    opacity: 0.8;
  }
  .ver.inline {
    position: static;
    z-index: auto;
    top: auto;
    left: auto;
    right: auto;
    bottom: auto;
    height: 28px;
    flex: none;
    pointer-events: auto;
  }
</style>
