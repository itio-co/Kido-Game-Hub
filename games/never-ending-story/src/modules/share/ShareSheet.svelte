<script lang="ts">
  import { t } from '../../lib/i18n';
  import { closeShareSheet, shareSheet } from './client';

  const sheet = $derived($shareSheet);
  let copied = $state(false);
  let input = $state<HTMLInputElement | undefined>(undefined);

  async function copy(): Promise<void> {
    if (!sheet) return;
    try {
      await navigator.clipboard.writeText(sheet.url);
    } catch {
      input?.select();
      document.execCommand('copy');
    }
    copied = true;
  }

  function onKey(e: KeyboardEvent): void {
    if (e.key === 'Escape') closeShareSheet();
  }
</script>

<svelte:window onkeydown={onKey} />

{#if sheet}
  <div class="scrim" role="presentation" onclick={closeShareSheet} data-testid="share-sheet">
    <div class="card" role="dialog" aria-labelledby="share-sheet-title" tabindex="-1" onclick={(e) => e.stopPropagation()}>
      <h2 id="share-sheet-title">{t('share.sheet.title')}</h2>
      <p class="text">{sheet.text}</p>
      <input bind:this={input} readonly value={sheet.url} data-testid="share-url" aria-label={t('share.cta.copy')} />
      <button type="button" class="go" data-testid="share-copy" onclick={copy}>{copied ? t('share.cta.copied') : t('share.cta.copy')}</button>
      <button type="button" class="ghost" onclick={closeShareSheet}>{t('share.close')}</button>
    </div>
  </div>
{/if}

<style>
  .scrim {
    position: fixed; inset: 0; z-index: 80;
    display: grid; place-items: center;
    padding: 16px;
    background: rgba(3, 12, 20, 0.72);
  }
  .card {
    width: min(100%, 360px);
    background: #06212f;
    color: #eaf6ff;
    border: 2px solid #0d4a66;
    border-radius: 20px;
    padding: 18px 16px 16px;
    box-shadow: 0 16px 40px rgba(0,0,0,0.45);
  }
  h2 { margin: 0 0 8px; font-size: 1.15rem; color: #39e0ff; }
  .text { margin: 0 0 12px; color: #9ad8ea; line-height: 1.45; }
  input {
    width: 100%; box-sizing: border-box;
    font: inherit; font-size: 0.85rem;
    padding: 10px 12px; margin: 0 0 12px;
    border-radius: 12px; border: 2px solid #39e0ff;
    background: #0b1622; color: #fff;
  }
  button { width: 100%; min-height: 44px; border-radius: 999px; font: inherit; font-weight: 800; }
  .go { border: 0; background: #39e0ff; color: #06212f; margin-bottom: 8px; }
  .ghost { border: 2px solid #0d4a66; background: transparent; color: #eaf6ff; }
</style>
