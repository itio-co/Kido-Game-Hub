<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { playerAuthHeaders } from '../../lib/cloudSync';
  import { t } from '../../lib/i18n';
  import { installDialogKeyboard, readVisibleFrame, VISIBLE_FRAME_EVENT, type FrameHost } from '../minigame-core/dialogKeyboard';
  import type { InspectPage } from './inspect';
  import { sendWish, wishPayload, wishProblem, WISH_MAX_IMAGES, WISH_MAX_TEXT, type WishFailure, type WishSent } from './wish';
  import {
    addPin,
    addStroke,
    appendShot,
    canAddShot,
    clearMarks,
    composeWishText,
    confirmPin,
    containedBox,
    currentShot,
    draftHasContent,
    emptyDraft,
    hasMarks,
    pinFromPoint,
    pinNumber,
    pinOffset,
    removePin,
    removeShot,
    selectPin,
    selectShot,
    setDraftText,
    setPinComment,
    settlePin,
    strokesOf,
    swipeShot,
    wishMedia,
    WISH_SWIPE_SLOP_PX,
    type WishDraft,
    type WishPin,
    type WishShot,
    type WishStroke,
  } from './wishDraft';
  import { clearWishDraft, saveWishDraft } from './wishDraftStore';
  import { flattenInk } from './wishInk';
  import { stampText } from './wish';
  import { fileToShot, isImageFile } from './pickImage';
  import { canGoBack, canGoNext, frameWithin, goToStep, nextStep, prevStep, reviewPins, stepOf, stepPips } from './wishWizard';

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
  let fileEl = $state<HTMLInputElement>();
  let attachOpen = $state(false);
  let photoError = $state(false);
  let focusedPin = $state('');
  let ptr = $state<{ x: number; y: number; id: number } | null>(null);
  let dragged = $state(false);
  /** Tag tool: drop numbered pins or draw with the pen. */
  let tool = $state<'pin' | 'pen'>('pin');
  /** The pen stroke being drawn right now (0..1 points), shown live and added to the photo on release. */
  let live = $state<[number, number][] | null>(null);
  let saveTimer: ReturnType<typeof setTimeout> | undefined;

  const shot = $derived(currentShot(draft));
  const body = $derived(composeWishText(draft.text, draft.shots));
  const problem = $derived(wishProblem(body));
  const activePin = $derived((shot?.pins.find((p) => p.id === draft.selectedPinId) ?? null) as WishPin | null);
  const pinNo = $derived(activePin ? pinNumber(draft, activePin.id) : 0);
  const step = $derived(stepOf(draft));
  const pips = $derived(stepPips(draft));
  const notes = $derived(reviewPins(draft));
  const marked = $derived(hasMarks(draft));
  const hasDraft = $derived(draftHasContent(draft));

  function strokePoints(stroke: { points: [number, number][] }): string {
    return stroke.points.map(([x, y]) => `${x},${y}`).join(' ');
  }

  function syncFrame(): void {
    const el = scrimEl;
    if (!el) return;
    const host = el.getBoundingClientRect();
    const frame = host.width > 0 && host.height > 0
      ? frameWithin(readVisibleFrame(window as unknown as FrameHost), { top: host.top, left: host.left, width: host.width, height: host.height })
      : readVisibleFrame(window as unknown as FrameHost);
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
      flushDraft();
    };
  });

  /** Keep the draft on this device while it is being written (a short pause after the last edit). */
  function flushDraft(): void {
    clearTimeout(saveTimer);
    saveTimer = undefined;
    if (!sent) saveWishDraft(draft);
  }

  $effect(() => {
    void draft;
    if (sent) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flushDraft, 400);
  });

  function discardDraft(): void {
    clearTimeout(saveTimer);
    saveTimer = undefined;
    clearWishDraft();
    tool = 'pin';
    live = null;
    onDraft(emptyDraft());
  }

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
    if (tool === 'pen' && imgEl && shot) {
      const at = pinFromPoint(imageBox(), event.clientX, event.clientY);
      live = at ? [[at.x, at.y]] : null;
    }
  }

  function imageBox() {
    const frame = imgEl!.getBoundingClientRect();
    return containedBox(frame, { width: imgEl!.naturalWidth, height: imgEl!.naturalHeight });
  }

  function onPtrMove(event: PointerEvent): void {
    if (!ptr || event.pointerId !== ptr.id) return;
    if (live && imgEl) {
      const box = imageBox();
      if (box.width > 0 && box.height > 0) {
        const x = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
        const y = Math.min(1, Math.max(0, (event.clientY - box.top) / box.height));
        live = [...live, [x, y]];
      }
      return;
    }
    if (Math.hypot(event.clientX - ptr.x, event.clientY - ptr.y) >= WISH_SWIPE_SLOP_PX) dragged = true;
  }

  function onPtrUp(event: PointerEvent): void {
    if (!ptr || event.pointerId !== ptr.id) return;
    const start = ptr;
    ptr = null;
    if (tool === 'pen') {
      const points = live;
      live = null;
      if (points && points.length > 0) onDraft(addStroke(draft, points));
      return;
    }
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

  function pickCapture(): void {
    attachOpen = false;
    photoError = false;
    onAddImage();
  }

  function pickFile(): void {
    attachOpen = false;
    fileEl?.click();
  }

  async function onFile(event: Event): Promise<void> {
    const input = event.currentTarget as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';
    photoError = false;
    for (const file of files) {
      if (!canAddShot(draft)) break;
      const src = isImageFile(file) ? await fileToShot(file) : null;
      if (src) onDraft(appendShot(draft, src));
      else photoError = true;
    }
  }

  /** The pen colour as a resolved CSS colour (theme token), for drawing it into the sent image. */
  function inkColor(): string {
    const probe = document.createElement('span');
    probe.style.color = 'var(--cyan, var(--accent))';
    scrimEl?.appendChild(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color || 'red';
  }

  async function send(): Promise<void> {
    if (sending || problem) return;
    sending = true;
    failure = null;
    const color = inkColor();
    const images = await Promise.all(draft.shots.map((s) => flattenInk(s.src, strokesOf(s), color)));
    const payload = wishPayload(page, body, images);
    payload.state = { ...payload.state, wishMedia: wishMedia(draft) };
    const result = await sendWish(payload, fetch, playerAuthHeaders());
    sending = false;
    if (result.ok) {
      sent = result.wish;
      clearTimeout(saveTimer);
      clearWishDraft();
    } else failure = result.failure;
  }
</script>

{#snippet photoCard(s: WishShot, i: number, testid?: string)}
  <div class="wz-mini">
    <img src={s.src} alt={t('god.wish.shotCount', { current: i + 1, total: draft.shots.length })} data-testid={testid} />
    {#if strokesOf(s).length > 0}
      <svg class="wz-ink" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
        {#each strokesOf(s) as stroke (stroke.id)}<polyline points={strokePoints(stroke)}></polyline>{/each}
      </svg>
    {/if}
    {#each s.pins as pin, j (pin.id)}
      <span class="wz-mini-pin" style="left:{pin.x * 100}%;top:{pin.y * 100}%">{pinOffset(draft, i) + j + 1}</span>
    {/each}
  </div>
{/snippet}

<div class="wz-scrim" data-wish-skip role="presentation" bind:this={scrimEl}>
  <div
    class="wz-sheet"
    data-testid="wish-sheet"
    data-step={sent ? 'sent' : step}
    role="dialog"
    aria-modal="true"
    aria-label={t('god.float.wish')}
  >
    <header class="wz-top">
      <h1 class="wz-title" data-testid="wish-title">{t('god.float.wish')}</h1>
      {#if sent}
        <button type="button" class="wz-round" data-testid="wish-done" onclick={onClose} aria-label={t('god.float.close')}>×</button>
      {:else}
        <button type="button" class="wz-round" data-testid="wish-cancel" disabled={sending} onclick={onClose} aria-label={t('god.wish.cancel')}>×</button>
      {/if}
    </header>

    {#if sent}
      <div class="wz-sent">
        <h2 class="wz-h2">{t('god.wish.sentTitle')}</h2>
        <p class="wz-done" data-testid="wish-sent" role="status">{t('god.wish.sentBody', { at: stampText(sent.createdAt) })}</p>
        <p class="wz-meta"><code data-testid="wish-sent-id">{sent.number != null ? `#${sent.number}` : sent.id.slice(0, 8)}</code></p>
      </div>
    {:else}
      <ol class="wz-steps" data-testid="wish-steps" aria-label={t('god.wish.steps')}>
        {#each pips as pip (pip.id)}
          <li
            class="wz-pip wz-pip-{pip.state}"
            data-testid="wish-step-{pip.n}"
            data-state={pip.state}
            aria-current={pip.state === 'current' ? 'step' : undefined}
          ><span class="wz-pip-n">{pip.n}</span><span class="wz-pip-l">{t(`god.wish.step.${pip.id}`)}</span></li>
        {/each}
      </ol>

      {#if step === 'write'}
        <div class="wz-body" data-testid="wish-step-write">
          <label class="wz-paper" data-testid="wish-note">
            <textarea
              bind:this={noteEl}
              data-testid="wish-text"
              rows="4"
              placeholder={t('god.wish.placeholder')}
              maxlength={WISH_MAX_TEXT}
              value={draft.text}
              disabled={sending}
              oninput={(event) => onDraft(setDraftText(draft, (event.currentTarget as HTMLTextAreaElement).value))}
            ></textarea>
          </label>

          <button
            type="button"
            class="wz-attach"
            data-testid="wish-add-image"
            aria-expanded={attachOpen}
            disabled={sending || !canAddShot(draft)}
            onclick={() => (attachOpen = !attachOpen)}
          >
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
              <rect x="3" y="5" width="18" height="14" rx="3" fill="none" stroke="currentColor" stroke-width="2"></rect>
              <circle cx="9" cy="10" r="1.6" fill="currentColor"></circle>
              <path d="M4 17l5-5 4 4 3-3 4 4" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"></path>
            </svg>
            <span>{draft.shots.length > 0 ? t('god.wish.attachCount', { n: draft.shots.length, max: WISH_MAX_IMAGES }) : t('god.wish.attach')}</span>
          </button>
          {#if attachOpen}
            <div class="wz-attach-options" data-testid="wish-attach-options">
              <button type="button" class="wz-chip" data-testid="wish-attach-capture" onclick={pickCapture}>{t('god.wish.attachCapture')}</button>
              <button type="button" class="wz-chip" data-testid="wish-attach-file" onclick={pickFile}>{t('god.wish.attachFile')}</button>
            </div>
          {/if}
          <input bind:this={fileEl} class="wz-file" type="file" accept="image/*" multiple data-testid="wish-file" onchange={onFile} tabindex="-1" aria-hidden="true" />
          {#if photoError}<p class="wz-err" role="alert" data-testid="wish-photo-error">{t('god.wish.err.photo')}</p>{/if}

          {#if draft.shots.length > 0}
            <ul class="wz-photos" data-testid="wish-photos">
              {#each draft.shots as s, i (s.id)}
                <li class="wz-photo">
                  {@render photoCard(s, i, 'wish-photo')}
                  <button type="button" class="wz-photo-x" data-testid="wish-photo-remove" disabled={sending} aria-label={t('god.wish.removePhoto')} onclick={() => onDraft(removeShot(draft, i))}>×</button>
                </li>
              {/each}
            </ul>
          {/if}
          {#if hasDraft}
            <p class="wz-draft" data-testid="wish-draft-note">
              <span>{t('god.wish.draftSaved')}</span>
              <button type="button" class="wz-link" data-testid="wish-draft-discard" disabled={sending} onclick={discardDraft}>{t('god.wish.draftDiscard')}</button>
            </p>
          {/if}
        </div>
      {:else if step === 'tag' && shot}
        <div class="wz-body wz-body-tag" data-testid="wish-step-tag">
          <p class="wz-lead">{t('god.wish.tagTitle')}</p>
          <div
            class="wz-carousel"
            data-testid="wish-carousel"
            role="group"
            aria-label={t('god.wish.shotAlt')}
            onpointerdown={onPtrDown}
            onpointermove={onPtrMove}
            onpointerup={onPtrUp}
            onpointercancel={() => { ptr = null; live = null; }}
          >
            <div class="wz-stage">
              <img bind:this={imgEl} src={shot.src} alt={t('god.wish.shotAlt')} data-testid="wish-thumb" draggable="false" />
              <svg class="wz-ink" data-testid="wish-ink" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
                {#each strokesOf(shot) as stroke (stroke.id)}<polyline data-testid="wish-stroke" points={strokePoints(stroke)}></polyline>{/each}
                {#if live}<polyline points={strokePoints({ points: live })}></polyline>{/if}
              </svg>
              {#each shot.pins as pin, i (pin.id)}
                <button
                  type="button"
                  class="wz-pin"
                  class:wz-pin-selected={draft.selectedPinId === pin.id}
                  data-pin
                  data-testid="wish-pin"
                  style="left:{pin.x * 100}%;top:{pin.y * 100}%"
                  aria-label={`${pinOffset(draft, draft.index) + i + 1}. ${pin.comment || t('god.wish.pinComment')}`}
                  onclick={(event) => { event.stopPropagation(); onDraft(selectPin(draft, pin.id)); }}
                ><span class="wz-pin-n">{pinOffset(draft, draft.index) + i + 1}</span></button>
              {/each}
            </div>
          </div>
          {#if draft.shots.length > 1}
            <div class="wz-dots" data-testid="wish-dots">
              {#each draft.shots as s, i (s.id)}
                <button type="button" class="wz-dot" class:wz-dot-on={i === draft.index} data-testid="wish-dot" aria-label={t('god.wish.shotCount', { current: i + 1, total: draft.shots.length })} onclick={() => onDraft(selectShot(draft, i))}></button>
              {/each}
            </div>
          {/if}
          <div class="wz-tools" data-testid="wish-tools" role="toolbar" aria-label={t('god.wish.tools')}>
            <button type="button" class="wz-tool" class:wz-tool-on={tool === 'pin'} aria-pressed={tool === 'pin'} data-testid="wish-tool-pin" disabled={sending} onclick={() => (tool = 'pin')}>
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 21s-6-5.6-6-10a6 6 0 0 1 12 0c0 4.4-6 10-6 10z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"></path><circle cx="12" cy="11" r="2" fill="currentColor"></circle></svg>
              <span>{t('god.wish.toolPin')}</span>
            </button>
            <button type="button" class="wz-tool" class:wz-tool-on={tool === 'pen'} aria-pressed={tool === 'pen'} data-testid="wish-tool-pen" disabled={sending} onclick={() => { tool = 'pen'; onDraft(settlePin(draft)); }}>
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 20l1-4L16.5 4.5a2 2 0 0 1 3 3L8 19l-4 1z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"></path></svg>
              <span>{t('god.wish.toolPen')}</span>
            </button>
            <button type="button" class="wz-tool wz-tool-clear" data-testid="wish-clear" disabled={sending || !marked} onclick={() => onDraft(clearMarks(draft))}>
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></path></svg>
              <span>{t('god.wish.clear')}</span>
            </button>
          </div>
          {#if activePin}
            <div class="wz-pin-editor" data-testid="wish-pin-editor">
              <span class="wz-pin-badge" aria-hidden="true">{pinNo}</span>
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
              <button type="button" class="wz-round wz-small" data-testid="wish-pin-remove" disabled={sending} aria-label={t('god.wish.removePin')} onclick={() => onDraft(removePin(draft, activePin.id))}>
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></path></svg>
              </button>
              <button type="button" class="wz-chip wz-chip-solid" data-testid="wish-pin-done" disabled={sending} onclick={confirmActivePin}>{t('god.wish.pinDone')}</button>
            </div>
          {:else}
            <p class="wz-hint" data-testid="wish-tag-hint">{tool === 'pen' ? t('god.wish.penHint') : shot.pins.length > 0 ? `${t('god.wish.pinsCount', { n: shot.pins.length })} · ${t('god.wish.tapToPin')}` : t('god.wish.tagHint')}</p>
          {/if}
        </div>
      {:else}
        <div class="wz-body wz-review" data-testid="wish-review">
          <h2 class="wz-h2">{t('god.wish.reviewTitle')}</h2>
          <section class="wz-card">
            <header class="wz-card-head">
              <h3>{t('god.wish.reviewText')}</h3>
              <button type="button" class="wz-link" data-testid="wish-review-edit-text" disabled={sending} onclick={() => onDraft(goToStep(draft, 'write'))}>{t('god.wish.reviewEdit')}</button>
            </header>
            <p class="wz-review-text" data-testid="wish-review-text">{draft.text.trim()}</p>
          </section>
          {#if draft.shots.length > 0}
            <section class="wz-card">
              <header class="wz-card-head">
                <h3>{t('god.wish.reviewPhotos')}</h3>
                <button type="button" class="wz-link" data-testid="wish-review-edit-photos" disabled={sending} onclick={() => onDraft(goToStep(draft, 'tag'))}>{t('god.wish.reviewEdit')}</button>
              </header>
              <ul class="wz-review-photos">
                {#each draft.shots as s, i (s.id)}
                  <li class="wz-review-photo" data-testid="wish-review-photo">
                    {@render photoCard(s, i)}
                  </li>
                {/each}
              </ul>
              {#if notes.length > 0}
                <ul class="wz-notes">
                  {#each notes as note (`${note.shot}.${note.n}`)}
                    <li data-testid="wish-review-pin"><b>{t('god.wish.reviewPin', { shot: note.shot + 1, n: note.n })}</b> {note.comment}</li>
                  {/each}
                </ul>
              {:else}
                <p class="wz-hint">{t('god.wish.reviewNoPins')}</p>
              {/if}
            </section>
          {/if}
        </div>
      {/if}

      {#if failure}<p class="wz-err" role="alert" data-testid="wish-error">{t(`god.wish.err.${failure}`)}</p>{/if}
      <footer class="wz-foot" data-testid="wish-nav">
        {#if canGoBack(draft)}
          <button type="button" class="wz-btn wz-btn-ghost" data-testid="wish-back" disabled={sending} onclick={() => onDraft(prevStep(draft))}>
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M20 12H7M10 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"></path></svg>
            <span>{t('god.wish.back')}</span>
          </button>
        {:else}
          <span class="wz-spacer"></span>
        {/if}
        {#if step === 'review'}
          <button type="button" class="wz-btn wz-btn-primary" data-testid="wish-send" disabled={sending || !!problem} onclick={send}>
            <span>{sending ? t('god.wish.sending') : t('god.wish.send')}</span>
          </button>
        {:else}
          <button type="button" class="wz-btn wz-btn-primary" data-testid="wish-next" disabled={sending || !canGoNext(draft)} onclick={() => onDraft(nextStep(draft))}>
            <span>{t('god.wish.next')}</span>
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 12h13M14 6l7 6-7 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"></path></svg>
          </button>
        {/if}
      </footer>
    {/if}
  </div>
</div>

<style>
  .wz-scrim {
    position: absolute;
    z-index: 90;
    inset: 0;
    overflow: hidden;
    background: color-mix(in srgb, black 86%, var(--surface));
  }
  .wz-sheet {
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
  .wz-top {
    flex: none;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 12px;
  }
  .wz-title {
    flex: 1 1 auto;
    margin: 0;
    min-width: 0;
    font-size: 1.15rem;
    font-weight: 700;
    line-height: 1.2;
    color: var(--foam);
  }
  .wz-round {
    flex: none;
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
  .wz-round.wz-small { width: 36px; height: 36px; }
  .wz-round:disabled, .wz-btn:disabled, .wz-attach:disabled, .wz-chip:disabled { opacity: 0.45; }

  .wz-steps {
    flex: none;
    list-style: none;
    margin: 0;
    padding: 2px 16px 8px;
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .wz-pip {
    flex: 1 1 0;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 4px 8px 4px 4px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--foam) 10%, transparent);
    color: color-mix(in srgb, var(--foam) 65%, transparent);
    font-size: 13px;
    font-weight: 600;
    white-space: nowrap;
  }
  .wz-pip-n {
    flex: none;
    width: 22px;
    height: 22px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    font-size: 12px;
    font-weight: 800;
    background: color-mix(in srgb, var(--foam) 22%, transparent);
    color: var(--foam);
  }
  .wz-pip-l { overflow: hidden; text-overflow: ellipsis; }
  .wz-pip-current { background: var(--foam); color: var(--text); }
  .wz-pip-current .wz-pip-n { background: var(--cyan, var(--accent)); color: var(--surface); }
  .wz-pip-done .wz-pip-n { background: var(--foam); color: var(--text); }
  .wz-pip-skipped { opacity: 0.4; }

  .wz-body {
    flex: 1 1 auto;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 8px 12px;
    overflow-y: auto;
  }
  .wz-paper {
    flex: none;
    display: block;
    padding: 12px 14px;
    border-radius: 6px;
    background: color-mix(in srgb, var(--foam) 88%, var(--cyan, var(--accent)));
    color: var(--accent-ink, var(--text));
    box-shadow: 0 1px 0 color-mix(in srgb, var(--foam) 40%, transparent), 2px 6px 14px color-mix(in srgb, var(--shade, black) 40%, transparent);
  }
  .wz-paper textarea {
    display: block;
    width: 100%;
    box-sizing: border-box;
    margin: 0;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--accent-ink, var(--text));
    font: inherit;
    font-size: 20px;
    line-height: 1.45;
    height: calc(1.45em * 4);
    resize: none;
  }
  .wz-paper textarea:focus { outline: none; }
  .wz-paper textarea::placeholder { color: color-mix(in srgb, var(--accent-ink, var(--text)) 45%, transparent); }

  .wz-attach {
    flex: none;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    width: 100%;
    min-height: 48px;
    padding: 10px 14px;
    border-radius: 14px;
    border: 2px dashed color-mix(in srgb, var(--foam) 55%, transparent);
    background: color-mix(in srgb, var(--foam) 8%, transparent);
    color: var(--foam);
    font: inherit;
    font-size: 15px;
    font-weight: 700;
  }
  .wz-attach-options { flex: none; display: flex; gap: 8px; flex-wrap: wrap; }
  .wz-chip {
    flex: 1 1 0;
    min-height: 40px;
    padding: 8px 12px;
    border-radius: 999px;
    border: 0;
    background: color-mix(in srgb, black 35%, var(--surface));
    color: var(--foam);
    font: inherit;
    font-size: 14px;
    font-weight: 600;
  }
  .wz-chip-solid { flex: none; background: var(--foam); color: var(--text); }
  .wz-file { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
  .wz-photos { flex: none; list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; align-items: center; gap: 12px; width: 100%; }
  .wz-photo { position: relative; width: fit-content; max-width: 100%; }
  .wz-photo-x {
    position: absolute;
    top: 8px;
    right: 8px;
    z-index: 3;
    width: 26px;
    height: 26px;
    min-height: 0;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: var(--foam);
    color: var(--text);
    font-size: 16px;
    line-height: 1;
    display: grid;
    place-items: center;
  }

  .wz-body-tag { overflow: hidden; gap: 8px; }
  .wz-lead { flex: none; margin: 0; font-size: 15px; font-weight: 700; text-align: center; }
  .wz-carousel {
    flex: 1 1 auto;
    min-height: 0;
    min-width: 0;
    width: 100%;
    display: grid;
    place-items: center;
    touch-action: none;
    container-type: size;
  }
  .wz-stage { position: relative; width: fit-content; max-width: 100%; max-height: 100%; }
  .wz-stage img {
    -webkit-user-drag: none;
    user-select: none;
    display: block;
    max-width: 100cqw;
    max-height: 100cqh;
    width: auto;
    height: auto;
    object-fit: contain;
    border-radius: 16px;
  }
  .wz-pin {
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
  .wz-pin-n {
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
  .wz-pin::after {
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
  .wz-pin-selected .wz-pin-n { box-shadow: 0 0 0 3px var(--foam); }
  .wz-dots { flex: none; display: flex; justify-content: center; gap: 8px; }
  .wz-dot {
    width: 8px;
    height: 8px;
    padding: 0;
    min-height: 0;
    border: 0;
    border-radius: 50%;
    background: color-mix(in srgb, var(--foam) 35%, transparent);
  }
  .wz-dot-on { background: var(--foam); }
  .wz-hint {
    flex: none;
    margin: 0;
    text-align: center;
    font-size: 13px;
    color: color-mix(in srgb, var(--foam) 72%, transparent);
  }
  .wz-pin-editor {
    flex: none;
    display: flex;
    align-items: flex-end;
    gap: 8px;
    padding: 6px;
    border-radius: 18px;
    background: color-mix(in srgb, black 45%, var(--surface));
  }
  .wz-pin-badge {
    flex: none;
    align-self: center;
    width: 26px;
    height: 26px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    background: var(--cyan, var(--accent));
    color: var(--surface);
    font-size: 12px;
    font-weight: 800;
  }
  .wz-pin-editor textarea {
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
  .wz-pin-editor textarea:focus { outline: none; }
  .wz-pin-editor textarea::placeholder { color: color-mix(in srgb, var(--foam) 55%, transparent); }

  .wz-h2 { margin: 0; font-size: 1.1rem; color: var(--foam); }
  .wz-review { gap: 12px; }
  .wz-card {
    flex: none;
    padding: 12px 14px;
    border-radius: 14px;
    background: color-mix(in srgb, var(--foam) 10%, transparent);
  }
  .wz-card-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
  .wz-card-head h3 { margin: 0; font-size: 14px; font-weight: 700; color: color-mix(in srgb, var(--foam) 80%, transparent); }
  .wz-link {
    min-height: 0;
    padding: 4px 10px;
    border: 0;
    border-radius: 999px;
    background: color-mix(in srgb, black 35%, var(--surface));
    color: var(--foam);
    font: inherit;
    font-size: 13px;
    font-weight: 600;
  }
  .wz-review-text { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 15px; line-height: 1.45; }
  .wz-review-photos { list-style: none; margin: 0 0 8px; padding: 0; display: flex; flex-direction: column; align-items: center; gap: 12px; }
  .wz-review-photo { flex: none; max-width: 100%; }
  .wz-mini { position: relative; width: fit-content; max-width: 100%; }
  .wz-mini img { display: block; max-height: 44dvh; max-width: 100%; width: auto; height: auto; border-radius: 12px; }
  .wz-ink { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; overflow: visible; }
  .wz-ink polyline {
    fill: none;
    stroke: var(--cyan, var(--accent));
    stroke-width: 3px;
    stroke-linecap: round;
    stroke-linejoin: round;
    vector-effect: non-scaling-stroke;
  }
  .wz-stage .wz-ink { border-radius: 16px; }

  .wz-draft { flex: none; display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 0; font-size: 13px; color: color-mix(in srgb, var(--foam) 72%, transparent); }
  .wz-tools { flex: none; display: flex; gap: 8px; }
  .wz-tool {
    flex: 1 1 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-height: 40px;
    padding: 6px 10px;
    border: 0;
    border-radius: 999px;
    background: color-mix(in srgb, black 35%, var(--surface));
    color: var(--foam);
    font: inherit;
    font-size: 14px;
    font-weight: 600;
  }
  .wz-tool-on { background: var(--foam); color: var(--text); }
  .wz-tool:disabled { opacity: 0.45; }
  .wz-mini-pin {
    position: absolute;
    transform: translate(-50%, -50%);
    width: 20px;
    height: 20px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    background: var(--cyan, var(--accent));
    color: var(--surface);
    font-size: 11px;
    font-weight: 800;
    box-shadow: 0 0 0 2px var(--foam);
  }
  .wz-notes { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; font-size: 14px; line-height: 1.4; overflow-wrap: anywhere; }
  .wz-notes b { color: var(--foam); }

  .wz-err { flex: none; margin: 0 16px 6px; color: var(--accent); font-size: 13px; text-align: center; }
  .wz-foot {
    flex: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 8px 16px 12px;
  }
  .wz-spacer { flex: 1 1 0; }
  .wz-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    min-height: 46px;
    min-width: 112px;
    padding: 0 20px;
    border: 0;
    border-radius: 999px;
    font: inherit;
    font-size: 15px;
    font-weight: 700;
  }
  .wz-btn-primary { background: var(--foam); color: var(--text); }
  .wz-btn-ghost { background: color-mix(in srgb, black 35%, var(--surface)); color: var(--foam); }

  .wz-sent { flex: 1; display: flex; flex-direction: column; justify-content: center; gap: 10px; padding: 24px; text-align: center; }
  .wz-sent .wz-meta, .wz-sent .wz-done { color: var(--foam); }
  a { color: var(--cyan, var(--foam)); }

  @media (orientation: landscape) {
    .wz-body { padding: 6px 12px; }
    .wz-foot { padding: 6px 12px 8px; }
  }
</style>
