<script lang="ts">
  import { onMount } from 'svelte';
  import { god, ApiError } from '../god/api';
  import { appBase } from '../../lib/deployment';
  import { buildModel, pathTo, type EditorData, type EditorModel, type TreeNode } from './model.ts';
  import { assetUrl } from './assets.ts';
  import { EDITOR_FLAG, canOpenEditor, pickEditorEvent, type EditorEvents } from './gate.ts';
  import FlowCanvas from './FlowCanvas.svelte';
  import Tree from './Tree.svelte';
  import Inspector from './Inspector.svelte';
  import MapView from './MapView.svelte';
  import CoverageView from './CoverageView.svelte';
  import { version } from './module.json';

  type Tab = 'flow' | 'world' | 'map' | 'coverage';
  const TABS: { id: Tab; label: string }[] = [{ id: 'flow', label: 'Flow' }, { id: 'world', label: 'World' }, { id: 'map', label: 'Map' }, { id: 'coverage', label: 'Coverage' }];
  const q = new URLSearchParams(location.search);
  let gate = $state<'checking' | 'loading' | 'ok' | 'login' | 'denied' | 'error' | 'noevent'>('checking');
  let model = $state.raw<EditorModel | null>(null);
  let tab = $state<Tab>((['flow', 'world', 'map', 'coverage'] as Tab[]).includes(q.get('tab') as Tab) ? (q.get('tab') as Tab) : 'flow');
  let selected = $state<string | null>(q.get('sel'));
  // nes-god-event-detail: ?event=<eventId> opens that event; missing = the default (case-02).
  let eventId = $state<string>(q.get('event')?.trim() || 'case-02');
  const backHref = $derived(`${appBase()}/god#/events/${encodeURIComponent(eventId)}`);
  let focus = $state(0);
  let open = $state(new Set<string>());

  // The case + world data is not in this bundle: it comes from GET /api/god/editor-data after the gate passes.
  async function load() {
    gate = 'checking';
    try {
      const me = await god<{ actions?: string[] }>('me');
      if (!canOpenEditor(me.actions)) { gate = 'denied'; return; }
    } catch (e) {
      gate = e instanceof ApiError && (e.status === 401 || e.status === 403) ? 'login' : 'error';
      return;
    }
    gate = 'loading';
    try {
      const res = await god<{ data?: EditorEvents<EditorData> }>('editor-data');
      if (!res.data || !res.data.events || typeof res.data.events !== 'object') { gate = 'error'; return; }
      const pick = pickEditorEvent(res.data, q.get('event'));
      eventId = pick.eventId;
      if (!pick.data) { gate = 'noevent'; return; }
      if (!pick.data.caseDoc || !Array.isArray(pick.data.worldFiles)) { gate = 'error'; return; }
      model = buildModel(pick.data);
      for (const n of [...model.caseTree, ...model.worldTree].slice(0, 12)) open.add(n.key);
      if (selected) expandTo(selected);
      open = new Set(open);
      gate = 'ok';
    } catch (e) {
      gate = e instanceof ApiError && e.status === 401 ? 'login' : e instanceof ApiError && e.status === 403 ? 'denied' : 'error';
    }
  }
  onMount(load);

  const tree = $derived<TreeNode[]>(model ? (tab === 'flow' ? model.caseTree : model.worldTree) : []);
  const info = $derived(model && selected ? model.inspect(selected) : null);
  // World tab: an entry with no picture of its own (a character, a room) shows the pictures of the entries it links to
  const linked = $derived.by(() => {
    if (!model || !info || info.image || info.sections.some((s) => s.images?.length)) return [];
    const out: { src: string; caption: string; link: string }[] = [];
    for (const r of info.sections.flatMap((s) => s.rows ?? [])) {
      if (!r.link?.startsWith('w:') || r.link === selected || out.some((o) => o.link === r.link)) continue;
      const img = model.inspect(r.link).image;
      if (img) out.push({ src: img, caption: r.k + ' · ' + r.v, link: r.link });
      if (out.length >= 12) break;
    }
    return out;
  });

  function expandTo(key: string) {
    if (!model) return;
    for (const k of [...pathTo(model.caseTree, key), ...pathTo(model.worldTree, key)].slice(0, -1)) open.add(k);
  }
  function select(key: string, from: 'canvas' | 'other' = 'other') {
    selected = key;
    if (key.startsWith('w:') && tab === 'flow') tab = 'world';
    else if (!key.startsWith('w:') && tab !== 'flow') tab = 'flow';
    expandTo(key); open = new Set(open);
    if (from !== 'canvas') focus++;
    const u = new URL(location.href);
    u.searchParams.set('tab', tab); u.searchParams.set('sel', key); u.searchParams.delete('zoom');
    history.replaceState(null, '', u);
    queueMicrotask(() => document.querySelector('.fe-left [data-key="' + CSS.escape(key) + '"]')?.scrollIntoView({ block: 'nearest' }));
  }
  function toggle(key: string) { if (open.has(key)) open.delete(key); else open.add(key); open = new Set(open); }
  function setTab(t: Tab) { tab = t; const u = new URL(location.href); u.searchParams.set('tab', t); history.replaceState(null, '', u); }
  const stats = $derived(model ? model.frames.length + ' ฉาก · ' + model.sections.length + ' กลุ่ม · ' + model.edges.length + ' ลูกศร · ต้อง regen ' + model.regen.length : '');
