<script lang="ts">
  import { tick } from 'svelte';
  import type { KidoAdapterRenderContext, KidoResolvedNode } from '@itio/kido-ui';

  export interface AnnotatorPin {
    id: string;
    x: number;
    y: number;
    n: number;
    comment: string;
    confirmed: boolean;
  }

  export interface AnnotatorStroke {
    id: string;
    points: [number, number][];
  }

  export interface AnnotatorShot {
    id: string;
    src: string;
    alt: string;
    pins: AnnotatorPin[];
    strokes: AnnotatorStroke[];
  }

  export interface AnnotatorReviewNote {
    shot: number;
    n: number;
    prefix: string;
    comment: string;
  }

  export interface AnnotatorData {
    mode?: 'annotate' | 'strip' | 'review';
    shots: AnnotatorShot[];
    currentIndex: number;
    selectedPinId: string | null;
    tool: 'pin' | 'pen';
    marked: boolean;
    disabled?: boolean;
    maxText?: number;
    notes?: AnnotatorReviewNote[];
    labels?: {
      shotAlt?: string;
      tools?: string;
      toolPin?: string;
      toolPen?: string;
      clear?: string;
      pinComment?: string;
      pinPlaceholder?: string;
      removePin?: string;
      pinDone?: string;
      removePhoto?: string;
      hint?: string;
      reviewNoPins?: string;
      dotLabels?: string[];
    };
  }

  interface Props {
    node: KidoResolvedNode;
    context: KidoAdapterRenderContext;
    colSpanStyle?: string;
  }

  let { node, context, colSpanStyle }: Props = $props();

  const SWIPE_SLOP_PX = 36;

  let imgEl = $state<HTMLImageElement>();
  let commentEl = $state<HTMLTextAreaElement>();
  let focusedPin = $state('');
  let ptr = $state<{ x: number; y: number; id: number } | null>(null);
  let dragged = $state(false);
  let live = $state<[number, number][] | null>(null);

  const data = $derived.by<AnnotatorData>(() => {
    const raw =
      node.value && typeof node.value === 'object' && !Array.isArray(node.value)
        ? (node.value as Partial<AnnotatorData>)
        : {};
    return {
      mode: (typeof node.props.mode === 'string' ? node.props.mode : raw.mode ?? 'annotate') as 'annotate' | 'strip' | 'review',
      shots: Array.isArray(raw.shots) ? raw.shots : [],
      currentIndex: typeof raw.currentIndex === 'number' ? raw.currentIndex : 0,
      selectedPinId: typeof raw.selectedPinId === 'string' ? raw.selectedPinId : null,
      tool: raw.tool === 'pen' ? 'pen' : 'pin',
      marked: Boolean(raw.marked),
      disabled: Boolean(node.disabled || raw.disabled),
      maxText: typeof raw.maxText === 'number' ? raw.maxText : 2000,
      notes: Array.isArray(raw.notes) ? raw.notes : [],
      labels: raw.labels ?? {},
    };
  });

  const shot = $derived(data.shots[data.currentIndex] ?? null);
  const activePin = $derived(
    shot && data.selectedPinId ? (shot.pins.find((p) => p.id === data.selectedPinId) ?? null) : null
  );

  function dispatch(type: string, payload?: unknown): void {
    if (data.disabled) return;
    context.dispatch({ type, nodeId: node.id, component: node.component, payload });
  }

  function strokePoints(stroke: { points: [number, number][] }): string {
    return stroke.points.map(([x, y]) => x + ',' + y).join(' ');
  }

  function containedBox(
    frame: { left: number; top: number; width: number; height: number },
    nat: { width: number; height: number }
  ) {
    if (frame.width <= 0 || frame.height <= 0 || nat.width <= 0 || nat.height <= 0) return frame;
    const fRatio = frame.width / frame.height;
    const nRatio = nat.width / nat.height;
    if (nRatio > fRatio) {
      const h = frame.width / nRatio;
      return { left: frame.left, top: frame.top + (frame.height - h) / 2, width: frame.width, height: h };
    }
    const w = frame.height * nRatio;
    return { left: frame.left + (frame.width - w) / 2, top: frame.top, width: w, height: frame.height };
  }

  function pinFromPoint(
    box: { left: number; top: number; width: number; height: number },
    cx: number,
    cy: number
  ): { x: number; y: number } | null {
    if (box.width <= 0 || box.height <= 0) return null;
    const x = (cx - box.left) / box.width;
    const y = (cy - box.top) / box.height;
    if (x < 0 || x > 1 || y < 0 || y > 1) return null;
    return { x, y };
  }

  function imageBox() {
    const frame = imgEl!.getBoundingClientRect();
    return containedBox(frame, { width: imgEl!.naturalWidth, height: imgEl!.naturalHeight });
  }

  function fitComment(): void {
    const el = commentEl;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.max(20, el.scrollHeight) + 'px';
  }

  $effect(() => {
    const id = data.selectedPinId;
    if (!id) {
      focusedPin = '';
      return;
    }
    if (id === focusedPin) return;
    focusedPin = id;
    void tick().then(() => {
      commentEl?.focus();
      fitComment();
    });
  });

  function onPtrDown(event: PointerEvent): void {
    if (event.button !== 0 || data.disabled) return;
    if ((event.target as HTMLElement | null)?.closest('[data-pin]')) return;
    ptr = { x: event.clientX, y: event.clientY, id: event.pointerId };
    dragged = false;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    if (data.tool === 'pen' && imgEl && shot) {
      const at = pinFromPoint(imageBox(), event.clientX, event.clientY);
      live = at ? [[at.x, at.y]] : null;
    }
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
    if (Math.hypot(event.clientX - ptr.x, event.clientY - ptr.y) >= SWIPE_SLOP_PX) dragged = true;
  }

  function onPtrUp(event: PointerEvent): void {
    if (!ptr || event.pointerId !== ptr.id) return;
    const start = ptr;
    ptr = null;
    if (data.tool === 'pen') {
      const points = live;
      live = null;
      if (points && points.length > 0) dispatch('addStroke', points.map(([x, y]) => [x, y]));
      return;
    }
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) >= SWIPE_SLOP_PX && Math.abs(dx) > Math.abs(dy)) {
      dispatch('swipeShot', dx);
      return;
    }
    if (dragged) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest('[data-pin]')) return;
    if (!imgEl || !shot) return;
    const at = pinFromPoint(imageBox(), event.clientX, event.clientY);
    if (at) dispatch('addPin', at);
  }
