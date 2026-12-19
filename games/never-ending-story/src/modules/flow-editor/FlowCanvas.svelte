<script lang="ts">
  import { untrack } from 'svelte';
  import { FRAME_W, FRAME_H, type EditorModel, type FlowEdge, type Frame } from './model.ts';
  import { assetSrc, assetUrl } from './assets.ts';

  let { model, selected, focus = 0, onselect, initialZoom = 'fit' }: { model: EditorModel; selected: string | null; focus?: number; onselect: (key: string) => void; initialZoom?: string } = $props();

  let host: HTMLDivElement | undefined = $state();
  let z = $state(1), tx = $state(0), ty = $state(0);
  let vw = $state(1000), vh = $state(700);
  const COLORS: Record<string, string> = { next: 'var(--fe-ink-2)', page: 'var(--fe-muted)', win: 'var(--fe-green)', fail: 'var(--fe-red)', cond: 'var(--fe-blue)', loop: 'var(--fe-red)', door: 'var(--fe-brown)', walk: 'var(--fe-violet)', event: 'var(--fe-blue)', time: 'var(--fe-violet)' };

  function fit() {
    if (!host) return;
    const b = model.bounds;
    z = Math.min((vw - 40) / b.w, (vh - 40) / b.h);
    tx = (vw - b.w * z) / 2; ty = (vh - b.h * z) / 2;
  }
  type Rect = { x: number; y: number; w: number; h: number };
  function centreOn(r: Rect, zoom = Math.max(z, 1.2)) {
    z = zoom; tx = vw / 2 - (r.x + r.w / 2) * z; ty = vh / 2 - (r.y + r.h / 2) * z;
  }
  /** Area to bring into view for a selection: its frame, or a whole chapter section. */
  function rectOf(key: string | null): Rect | undefined {
    if (key?.startsWith('sec:')) { const s = model.sections.find((x) => x.id === key.slice(4)); return s ? { x: s.x, y: s.y, w: s.w, h: s.h } : undefined; }
    const f = frameOf(key);
    return f ? { x: f.x, y: f.y, w: FRAME_W, h: FRAME_H } : undefined;
  }
  function frameOf(key: string | null): Frame | undefined {
    if (!key) return undefined;
    const [t, ...rest] = key.split(':');
    if (t === 'e') { const e = model.edges.find((x) => x.id === rest.join(':')); return e ? model.byId.get(e.from) : undefined; }
    return model.byId.get(t === 'f' ? rest.join(':') : rest[0] ?? '');
  }
  $effect(() => {
    if (!host) return;
    // nes-flow-editor-mobile: on phones the canvas pane can start hidden (0x0); fit again when it first gets a size
    const ro = new ResizeObserver(() => {
      const w = host!.clientWidth, h = host!.clientHeight;
      const wasEmpty = vw === 0 || vh === 0;
      vw = w; vh = h;
      if (wasEmpty && w > 0 && h > 0) { const r = rectOf(selected); if (r && selected) centreOn(r); else fit(); }
    });
    ro.observe(host);
    untrack(() => {
      vw = host!.clientWidth; vh = host!.clientHeight;
      const r = rectOf(selected);
      if (initialZoom === 'fit' || !(parseFloat(initialZoom) > 0)) fit();
      else if (r) centreOn(r, parseFloat(initialZoom));
      else { fit(); zoomBy(parseFloat(initialZoom) / z); }
    });
    return () => ro.disconnect();
  });
  // focus bumps when the selection came from the tree or inspector: bring that frame into view
  let lastFocus = 0;
  $effect(() => {
    if (focus === lastFocus) return;
    lastFocus = focus;
    const key = selected;
    untrack(() => { const r = rectOf(key); if (r) centreOn(r, key?.startsWith('sec:') ? Math.min((vw - 60) / r.w, (vh - 60) / r.h, 1) : undefined); });
  });

  let drag: { x: number; y: number; tx: number; ty: number } | null = null;
  function down(e: PointerEvent) {
    if ((e.target as HTMLElement).closest('[data-sel]')) return;
    drag = { x: e.clientX, y: e.clientY, tx, ty };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function move(e: PointerEvent) { if (drag) { tx = drag.tx + e.clientX - drag.x; ty = drag.ty + e.clientY - drag.y; } }
  function up() { drag = null; }
  function wheel(e: WheelEvent) {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) {
      const r = host!.getBoundingClientRect();
      const mx = e.clientX - r.left, my = e.clientY - r.top;
      const nz = Math.min(4, Math.max(0.08, z * Math.exp(-e.deltaY * 0.0025)));
      tx = mx - ((mx - tx) / z) * nz; ty = my - ((my - ty) / z) * nz; z = nz;
    } else { tx -= e.deltaX; ty -= e.deltaY; }
  }
  function zoomBy(k: number) { const nz = Math.min(4, Math.max(0.08, z * k)); tx = vw / 2 - ((vw / 2 - tx) / z) * nz; ty = vh / 2 - ((vh / 2 - ty) / z) * nz; z = nz; }

  type Path = { d: string; lx: number; ly: number };
  function route(e: FlowEdge): Path {
    const a = model.byId.get(e.from)!, b = model.byId.get(e.to)!;
    const ax = a.x + FRAME_W / 2, bx = b.x + FRAME_W / 2;
    if (e.kind === 'loop') { const top = a.y; return { d: 'M ' + (a.x + FRAME_W - 24) + ' ' + top + ' C ' + (a.x + FRAME_W + 20) + ' ' + (top - 70) + ' ' + (a.x - 20) + ' ' + (top - 70) + ' ' + (a.x + 24) + ' ' + top, lx: ax, ly: top - 54 }; }
    if (e.kind === 'fail' || (e.kind === 'door' && b.x < a.x)) {
      const yb = Math.max(a.y, b.y) + FRAME_H + 40 + (e.kind === 'door' ? 16 : 0);
      return { d: 'M ' + (ax - 12) + ' ' + (a.y + FRAME_H) + ' L ' + (ax - 12) + ' ' + yb + ' L ' + (bx - 12) + ' ' + yb + ' L ' + (bx - 12) + ' ' + (b.y + FRAME_H + 3), lx: (ax + bx) / 2, ly: yb };
    }
    if (e.kind === 'door') {
      const yt = a.y - 46;
      return { d: 'M ' + (ax + 12) + ' ' + a.y + ' L ' + (ax + 12) + ' ' + yt + ' L ' + (bx + 12) + ' ' + yt + ' L ' + (bx + 12) + ' ' + (b.y - 3), lx: (ax + bx) / 2, ly: yt };
    }
    if (a.y === b.y && b.x > a.x) {
      const x1 = a.x + FRAME_W, y1 = a.y + FRAME_H / 2, x2 = b.x, m = (x1 + x2) / 2;
      return { d: 'M ' + x1 + ' ' + y1 + ' L ' + (x2 - 3) + ' ' + y1, lx: m, ly: y1 };
    }
    const y1 = a.y + FRAME_H, y2 = b.y, my = b.y > a.y ? y1 + 55 : y1 + 55;
    return { d: 'M ' + ax + ' ' + y1 + ' L ' + ax + ' ' + my + ' L ' + bx + ' ' + my + ' L ' + bx + ' ' + (b.y > a.y ? y2 - 3 : b.y + FRAME_H + 3), lx: (ax + bx) / 2, ly: my };
  }
  const paths = $derived(model.edges.map((e) => ({ e, p: route(e) })));
  const selFrame = $derived(frameOf(selected));
  const KIND_TH: Record<string, string> = { comic: 'การ์ตูน', dialogue: 'บทสนทนา', inspect: 'ดูของ', minigame: 'มินิเกม', input: 'ใส่รหัส', card: 'การ์ด', end: 'จบ', choice: 'เลือก', walk: 'เดิน', explore: 'สำรวจห้อง', 'event-link': 'ลิงก์ไปอีเวนต์' };
  const showObjects = (f: Frame) => z >= 0.9 || selFrame?.id === f.id;

  // minimap
  const MM_W = 220, MM_H = 130;
  const ms = $derived(Math.min((MM_W - 12) / model.bounds.w, (MM_H - 16) / model.bounds.h));
  function mmClick(e: MouseEvent) {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const wx = (e.clientX - r.left - 6) / ms, wy = (e.clientY - r.top - 12) / ms;
    tx = vw / 2 - wx * z; ty = vh / 2 - wy * z;
  }
