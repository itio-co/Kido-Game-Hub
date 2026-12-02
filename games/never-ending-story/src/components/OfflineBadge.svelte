<script lang="ts">
  import { t } from '../lib/i18n';
  import { offlineState } from '../lib/offline.svelte';
</script>

{#if offlineState.offline}
  <p class="offline-badge" role="status" data-testid="offline-badge" data-state="offline">{t('offline.badge')}</p>
{/if}

<style>
  .offline-badge {
    position: absolute;
    z-index: 30;
    top: calc(52px + env(safe-area-inset-top));
    left: 50%;
    transform: translateX(-50%);
    margin: 0;
    padding: 4px 12px;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--pill, var(--surface));
    color: var(--pill-ink, var(--ink));
    font-size: var(--fs-sm);
    font-weight: 700;
    white-space: nowrap;
    pointer-events: none;
  }
</style>