</script>

{#snippet photoCard(s: AnnotatorShot, testid?: string)}
  <div class="wz-mini">
    <img src={s.src} alt={s.alt} data-testid={testid} />
    {#if s.strokes.length > 0}
      <svg class="wz-ink" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
        {#each s.strokes as stroke (stroke.id)}<polyline points={strokePoints(stroke)}></polyline>{/each}
      </svg>
    {/if}
    {#each s.pins as pin (pin.id)}
      <span class="wz-mini-pin" style={'left:' + pin.x * 100 + '%;top:' + pin.y * 100 + '%'}>{pin.n}</span>
    {/each}
  </div>
{/snippet}

{#if data.mode === 'strip'}
  {#if data.shots.length > 0}
    <ul class="wz-photos" data-kido-id={node.id} data-testid="wish-photos" style={colSpanStyle}>
      {#each data.shots as s, i (s.id)}
        <li class="wz-photo">
          {@render photoCard(s, 'wish-photo')}
          <button
            type="button"
            class="wz-photo-x"
            data-testid="wish-photo-remove"
            disabled={data.disabled}
            aria-label={data.labels?.removePhoto ?? 'Remove photo'}
            onclick={() => dispatch('removeShot', i)}
          >×</button>
        </li>
      {/each}
    </ul>
  {/if}

{:else if data.mode === 'review'}
  <div class="wz-review-media" data-kido-id={node.id} style={colSpanStyle}>
    <ul class="wz-review-photos">
      {#each data.shots as s (s.id)}
        <li class="wz-review-photo" data-testid="wish-review-photo">
          {@render photoCard(s)}
        </li>
      {/each}
    </ul>
    {#if data.notes && data.notes.length > 0}
      <ul class="wz-notes">
        {#each data.notes as note (note.shot + '.' + note.n)}
          <li data-testid="wish-review-pin"><b>{note.prefix}</b> {note.comment}</li>
        {/each}
      </ul>
    {:else if data.labels?.reviewNoPins}
      <p class="wz-hint">{data.labels.reviewNoPins}</p>
    {/if}
  </div>

{:else if shot}
  <div class="wz-annotator" data-kido-id={node.id} style={colSpanStyle}>
    <div
      class="wz-carousel"
      data-testid="wish-carousel"
      role="group"
      aria-label={data.labels?.shotAlt ?? 'Photo'}
      onpointerdown={onPtrDown}
      onpointermove={onPtrMove}
      onpointerup={onPtrUp}
      onpointercancel={() => { ptr = null; live = null; }}
    >
      <div class="wz-stage">
        <img bind:this={imgEl} src={shot.src} alt={shot.alt} data-testid="wish-thumb" draggable="false" />
        <svg class="wz-ink" data-testid="wish-ink" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
          {#each shot.strokes as stroke (stroke.id)}<polyline data-testid="wish-stroke" points={strokePoints(stroke)}></polyline>{/each}
          {#if live}<polyline points={strokePoints({ points: live })}></polyline>{/if}
        </svg>
        {#each shot.pins as pin (pin.id)}
          <button
            type="button"
            class="wz-pin"
            class:wz-pin-selected={data.selectedPinId === pin.id}
            data-pin
            data-testid="wish-pin"
            style={'left:' + pin.x * 100 + '%;top:' + pin.y * 100 + '%'}
            aria-label={pin.n + '. ' + (pin.comment || data.labels?.pinComment || 'Pin')}
            onclick={(event) => { event.stopPropagation(); dispatch('selectPin', pin.id); }}
          ><span class="wz-pin-n">{pin.n}</span></button>
        {/each}
      </div>
    </div>

    {#if data.shots.length > 1}
      <div class="wz-dots" data-testid="wish-dots">
        {#each data.shots as s, i (s.id)}
          <button
            type="button"
            class="wz-dot"
            class:wz-dot-on={i === data.currentIndex}
            data-testid="wish-dot"
            aria-label={data.labels?.dotLabels?.[i] ?? s.alt}
            onclick={() => dispatch('selectShot', i)}
          ></button>
        {/each}
      </div>
    {/if}

    <div class="wz-tools" data-testid="wish-tools" role="toolbar" aria-label={data.labels?.tools ?? 'Tools'}>
      <button
        type="button"
        class="wz-tool"
        class:wz-tool-on={data.tool === 'pin'}
        aria-pressed={data.tool === 'pin'}
        data-testid="wish-tool-pin"
        disabled={data.disabled}
        onclick={() => dispatch('setTool', 'pin')}
      >
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 21s-6-5.6-6-10a6 6 0 0 1 12 0c0 4.4-6 10-6 10z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"></path><circle cx="12" cy="11" r="2" fill="currentColor"></circle></svg>
        <span>{data.labels?.toolPin ?? 'Pin'}</span>
      </button>
      <button
        type="button"
        class="wz-tool"
        class:wz-tool-on={data.tool === 'pen'}
        aria-pressed={data.tool === 'pen'}
        data-testid="wish-tool-pen"
        disabled={data.disabled}
        onclick={() => dispatch('setTool', 'pen')}
      >
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 20l1-4L16.5 4.5a2 2 0 0 1 3 3L8 19l-4 1z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"></path></svg>
        <span>{data.labels?.toolPen ?? 'Pen'}</span>
      </button>
      <button
        type="button"
        class="wz-tool wz-tool-clear"
        data-testid="wish-clear"
        disabled={data.disabled || !data.marked}
        onclick={() => dispatch('clearMarks')}
      >
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></path></svg>
        <span>{data.labels?.clear ?? 'Clear'}</span>
      </button>
    </div>

    {#if activePin}
      <div class="wz-pin-editor" data-testid="wish-pin-editor">
        <span class="wz-pin-badge" aria-hidden="true">{activePin.n}</span>
        <textarea
          bind:this={commentEl}
          data-testid="wish-pin-comment"
          rows="1"
          placeholder={data.labels?.pinPlaceholder ?? ''}
          maxlength={data.maxText}
          value={activePin.comment}
          disabled={data.disabled}
          oninput={(event) => {
            const el = event.currentTarget as HTMLTextAreaElement;
            dispatch('setPinComment', { pinId: activePin.id, comment: el.value });
            fitComment();
          }}
        ></textarea>
        <button
          type="button"
          class="wz-round wz-small"
          data-testid="wish-pin-remove"
          disabled={data.disabled}
          aria-label={data.labels?.removePin ?? 'Remove pin'}
          onclick={() => dispatch('removePin', activePin.id)}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></path></svg>
        </button>
        <button
          type="button"
          class="wz-chip wz-chip-solid"
          data-testid="wish-pin-done"
          disabled={data.disabled}
          onclick={() => dispatch('confirmPin', activePin.id)}
        >{data.labels?.pinDone ?? 'Done'}</button>
      </div>
    {:else if data.labels?.hint}
      <p class="wz-hint" data-testid="wish-tag-hint">{data.labels.hint}</p>
    {/if}
  </div>
{/if}

<style>
  .wz-annotator {
    flex: 1 1 auto;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .wz-carousel {
    position: relative;
    flex: 1 1 auto;
    min-height: 0;
    min-width: 0;
    width: 100%;
    display: grid;
    place-items: center;
    border-radius: 14px;
    background: var(--surface-2);
    border: 1px solid color-mix(in srgb, var(--foam) 28%, transparent);
    overflow: hidden;
    touch-action: none;
    user-select: none;
    container-type: size;
  }
  .wz-stage {
    position: relative;
    width: fit-content;
    max-width: 100%;
    max-height: 100%;
  }
  .wz-stage img {
    -webkit-user-drag: none;
    user-select: none;
    display: block;
    max-width: 100cqw;
    max-height: 100cqh;
    width: auto;
    height: auto;
    object-fit: contain;
    border-radius: 14px;
    pointer-events: none;
  }
  .wz-ink {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }
  .wz-ink polyline {
    fill: none;
    stroke: var(--cyan, var(--accent));
    stroke-width: 0.012;
    stroke-linecap: round;
    stroke-linejoin: round;
    vector-effect: non-scaling-stroke;
  }
  .wz-pin {
    position: absolute;
    transform: translate(-50%, -50%);
    width: 28px;
    height: 28px;
    border-radius: 999px;
    border: 2px solid var(--surface);
    background: var(--cyan, var(--accent));
    color: var(--accent-ink);
    font-weight: 800;
    font-size: 13px;
    display: grid;
    place-items: center;
    padding: 0;
    cursor: pointer;
    box-shadow: 0 2px 8px color-mix(in srgb, black 45%, transparent);
  }
  .wz-pin-selected {
    transform: translate(-50%, -50%) scale(1.16);
    outline: 2px solid var(--text);
    outline-offset: 1px;
  }
  .wz-pin-n {
    line-height: 1;
  }
  .wz-dots {
    display: flex;
    justify-content: center;
    gap: 8px;
  }
  .wz-dot {
    width: 10px;
    height: 10px;
    border-radius: 999px;
    border: 0;
    padding: 0;
    background: color-mix(in srgb, var(--foam) 40%, transparent);
    cursor: pointer;
  }
  .wz-dot-on {
    background: var(--cyan, var(--accent));
    transform: scale(1.15);
  }
  .wz-tools {
    display: flex;
    gap: 8px;
    justify-content: center;
    flex-wrap: wrap;
  }
  .wz-tool {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 7px 12px;
    border-radius: 999px;
    border: 1px solid color-mix(in srgb, var(--foam) 35%, transparent);
    background: var(--surface-2);
    color: var(--text);
    font: inherit;
    font-size: 13px;
    font-weight: 700;
    cursor: pointer;
  }
  .wz-tool-on {
    border-color: var(--cyan, var(--accent));
    background: color-mix(in srgb, var(--cyan, var(--accent)) 18%, var(--surface-2));
    color: var(--text);
  }
  .wz-tool:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  .wz-pin-editor {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 10px;
    border-radius: 14px;
    background: var(--surface-2);
    border: 1px solid var(--cyan, var(--accent));
  }
  .wz-pin-badge {
    width: 24px;
    height: 24px;
    border-radius: 999px;
    background: var(--cyan, var(--accent));
    color: var(--accent-ink);
    font-weight: 800;
    font-size: 12px;
    display: grid;
    place-items: center;
    flex: none;
  }
  .wz-pin-editor textarea {
    flex: 1;
    min-width: 0;
    border: 0;
    background: transparent;
    color: var(--text);
    font: inherit;
    font-size: 14px;
    line-height: 1.35;
    resize: none;
    outline: none;
  }
  .wz-round {
    width: 34px;
    height: 34px;
    border-radius: 999px;
    border: 1px solid color-mix(in srgb, var(--foam) 35%, transparent);
    background: var(--surface);
    color: var(--text);
    display: grid;
    place-items: center;
    padding: 0;
    cursor: pointer;
    flex: none;
  }
  .wz-round.wz-small {
    width: 30px;
    height: 30px;
  }
  .wz-chip {
    padding: 6px 12px;
    border-radius: 999px;
    border: 1px solid color-mix(in srgb, var(--foam) 35%, transparent);
    background: var(--surface);
    color: var(--text);
    font: inherit;
    font-size: 13px;
    font-weight: 700;
    cursor: pointer;
    flex: none;
  }
  .wz-chip-solid {
    border-color: var(--cyan, var(--accent));
    background: var(--cyan, var(--accent));
    color: var(--accent-ink);
  }
  .wz-hint {
    margin: 0;
    font-size: 12px;
    text-align: center;
    color: var(--text-muted);
  }
  .wz-photos,
  .wz-review-photos {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(84px, 1fr));
    gap: 8px;
  }
  .wz-photo,
  .wz-review-photo {
    position: relative;
  }
  .wz-mini {
    position: relative;
    border-radius: 10px;
    overflow: hidden;
    background: var(--surface-2);
    border: 1px solid color-mix(in srgb, var(--foam) 30%, transparent);
    aspect-ratio: 3 / 4;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .wz-mini img {
    width: 100%;
    height: 100%;
    object-fit: contain;
    display: block;
  }
  .wz-mini-pin {
    position: absolute;
    transform: translate(-50%, -50%);
    width: 18px;
    height: 18px;
    border-radius: 999px;
    background: var(--cyan, var(--accent));
    color: var(--accent-ink);
    font-size: 10px;
    font-weight: 800;
    display: grid;
    place-items: center;
  }
  .wz-photo-x {
    position: absolute;
    top: 4px;
    right: 4px;
    width: 24px;
    height: 24px;
    border-radius: 999px;
    border: 0;
    background: color-mix(in srgb, black 68%, var(--surface));
    color: var(--text);
    font-size: 16px;
    line-height: 1;
    display: grid;
    place-items: center;
    cursor: pointer;
  }
  .wz-review-media {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .wz-notes {
    margin: 0;
    padding-left: 18px;
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 13px;
  }
</style>