</script>

<div class="fe-canvas" bind:this={host} onpointerdown={down} onpointermove={move} onpointerup={up} onwheel={wheel} role="application" aria-label="flow canvas">
  <div class="fe-world" style:transform={'translate(' + tx + 'px,' + ty + 'px) scale(' + z + ')'}>
    {#each model.sections as s (s.id)}
      <button class="fe-section" class:fe-on={selected === 'sec:' + s.id} data-sel style:left={s.x + 'px'} style:top={s.y + 'px'} style:width={s.w + 'px'} style:height={s.h + 'px'} onclick={() => onselect('sec:' + s.id)}><span class="fe-st">{s.title}</span></button>
    {/each}
    <svg class="fe-edges" width={model.bounds.w} height={model.bounds.h}>
      <defs>
        {#each Object.entries(COLORS) as [k, c] (k)}
          <marker id={'fe-ah-' + k} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" style:fill={c} /></marker>
        {/each}
      </defs>
      {#each paths as { e, p } (e.id)}
        <path d={p.d} fill="none" style:stroke={COLORS[e.kind]} stroke-width={selected === 'e:' + e.id ? 4 : 2} stroke-dasharray={e.kind === 'fail' || e.kind === 'loop' || e.kind === 'door' ? '6 4' : undefined} marker-end={'url(#fe-ah-' + e.kind + ')'} />
      {/each}
    </svg>
    {#each model.frames as f (f.id)}
      <div class="fe-frame" class:fe-on={selected === 'f:' + f.id} style:left={f.x + 'px'} style:top={f.y + 'px'} style:width={FRAME_W + 'px'} style:height={FRAME_H + 'px'}>
        <button class="fe-ft" data-sel onclick={() => onselect('f:' + f.id)}><b>{f.id}</b> · {f.title} <span class="fe-kind">{KIND_TH[f.kind] ?? f.kind}</span></button>
        <button class="fe-body" data-sel onclick={() => onselect('f:' + f.id)} aria-label={f.id}>
          {#if f.file}<img use:assetSrc={f.file} alt="" loading="lazy" draggable="false" />
          {:else if f.kind === 'event-link'}<span class="fe-mini fe-eventlink"><span class="fe-mg">🔗</span><b>{f.title}</b><a href={assetUrl('editor') + '?event=' + encodeURIComponent(f.eventLink ?? '')} data-testid="fe-event-link">เปิด Flow Editor ของ {f.eventLink}</a></span>
          {:else if f.kind === 'minigame'}<span class="fe-mini"><span class="fe-mg">🎮</span><b>{f.title}</b><small>{model.doc.steps.find((s) => s.id === f.stepId)?.minigame}</small><small>เล่นในโมดูลมินิเกม ไม่มีภาพฉาก</small></span>
          {:else}<span class="fe-mini fe-noimg"><b>{f.imageName ?? 'ไม่มีภาพ'}</b><small>ภาพเปลี่ยนตามรอบ</small></span>{/if}
        </button>
        <span class="fe-badges">
          {#if f.flags.regen}<span class="fe-flag fe-regen">needs regen</span>{/if}
          {#if f.flags.legacy}<span class="fe-flag fe-legacy">legacy composite</span>{/if}
          {#if f.shot}<span class="fe-flag fe-shot">shot</span>{/if}
        </span>
        {#if showObjects(f)}
          {#each f.placements as c (c.character)}
            <button class="fe-pl" class:fe-on={selected === 'char:' + f.id + ':' + c.character} data-sel style:left={c.x + '%'} style:top={c.y + 14 + '%'} style:z-index={10 + c.z} onclick={() => onselect('char:' + f.id + ':' + c.character)}><span>{c.name}</span></button>
          {/each}
          {#each f.propOverlays as p, i (p)}
            <button class="fe-po" class:fe-on={selected === 'prop:' + f.id + ':' + p} data-sel style:left={6 + i * 32 + '%'} onclick={() => onselect('prop:' + f.id + ':' + p)}><span>{model.name(p)}</span></button>
          {/each}
          {#each f.hotspots as h (h.id)}
            <button class="fe-hs" class:fe-door={h.kind === 'door'} class:fe-on={selected === 'hs:' + f.id + ':' + h.id} data-sel style:left={h.x + '%'} style:top={h.y + '%'} onclick={() => onselect('hs:' + f.id + ':' + h.id)}><span>{h.label?.th ?? h.id}</span></button>
          {/each}
        {/if}
      </div>
    {/each}
    {#each paths as { e, p } (e.id)}
      <button class="fe-elabel" class:fe-on={selected === 'e:' + e.id} data-sel style:left={p.lx + 'px'} style:top={p.ly + 'px'} style:border-color={COLORS[e.kind]} style:color={COLORS[e.kind]} onclick={() => onselect('e:' + e.id)}>{e.label}</button>
    {/each}
  </div>
  <div class="fe-tools">
    <button onclick={() => zoomBy(1 / 1.25)} aria-label="zoom out">－</button>
    <span>{Math.round(z * 100)}%</span>
    <button onclick={() => zoomBy(1.25)} aria-label="zoom in">＋</button>
    <button onclick={fit}>⤢ พอดีจอ</button>
    <span class="fe-hint">ลากเพื่อเลื่อน · Ctrl + ล้อเมาส์เพื่อซูม</span>
  </div>
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="fe-minimap" style:width={MM_W + 'px'} style:height={MM_H + 'px'} onclick={mmClick} data-sel>
    <span class="fe-mmt">minimap</span>
    {#each model.sections as s (s.id)}<i class="fe-mms" style:left={6 + s.x * ms + 'px'} style:top={12 + s.y * ms + 'px'} style:width={s.w * ms + 'px'} style:height={s.h * ms + 'px'}></i>{/each}
    {#each model.frames as f (f.id)}<i class="fe-mmf" class:fe-regen={f.flags.regen} class:fe-legacy={!f.flags.regen && f.flags.legacy} style:left={6 + f.x * ms + 'px'} style:top={12 + f.y * ms + 'px'} style:width={Math.max(2, FRAME_W * ms) + 'px'} style:height={FRAME_H * ms + 'px'}></i>{/each}
    <i class="fe-mmv" style:left={6 + Math.max(0, -tx / z) * ms + 'px'} style:top={12 + Math.max(0, -ty / z) * ms + 'px'} style:width={Math.min(model.bounds.w, vw / z) * ms + 'px'} style:height={Math.min(model.bounds.h, vh / z) * ms + 'px'}></i>
  </div>
</div>

<style>
  .fe-canvas { position: relative; overflow: hidden; background: var(--fe-canvas); height: 100%; cursor: grab; touch-action: none; }
  .fe-world { position: absolute; left: 0; top: 0; transform-origin: 0 0; }
  button { font: inherit; }
  .fe-section { position: absolute; border-radius: 6px; background: var(--fe-section-bg); border: 1px solid var(--fe-section-line); padding: 0; cursor: pointer; }
  .fe-section.fe-on { border: 2px solid var(--fe-blue); }
  .fe-st { position: absolute; top: -26px; left: 0; font-size: 15px; font-weight: 600; color: var(--fe-ink-2); white-space: nowrap; }
  .fe-edges { position: absolute; left: 0; top: 0; overflow: visible; pointer-events: none; }
  .fe-frame { position: absolute; background: var(--fe-white); box-shadow: 0 0 0 1px var(--fe-line); }
  .fe-frame.fe-on { box-shadow: 0 0 0 3px var(--fe-blue); }
  .fe-ft { position: absolute; top: -20px; left: 0; background: none; border: 0; padding: 0; font-size: 11px; color: var(--fe-ink-2); white-space: nowrap; cursor: pointer; max-width: 240px; overflow: hidden; text-overflow: ellipsis; }
  .fe-ft b { font-weight: 600; color: var(--fe-ink); }
  .fe-kind { font-size: 9px; padding: 1px 4px; border-radius: 3px; background: var(--fe-line); }
  .fe-body { all: unset; display: block; width: 100%; height: 100%; cursor: pointer; }
  .fe-body img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .fe-mini { width: 100%; height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px; background: linear-gradient(160deg, var(--fe-mini-a), var(--fe-mini-b)); color: var(--fe-white); text-align: center; padding: 8px; box-sizing: border-box; font-size: 12px; }
  .fe-mini small { font-size: 10px; opacity: 0.85; }
  .fe-mg { font-size: 32px; }
  .fe-noimg { background: var(--fe-line); color: var(--fe-ink-2); }
  .fe-badges { position: absolute; top: 4px; right: 4px; display: flex; flex-direction: column; align-items: flex-end; gap: 3px; pointer-events: none; }
  .fe-flag { font-size: 9px; padding: 1px 5px; border-radius: 3px; color: var(--fe-white); font-weight: 600; }
  .fe-regen { background: var(--fe-red); } .fe-legacy { background: var(--fe-purple); } .fe-shot { background: var(--fe-blue); }
  .fe-pl { position: absolute; width: 26%; height: 40%; transform: translate(-50%, -100%); border: 2px dashed var(--fe-pink); background: var(--fe-glass); border-radius: 8px; display: flex; align-items: flex-end; justify-content: center; padding: 0 0 4px; cursor: pointer; }
  .fe-pl span { background: var(--fe-pink); color: var(--fe-white); font-size: 10px; font-weight: 600; padding: 0 4px; border-radius: 3px; white-space: nowrap; }
  .fe-po { position: absolute; bottom: 6%; width: 28%; height: 12%; border: 2px solid var(--fe-orange); background: var(--fe-orange-a); border-radius: 6px; cursor: pointer; padding: 0; }
  .fe-po span { position: absolute; bottom: 100%; left: 0; font-size: 10px; background: var(--fe-orange); color: var(--fe-white); padding: 0 4px; border-radius: 3px; white-space: nowrap; }
  .fe-hs { position: absolute; width: 22px; height: 22px; transform: translate(-50%, -50%); border-radius: 50%; border: 2px solid var(--fe-blue); background: var(--fe-blue-a); cursor: pointer; padding: 0; z-index: 30; }
  .fe-hs.fe-door { border-color: var(--fe-green); background: var(--fe-green-a); }
  .fe-hs span { position: absolute; top: 100%; left: 50%; transform: translateX(-50%); margin-top: 2px; font-size: 10px; background: var(--fe-blue); color: var(--fe-white); padding: 0 4px; border-radius: 3px; white-space: nowrap; }
  .fe-hs.fe-door span { background: var(--fe-green); }
  .fe-on.fe-hs, .fe-on.fe-pl, .fe-on.fe-po { outline: 3px solid var(--fe-yellow); outline-offset: 2px; }
  .fe-elabel { position: absolute; transform: translate(-50%, -50%); font-size: 10px; padding: 1px 6px; border-radius: 9px; background: var(--fe-white); border: 1px solid; white-space: nowrap; cursor: pointer; max-width: 130px; overflow: hidden; text-overflow: ellipsis; z-index: 40; }
  .fe-elabel.fe-on { outline: 2px solid var(--fe-yellow); font-weight: 600; max-width: none; }
  .fe-tools { position: absolute; left: 50%; bottom: 12px; transform: translateX(-50%); background: var(--fe-bar); color: var(--fe-white); border-radius: 8px; display: flex; gap: 4px; align-items: center; padding: 4px 8px; font-size: 12px; }
  .fe-tools button { background: var(--fe-bar-2); color: var(--fe-white); border: 0; border-radius: 5px; padding: 3px 9px; cursor: pointer; }
  .fe-hint { color: var(--fe-muted); font-size: 11px; margin-left: 6px; }
  .fe-minimap { position: absolute; right: 12px; bottom: 12px; background: var(--fe-white); border: 1px solid var(--fe-line); border-radius: 6px; box-shadow: 0 2px 8px var(--fe-shadow); overflow: hidden; cursor: pointer; }
  .fe-minimap i { position: absolute; display: block; }
  .fe-mmt { position: absolute; left: 6px; top: 1px; font-size: 9px; color: var(--fe-muted); }
  .fe-mms { background: var(--fe-line); border-radius: 1px; }
  .fe-mmf { background: var(--fe-muted); } .fe-mmf.fe-regen { background: var(--fe-red); } .fe-mmf.fe-legacy { background: var(--fe-purple); }
  .fe-mmv { border: 1.5px solid var(--fe-blue); background: var(--fe-blue-a2); }
  /* nes-flow-editor-mobile: on a phone the zoom bar and the minimap overlap; stack them and drop the mouse hint */
  @media (max-width: 999px) {
    .fe-hint { display: none; }
    .fe-tools { left: 8px; bottom: 8px; transform: none; }
    .fe-tools button { min-height: 32px; min-width: 32px; }
    .fe-minimap { right: 8px; bottom: 56px; max-width: calc(100% - 16px); }
  }
</style>
