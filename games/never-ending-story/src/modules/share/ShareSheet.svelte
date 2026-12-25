<script lang="ts">
  import { t } from '../../lib/i18n';
  import { closeShareSheet, shareSheet } from './client';
  import { lineShareUrl } from './resultShare';
  import QrFrame from './QrFrame.svelte';

  const sheet = $derived($shareSheet);
  let copied = $state<'code' | 'link' | null>(null);
  let input = $state<HTMLInputElement | undefined>(undefined);
  const lineUrl = $derived(sheet ? lineShareUrl(sheet.url) : '');
  // Short Challenge Room link /never/c/XXXXXX: the code is shown as a prominent pill.
  const isChallengeRoom = $derived(!!sheet && /\/c\/[0-9A-Za-z]{6}\/?$/.test(sheet.url));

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
  <div class="sh-scrim" role="presentation" onclick={closeShareSheet} onkeydown={onKey} data-testid="share-sheet">
    <div class="sh-card" role="dialog" aria-labelledby="share-sheet-title" tabindex="-1" onclick={(e) => e.stopPropagation()}>
      <header class="sh-head">
        <h2 id="share-sheet-title">{sheet.roomCode ? t('share.room.sheetTitle') : t('share.sheet.title')}</h2>
        <button type="button" class="sh-x" data-testid="share-sheet-close" aria-label={t('share.close')} onclick={closeShareSheet}>{t('share.close')}</button>
      </header>
      <p class="sh-hint">{sheet.roomCode ? t('share.room.sheetHint') : t('share.sheet.inviteHint')}</p>
      {#if sheet.roomCode}
        <p class="sh-code" class:sh-room-pill={isChallengeRoom} data-testid="share-room-code">{sheet.roomCode}</p>
      {/if}
      <QrFrame value={sheet.url} size={168} />
      <p class="sh-link" data-testid="share-short-url">{sheet.url.replace(/^https?:\/\//, '')}</p>
      <input bind:this={input} readonly value={sheet.url} data-testid="share-url" aria-label={t('share.cta.copy')} />
      {#if sheet.roomCode}
        <button type="button" class="sh-go" data-testid="share-copy-code" onclick={() => copy('code')}>{copied === 'code' ? t('share.cta.copied') : t('share.room.copyCode')}</button>
      {/if}
      <button type="button" class="sh-ghost" data-testid="share-copy" onclick={() => copy('link')}>{copied === 'link' ? t('share.cta.copied') : t('share.cta.copy')}</button>
      <a class="sh-ghost sh-line" data-testid="share-line" href={lineUrl} target="_blank" rel="noopener noreferrer">{t('share.line')}</a>
      {#if canNative}
        <button type="button" class="sh-ghost" data-testid="share-native" onclick={systemShare}>{t('share.room.system')}</button>
      {/if}
    </div>
  </div>
{/if}

<style>
  .sh-scrim {
    position: fixed; inset: 0; z-index: 450; /* above LabDialog 220, FirstClearPage 230 and InviteGate 400 so a share opened from a lab win dialog is visible */
    display: grid; place-items: center;
    padding: 16px;
    background: var(--scrim);
  }
  .sh-card {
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
  .sh-head {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0 0 4px;
  }
  h2 {
    flex: 1;
    margin: 0;
    font-size: 1.15rem;
    color: var(--accent);
    text-align: left;
  }
  .sh-x {
    margin: 0;
    flex: 0 0 auto;
    min-height: 44px;
    padding: 8px 12px;
    border: 2px solid var(--border);
    background: transparent;
    color: var(--text);
    border-radius: 999px;
    font: inherit;
    font-weight: 800;
  }
  .sh-hint { margin: 0 0 12px; color: var(--text-muted); line-height: 1.4; font-size: 0.9rem; }
  .sh-code {
    margin: 0 0 12px;
    font-size: 2.2rem;
    font-weight: 800;
    letter-spacing: 0.14em;
    color: var(--text);
  }
  .sh-code.sh-room-pill {
    display: inline-block;
    margin: 2px auto 14px;
    padding: 8px 22px 8px 28px;
    border-radius: 999px;
    border: 2px solid var(--accent);
    background: color-mix(in srgb, var(--accent) 12%, var(--surface));
    color: var(--text);
    font-size: 2.4rem;
    letter-spacing: 0.22em;
    line-height: 1.2;
  }
  .sh-link { margin: 12px 0 0; font-size: 0.75rem; color: var(--accent); word-break: break-all; }
  input {
    position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0);
  }
  .sh-go, .sh-ghost { display: block; width: 100%; min-height: 44px; border-radius: 999px; font: inherit; font-weight: 800; margin-top: 8px; box-sizing: border-box; text-decoration: none; line-height: 44px; }
  .sh-go { border: 0; background: var(--accent); color: var(--accent-ink); }
  .sh-ghost { border: 2px solid var(--border); background: transparent; color: var(--text); }
</style>
