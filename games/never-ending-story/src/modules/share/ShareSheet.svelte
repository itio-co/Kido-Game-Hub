<script lang="ts">
  import { t } from '../../lib/i18n';
  import { closeShareSheet, shareSheet } from './client';
  import QrFrame from './QrFrame.svelte';

  const sheet = $derived($shareSheet);
  let copied = $state<'code' | 'link' | null>(null);
  let input = $state<HTMLInputElement | undefined>(undefined);

  async function copy(kind: 'code' | 'link'): Promise<void> {
    if (!sheet) return;
    const text = kind === 'code' ? sheet.roomCode : sheet.url;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      if (kind === 'link') {
        input?.select();
        document.execCommand('copy');
      } else {
        try { document.execCommand('copy'); } catch { /* ignore */ }
      }
    }
    copied = kind;
  }

  async function systemShare(): Promise<void> {
    if (!sheet) return;
    const nav = navigator as Navigator & { share?: (d: ShareData) => Promise<void> };
    if (typeof nav.share !== 'function') return;
    try {
      await nav.share({ title: 'Never Ending Story', text: sheet.text, url: sheet.url });
    } catch (e) {
      if ((e as DOMException).name !== 'AbortError') await copy('link');
    }
  }

  const canNative = $derived(typeof navigator !== 'undefined' && typeof (navigator as Navigator & { share?: unknown }).share === 'function');

  function onKey(e: KeyboardEvent): void {
    if (e.key === 'Escape') closeShareSheet();
  }
</script>

<svelte:window onkeydown={onKey} />

{#if sheet}
  <div class="scrim" role="presentation" onclick={closeShareSheet} onkeydown={onKey} data-testid="share-sheet">
    <div class="card" role="dialog" aria-labelledby="share-sheet-title" tabindex="-1" onclick={(e) => e.stopPropagation()}>
      <h2 id="share-sheet-title">{t('share.room.sheetTitle')}</h2>
      <p class="hint">{t('share.room.sheetHint')}</p>
      <p class="code" data-testid="share-room-code">{sheet.roomCode}</p>
      <QrFrame value={sheet.url} size={168} />
      <p class="link">{sheet.url.replace(/^https?:\/\//, '')}</p>
      <input bind:this={input} readonly value={sheet.url} data-testid="share-url" aria-label={t('share.cta.copy')} />
      <button type="button" class="go" data-testid="share-copy-code" onclick={() => copy('code')}>{copied === 'code' ? t('share.cta.copied') : t('share.room.copyCode')}</button>
      <button type="button" class="ghost" data-testid="share-copy" onclick={() => copy('link')}>{copied === 'link' ? t('share.cta.copied') : t('share.cta.copy')}</button>
      {#if canNative}
        <button type="button" class="ghost" data-testid="share-native" onclick={systemShare}>{t('share.room.system')}</button>
      {/if}
      <button type="button" class="ghost" onclick={closeShareSheet}>{t('share.close')}</button>
    </div>
  </div>
{/if}

<style>
  .scrim {
    position: fixed; inset: 0; z-index: 80;
    display: grid; place-items: center;
    padding: 16px;
    background: var(--scrim);
  }
  .card {
    width: min(100%, 360px);
    background: var(--surface);
    color: var(--text);
    border: 2px solid var(--border);
    border-radius: 20px;
    padding: 18px 16px 16px;
    text-align: center;
    box-shadow: 0 16px 40px color-mix(in srgb, var(--scrim) 80%, transparent);
    max-height: min(90dvh, 760px);
    overflow: auto;
  }
  h2 { margin: 0 0 4px; font-size: 1.15rem; color: var(--accent); }
  .hint { margin: 0 0 12px; color: var(--text-muted); line-height: 1.4; font-size: 0.9rem; }
  .code {
    margin: 0 0 12px;
    font-size: 2.2rem;
    font-weight: 800;
    letter-spacing: 0.14em;
    color: var(--text);
  }
  .link { margin: 12px 0 0; font-size: 0.75rem; color: var(--accent); word-break: break-all; }
  input {
    position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0);
  }
  button { width: 100%; min-height: 44px; border-radius: 999px; font: inherit; font-weight: 800; margin-top: 8px; }
  .go { border: 0; background: var(--accent); color: var(--accent-ink); }
  .ghost { border: 2px solid var(--border); background: transparent; color: var(--text); }
</style>
