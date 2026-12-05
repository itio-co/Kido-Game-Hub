<script lang="ts">
  import { t } from '../lib/i18n';
  import { offlineState } from '../lib/offline.svelte';
  let { inline = false }: { /** Sit in a flex row instead of the floating HUD slot. */ inline?: boolean } = $props();
</script>

{#if offlineState.offline}
  <span
    class="offline-badge"
    class:inline
    role="status"
    data-testid="offline-badge"
    data-state="offline"
    aria-label={t('offline.badge')}
    title={t('offline.badge')}
  >
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
      <path
        d="M12 20h.01M8.5 16.429a5 5 0 0 1 7 0M5 12.859a10 10 0 0 1 5.17-2.69M19 12.859a10 10 0 0 0-2.007-1.523M2 8.82a15 15 0 0 1 4.177-2.643M22 8.82a15 15 0 0 0-11.288-3.764M2 2l20 20"
        fill="none"
        stroke="currentColor"
        stroke-width="1.7"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </svg>
  </span>
{/if}

<style>
  /* Sit under the HUD on the right — never overlaps the version badge (in the
     HUD band, right of the hint button) or the settings gear (inside the HUD above). */
  .offline-badge {
    position: absolute;
    z-index: 30;
    top: calc(52px + env(safe-area-inset-top));
    right: 8px;
    left: auto;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    margin: 0;
    padding: 0;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--pill, var(--surface));
    color: var(--pill-ink, var(--ink));
    pointer-events: none;
  }
  .offline-badge.inline {
    position: static;
    z-index: auto;
    top: auto;
    right: auto;
    width: 36px;
    height: 36px;
    flex: none;
  }
</style>
