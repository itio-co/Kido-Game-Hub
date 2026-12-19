<script lang="ts">
  import { onMount } from 'svelte';
  import type { KidoActionEvent } from '@itio/kido-ui';
  import { playerAuthHeaders } from '../../lib/cloudSync';
  import { t } from '../../lib/i18n';
  import { installDialogKeyboard, readVisibleFrame, VISIBLE_FRAME_EVENT, type FrameHost } from '../minigame-core/dialogKeyboard';
  import { createNesKidoEngine, NesKidoRenderer } from '../kido-ui-bridge';
  import type { InspectPage } from './inspect';
  import { sendWish, stampText, wishPayload, wishProblem, WISH_MAX_IMAGES, WISH_MAX_TEXT, WISH_MAX_TITLE, type WishFailure, type WishSent } from './wish';
  import {
    addPin,
    addStroke,
    appendShot,
    canAddShot,
    clearMarks,
    confirmPin,
    currentShot,
    draftHasContent,
    emptyDraft,
    hasMarks,
    pinNumber,
    pinOffset,
    removePin,
    removeShot,
    selectPin,
    selectShot,
    setDraftText,
    setDraftTitle,
    setPinComment,
    settlePin,
    strokesOf,
    submissionOf,
    swipeShot,
    wishMedia,
    type WishDraft,
    type WishPin,
  } from './wishDraft';
  import { clearWishDraft, saveWishDraft } from './wishDraftStore';
  import { flattenInk } from './wishInk';
  import { fileToShot, isImageFile } from './pickImage';
  import { canGoBack, canGoNext, frameWithin, goToStep, nextStep, prevStep, reviewPins, stepOf, stepPips } from './wishWizard';
  import wishComposerUiYaml from './screens/wish-composer.ui.yaml?raw';
  import wishComposerSchemaYaml from './screens/wish-composer.schema.yaml?raw';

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
  let scrimEl = $state<HTMLDivElement>();
  let fileEl = $state<HTMLInputElement>();
  let attachOpen = $state(false);
  let photoError = $state(false);
  let tool = $state<'pin' | 'pen'>('pin');
  let saveTimer: ReturnType<typeof setTimeout> | undefined;

  const shot = $derived(currentShot(draft));
  const submitted = $derived(submissionOf(draft));
  const body = $derived(submitted.text);
  const problem = $derived(wishProblem(body));
  const activePin = $derived((shot?.pins.find((p) => p.id === draft.selectedPinId) ?? null) as WishPin | null);
  const pinNo = $derived(activePin ? pinNumber(draft, activePin.id) : 0);
  const step = $derived(stepOf(draft));
  const pips = $derived(stepPips(draft));
  const notes = $derived(reviewPins(draft));
  const marked = $derived(hasMarks(draft));
  const hasDraft = $derived(draftHasContent(draft));

  function syncFrame(): void {
    const el = scrimEl;
    if (!el) return;
    const host = el.getBoundingClientRect();
    const frame = host.width > 0 && host.height > 0
      ? frameWithin(readVisibleFrame(window as unknown as FrameHost), { top: host.top, left: host.left, width: host.width, height: host.height })
      : readVisibleFrame(window as unknown as FrameHost);
    el.style.setProperty('--wish-top', frame.top + 'px');
    el.style.setProperty('--wish-left', frame.left + 'px');
    el.style.setProperty('--wish-w', frame.width + 'px');
    el.style.setProperty('--wish-h', frame.height + 'px');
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
    onDraft(emptyDraft());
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
    const payload = wishPayload(page, body, images, submitted.wishTitle);
    payload.state = { ...payload.state, wishMedia: wishMedia(draft) };
    const result = await sendWish(payload, fetch, playerAuthHeaders());
    sending = false;
    if (result.ok) {
      sent = result.wish;
      clearTimeout(saveTimer);
      clearWishDraft();
    } else failure = result.failure;
  }

  const annotatorData = $derived.by(() => {
    const shots = draft.shots.map((s, i) => ({
      id: s.id,
      src: s.src,
      alt: t('god.wish.shotCount', { current: i + 1, total: draft.shots.length }),
      pins: s.pins.map((p, j) => ({
        id: p.id,
        x: p.x,
        y: p.y,
        n: pinOffset(draft, i) + j + 1,
        comment: p.comment,
        confirmed: p.confirmed,
      })),
      strokes: strokesOf(s).map((st) => ({ id: st.id, points: st.points.map(([x, y]) => [x, y] as [number, number]) })),
    }));

    const hint = !shot
      ? ''
      : tool === 'pen'
        ? t('god.wish.penHint')
        : shot.pins.length > 0
          ? t('god.wish.pinsCount', { n: shot.pins.length }) + ' · ' + t('god.wish.tapToPin')
          : t('god.wish.tagHint');

    return {
      shots,
      currentIndex: draft.index,
      selectedPinId: draft.selectedPinId,
      tool,
      marked,
      disabled: sending,
      maxText: WISH_MAX_TEXT,
      notes: notes.map((note) => ({
        shot: note.shot,
        n: note.n,
        prefix: t('god.wish.reviewPin', { shot: note.shot + 1, n: note.n }),
        comment: note.comment,
      })),
      labels: {
        shotAlt: t('god.wish.shotAlt'),
        tools: t('god.wish.tools'),
        toolPin: t('god.wish.toolPin'),
        toolPen: t('god.wish.toolPen'),
        clear: t('god.wish.clear'),
        pinComment: t('god.wish.pinComment'),
        pinPlaceholder: t('god.wish.pinPlaceholder', { n: pinNo }),
        removePin: t('god.wish.removePin'),
        pinDone: t('god.wish.pinDone'),
        removePhoto: t('god.wish.removePhoto'),
        hint,
        reviewNoPins: t('god.wish.reviewNoPins'),
        dotLabels: draft.shots.map((_, i) => t('god.wish.shotCount', { current: i + 1, total: draft.shots.length })),
      },
    };
  });

  const composerData = $derived.by(() => ({
    isSent: Boolean(sent),
    activeStep: sent ? 'sent' : step,
    notSending: !sending,
    canAttach: !sending && canAddShot(draft),
    attachOpen,
    photoError,
    hasShots: draft.shots.length > 0,
    hasDraft,
    hasFailure: Boolean(failure),
    hasReviewSubject: draft.title.trim().length > 0,
    hasReviewText: draft.text.trim().length > 0,
    sentTitle: t('god.wish.sentTitle'),
    sentBody: sent ? t('god.wish.sentBody', { at: stampText(sent.createdAt) }) : '',
    sentCode: sent ? (sent.number != null ? '#' + sent.number : sent.id.slice(0, 8)) : '',
    attachLabel: draft.shots.length > 0
      ? t('god.wish.attachCount', { n: draft.shots.length, max: WISH_MAX_IMAGES })
      : t('god.wish.attach'),
    reviewSubject: draft.title.trim(),
    reviewText: draft.text.trim(),
    failureText: failure ? t('god.wish.err.' + failure) : '',
    titleField: {
      value: draft.title,
      label: t('god.wish.wishTitle'),
      placeholder: t('god.wish.wishTitlePlaceholder'),
      maxLength: WISH_MAX_TITLE,
      disabled: sending,
    },
    textField: {
      value: draft.text,
      label: t('god.wish.description'),
      placeholder: t('god.wish.placeholder'),
      rows: 4,
      maxLength: WISH_MAX_TEXT,
      disabled: sending,
    },
    annotator: annotatorData,
    labels: {
      attachCapture: t('god.wish.attachCapture'),
      attachFile: t('god.wish.attachFile'),
      photoError: t('god.wish.err.photo'),
      draftSaved: t('god.wish.draftSaved'),
      draftDiscard: t('god.wish.draftDiscard'),
      tagTitle: t('god.wish.tagTitle'),
      reviewTitle: t('god.wish.reviewTitle'),
      reviewSubject: t('god.wish.reviewSubject'),
      reviewText: t('god.wish.reviewText'),
      reviewPhotos: t('god.wish.reviewPhotos'),
      reviewEdit: t('god.wish.reviewEdit'),
    },
  }));

  function handleComposerAction(event: KidoActionEvent): void {
    switch (event.type) {
      case 'setDraftTitle':
        if (typeof event.payload === 'string') onDraft(setDraftTitle(draft, event.payload));
        break;
      case 'setDraftText':
        if (typeof event.payload === 'string') onDraft(setDraftText(draft, event.payload));
        break;
      case 'toggleAttach':
        attachOpen = !attachOpen;
        break;
      case 'pickCapture':
        pickCapture();
        break;
      case 'pickFile':
        pickFile();
        break;
      case 'removeShot':
        if (typeof event.payload === 'number') onDraft(removeShot(draft, event.payload));
        break;
      case 'discardDraft':
        discardDraft();
        break;
      case 'addPin': {
        const pt = event.payload as { x?: number; y?: number } | undefined;
        if (pt && typeof pt.x === 'number' && typeof pt.y === 'number') {
          onDraft(addPin(draft, pt.x, pt.y));
        }
        break;
      }
      case 'selectPin':
        if (typeof event.payload === 'string') onDraft(selectPin(draft, event.payload));
        break;
      case 'setPinComment': {
        const p = event.payload as { pinId?: string; comment?: string } | undefined;
        if (p && typeof p.pinId === 'string' && typeof p.comment === 'string') {
          onDraft(setPinComment(draft, p.pinId, p.comment));
        }
        break;
      }
      case 'confirmPin':
        confirmActivePin();
        break;
      case 'removePin':
        if (typeof event.payload === 'string') onDraft(removePin(draft, event.payload));
        break;
      case 'addStroke':
        if (Array.isArray(event.payload)) onDraft(addStroke(draft, event.payload as [number, number][]));
        break;
      case 'swipeShot':
        if (typeof event.payload === 'number') onDraft(swipeShot(draft, event.payload));
        break;
      case 'selectShot':
        if (typeof event.payload === 'number') onDraft(selectShot(draft, event.payload));
        break;
      case 'setTool':
        if (event.payload === 'pin' || event.payload === 'pen') {
          tool = event.payload;
          if (event.payload === 'pen') onDraft(settlePin(draft));
        }
        break;
      case 'clearMarks':
        onDraft(clearMarks(draft));
        break;
      case 'editWrite':
        onDraft(goToStep(draft, 'write'));
        break;
      case 'editTag':
        onDraft(goToStep(draft, 'tag'));
        break;
    }
  }

  const composerEngine = createNesKidoEngine({
    uiSchema: wishComposerUiYaml,
    dataSchema: wishComposerSchemaYaml,
    data: {
      isSent: false,
      activeStep: 'write',
      notSending: true,
      canAttach: true,
      attachOpen: false,
      photoError: false,
      hasShots: false,
      hasDraft: false,
      hasFailure: false,
      hasReviewSubject: false,
      hasReviewText: false,
      titleField: {},
      textField: {},
      annotator: { shots: [], currentIndex: 0, selectedPinId: null, tool: 'pin', marked: false },
      labels: {},
    },
    onAction: handleComposerAction,
  });

  $effect.pre(() => {
    composerEngine.setData(composerData);
  });
