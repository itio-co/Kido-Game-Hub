<script lang="ts">
  import { t } from '../../lib/i18n';
  import { getWinShareHandler, shareEveryGameEnabled, type ResultSharePayload } from './shareHook';

  let { payload }: { payload: ResultSharePayload } = $props();

  const enabled = $derived($shareEveryGameEnabled && !!getWinShareHandler());
  let sharing = $state(false);

  async function share(): Promise<void> {
    const handler = getWinShareHandler();
    if (!handler || sharing) return;
    sharing = true;
    try { await handler(payload); } finally { sharing = false; }
  }
</script>

{#if enabled}
  <button type="button" class="mg-share" data-testid="win-share" disabled={sharing} onclick={() => void share()}>
    {sharing ? t('share.busy') : t('share.cta')}
  </button>
{/if}

<style>
  .mg-share {
    border: 2px solid var(--border);
    background: transparent;
    color: var(--text);
    border-radius: 999px;
    min-height: 44px;
    padding: 8px 16px;
    font: inherit;
    font-weight: 800;
  }
  .mg-share:disabled { opacity: 0.6; }
</style>
