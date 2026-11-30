<script lang="ts">
  import { t } from '../../lib/i18n';
  import type { FlowSession } from './session.svelte';

  let { session }: { session: FlowSession } = $props();
</script>

<div class="helper-panel" data-testid="dock-helper">
  <h1>{t('dock.panel.helper')}</h1>
  {#if session.lastHint}
    <p class="hint" data-testid="dock-helper-text">{session.lastHint}</p>
  {:else}
    <p class="empty">{t('dock.helper.empty')}</p>
  {/if}
  <button type="button" class="mgbtn" data-testid="dock-helper-ask" onclick={() => session.exploreHint()}>{t('dock.helper.ask')}</button>
</div>

<style>
  .helper-panel h1 { font-size: calc(var(--fs) + 2px); margin: 0 0 8px; font-family: var(--title-font, inherit); }
  .hint, .empty { margin: 0 0 12px; line-height: 1.45; }
  .empty { opacity: 0.8; }
  .mgbtn {
    min-height: 44px;
    width: 100%;
    border-radius: var(--radius-pill, 999px);
    border: 2px solid var(--line, var(--cyan));
    background: var(--accent, var(--cyan));
    color: var(--accent-ink, var(--accent-ink));
    font: inherit;
    font-weight: 800;
  }
</style>
