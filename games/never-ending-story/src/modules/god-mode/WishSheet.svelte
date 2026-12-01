<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { playerAuthHeaders } from '../../lib/cloudSync';
  import { t } from '../../lib/i18n';
  import { installDialogKeyboard, readVisibleFrame, VISIBLE_FRAME_EVENT, type FrameHost } from '../minigame-core/dialogKeyboard';
  import type { InspectPage } from './inspect';
  import { sendWish, wishPayload, wishProblem, WISH_MAX_TEXT, type WishFailure, type WishSent } from './wish';
  import {
    addPin,
    composeWishText,
    containedBox,
    currentShot,
    pinDock,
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
  let commentEl = $state<HTMLTextAreaElement>();
  let scrimEl = $state<HTMLDivElement>();
  let focusedPin = $state('');
  let ptr = $state<{ x: number; y: number; id: number } | null>(null);
  let dragged = $state(false);

  const shot = $derived(currentShot(draft));
  const body = $derived(composeWishText(draft.text, draft.shots));
  const problem = $derived(wishProblem(body));

  function syncFrame(): void {
    const el = scrimEl;
    if (!el) return;
    const frame = readVisibleFrame(window as unknown as FrameHost);
    el.style.setProperty('--wish-top', `${frame.top}px`);
    el.style.setProperty('--wish-left', `${frame.left}px`);
    el.style.setProperty('--wish-w', `${frame.width}px`);
    el.style.setProperty('--wish-h', `${frame.height}px`);
  }

  function fitComment(): void {
    const el = commentEl;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(20, el.scrollHeight)}px`;
  }

  onMount(() => {
    installDialogKeyboard();
    const vv = window.visualViewport;
    vv?.addEventListener('resize', syncFrame);
    vv?.addEventListener('scroll', syncFrame);
    window.addEventListener(VISIBLE_FRAME_EVENT, syncFrame);
    syncFrame();
    return () => {
      vv?.removeEventListener('resize', syncFrame);
      vv?.removeEventListener('scroll', syncFrame);
      window.removeEventListener(VISIBLE_FRAME_EVENT, syncFrame);
    };
  });

  $effect(() => {
    const id = draft.selectedPinId;
    if (!id) { focusedPin = ''; return; }
    if (id === focusedPin) return;
    focusedPin = id;
    void tick().then(() => { commentEl?.focus(); fitComment(); });
  });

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
    if (target?.closest('[data-pin], [data-pin-ui]')) return;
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

<div class="wish-scrim" data-wish-skip role="presentation" bind:this={scrimEl}>
  <div
    class="wish"
    data-testid="wish-sheet"
    role="dialog"
    aria-modal="true"
    aria-label={t('god.wish.title')}
  >
    {#if sent}
      <header class="top">
        <button type="button" class="round" data-testid="wish-done" onclick={onClose} aria-label={t('god.float.close')}>×</button>
      </header>
      <div class="sent">
        <h2 class="title">{t('god.wish.sentTitle')}</h2>
        <p class="done" data-testid="wish-sent" role="status">{t('god.wish.sentBody', { at: stampText(sent.createdAt) })}</p>
        <p class="meta"><code data-testid="wish-sent-id">{sent.id.slice(0, 8)}</code>
          {#if sent.inspectUrl}<a href={sent.inspectUrl} data-testid="wish-sent-link">{t('god.wish.inspectLink')}</a>{/if}
        </p>
      </div>
    {:else}
      <header class="top">
        <button type="button" class="round" data-testid="wish-cancel" disabled={sending} onclick={onClose} aria-label={t('god.wish.cancel')}>×</button>
      </header>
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
            {#each shot.pins as pin, i (pin.id)}
              {@const dock = pinDock(pin.x, pin.y)}
              <button
                type="button"
                class="pin"
                class:selected={draft.selectedPinId === pin.id}
                data-pin
                data-testid="wish-pin"
                style="left:{pin.x * 100}%;top:{pin.y * 100}%"
                aria-label={`${i + 1}. ${pin.comment || t('god.wish.pinComment')}`}
                onclick={(event) => { event.stopPropagation(); onDraft({ ...draft, selectedPinId: pin.id }); }}
              ><span class="n">{i + 1}</span></button>
              {#if draft.selectedPinId === pin.id}
                <div
                  class="pin-bubble"
                  role="group"
                  data-pin-ui
                  data-side={dock.side}
                  data-align={dock.align}
                  data-testid="wish-pin-bubble"
                  style="--pin-x:{pin.x * 100}%;--pin-y:{pin.y * 100}%"
                  onpointerdown={(event) => event.stopPropagation()}
                >
                  <textarea
                    bind:this={commentEl}
                    data-testid="wish-pin-comment"
                    rows="1"
                    placeholder={t('god.wish.pinComment')}
                    maxlength={WISH_MAX_TEXT}
                    value={pin.comment}
                    disabled={sending}
                    oninput={(event) => {
                      const el = event.currentTarget as HTMLTextAreaElement;
                      onDraft(setPinComment(draft, pin.id, el.value));
                      fitComment();
                    }}
                  ></textarea>
                  <button type="button" class="pin-x" data-testid="wish-pin-remove" disabled={sending} aria-label={t('god.wish.removePin')} onclick={() => onDraft(removePin(draft, pin.id))}>×</button>
                </div>
              {:else if pin.comment.trim()}
                <button
                  type="button"
                  class="pin-label"
                  data-pin-ui
                  data-side={dock.side}
                  data-align={dock.align}
                  data-testid="wish-pin-label"
                  style="--pin-x:{pin.x * 100}%;--pin-y:{pin.y * 100}%"
                  onclick={(event) => { event.stopPropagation(); onDraft({ ...draft, selectedPinId: pin.id }); }}
                >{pin.comment}</button>
              {/if}
            {/each}
          </div>
        {:else}
          <div class="noshot" data-testid="wish-noshot">{t('god.wish.noShot')}</div>
        {/if}
      </div>
      {#if draft.shots.length > 1}
        <div class="dots" data-testid="wish-dots">
          {#each draft.shots as s, i (s.id)}
            <button type="button" class="dot" class:on={i === draft.index} data-testid="wish-dot" aria-label={t('god.wish.shotCount', { current: i + 1, total: draft.shots.length })} onclick={() => onDraft(selectShot(draft, i))}></button>
          {/each}
        </div>
      {/if}
      <p class="hint">{t('god.wish.tapToPin')}</p>
      {#if failure}<p class="err" role="alert" data-testid="wish-error">{t(`god.wish.err.${failure}`)}</p>{/if}
      <div class="composer">
        <button type="button" class="round add" data-testid="wish-add-image" disabled={sending} onclick={onAddImage} aria-label={t('god.wish.addImage')}>
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
            <rect x="3" y="5" width="18" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="2"></rect>
            <circle cx="8.5" cy="10" r="1.5" fill="currentColor"></circle>
            <path d="M7 17l4-4 3 3 2-2 4 4" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"></path>
          </svg>
        </button>
        <textarea
          data-testid="wish-text"
          placeholder={t('god.wish.placeholder')}
          maxlength={WISH_MAX_TEXT}
          rows="1"
          value={draft.text}
          disabled={sending}
          oninput={(event) => onDraft(setDraftText(draft, (event.currentTarget as HTMLTextAreaElement).value))}
        ></textarea>
        <button type="button" class="send" data-testid="wish-send" disabled={sending || !!problem} onclick={send} aria-label={sending ? t('god.wish.sending') : t('god.wish.send')}>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path d="M4 12h13M14 6l7 6-7 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"></path>
          </svg>
        </button>
      </div>
    {/if}
  </div>
</div>

<style>
  .wish-scrim {
    position: absolute;
    z-index: 90;
    inset: 0;
    overflow: hidden;
    background: color-mix(in srgb, black 86%, var(--surface));
  }
  .wish {
    position: absolute;
    top: var(--wish-top, 0px);
    left: var(--wish-left, 0px);
    width: var(--wish-w, 100%);
    height: var(--wish-h, 100%);
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    color: var(--foam);
    padding: 0 0 env(safe-area-inset-bottom);
  }
  .top {
    flex: none;
    display: flex;
    align-items: center;
    padding: 8px 12px;
  }
  .round {
    width: 40px;
    height: 40px;
    min-height: 0;
    padding: 0;
    border-radius: 50%;
    border: 0;
    background: color-mix(in srgb, black 35%, var(--surface));
    color: var(--foam);
    font-size: 22px;
    line-height: 1;
    display: grid;
    place-items: center;
  }
  .round:disabled, .send:disabled, .add:disabled { opacity: 0.45; }
  .carousel {
    flex: 1 1 auto;
    min-height: 0;
    min-width: 0;
    width: 100%;
    display: grid;
    place-items: center;
    touch-action: none;
    padding: 0 16px;
    container-type: size;
  }
  .stage {
    position: relative;
    width: fit-content;
    max-width: 100%;
    max-height: 100%;
  }
  .stage img, .noshot {
    display: block;
    max-width: 100cqw;
    max-height: 100cqh;
    width: auto;
    height: auto;
    object-fit: contain;
    border-radius: 16px;
  }
  .noshot {
    width: min(100%, 320px);
    aspect-ratio: 16 / 9;
    display: grid;
    place-items: center;
    text-align: center;
    padding: 12px;
    font-size: 13px;
    color: color-mix(in srgb, var(--foam) 65%, transparent);
    background: color-mix(in srgb, black 40%, var(--surface));
  }
  .pin {
    position: absolute;
    left: 0;
    top: 0;
    z-index: 2;
    width: 28px;
    height: 34px;
    min-height: 0;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--surface);
    transform: translate(-50%, -100%);
    filter: drop-shadow(0 1px 2px color-mix(in srgb, black 45%, transparent));
  }
  .pin .n {
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    border-radius: 50%;
    background: var(--cyan, var(--accent));
    color: var(--surface);
    font-size: 12px;
    font-weight: 800;
    line-height: 1;
  }
  .pin::after {
    content: '';
    position: absolute;
    left: 50%;
    bottom: 1px;
    width: 8px;
    height: 8px;
    background: var(--cyan, var(--accent));
    transform: translateX(-50%) rotate(45deg);
    border-radius: 0 0 2px 0;
  }
  .pin.selected .n { box-shadow: 0 0 0 2px var(--foam); }
  .pin-bubble, .pin-label {
    position: absolute;
    z-index: 3;
    box-sizing: border-box;
  }
  .pin-bubble[data-side="right"], .pin-label[data-side="right"] {
    left: var(--pin-x);
    margin-left: 10px;
    right: 8px;
    max-width: 160px;
  }
  .pin-bubble[data-side="left"], .pin-label[data-side="left"] {
    left: 8px;
    right: calc(100% - var(--pin-x));
    margin-right: 10px;
    max-width: 160px;
  }
  .pin-bubble[data-align="above"], .pin-label[data-align="above"] {
    top: auto;
    bottom: calc(100% - var(--pin-y));
    margin-bottom: 10px;
  }
  .pin-bubble[data-align="below"], .pin-label[data-align="below"] {
    top: var(--pin-y);
    margin-top: 10px;
  }
  .pin-bubble, .pin-label {
    display: flex;
    align-items: center;
    gap: 4px;
    width: max-content;
    max-width: min(160px, calc(100% - 16px));
    padding: 6px 8px;
    border: 0;
    border-radius: 12px;
    background: var(--surface);
    color: var(--text);
    box-shadow: 0 2px 10px color-mix(in srgb, black 35%, transparent);
  }
  .pin-bubble textarea, .pin-label {
    margin: 0;
    padding: 0;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    font-size: 13px;
    line-height: 1.3;
    resize: none;
    min-height: 20px;
    width: 11ch;
    max-width: 132px;
    field-sizing: content;
    outline: none;
    box-shadow: none;
    -webkit-appearance: none;
    appearance: none;
  }
  .pin-x {
    flex: none;
    width: 22px;
    height: 22px;
    min-height: 0;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: transparent;
    color: var(--text);
    font-size: 16px;
    line-height: 1;
  }
  .pin-label {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: 600;
    text-align: left;
  }
  .dots { flex: none; display: flex; gap: 6px; justify-content: center; padding: 6px 0 0; }
  .dot { width: 7px; height: 7px; min-height: 0; padding: 0; border-radius: 50%; background: var(--foam); opacity: 0.35; border: 0; }
  .dot.on { opacity: 1; }
  .hint, .meta, .done {
    flex: none;
    margin: 0;
    padding: 8px 20px 6px;
    text-align: center;
    font-size: 14px;
    line-height: 1.4;
    color: color-mix(in srgb, var(--foam) 62%, transparent);
  }
  .err { margin: 0 16px 6px; color: var(--accent); font-size: 13px; text-align: center; }
  .composer {
    flex: none;
    display: flex;
    align-items: flex-end;
    gap: 8px;
    margin: 4px 12px 12px;
    padding: 6px 6px 6px 6px;
    border-radius: 999px;
    background: color-mix(in srgb, black 45%, var(--surface));
  }
  .composer .add { background: transparent; color: var(--foam); width: 40px; height: 40px; }
  .composer textarea {
    flex: 1 1 auto;
    min-width: 0;
    min-height: 28px;
    max-height: 72px;
    margin: 0;
    padding: 8px 4px;
    border: 0;
    background: transparent;
    color: var(--foam);
    font: inherit;
    font-size: 15px;
    line-height: 1.35;
    resize: none;
  }
  .composer textarea:focus, .pin-bubble textarea:focus { outline: none; }
  .composer textarea::placeholder { color: color-mix(in srgb, var(--foam) 55%, transparent); }
  .send {
    flex: none;
    width: 40px;
    height: 40px;
    min-height: 0;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: var(--foam);
    color: var(--text);
    display: grid;
    place-items: center;
  }
  .sent { flex: 1; display: flex; flex-direction: column; justify-content: center; gap: 10px; padding: 24px; text-align: center; }
  .title { margin: 0; font-size: 1.1rem; color: var(--foam); }
  .sent .meta, .sent .done { color: var(--foam); }
  a { color: var(--cyan, var(--foam)); }

  @media (orientation: landscape) {
    .carousel { padding: 0 12px; }
    .hint { padding: 4px 16px; font-size: 13px; }
    .composer { margin: 2px 12px 8px; }
  }
</style>
