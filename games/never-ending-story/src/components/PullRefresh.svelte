<script lang="ts">
  import { onMount } from 'svelte';
  import { t } from '../lib/i18n';
  import { canStartPull, currentEnv, hasNativePull, PULL_TRIGGER_PX, refreshApp } from '../lib/pullRefresh';

  type State = 'idle' | 'pull' | 'ready' | 'refreshing';
  let phase = $state<State>('idle');
  let dist = $state(0);
  let custom = $state(false);

  onMount(() => {
    custom = !hasNativePull(currentEnv());
    document.documentElement.classList.toggle('pull-custom', custom);
    if (!custom) return;
    let startX = 0;
    let startY = 0;
    let tracking = false;
    const reset = () => {
      tracking = false;
      if (phase !== 'refreshing') {
        phase = 'idle';
        dist = 0;
      }
    };
    const onStart = (e: TouchEvent) => {
      if (phase === 'refreshing' || e.touches.length !== 1) return reset();
      tracking = canStartPull(e.target as Element | null);
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
    };
    const onMove = (e: TouchEvent) => {
      if (!tracking || e.touches.length !== 1) return;
      const dx = e.touches[0].clientX - startX;
      const dy = e.touches[0].clientY - startY;
      if (phase === 'idle') {
        if (dy < 8) {
          if (dy < -4 || Math.abs(dx) > 12) tracking = false; // scrolling up or a sideways swipe
          return;
        }
        if (Math.abs(dx) > dy) {
          tracking = false;
          return;
        }
      }
      dist = Math.max(0, dy);
      phase = dist >= PULL_TRIGGER_PX ? 'ready' : 'pull';
    };
    const onEnd = () => {
      if (!tracking) return;
      if (phase === 'ready') {
        phase = 'refreshing';
        tracking = false;
        void refreshApp();
        return;
      }
      reset();
    };
    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchmove', onMove, { passive: true });
    window.addEventListener('touchend', onEnd, { passive: true });
    window.addEventListener('touchcancel', reset, { passive: true });
    return () => {
      document.documentElement.classList.remove('pull-custom');
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', reset);
    };
  });

  const shown = $derived(phase !== 'idle');
  const offset = $derived(phase === 'refreshing' ? 44 : Math.min(dist * 0.5, 44));
  const turn = $derived(phase === 'ready' ? 180 : 0);
</script>

{#if custom}
  <div
    class="pull"
    class:shown
    data-testid="pull-refresh"
    data-state={phase}
    style="transform: translate(-50%, {offset}px)"
    role="status"
    aria-live="polite"
  >
    <span class="icon" class:spin={phase === 'refreshing'} style={phase === 'refreshing' ? '' : `transform: rotate(${turn}deg)`} aria-hidden="true">
      {phase === 'refreshing' ? '' : '↓'}
    </span>
    <span class="label">
      {phase === 'refreshing' ? t('pull.refreshing') : phase === 'ready' ? t('pull.release') : t('pull.hint')}
    </span>
  </div>
{/if}

<style>
  .pull {
    position: fixed;
    top: calc(env(safe-area-inset-top, 0px) + 6px);
    left: 50%;
    z-index: 60;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 14px;
    border-radius: 999px;
    background: var(--surface-2);
    border: 1px solid var(--border);
    color: var(--text);
    font-size: var(--fs-sm, 14px);
    font-weight: 700;
    box-shadow: 0 6px 18px color-mix(in srgb, var(--scrim) 73%, transparent);
    pointer-events: none;
    opacity: 0;
    transition: opacity 120ms linear;
  }
  .pull.shown { opacity: 1; }
  .pull[data-state='ready'] { background: var(--chip); }
  .icon {
    display: inline-grid;
    place-items: center;
    width: 22px;
    height: 22px;
    font-size: 18px;
    line-height: 1;
    color: var(--accent);
    transition: transform 150ms ease-out;
  }
  .icon.spin {
    border: 3px solid color-mix(in srgb, var(--accent) 25%, transparent);
    border-top-color: var(--border);
    border-radius: 50%;
    animation: pull-spin 800ms linear infinite;
  }
  @keyframes pull-spin { to { transform: rotate(360deg); } }
  @media (prefers-reduced-motion: reduce) {
    .icon.spin { animation-duration: 2s; }
    .pull { transition: none; }
  }
</style>
