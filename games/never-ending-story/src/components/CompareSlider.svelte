<script lang="ts">
  import type { Snippet } from 'svelte';

  type Crop = { x: number; y: number; w: number; h: number };

  let {
    src,
    crop = null,
    children,
  }: {
    src: string;
    /** Percent of the full frame. Both layers use the same rect so they stay aligned. */
    crop?: Crop | null;
    children: Snippet;
  } = $props();

  let value = $state(50);
  let root = $state<HTMLDivElement>();

  const shift = $derived(
    crop
      ? `width:${10000 / crop.w}%;height:${10000 / crop.h}%;left:${(-crop.x / crop.w) * 100}%;top:${(-crop.y / crop.h) * 100}%;`
      : 'inset:0;',
  );

  function seek(event: PointerEvent): void {
    if (!root) return;
    const rect = root.getBoundingClientRect();
    if (!rect.width) return;
    const x = Math.min(rect.width, Math.max(0, event.clientX - rect.left));
    value = (x / rect.width) * 100;
  }

  function down(event: PointerEvent): void {
    root?.setPointerCapture(event.pointerId);
    seek(event);
  }

  function move(event: PointerEvent): void {
    if (!root?.hasPointerCapture(event.pointerId)) return;
    seek(event);
  }
</script>

<div
  class="cmp"
  bind:this={root}
  onpointerdown={down}
  onpointermove={move}
  role="slider"
  aria-valuemin={0}
  aria-valuemax={100}
  aria-valuenow={Math.round(value)}
  aria-label="เปรียบเทียบ Mock-up กับ 3D"
  tabindex="0"
>
  <img class="fill" style={shift} {src} alt="Mock-up" draggable="false" />
  <div class="live" style="clip-path: inset(0 0 0 {value}%)">
    <div class="fill" style={shift}>
      {@render children()}
    </div>
  </div>
  <span class="label mock">Mock-up</span>
  <span class="label three">3D</span>
  <div class="line" style="left:{value}%">
    <span class="handle" aria-hidden="true">
      <svg viewBox="0 0 24 24" width="22" height="22">
        <path d="M14 6 8 12l6 6M10 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </span>
  </div>
</div>

<style>
  .cmp {
    position: absolute;
    inset: 0;
    overflow: hidden;
    touch-action: none;
    cursor: ew-resize;
    background: var(--accent);
  }
  .fill {
    position: absolute;
    display: block;
    width: 100%;
    height: 100%;
    object-fit: fill;
    max-width: none;
    pointer-events: none;
  }
  .live {
    position: absolute;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
  }
  .label {
    position: absolute;
    z-index: 4;
    top: 10px;
    padding: 4px 10px;
    border-radius: 10px;
    background: var(--scrim);
    color: var(--text);
    font-size: 28px;
    font-weight: 700;
    line-height: 1.1;
    letter-spacing: 0.01em;
    pointer-events: none;
  }
  .mock { left: 10px; }
  .three { right: 10px; }
  .line {
    position: absolute;
    z-index: 5;
    top: 0;
    bottom: 0;
    width: 4px;
    margin-left: -2px;
    background: var(--surface-2);
    box-shadow: 0 0 0 1px var(--scrim);
    pointer-events: none;
  }
  .handle {
    position: absolute;
    left: 50%;
    top: 50%;
    width: 52px;
    height: 52px;
    margin: -26px 0 0 -26px;
    border-radius: 50%;
    border: 3px solid var(--border);
    background: var(--surface);
    color: var(--text);
    display: grid;
    place-items: center;
    box-shadow: 0 2px 8px color-mix(in srgb, var(--scrim) 64%, transparent);
  }
</style>
