<script lang="ts">
  import { onMount } from 'svelte';
  import { playerAuthHeaders } from '../../lib/cloudSync';
  import { t } from '../../lib/i18n';
  import { installDialogKeyboard } from '../minigame-core/dialogKeyboard';
  import type { InspectPage } from './inspect';
  import { sendWish, stampText, wishPayload, wishProblem, WISH_MAX_TEXT, type WishFailure, type WishSent } from './wish';

  let { page, shot, onClose }: { page: InspectPage; shot: string | null; onClose: () => void } = $props();

  let text = $state('');
  let sending = $state(false);
  let failure = $state<WishFailure | null>(null);
  let sent = $state<WishSent | null>(null);

  const problem = $derived(wishProblem(text));

  onMount(() => installDialogKeyboard());

  async function send(): Promise<void> {
    if (sending || problem) return;
    sending = true;
    failure = null;
    const result = await sendWish(wishPayload(page, text, shot), fetch, playerAuthHeaders());
    sending = false;
    if (result.ok) sent = result.wish;
    else failure = result.failure;
  }
</script>

<div class="wish-scrim" data-wish-skip role="presentation">
  <div
    class="wish"
    data-testid="wish-sheet"
    data-keyboard-dialog
    role="dialog"
    aria-modal="true"
    aria-label={t('god.wish.title')}
  >
    {#if sent}
      <h2 class="title">{t('god.wish.sentTitle')}</h2>
      <p class="done" data-testid="wish-sent" role="status">{t('god.wish.sentBody', { at: stampText(sent.createdAt) })}</p>
      <p class="meta"><code data-testid="wish-sent-id">{sent.id.slice(0, 8)}</code>
        {#if sent.inspectUrl}<a href={sent.inspectUrl} data-testid="wish-sent-link">{t('god.wish.inspectLink')}</a>{/if}
      </p>
      <div class="row"><button type="button" class="primary" data-testid="wish-done" onclick={onClose}>{t('god.float.close')}</button></div>
    {:else}
      <h2 class="title">{t('god.wish.title')}</h2>
      <div class="body">
        <div class="preview">
          {#if shot}
            <img src={shot} alt={t('god.wish.shotAlt')} data-testid="wish-thumb" />
          {:else}
            <div class="noshot" data-testid="wish-noshot">{t('god.wish.noShot')}</div>
          {/if}
        </div>
        <div class="fields">
          <p class="meta">{t('god.wish.attached', { page: page.page.title || page.page.screen })}</p>
          <textarea
            data-testid="wish-text"
            placeholder={t('god.wish.placeholder')}
            maxlength={WISH_MAX_TEXT}
            bind:value={text}
            disabled={sending}
          ></textarea>
          {#if failure}<p class="err" role="alert" data-testid="wish-error">{t(`god.wish.err.${failure}`)}</p>{/if}
          <div class="row">
            <button type="button" data-testid="wish-cancel" disabled={sending} onclick={onClose}>{t('god.wish.cancel')}</button>
            <button type="button" class="primary" data-testid="wish-send" disabled={sending || !!problem} onclick={send}>{sending ? t('god.wish.sending') : t('god.wish.send')}</button>
          </div>
        </div>
      </div>
    {/if}
  </div>
</div>

<style>
  .wish-scrim {
    position: absolute;
    inset: 0;
    z-index: 90;
    display: flex;
    align-items: stretch;
    justify-content: center;
    background: var(--surface);
  }
  .wish {
    width: min(100%, 480px);
    height: 100%;
    max-height: 100%;
    overflow: auto;
    box-sizing: border-box;
    padding: 16px 14px calc(14px + env(safe-area-inset-bottom));
    background: var(--surface);
    color: var(--text);
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .title { margin: 0; font-size: 1.05rem; flex: 0 0 auto; }
  .body {
    display: flex;
    flex-direction: column;
    gap: 10px;
    flex: 1 1 auto;
    min-height: 0;
  }
  .preview { flex: 0 0 auto; min-width: 0; min-height: 0; }
  .preview img, .noshot {
    display: block;
    width: auto;
    max-width: min(100%, 220px);
    max-height: 96px;
    height: auto;
    object-fit: contain;
    object-position: left center;
    border-radius: 8px;
    border: 1px solid color-mix(in srgb, var(--foam) 30%, transparent);
    background: var(--surface);
  }
  .noshot {
    width: 160px;
    aspect-ratio: 16 / 9;
    display: grid;
    place-items: center;
    font-size: 11px;
    text-align: center;
    padding: 4px;
    box-sizing: border-box;
  }
  .fields {
    display: flex;
    flex-direction: column;
    gap: 10px;
    flex: 1 1 auto;
    min-height: 0;
  }
  .meta { margin: 0; font-size: 12px; line-height: 1.5; opacity: 0.85; word-break: break-all; flex: 0 0 auto; }
  textarea {
    flex: 1 1 auto;
    min-height: 72px;
    box-sizing: border-box;
    width: 100%;
    padding: 10px;
    border-radius: 10px;
    border: 1px solid var(--cyan, var(--border));
    background: var(--surface);
    color: inherit;
    font: inherit;
    resize: vertical;
  }
  .row { display: flex; gap: 8px; justify-content: flex-end; flex: 0 0 auto; }
  button {
    min-height: 44px;
    padding: 0 18px;
    border-radius: 10px;
    border: 1px solid var(--cyan, var(--border));
    background: var(--surface);
    color: var(--text);
    font-weight: 700;
  }
  button.primary { background: var(--surface); border-color: var(--border); }
  button:disabled { opacity: 0.5; }
  .err { margin: 0; color: var(--accent); font-size: 13px; flex: 0 0 auto; }
  .done { margin: 0; color: var(--text); }
  a { color: var(--cyan, var(--text)); }

  @media (orientation: landscape) {
    .wish {
      width: 100%;
      max-width: 100%;
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(260px, 1.15fr);
      grid-template-rows: auto minmax(0, 1fr);
      grid-template-areas:
        "preview title"
        "preview fields";
      column-gap: 16px;
      row-gap: 8px;
      padding: 12px 16px calc(12px + env(safe-area-inset-bottom));
    }
    .title { grid-area: title; }
    .body { display: contents; }
    .preview {
      grid-area: preview;
      display: flex;
      align-items: center;
      justify-content: center;
      height: 100%;
    }
    .preview img, .noshot {
      width: 100%;
      height: 100%;
      max-width: 100%;
      max-height: 100%;
      object-fit: contain;
      object-position: center;
    }
    .noshot { width: 100%; max-width: 100%; aspect-ratio: auto; }
    .fields { grid-area: fields; min-height: 0; }
    textarea { min-height: 56px; }

    .wish:global([data-keyboard-lifted]) {
      display: flex;
      flex-direction: column;
      grid-template-columns: none;
      grid-template-areas: none;
    }
    .wish:global([data-keyboard-lifted]) .body {
      display: flex;
      flex-direction: column;
      flex: 1 1 auto;
      min-height: 0;
    }
    .wish:global([data-keyboard-lifted]) .preview { display: none; }
    .wish:global([data-keyboard-lifted]) .fields { flex: 1 1 auto; }
    .wish:global([data-keyboard-lifted]) textarea { min-height: 48px; }
    .wish:global([data-keyboard-lifted="scroll"]) .meta { display: none; }
  }

  .wish:global([data-keyboard-lifted]) .preview img,
  .wish:global([data-keyboard-lifted]) .noshot { max-height: 56px; }
  .wish:global([data-keyboard-lifted]) textarea { min-height: 48px; }
  .wish:global([data-keyboard-lifted="scroll"]) .meta { display: none; }
</style>
