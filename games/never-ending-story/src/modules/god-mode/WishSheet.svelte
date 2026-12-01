<script lang="ts">
  import { onMount } from 'svelte';
  import { playerAuthHeaders } from '../../lib/cloudSync';
  import { t } from '../../lib/i18n';
  import { installDialogKeyboard } from '../minigame-core/dialogKeyboard';
  import type { InspectPage } from './inspect';
  import { sendWish, wishPayload, wishProblem, WISH_MAX_TEXT, type WishFailure, type WishSent } from './wish';
  import WishList from './WishList.svelte';
  import {
    addPin,
    composeWishText,
    containedBox,
    currentShot,
    pinFromPoint,
    primaryScreenshot,
    removePin,
    selectShot,
    setDraftText,
    setPinComment,
    swipeShot,
    wishMedia,
    WISH_SWIPE_SLOP_PX,
    type WishDraft,
  } from './wishDraft';
  import { stampText } from './wish';

  let {
    page,
    draft,
    onDraft,
    onAddImage,
    onClose,
  }: {
    page: InspectPage;
    draft: WishDraft;
    onDraft: (next: WishDraft) => void;
    onAddImage: () => void;
    onClose: () => void;
  } = $props();

  let sending = $state(false);
  let failure = $state<WishFailure | null>(null);
  let sent = $state<WishSent | null>(null);
  let imgEl = $state<HTMLImageElement>();
  let ptr = $state<{ x: number; y: number; id: number } | null>(null);
  let dragged = $state(false);

  const shot = $derived(currentShot(draft));
  const body = $derived(composeWishText(draft.text, draft.shots));
  const problem = $derived(wishProblem(body));

  onMount(() => installDialogKeyboard());

  function onPtrDown(event: PointerEvent): void {
    if (event.button !== 0) return;
    ptr = { x: event.clientX, y: event.clientY, id: event.pointerId };
    dragged = false;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }

  function onPtrMove(event: PointerEvent): void {
    if (!ptr || event.pointerId !== ptr.id) return;
    if (Math.hypot(event.clientX - ptr.x, event.clientY - ptr.y) >= WISH_SWIPE_SLOP_PX) dragged = true;
  }

  function onPtrUp(event: PointerEvent): void {
    if (!ptr || event.pointerId !== ptr.id) return;
    const start = ptr;
    ptr = null;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) >= WISH_SWIPE_SLOP_PX && Math.abs(dx) > Math.abs(dy)) {
      onDraft(swipeShot(draft, dx));
      return;
    }
    if (dragged) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest('[data-pin]')) return;
    if (!imgEl || !shot) return;
    const frame = imgEl.getBoundingClientRect();
    const box = containedBox(frame, { width: imgEl.naturalWidth, height: imgEl.naturalHeight });
    const at = pinFromPoint(box, event.clientX, event.clientY);
    if (at) onDraft(addPin(draft, at.x, at.y));
  }

  async function send(): Promise<void> {
    if (sending || problem) return;
    sending = true;
    failure = null;
    const payload = wishPayload(page, body, primaryScreenshot(draft));
    payload.state = { ...payload.state, wishMedia: wishMedia(draft) };
    const result = await sendWish(payload, fetch, playerAuthHeaders());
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
      <div class="body">
        <h2 class="title">{t('god.wish.title')}</h2>
        <div class="preview">
          <div
            class="carousel"
            data-testid="wish-carousel"
            role="group"
            aria-label={t('god.wish.shotAlt')}
            onpointerdown={onPtrDown}
            onpointermove={onPtrMove}
            onpointerup={onPtrUp}
            onpointercancel={() => (ptr = null)}
          >
            {#if shot}
              <div class="stage">
                <img bind:this={imgEl} src={shot.src} alt={t('god.wish.shotAlt')} data-testid="wish-thumb" />
                {#each shot.pins as pin (pin.id)}
                  <button
                    type="button"
                    class="pin"
                    class:selected={draft.selectedPinId === pin.id}
                    data-pin
                    data-testid="wish-pin"
                    style="left:{pin.x * 100}%;top:{pin.y * 100}%"
                    aria-label={pin.comment || t('god.wish.pinComment')}
                    onclick={(event) => { event.stopPropagation(); onDraft({ ...draft, selectedPinId: pin.id }); }}
                  ></button>
                {/each}
              </div>
            {:else}
              <div class="noshot" data-testid="wish-noshot">{t('god.wish.noShot')}</div>
            {/if}
          </div>
          {#if draft.shots.length > 1}
            <p class="meta count" data-testid="wish-shot-count">{t('god.wish.shotCount', { current: draft.index + 1, total: draft.shots.length })}</p>
            <div class="dots" data-testid="wish-dots">
              {#each draft.shots as s, i (s.id)}
                <button type="button" class="dot" class:on={i === draft.index} data-testid="wish-dot" aria-label={t('god.wish.shotCount', { current: i + 1, total: draft.shots.length })} onclick={() => onDraft(selectShot(draft, i))}></button>
              {/each}
            </div>
          {/if}
          {#if draft.selectedPinId}
            {@const pin = shot?.pins.find((p) => p.id === draft.selectedPinId)}
            {#if pin}
              <textarea
                data-testid="wish-pin-comment"
                placeholder={t('god.wish.pinComment')}
                maxlength={WISH_MAX_TEXT}
                value={pin.comment}
                disabled={sending}
                oninput={(event) => onDraft(setPinComment(draft, pin.id, (event.currentTarget as HTMLTextAreaElement).value))}
              ></textarea>
              <button type="button" data-testid="wish-pin-remove" disabled={sending} onclick={() => onDraft(removePin(draft, pin.id))}>{t('god.wish.removePin')}</button>
            {/if}
          {/if}
          <button type="button" data-testid="wish-add-image" disabled={sending} onclick={onAddImage}>{t('god.wish.addImage')}</button>
        </div>
        <div class="fields">
          <p class="meta">{t('god.wish.attached', { page: page.page.title || page.page.screen })}</p>
          <textarea
            data-testid="wish-text"
            placeholder={t('god.wish.placeholder')}
            maxlength={WISH_MAX_TEXT}
            value={draft.text}
            disabled={sending}
            oninput={(event) => onDraft(setDraftText(draft, (event.currentTarget as HTMLTextAreaElement).value))}
          ></textarea>
          {#if failure}<p class="err" role="alert" data-testid="wish-error">{t(`god.wish.err.${failure}`)}</p>{/if}
          <div class="row">
            <button type="button" data-testid="wish-cancel" disabled={sending} onclick={onClose}>{t('god.wish.cancel')}</button>
            <button type="button" class="primary" data-testid="wish-send" disabled={sending || !!problem} onclick={send}>{sending ? t('god.wish.sending') : t('god.wish.send')}</button>
          </div>
        </div>
      </div>
      <div class="groups" data-testid="wish-groups">
        <WishList embedded />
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
    flex: 0 0 auto;
    min-height: 0;
  }
  .preview { flex: 0 0 auto; min-width: 0; min-height: 0; display: flex; flex-direction: column; gap: 8px; }
  .carousel { touch-action: pan-y; }
  .stage { position: relative; display: inline-block; max-width: 100%; }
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
  .pin {
    position: absolute;
    width: 18px;
    height: 18px;
    padding: 0;
    min-height: 0;
    border-radius: 50% 50% 50% 0;
    transform: translate(-50%, -100%) rotate(-45deg);
    background: var(--cyan, var(--accent));
    border: 2px solid var(--surface);
    box-shadow: 0 0 0 1px var(--cyan, var(--border));
  }
  .pin.selected { width: 22px; height: 22px; }
  .dots { display: flex; gap: 6px; justify-content: center; }
  .dot { width: 8px; height: 8px; min-height: 0; padding: 0; border-radius: 50%; background: var(--text); opacity: 0.3; border: 0; }
  .dot.on { opacity: 1; }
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
  .groups { flex: 0 0 auto; min-width: 0; }

  @media (orientation: landscape) {
    .wish {
      width: 100%;
      max-width: 100%;
      display: flex;
      flex-direction: column;
      padding: 12px 16px calc(12px + env(safe-area-inset-bottom));
    }
    .body {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(260px, 1.15fr);
      grid-template-rows: auto auto;
      grid-template-areas:
        "preview title"
        "preview fields";
      column-gap: 16px;
      row-gap: 8px;
      flex: 0 0 auto;
      width: 100%;
    }
    .title { grid-area: title; }
    .preview {
      grid-area: preview;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: flex-start;
      height: auto;
      min-height: 0;
    }
    .carousel { width: 100%; display: flex; align-items: center; justify-content: center; }
    .preview img, .noshot {
      width: auto;
      height: auto;
      max-width: 100%;
      max-height: min(200px, 50dvh);
      object-fit: contain;
      object-position: center;
    }
    .noshot { width: 100%; max-width: 100%; aspect-ratio: auto; }
    .stage { max-width: 100%; max-height: min(200px, 50dvh); }
    .fields { grid-area: fields; min-height: 0; }
    .groups { width: 100%; flex: 0 0 auto; }
    textarea { min-height: 56px; }

    .wish:global([data-keyboard-lifted]) .body {
      display: flex;
      flex-direction: column;
      flex: 1 1 auto;
      min-height: 0;
    }
    .wish:global([data-keyboard-lifted]) .preview { display: none; }
    .wish:global([data-keyboard-lifted]) .groups { display: none; }
    .wish:global([data-keyboard-lifted]) .fields { flex: 1 1 auto; }
    .wish:global([data-keyboard-lifted]) textarea { min-height: 48px; }
    .wish:global([data-keyboard-lifted="scroll"]) .meta { display: none; }
  }

  .wish:global([data-keyboard-lifted]) .preview img,
  .wish:global([data-keyboard-lifted]) .noshot { max-height: 56px; }
  .wish:global([data-keyboard-lifted]) textarea { min-height: 48px; }
  .wish:global([data-keyboard-lifted="scroll"]) .meta { display: none; }
</style>
