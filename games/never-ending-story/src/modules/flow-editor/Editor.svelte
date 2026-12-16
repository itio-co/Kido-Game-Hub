<script lang="ts">
  import { onMount } from 'svelte';
  import { god, ApiError } from '../god/api';
  import { appBase, appStorage } from '../../lib/deployment';
  import { buildModel, pathTo, type EditorData, type EditorModel, type TreeNode } from './model.ts';
  import { assetUrl } from './assets.ts';
  import { EDITOR_FLAG, canOpenEditor, pickEditorEvent, type EditorEvents } from './gate.ts';
  import FlowCanvas from './FlowCanvas.svelte';
  import FieldEditor from './FieldEditor.svelte';
  import { openDoc, docText, setAt, deleteAt, addItem, moveItem, valueAt, pathForKey, edgesFrom, suggestions, type YDoc, type YPath, type FieldOps } from './yamlEdit.ts';
  import { parseYaml, validateCase } from '../case-flow/index.ts';
  import { indexWorld } from '../world/index.ts';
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
  // nes-case01-flow: editing (owner decisions 2026-12-16). Two modes over one draft text: fields (forms in the inspector that edit
  // the YAML Document in place) and YAML (the whole file as text). Save = POST /api/god/editor-pr/start (server validates,
  // answers a GitHub OAuth URL) -> GitHub -> /never/god/github/editor?code&state -> POST .../finish: the server commits as the
  // God's own GitHub account, into their open editor PR or a new one. The draft waits in sessionStorage during the round trip.
  type GhStatus = { configured: boolean; linked: boolean; login: string | null; canLink: boolean };
  type Pending = { eventId: string; yaml?: string; note?: string };
  const PENDING_KEY = 'fe-pending-save';
  const savedKey = (id: string) => 'fe-saved:' + id;
  let baseData = $state.raw<EditorData | null>(null);
  let caseYaml = $state<string | null>(null);
  let editing = $state(false);
  let editMode = $state<'fields' | 'yaml'>('fields');
  let draft = $state('');
  let savedYaml = $state<string | null>(null);
  let savedPr = $state<{ number: number; url: string } | null>(null);
  let saveNote = $state('');
  let saving = $state(false);
  let saveMsg = $state<{ kind: 'ok' | 'err' | 'info'; text: string; url?: string } | null>(null);
  let gh = $state<GhStatus | null>(null);
  let localErrors = $state(0);
  let yamlError = $state<string | null>(null);
  let ydoc = $state.raw<YDoc | null>(null);
  let ydocSrc = $state<string | null>(null);
  let rev = $state(0);
  const canSave = $derived(eventId === 'case-01' && caseYaml !== null);
  const dirty = $derived(caseYaml !== null && draft !== (savedYaml ?? caseYaml));
  const changedFromProd = $derived(caseYaml !== null && draft !== caseYaml);

  // GitHub OAuth came back here (/never/god/github/editor?code&state): read it once and drop it from the URL.
  let callback: { code: string | null; state: string | null; error: string | null; pending: Pending | null } | null = null;
  if (/\/god\/github\/editor\/?$/.test(location.pathname)) {
    let pending: Pending | null = null;
    try { pending = JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? 'null') as Pending | null; } catch { pending = null; }
    sessionStorage.removeItem(PENDING_KEY);
    callback = { code: q.get('code'), state: q.get('state'), error: q.get('error'), pending };
    const ev = pending?.eventId ?? 'case-01';
    q.delete('code'); q.delete('state'); q.delete('error'); q.set('event', ev);
    history.replaceState(null, '', appBase() + '/editor?event=' + encodeURIComponent(ev));
  }

  function errText(e: unknown): string {
    const st = e instanceof ApiError ? e.status : 0;
    const d = e instanceof ApiError ? e.data : {};
    const code = typeof d.error === 'string' ? d.error : e instanceof ApiError ? e.code : '';
    if (code === 'yaml-parse') return 'YAML ผิดรูปแบบ: ' + String(d.message ?? '');
    if (code === 'invalid') return 'ไฟล์ไม่ผ่านการตรวจ: ' + ((d.issues as { path: string; message: string }[] | undefined) ?? []).map((i) => i.path + ' ' + i.message).join(' · ');
    if (code === 'no-changes') return 'ไม่มีการเปลี่ยนแปลง';
    if (code === 'github-not-configured') return 'ระบบยังไม่ได้ตั้ง GitHub OAuth (เจ้าของต้องตั้งค่า)';
    if (code === 'no-player') return 'ต้องเข้าสู่ระบบด้วยบัญชีผู้เล่นที่เป็น God (เข้าด้วยรหัสผ่านอย่างเดียวเปิด PR ในชื่อคุณไม่ได้)';
    if (code === 'github-mismatch') return 'บัญชี GitHub ที่เพิ่งอนุญาตไม่ใช่บัญชีที่เชื่อมไว้ (@' + String(d.login ?? '') + ')';
    if (code === 'github-taken') return 'บัญชี GitHub นี้เชื่อมกับผู้เล่นอื่นอยู่แล้ว';
    if (code === 'github-scope') return 'GitHub ไม่ได้ให้สิทธิ์เขียน repo (public_repo)';
    if (code === 'github-no-write') return 'บัญชี GitHub @' + String(d.login ?? '') + ' ไม่มีสิทธิ์เขียน itio-co/Kido-Game-Hub';
    if (code === 'bad-state') return 'การยืนยันกับ GitHub หมดอายุ ลองบันทึกใหม่';
    if (st === 401 || st === 403) return 'ไม่มีสิทธิ์บันทึก (ต้องเป็น God และเปิด feature:flow-editor)';
    return 'บันทึกไม่สำเร็จ (' + (code || st) + ')';
  }

  async function loadGh() {
    try { gh = await god<GhStatus>('editor-pr/status'); } catch { gh = null; }
  }

  /** Save (or link only, without yaml): the server validates, then we go to GitHub and come back to finish. */
  async function startSave(linkOnly = false) {
    if (saving || (!linkOnly && !changedFromProd)) return;
    saving = true; saveMsg = null;
    try {
      const body: Pending = linkOnly ? { eventId } : { eventId, yaml: draft, note: saveNote };
      const res = await god<{ url?: string }>('editor-pr/start', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      if (!res.url) throw new ApiError(0, 'no-url');
      sessionStorage.setItem(PENDING_KEY, JSON.stringify(body));
      saveMsg = { kind: 'info', text: 'กำลังไป GitHub เพื่อยืนยันบัญชี…' };
      location.assign(res.url);
    } catch (e) { saveMsg = { kind: 'err', text: errText(e) }; saving = false; }
  }

  async function finishSave(cb: NonNullable<typeof callback>) {
    if (cb.error || !cb.code || !cb.state || !cb.pending) { saveMsg = { kind: 'err', text: cb.error ? 'ยกเลิกที่ GitHub (' + cb.error + ')' : 'ไม่พบงานที่รอบันทึก ลองใหม่' }; if (cb.pending?.yaml) { draft = cb.pending.yaml; editing = true; } return; }
    editing = true; saving = true;
    if (cb.pending.yaml) { draft = cb.pending.yaml; saveNote = cb.pending.note ?? ''; }
    saveMsg = { kind: 'info', text: cb.pending.yaml ? 'กำลังบันทึกเป็น PR…' : 'กำลังเชื่อมบัญชี GitHub…' };
    try {
      const res = await god<{ login?: string; linked?: boolean; added?: boolean; pr?: { number: number; url: string }; mainChanged?: boolean }>('editor-pr/finish', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...cb.pending, code: cb.code, state: cb.state }) });
      if (!cb.pending.yaml) { saveMsg = { kind: 'ok', text: 'เชื่อมบัญชี GitHub @' + (res.login ?? '') + ' แล้ว' }; }
      else {
        const pr = res.pr!;
        savedYaml = cb.pending.yaml; savedPr = pr;
        try { appStorage.setItem(savedKey(eventId), JSON.stringify({ yaml: cb.pending.yaml, pr })); } catch { /* storage full: the PR still has it */ }
        saveMsg = { kind: 'ok', url: pr.url, text: (res.added ? 'เพิ่ม commit เข้า PR #' + pr.number + ' ของคุณ' : 'เปิด PR #' + pr.number) + ' ในชื่อ @' + (res.login ?? '') + ' แล้ว' + (res.mainChanged ? ' · main แก้ไฟล์นี้หลังเวอร์ชันใน editor ไปแก้ conflict ใน PR' : '') };
      }
    } catch (e) { saveMsg = { kind: 'err', text: errText(e) }; }
    finally { saving = false; await loadGh(); }
  }

  // field mode: keep a YAML Document in step with the draft (re-parse only when the text changed outside the form)
  $effect(() => {
    if (!editing || editMode !== 'fields' || draft === ydocSrc) return;
    const d = openDoc(draft);
    if (d.errors.length) { yamlError = d.errors[0]!.message.split('\n')[0]!; ydoc = null; }
    else { yamlError = null; ydoc = d; }
    ydocSrc = draft; rev++;
  });
  function apply(fn: (d: YDoc) => void) {
    if (!ydoc) return;
    fn(ydoc);
    draft = docText(ydoc, caseYaml ?? undefined); ydocSrc = draft; rev++;
  }
  const ops: FieldOps = {
    set: (p, v) => apply((d) => setAt(d, p, v)), del: (p) => apply((d) => deleteAt(d, p)),
    add: (p, v) => apply((d) => addItem(d, p, v)), move: (p, a, b) => apply((d) => moveItem(d, p, a, b)),
  };
  const draftJs = $derived.by(() => { void rev; return ydoc ? ydoc.toJS() : null; });
  const sugg = $derived(suggestions(draftJs));
  const selPath = $derived<YPath | null>(draftJs && selected ? pathForKey(selected, draftJs) : null);
  const selValue = $derived.by(() => { void rev; return ydoc && selPath ? valueAt(ydoc, selPath) : null; });
  const selStep = $derived(selPath && selPath.length === 2 && selPath[0] === 'steps' ? String((selValue as { id?: unknown } | null)?.id ?? '') : '');

  // live preview: the canvas and the check follow the draft (both modes), a moment after typing stops
  let previewTimer: number | undefined;
  $effect(() => {
    const text = draft; const base = baseData;
    if (!editing || !base) return;
    clearTimeout(previewTimer);
    previewTimer = setTimeout(() => {
      try {
        const doc = parseYaml(text);
        localErrors = validateCase(doc, indexWorld(base.worldFiles)).filter((i) => i.level === 'error').length;
        model = buildModel({ ...base, caseDoc: doc as EditorData['caseDoc'] });
        if (editMode === 'yaml') yamlError = null;
      } catch (e) { yamlError = e instanceof Error ? e.message : String(e); }
    }, 350);
  });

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
      baseData = pick.data;
      caseYaml = typeof pick.data.caseYaml === 'string' ? pick.data.caseYaml : null;
      draft = caseYaml ?? '';
      // a God's last saved version (in their PR, not on prod yet) is where their next edit starts
      try {
        const saved = JSON.parse(appStorage.getItem(savedKey(eventId)) ?? 'null') as { yaml?: string; pr?: { number: number; url: string } } | null;
        if (saved?.yaml && caseYaml !== null && saved.yaml !== caseYaml) { savedYaml = saved.yaml; savedPr = saved.pr ?? null; draft = saved.yaml; }
      } catch { /* ignore */ }
      for (const n of [...model.caseTree, ...model.worldTree].slice(0, 12)) open.add(n.key);
      if (selected) expandTo(selected);
      open = new Set(open);
      gate = 'ok';
      if (callback) { const cb = callback; callback = null; await finishSave(cb); }
      if (eventId === 'case-01') void loadGh();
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
      <span class="fe-file">{model.doc.case.id === 'case-01' ? 'case01.yaml' : 'case02.yaml'} · {model.doc.case.id ?? 'case'}</span>
      <nav>{#each TABS as t (t.id)}<button class:fe-on={tab === t.id} onclick={() => setTab(t.id)}>{t.label}</button>{/each}</nav>
      <span class="fe-stats">{stats}</span>
      {#if canSave}<button class="fe-editbtn" data-testid="fe-edit" onclick={() => { editing = !editing; }}>{editing ? 'ปิดการแก้ไข' : 'แก้ไข'}</button>{/if}
      <span class="fe-ro">{canSave ? (dirty ? 'มีการแก้ไขที่ยังไม่บันทึก' : 'แก้ไขได้ · บันทึกเป็น PR') : 'อ่านอย่างเดียว'} · v{version}</span>
    </header>
    {#if editing && canSave}
      <div class="fe-editbar" data-testid="fe-edit-panel">
        <div class="fe-modes"><button class:fe-on={editMode === 'fields'} data-testid="fe-mode-fields" onclick={() => (editMode = 'fields')}>ช่องกรอก</button><button class:fe-on={editMode === 'yaml'} data-testid="fe-mode-yaml" onclick={() => (editMode = 'yaml')}>YAML</button></div>
        <span class="fe-gh" data-testid="fe-gh">
          {#if !gh}…
          {:else if !gh.configured}<span class="fe-err">GitHub OAuth ยังไม่ได้ตั้งค่า</span>
          {:else if !gh.canLink}<span class="fe-err">ต้องเข้าด้วยบัญชีผู้เล่นที่เป็น God</span>
          {:else if !gh.linked}ยังไม่ได้เชื่อม GitHub <button data-testid="fe-gh-link" onclick={() => startSave(true)} disabled={saving}>เชื่อมบัญชี GitHub</button>
          {:else}PR ในชื่อ <b>@{gh.login}</b>{/if}
        </span>
        <span class:fe-err={localErrors > 0} class="fe-check" data-testid="fe-check">{yamlError ? 'YAML ผิดรูปแบบ' : localErrors ? 'ตรวจไม่ผ่าน ' + localErrors : 'ตรวจผ่าน'}</span>
        {#if savedPr}<a class="fe-prlink" href={savedPr.url} target="_blank" rel="noopener" data-testid="fe-my-pr">PR #{savedPr.number} ของคุณ</a>{/if}
        <input data-testid="fe-note" bind:value={saveNote} maxlength="500" placeholder="หมายเหตุถึงผู้รีวิว (ไม่บังคับ)" />
        <button data-testid="fe-revert" onclick={() => { draft = savedYaml ?? caseYaml ?? ''; saveMsg = null; }} disabled={!dirty || saving}>คืนค่า</button>
        <button class="fe-save" data-testid="fe-save" onclick={() => startSave(false)} disabled={!changedFromProd || saving || !!yamlError || localErrors > 0 || !gh?.configured || !gh?.canLink}>{saving ? 'กำลังบันทึก…' : gh && !gh.linked ? 'เชื่อม GitHub แล้วบันทึกเป็น PR' : 'บันทึกเป็น PR'}</button>
      </div>
      {#if saveMsg}<div class="fe-msg" class:fe-ok={saveMsg.kind === 'ok'} class:fe-err={saveMsg.kind === 'err'} data-testid="fe-save-msg">{saveMsg.text} {#if saveMsg.url}<a href={saveMsg.url} target="_blank" rel="noopener">เปิด PR</a>{/if}</div>{/if}
      {#if editMode === 'yaml'}
        <section class="fe-edit"><textarea data-testid="fe-yaml" bind:value={draft} spellcheck="false" aria-label="case01.yaml"></textarea>{#if yamlError}<p class="fe-err fe-yerr">{yamlError}</p>{/if}</section>
      {/if}
    {/if}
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
      <aside class="fe-right" class:fe-wide={editing && editMode === 'fields'}>
        {#if editing && canSave && editMode === 'fields'}
          <div class="fe-ph">แก้ไขแบบช่องกรอก</div>
          <div class="fe-fields" data-testid="fe-fields">
            {#each Object.entries(sugg) as [k, vals] (k)}<datalist id={'fe-dl-' + k}>{#each vals as v (v)}<option value={v}></option>{/each}</datalist>{/each}
            {#if yamlError}<p class="fe-err">YAML ผิดรูปแบบ แก้ในโหมด YAML ก่อน: {yamlError}</p>
            {:else if !selPath}<p class="fe-muted">เลือกฉาก จุดกด step ลูกศร หรือบท แล้วแก้ช่องที่นี่ หรือ <button class="fe-linkbtn" data-testid="fe-whole" onclick={() => select('case')}>แก้ทุกช่องของไฟล์</button>{selected ? ' (รายการนี้คำนวณจากข้อมูลอื่น แก้ตรงไม่ได้)' : ''}</p>
            {:else}
              <h3 class="fe-fh">{selPath.length ? selPath.join(' › ') : 'ทั้งไฟล์ case01.yaml'}</h3>
              {#key selPath.join('.')}<FieldEditor value={selValue} path={selPath} name={String(selPath.at(-1) ?? '')} openDepth={selPath.length ? 2 : 1} {sugg} {ops} />{/key}
              {#if selStep}
                <h3 class="fe-fh">ลูกศรออกจาก step «{selStep}» (edges)</h3>
                {#each edgesFrom(draftJs, selStep) as i (i)}
                  <div class="fe-edge" data-testid={'fe-edge-' + i}><FieldEditor value={valueAt(ydoc!, ['edges', i])} path={['edges', i]} name="edge" {sugg} {ops} /><button onclick={() => ops.del(['edges', i])}>ลบลูกศร</button></div>
                {/each}
                <button data-testid="fe-edge-add" onclick={() => ops.add(['edges'], { from: selStep, to: '', when: '' })}>+ ลูกศรใหม่จาก step นี้</button>
              {/if}
            {/if}
          </div>
        {/if}
        <div class="fe-ph">Inspector</div><Inspector {info} onselect={(k) => select(k)} />
      </aside>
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
  .fe-editbtn, .fe-editbar button, .fe-fields > button, .fe-edge button { font: inherit; cursor: pointer; border: 1px solid var(--fe-line); border-radius: 6px; padding: 3px 10px; background: var(--fe-white); color: var(--fe-ink); }
  .fe-editbar { flex: none; display: flex; align-items: center; gap: 8px; padding: 6px 12px; font-size: 12px; background: var(--fe-white); border-bottom: 1px solid var(--fe-line); flex-wrap: wrap; }
  .fe-editbar input { flex: 1; min-width: 140px; font: inherit; padding: 3px 8px; }
  .fe-editbar .fe-save { background: var(--fe-blue); color: var(--fe-white); }
  .fe-editbar button:disabled { opacity: .5; cursor: default; }
  .fe-modes { display: flex; } .fe-modes button { border-radius: 0; } .fe-modes button.fe-on { background: var(--fe-blue); color: var(--fe-white); }
  .fe-gh button { padding: 1px 8px; margin-left: 4px; }
  .fe-check { color: var(--fe-green-ink); } .fe-prlink { color: var(--fe-link); }
  .fe-msg { flex: none; padding: 4px 12px; font-size: 12px; background: var(--fe-white); border-bottom: 1px solid var(--fe-line); }
  .fe-edit { flex: none; display: flex; flex-direction: column; height: 45%; border-bottom: 1px solid var(--fe-line); background: var(--fe-white); }
  .fe-edit textarea { flex: 1; min-height: 0; border: 0; padding: 8px 12px; font: 12px/1.45 ui-monospace, monospace; resize: none; white-space: pre; }
  .fe-yerr { margin: 0; padding: 4px 12px; font-size: 12px; }
  .fe-fields { padding: 8px 10px 14px; font-size: 12px; border-bottom: 2px solid var(--fe-line); }
  .fe-fh { font-size: 11px; color: var(--fe-ink-2); margin: 6px 0; word-break: break-all; }
  .fe-edge { border: 1px dashed var(--fe-line); border-radius: 4px; padding: 4px; margin: 4px 0; }
  .fe-linkbtn { background: none; border: 0; color: var(--fe-link); cursor: pointer; padding: 0; font: inherit; text-decoration: underline; }
  .fe-main:has(.fe-wide) { grid-template-columns: 250px 1fr 400px; }
  .fe-ok { color: var(--fe-green-ink); } .fe-err { color: var(--fe-red-ink); }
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