</script>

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

    {#if !sent}
      <ol class="wz-steps" data-testid="wish-steps" aria-label={t('god.wish.steps')}>
        {#each pips as pip (pip.id)}
          <li
            class={'wz-pip wz-pip-' + pip.state}
            data-testid={'wish-step-' + pip.n}
            data-state={pip.state}
            aria-current={pip.state === 'current' ? 'step' : undefined}
          ><span class="wz-pip-n">{pip.n}</span><span class="wz-pip-l">{t('god.wish.step.' + pip.id)}</span></li>
        {/each}
      </ol>
    {/if}

    <div class="wz-kido-host" class:wz-kido-tag={!sent && step === 'tag'}>
      <NesKidoRenderer engine={composerEngine} testid="wish-composer-kido" />
    </div>

    <input
      bind:this={fileEl}
      class="wz-file"
      type="file"
      accept="image/*"
      multiple
      data-testid="wish-file"
      onchange={onFile}
      tabindex="-1"
      aria-hidden="true"
    />

    {#if !sent}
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
    gap: 10px;
    padding: calc(12px + env(safe-area-inset-top)) 10px calc(12px + env(safe-area-inset-bottom));
    background: var(--surface);
    color: var(--text);
    overflow: hidden;
  }
  .wz-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex: none;
  }
  .wz-title {
    margin: 0;
    font-size: 18px;
    font-weight: 800;
    color: var(--text);
  }
  .wz-round {
    width: 36px;
    height: 36px;
    border-radius: 999px;
    border: 1px solid color-mix(in srgb, var(--foam) 35%, transparent);
    background: var(--surface-2);
    color: var(--text);
    font-size: 20px;
    line-height: 1;
    display: grid;
    place-items: center;
    cursor: pointer;
    flex: none;
  }
  .wz-steps {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    gap: 8px;
    flex: none;
  }
  .wz-pip {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    padding: 6px 8px;
    border-radius: 999px;
    background: var(--surface-2);
    border: 1px solid color-mix(in srgb, var(--foam) 25%, transparent);
    font-size: 12px;
    font-weight: 700;
    opacity: 0.65;
  }
  .wz-pip-current {
    opacity: 1;
    border-color: var(--cyan, var(--accent));
    color: var(--text);
  }
  .wz-pip-done {
    opacity: 0.9;
    border-color: color-mix(in srgb, var(--cyan, var(--accent)) 55%, transparent);
  }
  .wz-pip-n {
    width: 18px;
    height: 18px;
    border-radius: 999px;
    background: var(--surface);
    display: grid;
    place-items: center;
    font-size: 11px;
  }
  .wz-kido-host {
    flex: 1 1 0;
    min-height: 0;
    overflow: auto;
    display: flex;
    flex-direction: column;
  }
  .wz-kido-tag {
    overflow: hidden;
    touch-action: none;
  }
  .wz-kido-host :global(.nkb-shell),
  .wz-kido-host :global(.nkb-theme),
  .wz-kido-host :global(.wz-kido-page),
  .wz-kido-host :global(.wz-kido-page > div) {
    flex: 1 1 auto;
    height: 100%;
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
  .wz-kido-host :global(.nkb-theme .kido-page.wz-kido-page) {
    padding: 0;
    gap: 0;
    min-height: 0;
    background: transparent;
  }
  .wz-kido-host :global(.wz-body) {
    flex: 1 1 auto;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 4px 2px 8px;
    box-sizing: border-box;
  }
  .wz-kido-host :global(.wz-review) {
    gap: 12px;
    overflow-y: auto;
  }
  .wz-kido-host :global(.wz-body-tag) {
    height: 100%;
  }
  .wz-kido-host :global(.wz-lead) {
    margin: 0;
    font-size: 14px;
    font-weight: 700;
    color: var(--text);
  }
  .wz-kido-host :global(.wz-attach) {
    align-self: flex-start;
    padding: 8px 14px;
    border-radius: 12px;
    border: 1px solid color-mix(in srgb, var(--foam) 35%, transparent);
    background: var(--surface-2);
    color: var(--text);
    font: inherit;
    font-size: 14px;
    font-weight: 700;
    cursor: pointer;
  }
  .wz-kido-host :global(.wz-attach-options) {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
  .wz-kido-host :global(.wz-chip) {
    padding: 7px 14px;
    border-radius: 999px;
    border: 1px solid color-mix(in srgb, var(--foam) 35%, transparent);
    background: var(--surface-2);
    color: var(--text);
    font: inherit;
    font-size: 13px;
    font-weight: 700;
    cursor: pointer;
  }
  .wz-kido-host :global(.wz-draft) {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: 12px;
    color: var(--text-muted);
  }
  .wz-kido-host :global(.wz-draft-label) {
    margin: 0;
    font-size: 12px;
    color: var(--text-muted);
  }
  .wz-kido-host :global(.wz-link) {
    padding: 4px 8px;
    border: 0;
    background: transparent;
    color: var(--cyan, var(--accent));
    font: inherit;
    font-size: 13px;
    font-weight: 700;
    text-decoration: underline;
    cursor: pointer;
  }
  .wz-kido-host :global(.wz-card) {
    padding: 12px 14px;
    border-radius: 14px;
    background: var(--surface-2);
    border: 1px solid color-mix(in srgb, var(--foam) 30%, transparent);
    box-sizing: border-box;
    width: 100%;
    min-width: 0;
    overflow: visible;
  }
  .wz-kido-host :global(.wz-card.kido-panel > .kido-panel__body) {
    padding: 0;
    gap: 8px;
  }
  .wz-kido-host :global(.wz-card-head) {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: nowrap;
    gap: 8px;
    margin-bottom: 6px;
  }
  .wz-kido-host :global(.wz-card-head h3) {
    margin: 0;
    font-size: 14px;
    font-weight: 700;
    letter-spacing: normal;
    text-transform: none;
    color: var(--text);
  }
  .wz-kido-host :global(.wz-review-text) {
    margin: 0;
    white-space: pre-wrap;
    word-break: break-word;
    color: var(--text);
  }
  .wz-kido-host :global(.wz-h2) {
    margin: 0;
    font-size: 17px;
    color: var(--text);
  }
  .wz-kido-host :global(.wz-sent) {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 16px 0;
  }
  .wz-kido-host :global(.wz-done) {
    margin: 0;
    color: var(--text);
  }
  .wz-kido-host :global(.wz-meta-code) {
    margin: 0;
    font-family: monospace;
    font-size: 14px;
    font-weight: 800;
    color: var(--cyan, var(--accent));
  }
  .wz-kido-host :global(.wz-err) {
    margin: 0;
    font-size: 13px;
    font-weight: 700;
    color: var(--danger);
  }
  .wz-file {
    position: absolute;
    width: 1px;
    height: 1px;
    opacity: 0;
    pointer-events: none;
  }
  .wz-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex: none;
    padding-top: 6px;
    border-top: 1px solid color-mix(in srgb, var(--foam) 25%, transparent);
  }
  .wz-spacer {
    flex: 1;
  }
  .wz-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    padding: 10px 18px;
    border-radius: 12px;
    border: 1px solid color-mix(in srgb, var(--foam) 35%, transparent);
    background: var(--surface-2);
    color: var(--text);
    font: inherit;
    font-size: 14px;
    font-weight: 800;
    cursor: pointer;
  }
  .wz-btn-primary {
    border-color: var(--cyan, var(--accent));
    background: color-mix(in srgb, var(--cyan, var(--accent)) 22%, var(--surface-2));
    color: var(--text);
  }
  .wz-btn-ghost {
    background: transparent;
  }
  .wz-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  .wz-kido-host :global(img) {
    object-fit: contain;
  }
  @media (orientation: landscape) {
    .wz-sheet {
      padding: 8px 12px calc(8px + env(safe-area-inset-bottom));
      gap: 6px;
    }
    .wz-steps {
      gap: 6px;
    }
    .wz-pip {
      padding: 4px 6px;
    }
  }
</style>
