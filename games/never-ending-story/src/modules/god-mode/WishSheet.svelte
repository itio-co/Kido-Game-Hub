<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { playerAuthHeaders } from '../../lib/cloudSync';
  import { t } from '../../lib/i18n';
  import { installDialogKeyboard, readVisibleFrame, VISIBLE_FRAME_EVENT, type FrameHost } from '../minigame-core/dialogKeyboard';
  import type { InspectPage } from './inspect';
  import { sendWish, wishPayload, wishProblem, WISH_MAX_IMAGES, WISH_MAX_TEXT, type WishFailure, type WishSent } from './wish';
  import {
    addPin,
    allScreenshots,
    canAddShot,
    composeWishText,
    confirmPin,
    containedBox,
    currentShot,
    pinFromPoint,
    pinNumber,
    removePin,
    selectPin,
    selectShot,
    setDraftText,
    setPinComment,
    swipeShot,
    wishMedia,
    WISH_SWIPE_SLOP_PX,
    type WishDraft,
    type WishPin,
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
  let noteEl = $state<HTMLTextAreaElement>();
  let scrimEl = $state<HTMLDivElement>();
  let focusedPin = $state('');
  let ptr = $state<{ x: number; y: number; id: number } | null>(null);
  let dragged = $state(false);

  const shot = $derived(currentShot(draft));
  const body = $derived(composeWishText(draft.text, draft.shots));
  const problem = $derived(wishProblem(body));
  const activePin = $derived((shot?.pins.find((p) => p.id === draft.selectedPinId) ?? null) as WishPin | null);
  const pinNo = $derived(activePin ? pinNumber(draft, activePin.id) : 0);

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
    if ((event.target as HTMLElement | null)?.closest('[data-pin]')) return;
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

  function confirmActivePin(): void {
    if (!activePin) return;
    if (!activePin.confirmed && !activePin.comment.trim()) {
      onDraft(removePin(draft, activePin.id));
      return;
    }
    onDraft(confirmPin(draft, activePin.id, activePin.comment));
  }

  async function send(): Promise<void> {
    if (activePin) {
      confirmActivePin();
      return;
    }
    if (sending || problem) return;
    sending = true;
    failure = null;
    const payload = wishPayload(page, body, allScreenshots(draft));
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
    class:blank={!shot}
    data-testid="wish-sheet"
    role="dialog"
    aria-modal="true"
    aria-label={t('god.float.wish')}
  >
    {#if sent}
      <header class="top">
        <button type="button" class="round" data-testid="wish-done" onclick={onClose} aria-label={t('god.float.close')}>×</button>
        <h1 class="page-title">{t('god.float.wish')}</h1>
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
        <h1 class="page-title" data-testid="wish-title">{t('god.float.wish')}</h1>
      </header>
      {#if shot}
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
          <div class="stage">
            <img bind:this={imgEl} src={shot.src} alt={t('god.wish.shotAlt')} data-testid="wish-thumb" />
            {#each shot.pins as pin, i (pin.id)}
              <button
                type="button"
                class="pin"
                class:selected={draft.selectedPinId === pin.id}
                data-pin
                data-testid="wish-pin"
                style="left:{pin.x * 100}%;top:{pin.y * 100}%"
                aria-label={`${i + 1}. ${pin.comment || t('god.wish.pinComment')}`}
                onclick={(event) => { event.stopPropagation(); onDraft(selectPin(draft, pin.id)); }}
              ><span class="n">{i + 1}</span></button>
            {/each}
          </div>
        </div>
        {#if draft.shots.length > 1}
          <div class="dots" data-testid="wish-dots">
            {#each draft.shots as s, i (s.id)}
              <button type="button" class="dot" class:on={i === draft.index} data-testid="wish-dot" aria-label={t('god.wish.shotCount', { current: i + 1, total: draft.shots.length })} onclick={() => onDraft(selectShot(draft, i))}></button>
            {/each}
          </div>
        {/if}
        <p class="hint">{t('god.wish.tapToPin')}</p>
      {/if}
      {#if !activePin}
        <label class="postit" class:hero={!shot} data-testid="wish-note">
          <textarea
            bind:this={noteEl}
            data-testid="wish-text"
            placeholder={t('god.wish.placeholder')}
            maxlength={WISH_MAX_TEXT}
            value={draft.text}
            disabled={sending}
            oninput={(event) => onDraft(setDraftText(draft, (event.currentTarget as HTMLTextAreaElement).value))}
          ></textarea>
        </label>
      {/if}
      {#if failure}<p class="err" role="alert" data-testid="wish-error">{t(`god.wish.err.${failure}`)}</p>{/if}
      <div class="composer">
        <button type="button" class="round add" data-testid="wish-add-image" disabled={sending || !canAddShot(draft)} onclick={onAddImage} aria-label={canAddShot(draft) ? t('god.wish.addImage') : t('god.wish.maxImages', { max: WISH_MAX_IMAGES })}>+</button>
        {#if activePin}
          <textarea
            bind:this={commentEl}
            data-testid="wish-pin-comment"
            rows="1"
            placeholder={t('god.wish.pinPlaceholder', { n: pinNo })}
            maxlength={WISH_MAX_TEXT}
            value={activePin.comment}
            disabled={sending}
            oninput={(event) => {
              const el = event.currentTarget as HTMLTextAreaElement;
              onDraft(setPinComment(draft, activePin.id, el.value));
              fitComment();
            }}
          ></textarea>
          <button type="button" class="round pin-del" data-testid="wish-pin-remove" disabled={sending} aria-label={t('god.wish.removePin')} onclick={() => onDraft(removePin(draft, activePin.id))}>×</button>
        {/if}
        <button
          type="button"
          class="send"
          data-testid="wish-send"
          disabled={sending || (!activePin && !!problem)}
          onclick={send}
          aria-label={activePin ? t('god.wish.confirmPin') : (sending ? t('god.wish.sending') : t('god.wish.send'))}
        >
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
    gap: 8px;
    padding: 8px 12px;
  }
  .page-title {
    flex: 1 1 auto;
    margin: 0;
    min-width: 0;
    font-size: 1.15rem;
    font-weight: 700;
    line-height: 1.2;
    color: var(--foam);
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
  .stage img {
    display: block;
    max-width: 100cqw;
    max-height: 100cqh;
    width: auto;
    height: auto;
    object-fit: contain;
    border-radius: 16px;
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
  .pin.selected .n { box-shadow: 0 0 0 3px var(--foam); }
  .dots {
    flex: none;
    display: flex;
    justify-content: center;
    gap: 8px;
    padding: 6px 0 0;
  }
  .dot {
    width: 8px;
    height: 8px;
    padding: 0;
    min-height: 0;
    border: 0;
    border-radius: 50%;
    background: color-mix(in srgb, var(--foam) 35%, transparent);
  }
  .dot.on { background: var(--foam); }
  .hint {
    flex: none;
    margin: 4px 16px 0;
    text-align: center;
    font-size: 12px;
    color: color-mix(in srgb, var(--foam) 70%, transparent);
  }
  .postit {
    flex: none;
    display: block;
    margin: 8px 16px 4px;
    padding: 12px 14px 16px;
    border-radius: 2px;
    background: color-mix(in srgb, var(--foam) 88%, var(--cyan, var(--accent)));
    color: var(--accent-ink, var(--text));
    box-shadow:
      0 1px 0 color-mix(in srgb, var(--foam) 40%, transparent),
      2px 6px 14px color-mix(in srgb, var(--shade, black) 40%, transparent);
    transform: rotate(-1.2deg);
  }
  .postit.hero {
    flex: 1 1 auto;
    display: flex;
    margin: 24px 28px 12px;
    min-height: 200px;
    max-height: none;
    padding: 20px 18px 24px;
    transform: rotate(-1.6deg);
  }
  .postit textarea {
    display: block;
    width: 100%;
    min-height: 72px;
    max-height: 28vh;
    margin: 0;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--accent-ink, var(--text));
    font: inherit;
    font-size: 16px;
    line-height: 1.45;
    resize: none;
  }
  .postit.hero textarea {
    flex: 1 1 auto;
    min-height: 0;
    max-height: none;
    font-size: 18px;
  }
  .postit textarea:focus { outline: none; }
  .postit textarea::placeholder { color: color-mix(in srgb, var(--accent-ink, var(--text)) 45%, transparent); }
  .err { margin: 0 16px 6px; color: var(--accent); font-size: 13px; text-align: center; }
  .composer {
    flex: none;
    display: flex;
    align-items: flex-end;
    gap: 8px;
    margin: 4px 12px 12px;
    padding: 6px;
    border-radius: 999px;
    background: color-mix(in srgb, black 45%, var(--surface));
  }
  .composer .add {
    background: transparent;
    color: var(--foam);
    width: 40px;
    height: 40px;
    font-size: 28px;
    font-weight: 500;
  }
  .composer .pin-del { font-size: 22px; }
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
  .composer textarea:focus { outline: none; }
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
    .postit.hero { margin: 12px 40px 8px; }
    .postit:not(.hero) { max-height: 22vh; }
    .postit:not(.hero) textarea { max-height: 16vh; }
  }
</style>