</script>

{#if gate !== 'ok' || !model}
  <div class="fe-gate">
    <h1>NES Flow Editor</h1>
    {#if gate === 'checking'}<p>กำลังตรวจสิทธิ์ God…</p>
    {:else if gate === 'login'}<p>หน้านี้สำหรับ God เท่านั้น กรุณาเข้าสู่ระบบที่หน้า God ก่อน</p><a href={appBase() + '/god'}>ไปหน้า God</a>
    {:else if gate === 'denied'}<p>บัญชีนี้ไม่มีสิทธิ์ (ต้องมี admin:access และ {EDITOR_FLAG})</p><a href={appBase() + '/god'}>กลับหน้า God</a>
    {:else if gate === 'loading'}<p>กำลังโหลดข้อมูลคดีและคลังโลก…</p>
    {:else if gate === 'noevent'}<p data-testid="fe-no-event">ไม่พบข้อมูล Flow Editor ของอีเวนต์ «{eventId}» (อีเวนต์นี้ยังไม่มีข้อมูล หรือไม่มีอีเวนต์นี้)</p><a href={backHref} data-testid="fe-back-event">กลับไปหน้ารายละเอียดอีเวนต์</a>
    {:else}<p>โหลดข้อมูลไม่สำเร็จ</p><button class="fe-retry" onclick={load}>ลองใหม่</button>{/if}
  </div>
{:else}
  <div class="fe-app">
    <header class="fe-top">
      <b class="fe-logo">◆ NES Flow Editor</b>
      <span class="fe-file">case02.yaml · {model.doc.case.id ?? 'case'}</span>
      <nav>{#each TABS as t (t.id)}<button class:fe-on={tab === t.id} onclick={() => setTab(t.id)}>{t.label}</button>{/each}</nav>
      <span class="fe-stats">{stats}</span>
      <span class="fe-ro">อ่านอย่างเดียว · v{version}</span>
    </header>
    <div class="fe-main" class:fe-noleft={tab === 'map' || tab === 'coverage'}>
      {#if tab === 'flow' || tab === 'world'}
        <aside class="fe-left">
          <div class="fe-ph">{tab === 'flow' ? 'Component Tree · คดี' : 'คลังโลก (world library)'}</div>
          <Tree nodes={tree} {selected} {open} onselect={(k) => select(k)} ontoggle={toggle} />
        </aside>
      {/if}
      <main class="fe-centre">
        {#if tab === 'flow'}
          <FlowCanvas {model} {selected} {focus} initialZoom={q.get('zoom') ?? 'fit'} onselect={(k) => select(k, 'canvas')} />
        {:else if tab === 'world'}
          <div class="fe-wv">
            {#if info}
              <h2>{info.title} <small>{info.kind}</small></h2>
              {#if info.image}<img class="fe-big" src={assetUrl(info.image)} alt="" />{/if}
              {#each info.sections.filter((s) => s.images?.length) as s, i (i)}
                <h3>{s.title}</h3>
                <div class="fe-grid">{#each s.images ?? [] as im, j (j)}<button onclick={() => im.link && select(im.link)}><img src={assetUrl(im.src)} alt="" loading="lazy" /><span>{im.caption}</span></button>{/each}</div>
              {/each}
              {#if linked.length}
                <h3>ภาพจากรายการที่ลิงก์ไว้</h3>
                <div class="fe-grid">{#each linked as im (im.link)}<button onclick={() => select(im.link)}><img src={assetUrl(im.src)} alt="" loading="lazy" /><span>{im.caption}</span></button>{/each}</div>
              {:else if !info.image && !info.sections.some((s) => s.images?.length)}<p class="fe-muted">รายการนี้ไม่มีภาพ ดู property ทางขวา</p>{/if}
            {:else}<p class="fe-muted">เลือกรายการในคลังโลกทางซ้าย</p>{/if}
          </div>
        {:else if tab === 'map'}
          <MapView {model} {selected} onselect={(k) => (selected = k)} />
        {:else}
          <CoverageView {model} onselect={(k) => (selected = k)} />
        {/if}
      </main>
      <aside class="fe-right"><div class="fe-ph">Inspector</div><Inspector {info} onselect={(k) => select(k)} /></aside>
    </div>
  </div>
{/if}

<style>
  :global(body) { margin: 0; font-family: 'Noto Sans Thai', system-ui, sans-serif; background: var(--fe-canvas); }
  .fe-gate { max-width: 420px; margin: 18vh auto; text-align: center; color: var(--fe-ink); font-size: 14px; }
  .fe-gate a { color: var(--fe-link); }
  .fe-app { height: 100vh; display: flex; flex-direction: column; }
  .fe-top { height: 42px; flex: none; background: var(--fe-bar); color: var(--fe-white); display: flex; align-items: center; gap: 14px; padding: 0 12px; font-size: 12px; }
  .fe-logo { font-size: 13px; }
  .fe-file { color: var(--fe-muted); }
  nav { display: flex; gap: 2px; margin-left: 10px; }
  nav button { background: none; border: 0; color: var(--fe-muted); padding: 6px 12px; border-radius: 5px; cursor: pointer; font: inherit; }
  nav button.fe-on { background: var(--fe-blue); color: var(--fe-white); font-weight: 600; }
  .fe-stats { margin-left: auto; color: var(--fe-muted); }
  .fe-ro { color: var(--fe-yellow); }
  .fe-main { flex: 1; min-height: 0; display: grid; grid-template-columns: 250px 1fr 300px; }
  .fe-main.fe-noleft { grid-template-columns: 1fr 300px; }
  .fe-left, .fe-right { background: var(--fe-white); overflow: auto; min-height: 0; }
  .fe-left { border-right: 1px solid var(--fe-line); }
  .fe-right { border-left: 1px solid var(--fe-line); }
  .fe-ph { position: sticky; top: 0; background: var(--fe-white); z-index: 1; font-size: 11px; font-weight: 600; color: var(--fe-ink-2); padding: 9px 12px; border-bottom: 1px solid var(--fe-line); }
  .fe-centre { min-width: 0; min-height: 0; position: relative; }
  .fe-wv { height: 100%; overflow: auto; padding: 18px 22px; box-sizing: border-box; background: var(--fe-canvas); }
  .fe-wv h2 { margin: 0 0 10px; font-size: 16px; } .fe-wv h2 small { color: var(--fe-muted); font-weight: 400; font-size: 12px; }
  .fe-wv h3 { font-size: 12px; color: var(--fe-ink-2); margin: 16px 0 6px; }
  .fe-big { max-width: 100%; max-height: 52vh; display: block; background: var(--fe-white); border-radius: 4px; box-shadow: 0 1px 4px var(--fe-shadow); }
  .fe-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; }
  .fe-grid button { background: var(--fe-white); border: 1px solid var(--fe-line); border-radius: 4px; padding: 0; cursor: pointer; font: inherit; text-align: left; }
  .fe-grid img { width: 100%; aspect-ratio: 4 / 3; object-fit: cover; display: block; }
  .fe-grid span { display: block; font-size: 10px; padding: 3px 5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .fe-muted { color: var(--fe-muted); }
</style>
