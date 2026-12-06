<script lang="ts">
  import { t } from '../../lib/i18n';
  import { showEventSceneBack } from './eventBack.ts';
  import type { FlowSession } from './session.svelte';

  let { session }: { session: FlowSession } = $props();

  const visible = $derived(showEventSceneBack({
    screen: session.screen,
    talk: !!session.talk,
    overlay: session.overlay,
    leaveConfirm: session.leaveConfirm,
    winResult: !!session.winResult,
    note: !!session.note,
    eggReveal: !!session.eggReveal,
  }));
</script>

{#if visible}
  <button
    type="button"
    class="ev-back"
    data-testid="event-back"
    aria-label={t('event.back')}
    onclick={() => { void session.back(); }}
  >
    <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
      <path d="M14.5 5 7.5 12l7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  </button>
{/if}

<style>
  .ev-back {
    position: absolute;
    z-index: 7;
    right: 12px;
    bottom: calc(var(--hud-btn-bottom) + var(--safe-bottom));
    width: clamp(44px, 18cqi, 64px);
    height: clamp(44px, 18cqi, 64px);
    border-radius: 50%;
    border-radius: var(--radius, 50%);
    border: 3px solid var(--cyan);
    border-width: var(--frame, 3px);
    border-style: solid;
    border-color: var(--line, var(--cyan));
    background: var(--hud);
    color: var(--ink);
    display: grid;
    place-items: center;
    padding: 0;
  }
  .ev-back svg { display: block; }
</style>
