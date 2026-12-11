<script lang="ts">
  /** God-only gear that opens this game's settings. Hidden for players and when the owner has no registered settings. */
  import { t } from '../../lib/i18n';
  import { getGodSettingsCtx } from './context.ts';
  import { listSettingsFor } from './registry.ts';
  import './discover.ts';

  let { owner, testid = 'lab-settings' }: { owner: string; testid?: string } = $props();
  const ctx = getGodSettingsCtx();
  const show = $derived(!!ctx?.visible && listSettingsFor(owner).length > 0);
</script>

{#if show}
  <button type="button" class="stg-gear" data-testid={testid} aria-label={t('cfg.settings')} onclick={() => ctx?.open(owner)}>
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path fill="currentColor" d="M19.14 12.94c.04-.31.06-.63.06-.94s-.02-.63-.06-.94l2.03-1.58a.5.5 0 0 0 .12-.64l-1.92-3.32a.5.5 0 0 0-.6-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54A.5.5 0 0 0 14.9 2h-3.8a.5.5 0 0 0-.5.42l-.36 2.54c-.59.24-1.13.56-1.62.94l-2.39-.96a.5.5 0 0 0-.6.22L3.8 8.48a.5.5 0 0 0 .12.64l2.03 1.58c-.04.31-.06.63-.06.94s.02.63.06.94L3.92 14.16a.5.5 0 0 0-.12.64l1.92 3.32c.14.23.4.32.64.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.26.42.5.42h3.8c.24 0 .45-.18.5-.42l.36-2.54c.59-.24 1.12-.56 1.62-.94l2.39.96c.23.1.5 0 .64-.22l1.92-3.32a.5.5 0 0 0-.12-.64zM12 15.6A3.6 3.6 0 1 1 12 8.4a3.6 3.6 0 0 1 0 7.2"/>
    </svg>
  </button>
{/if}

<style>
  .stg-gear { width: 40px; height: 40px; padding: 0; display: grid; place-items: center; border-radius: 10px; border: 1px solid var(--border); background: var(--chip); color: var(--chip-ink); cursor: pointer; flex: none; }
</style>
