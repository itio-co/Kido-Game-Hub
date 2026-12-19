<script lang="ts">
  import { onMount } from 'svelte';
  import { god, ApiError } from '../god/api';
  import { appBase } from '../../lib/deployment';
  import { buildModel, pathTo, type EditorData, type EditorModel, type TreeNode } from './model.ts';
  import { assetSrc, setPrivateAssets } from './assets.ts';
  import { EDITOR_FLAG, canOpenEditor, pickEditorEvent, type EditorEvents } from './gate.ts';
  import FlowCanvas from './FlowCanvas.svelte';
  import FieldEditor from './FieldEditor.svelte';
  import { contextForFile } from './formSchema.ts';
  import { openDoc, docText, setAt, deleteAt, addItem, moveItem, valueAt, pathForKey, findIdPath, edgesFrom, suggestions, type YDoc, type YPath, type FieldOps } from './yamlEdit.ts';
  import { parseYaml, validateCase } from '../case-flow/index.ts';
  import { indexWorld, validateWorld } from '../world/index.ts';
  import Tree from './Tree.svelte';
  import Inspector from './Inspector.svelte';
  import MapView from './MapView.svelte';
  import CoverageView from './CoverageView.svelte';
  import { version } from './module.json';

  type Tab = 'flow' | 'world' | 'map' | 'coverage' | 'device';
  const TABS: { id: Tab; label: string }[] = [{ id: 'flow', label: 'Flow' }, { id: 'world', label: 'World' }, { id: 'map', label: 'Map' }, { id: 'coverage', label: 'Coverage' }, { id: 'device', label: 'Device' }];
  const TAB_IDS = TABS.map((t) => t.id);
  const q = new URLSearchParams(location.search);
  let gate = $state<'checking' | 'loading' | 'ok' | 'login' | 'denied' | 'error' | 'noevent'>('checking');
  let model = $state.raw<EditorModel | null>(null);
  let tab = $state<Tab>(TAB_IDS.includes(q.get('tab') as Tab) ? (q.get('tab') as Tab) : 'flow');
  let selected = $state<string | null>(q.get('sel'));
  // nes-god-event-detail: ?event=<eventId> opens that event; missing = the default (case-02).
  let eventId = $state<string>(q.get('event')?.trim() || 'case-02');
  const backHref = $derived(`${appBase()}/god#/events/${encodeURIComponent(eventId)}`);
  let focus = $state(0);
  let open = $state(new Set<string>());
  // nes-case01-flow: editing (owner decisions 2026-12-16 / 2026-12-17). Two modes over one draft text: fields (forms that edit the
  // YAML Document in place) and YAML (the whole file as text). Every case file of the editor and every world/<dir>/*.yaml can be
  // edited (one permission, canEditCases on the server). The unsaved draft is kept on the server per God per file, so it follows
  // the God to another device. Opening a file that has a draft or an editor PR asks where to start (main, the PR, the draft).
  // Save = POST /api/god/editor-pr/start (server validates, answers a GitHub OAuth URL) -> GitHub -> /never/god/github/editor
  // -> POST .../finish: the server commits as the God's own GitHub account (a fork when it has no push access), into their PR
  // or a new one. The God picks draft or ready for review on every save; a PR closed without merge asks reopen or new first.
  type GhStatus = { configured: boolean; linked: boolean; login: string | null; canLink: boolean; canEdit?: boolean };
  type WorldText = { path: string; yaml: string; sha: string };
  type AllData = EditorEvents<EditorData> & { world?: WorldText[]; privateAssets?: string[] };
  type PrInfo = { number: number; url: string; state: 'open' | 'closed' | 'merged'; draft: boolean; headRepo: string; branch: string; headSha?: string | null };
  type StartFrom = 'main' | 'pr' | 'draft';
  type FileInfo = { draft: { yaml: string; base: StartFrom; baseSha?: string | null; updatedAt: number } | null; draftStale?: boolean; pr: PrInfo | null; prYaml: string | null; noPlayer?: boolean };
  type Pending = { key: string; eventId: string; yaml?: string; note?: string; prDraft?: boolean; closedPr?: 'reopen' | 'new'; from?: StartFrom };
  type SaveRes = { headSha?: string; login?: string; linked?: boolean; added?: boolean; reopened?: boolean; forked?: boolean; headRepo?: string; draft?: boolean; draftChanged?: boolean; pr?: { number: number; url: string }; branch?: string; mainChanged?: boolean };
  const PENDING_KEY = 'fe-pending-save';
  const WORLD_DIR = 'src/modules/world/';
  let allData = $state.raw<AllData | null>(null);
  let baseData = $state.raw<EditorData | null>(null);
  let editKey = $state<string | null>(null);
  let mainText = $state<string | null>(null); // the file as this build has it (main)
  let fromText = $state<string | null>(null); // where this editing session started (main, the PR or the draft): «คืนค่า» goes back here
  let fromKind = $state<StartFrom>('main');
  let fileInfo = $state.raw<FileInfo | null>(null);
  let chooser = $state.raw<{ key: string; info: FileInfo } | null>(null);
  // round 4: main / own PR chosen while a server draft exists -> warn before replacing the draft
  let draftWarn = $state.raw<{ key: string; info: FileInfo; kind: 'main' | 'pr'; stale?: boolean } | null>(null);
  // round 5: the PR head commit this editing session is based on (sent with the draft, so a later PR commit marks it stale)
  let baseSha = $state<string | null>(null);
  let savePanel = $state(false);
  let prDraftChoice = $state<boolean | null>(null);
  let closedChoice = $state<'reopen' | 'new' | null>(null);
  let draftSavedAt = $state<number | null>(null);
  let draftSaveErr = $state(false);
  let editing = $state(false);
  let editMode = $state<'fields' | 'yaml'>('fields');
  let draft = $state('');
  let saveNote = $state('');
  let saving = $state(false);
  let saveMsg = $state<{ kind: 'ok' | 'err' | 'info'; text: string; url?: string } | null>(null);
  let gh = $state<GhStatus | null>(null);
  let localErrors = $state(0);
  let yamlError = $state<string | null>(null);
  let ydoc = $state.raw<YDoc | null>(null);
  let ydocSrc = $state<string | null>(null);
  let rev = $state(0);
  const caseFile = $derived(baseData?.caseFile ?? null);
  const isWorld = $derived(!!editKey && editKey.startsWith(WORLD_DIR));
  const worldList = $derived(allData?.world ?? []);
  const otherCases = $derived(allData ? Object.entries(allData.events).filter(([id, ev]) => id !== eventId && !!ev.caseFile).map(([id]) => id) : []);
  const canSave = $derived(!!caseFile && typeof baseData?.caseYaml === 'string' && gh?.canEdit !== false);
  const prOpen = $derived(fileInfo?.pr?.state === 'open');
  /** what a save is compared with: the God's open PR when there is one, else main */
  const saveBase = $derived(prOpen && fileInfo?.prYaml != null ? fileInfo.prYaml : mainText);
  const dirty = $derived(fromText !== null && draft !== fromText);
  const changed = $derived(mainText !== null && draft !== saveBase);
  const label = (k: string | null | undefined) => (!k ? '' : k.startsWith(WORLD_DIR) ? 'world/' + k.slice(WORLD_DIR.length) : (k.split('/').pop() ?? k));
  const hhmm = (ms: number) => new Date(ms).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  function textOf(key: string): string | null {
    if (key === caseFile) return baseData?.caseYaml ?? null;
    return worldList.find((w) => WORLD_DIR + w.path === key)?.yaml ?? null;
  }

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
    const prn = (d.pr as { number?: number } | undefined)?.number;
    if (code === 'yaml-parse') return 'YAML ผิดรูปแบบ: ' + String(d.message ?? '');
    if (code === 'invalid') return 'ไฟล์ไม่ผ่านการตรวจ: ' + ((d.issues as { path: string; message: string }[] | undefined) ?? []).map((i) => i.path + ' ' + i.message).join(' · ');
    if (code === 'no-changes') return 'ไม่มีการเปลี่ยนแปลง';
    if (code === 'github-not-configured') return 'ระบบยังไม่ได้ตั้ง GitHub OAuth (เจ้าของต้องตั้งค่า)';
    if (code === 'no-player') return 'ต้องเข้าสู่ระบบด้วยบัญชีผู้เล่นที่เป็น God (เข้าด้วยรหัสผ่านอย่างเดียวเปิด PR ในชื่อคุณไม่ได้)';
    if (code === 'github-mismatch') return 'บัญชี GitHub ที่เพิ่งอนุญาตไม่ใช่บัญชีที่เชื่อมไว้ (@' + String(d.login ?? '') + ')';
    if (code === 'github-taken') return 'บัญชี GitHub นี้เชื่อมกับผู้เล่นอื่นอยู่แล้ว';
    if (code === 'github-scope') return 'GitHub ไม่ได้ให้สิทธิ์เขียน repo (public_repo)';
    if (code === 'github-no-write') return 'บัญชี GitHub @' + String(d.login ?? '') + ' เขียนไม่ได้ (' + String(d.step ?? '') + ')';
    if (code === 'fork-failed' || code === 'fork-not-ready') return 'fork itio-co/Kido-Game-Hub ไปที่บัญชี @' + String(d.login ?? '') + ' ไม่สำเร็จ ลองบันทึกใหม่';
    if (code === 'pr-closed-choose') return 'PR #' + String(prn ?? '') + ' ของคุณถูกปิดโดยยังไม่ merge เลือกว่าจะเปิด PR เดิมกลับมาหรือเปิด PR ใหม่ แล้วบันทึกอีกครั้ง';
    if (code === 'reopen-failed') return 'เปิด PR #' + String(prn ?? '') + ' กลับมาไม่ได้ (branch อาจถูกลบแล้ว) เลือก «เปิด PR ใหม่» แทน';
    if (code === 'unsupported-file') return 'ไฟล์นี้แก้ผ่าน editor ไม่ได้';
    if (code === 'not-case-editor') return 'บัญชีนี้ไม่มีสิทธิ์แก้คดี';
    if (code === 'save-busy' || code === 'github-busy') return 'มีการบันทึกอื่นของบัญชีนี้กำลังทำอยู่ ลองบันทึกอีกครั้ง';
    if (code === 'bad-state') return 'การยืนยันกับ GitHub หมดอายุ ลองบันทึกใหม่';
    if (st === 401 || st === 403) return 'ไม่มีสิทธิ์บันทึก (ต้องเป็น God และเปิด feature:flow-editor)';
    return 'บันทึกไม่สำเร็จ (' + (code || st) + ')';
  }

  async function loadGh() {
    try { gh = await god<GhStatus>('editor-pr/status'); } catch { gh = null; }
  }
  async function loadFileInfo(key: string): Promise<FileInfo | null> {
    try { return await god<FileInfo>('editor-pr/file?key=' + encodeURIComponent(key)); } catch { return null; }
  }

  /** Open a file for editing: start from main, and ask where to start when the God has a draft or an editor PR for it. */
  async function openFile(key: string) {
    editKey = key; mainText = textOf(key); fileInfo = null; chooser = null; draftWarn = null; saveMsg = null;
    startFrom('main', null);
    if (key.startsWith(WORLD_DIR) && tab === 'flow') setTab('world');
    const info = await loadFileInfo(key);
    if (editKey !== key) return;
    fileInfo = info;
    const prUsable = !!info?.pr && info.pr.state !== 'merged' && info.prYaml != null && info.prYaml !== mainText;
    const draftUsable = !!info?.draft && info.draft.yaml !== mainText && info.draft.yaml !== info.prYaml;
    // round 5: the draft started from the PR, and the PR got newer commits since (e.g. saved from another device)
    if (info?.draftStale && info.draft && info.pr && info.pr.state !== 'merged' && info.prYaml != null) { draftWarn = { key, info, kind: 'pr', stale: true }; return; }
    if (info && (prUsable || draftUsable)) chooser = { key, info };
  }
  const draftPending = (info: FileInfo | null) => !!info?.draft && info.draft.yaml !== mainText && info.draft.yaml !== info.prYaml;
  /** main / own PR picked in the chooser: with a server draft, ask first (continue from the draft, or discard it). */
  function pickStart(kind: 'main' | 'pr') {
    if (!chooser) return;
    if (draftPending(chooser.info)) { draftWarn = { key: chooser.key, info: chooser.info, kind }; chooser = null; return; }
    startFrom(kind, chooser.info);
  }
  async function discardDraftAndStart() {
    if (!draftWarn) return;
    const w = draftWarn;
    try { await god('editor-pr/draft/delete', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: w.key }) }); } catch { /* the next autosave replaces it anyway */ }
    if (editKey !== w.key) return;
    fileInfo = fileInfo ? { ...fileInfo, draft: null } : fileInfo;
    startFrom(w.kind, { ...w.info, draft: null });
    draftWarn = null;
  }
  function startFrom(kind: StartFrom, info: FileInfo | null) {
    const text = kind === 'pr' ? info?.prYaml : kind === 'draft' ? info?.draft?.yaml : mainText;
    const prHead = info?.pr && info.pr.state !== 'merged' ? info.pr.headSha ?? null : null;
    baseSha = kind === 'pr' ? prHead : kind === 'draft' ? info?.draft?.baseSha ?? null : null;
    fromKind = kind; fromText = text ?? mainText ?? ''; draft = fromText; ydocSrc = null;
    draftSavedAt = kind === 'draft' ? info?.draft?.updatedAt ?? null : null; draftSaveErr = false;
    chooser = null;
  }
  async function switchFile(v: string) {
    if (v.startsWith('event:')) { location.assign(appBase() + '/editor?event=' + encodeURIComponent(v.slice(6))); return; }
    if (v === editKey) return;
    await saveDraftNow();
    await openFile(v);
  }
  function toggleEdit() {
    editing = !editing;
    if (editing && !editKey && caseFile) void openFile(caseFile);
  }

  // the unsaved draft goes to the server (per God, per file) a moment after typing stops
  let draftTimer: number | undefined;
  async function saveDraftNow() {
    clearTimeout(draftTimer);
    if (!editKey || !dirty || !gh?.canLink) return;
    const key = editKey, yaml = draft, base = fromKind, sha = baseSha;
    try {
      const r = await god<{ updatedAt?: number }>('editor-pr/draft', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key, yaml, base, baseSha: sha }) });
      draftSavedAt = r.updatedAt ?? Date.now(); draftSaveErr = false;
    } catch { draftSaveErr = true; }
  }
  $effect(() => {
    void draft;
    if (!editing || !editKey || !dirty || !gh?.canLink) return;
    clearTimeout(draftTimer);
    draftTimer = setTimeout(() => void saveDraftNow(), 1500);
  });
  async function revert() {
    draft = fromText ?? mainText ?? ''; saveMsg = null; clearTimeout(draftTimer);
    if (editKey && gh?.canLink && fromKind !== 'draft') {
      try { await god('editor-pr/draft/delete', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: editKey }) }); draftSavedAt = null; } catch { /* keep */ }
    }
  }

  /** «บันทึกเป็น PR» opens the save panel: the God picks draft / ready (and reopen / new for a PR closed without merge). */
  function askSave() {
    if (!changed || saving) return;
    prDraftChoice = null; closedChoice = null; savePanel = true;
  }
  const needClosedChoice = $derived(fileInfo?.pr?.state === 'closed');
  const canGo = $derived(prDraftChoice !== null && (!needClosedChoice || closedChoice !== null));

  /** Save (or link only, without yaml): the server validates, then we go to GitHub and come back to finish. */
  async function startSave(linkOnly = false) {
    if (saving || !editKey) return;
    if (!linkOnly && (!changed || !canGo)) return;
    saving = true; saveMsg = null;
    try {
      const body: Pending = linkOnly ? { key: editKey, eventId } : { key: editKey, eventId, yaml: draft, note: saveNote, prDraft: prDraftChoice === true, ...(needClosedChoice && closedChoice ? { closedPr: closedChoice } : {}), from: fromKind };
      if (!linkOnly) await saveDraftNow();
      const res = await god<{ url?: string }>('editor-pr/start', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      if (!res.url) throw new ApiError(0, 'no-url');
      sessionStorage.setItem(PENDING_KEY, JSON.stringify(body));
      savePanel = false;
      saveMsg = { kind: 'info', text: 'กำลังไป GitHub เพื่อยืนยันบัญชี…' };
      location.assign(res.url);
    } catch (e) { saveMsg = { kind: 'err', text: errText(e) }; saving = false; savePanel = false; }
  }

  async function finishSave(cb: NonNullable<typeof callback>) {
    const p = cb.pending;
    if (p?.key) {
      editKey = p.key; mainText = textOf(p.key); fromKind = p.from ?? 'main'; fromText = mainText;
      if (p.key.startsWith(WORLD_DIR) && tab === 'flow') setTab('world');
    }
    if (cb.error || !cb.code || !cb.state || !p) { saveMsg = { kind: 'err', text: cb.error ? 'ยกเลิกที่ GitHub (' + cb.error + ')' : 'ไม่พบงานที่รอบันทึก ลองใหม่' }; if (p?.yaml) { draft = p.yaml; editing = true; } return; }
    editing = true; saving = true;
    if (p.yaml) { draft = p.yaml; saveNote = p.note ?? ''; }
    saveMsg = { kind: 'info', text: p.yaml ? 'กำลังบันทึกเป็น PR…' : 'กำลังเชื่อมบัญชี GitHub…' };
    try {
      const res = await god<SaveRes>('editor-pr/finish', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...p, code: cb.code, state: cb.state }) });
      if (!p.yaml) { saveMsg = { kind: 'ok', text: 'เชื่อมบัญชี GitHub @' + (res.login ?? '') + ' แล้ว' }; }
      else {
        const pr = res.pr!;
        fromText = p.yaml; fromKind = 'pr'; draftSavedAt = null; baseSha = res.headSha ?? null;
        fileInfo = { draft: null, pr: { number: pr.number, url: pr.url, state: 'open', draft: !!res.draft, headRepo: res.headRepo ?? '', branch: res.branch ?? '', headSha: res.headSha ?? null }, prYaml: p.yaml };
        saveMsg = { kind: 'ok', url: pr.url, text: (res.reopened ? 'เปิด PR #' + pr.number + ' กลับมาและเพิ่ม commit แล้ว' : res.added ? 'เพิ่ม commit เข้า PR #' + pr.number + ' ของคุณแล้ว' : 'เปิด PR #' + pr.number + ' แล้ว')
          + ' ในชื่อ @' + (res.login ?? '') + (res.forked ? ' (จาก fork ' + (res.headRepo ?? '') + ')' : '') + ' · ' + (res.draft ? 'draft' : 'พร้อมให้รีวิว')
          + (res.mainChanged ? ' · main แก้ไฟล์นี้หลังเวอร์ชันใน editor ไปแก้ conflict ใน PR' : '') };
      }
    } catch (e) {
      saveMsg = { kind: 'err', text: errText(e) };
      const d = e instanceof ApiError ? e.data : {};
      if (d.error === 'pr-closed-choose' || d.error === 'reopen-failed') {
        const info = (await loadFileInfo(p.key)) ?? fileInfo;
        const prd = d.pr as { number: number; url: string } | undefined;
        fileInfo = info?.pr ? { ...info, pr: { ...info.pr, state: 'closed' } } : prd ? { draft: null, prYaml: null, pr: { number: prd.number, url: prd.url, state: 'closed', draft: false, headRepo: '', branch: '' } } : info;
        prDraftChoice = null; closedChoice = d.error === 'reopen-failed' ? 'new' : null; savePanel = true;
      }
    }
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
    draft = docText(ydoc, fromText ?? mainText ?? undefined); ydocSrc = draft; rev++;
  }
  const ops: FieldOps = {
    set: (p, v) => apply((d) => setAt(d, p, v)), del: (p) => apply((d) => deleteAt(d, p)),
    add: (p, v) => apply((d) => addItem(d, p, v)), move: (p, a, b) => apply((d) => moveItem(d, p, a, b)),
  };
  const draftJs = $derived.by(() => { void rev; return ydoc ? ydoc.toJS() : null; });
  const sugg = $derived(suggestions(draftJs));
  /** screen / file context of the open file, picks the form schema (case, world, game, cutscene, app) */
  const formContext = $derived(contextForFile(editKey, draftJs));
  const selPath = $derived<YPath | null>(!draftJs ? null : isWorld ? (selected?.startsWith('w:') ? findIdPath(draftJs, selected.slice(2)) : null) ?? [] : selected ? pathForKey(selected, draftJs) : null);
  const selValue = $derived.by(() => { void rev; return ydoc && selPath ? valueAt(ydoc, selPath) : null; });
  const selStep = $derived(!isWorld && selPath && selPath.length === 2 && selPath[0] === 'steps' ? String((selValue as { id?: unknown } | null)?.id ?? '') : '');

  // live preview: the canvas and the check follow the draft (both modes), a moment after typing stops
  let previewTimer: number | undefined;
  $effect(() => {
    const text = draft; const base = baseData; const world = isWorld && editKey ? editKey.slice(WORLD_DIR.length) : null;
    if (!editing || !base) return;
    clearTimeout(previewTimer);
    previewTimer = setTimeout(() => {
      try {
        const doc = parseYaml(text);
        if (world) {
          // a world file: the world validator, and this case must still pass against the edited world
          const files = base.worldFiles.map((f) => (f.path === world ? { ...f, doc: doc as typeof f.doc } : f));
          localErrors = validateWorld(files).filter((i) => i.level === 'error').length + validateCase(base.caseDoc, indexWorld(files)).filter((i) => i.level === 'error').length;
          model = buildModel({ ...base, worldFiles: files });
        } else {
          localErrors = validateCase(doc, indexWorld(base.worldFiles)).filter((i) => i.level === 'error').length;
          model = buildModel({ ...base, caseDoc: doc as EditorData['caseDoc'] });
        }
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
      setPrivateAssets((res.data as AllData).privateAssets);
      model = buildModel(pick.data);
      allData = res.data as AllData;
      baseData = pick.data;
      for (const n of [...model.caseTree, ...model.worldTree].slice(0, 12)) open.add(n.key);
      if (selected) expandTo(selected);
      open = new Set(open);
      gate = 'ok';
      if (callback) { const cb = callback; callback = null; await finishSave(cb); }
      void loadGh();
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
    if (from !== 'canvas') mpane = 'insp'; // mobile: a pick in the tree or inspector opens the details pane
    const u = new URL(location.href);
    u.searchParams.set('tab', tab); u.searchParams.set('sel', key); u.searchParams.delete('zoom');
    history.replaceState(null, '', u);
    queueMicrotask(() => document.querySelector('.fe-left [data-key="' + CSS.escape(key) + '"]')?.scrollIntoView({ block: 'nearest' }));
  }
  // nes-flow-editor-mobile: below 1000px the panes are shown one at a time; this picks which one (desktop ignores it).
  type MPane = 'tree' | 'view' | 'insp';
  let mpane = $state<MPane>('view');
  const hasTree = $derived(tab === 'flow' || tab === 'world');
  const shownPane = $derived<MPane>(mpane === 'tree' && !hasTree ? 'view' : mpane);
  const viewLabel = $derived(tab === 'flow' ? 'ผืนผ้าใบ' : tab === 'world' ? 'ภาพ' : tab === 'map' ? 'แผนที่' : 'ตาราง');
  const inspLabel = $derived(editing && canSave && editMode === 'fields' ? 'แก้ไข' : 'รายละเอียด');
  // nes-flow-editor-mobile: phones have no wheel; two-finger pinch zooms the canvas around the fingers' midpoint
  function pinch(node: HTMLElement) {
    const pts = new Map<number, { x: number; y: number }>();
    let last: { d: number; x: number; y: number } | null = null;
    const target = () => node.querySelector<HTMLElement>('.fe-canvas') ?? node;
    const mid = () => { const [a, b] = [...pts.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
    const down = (e: PointerEvent) => { if (e.pointerType !== 'touch') return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pts.size === 2) last = mid(); };
    const move = (e: PointerEvent) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size !== 2 || !last) return;
      const m = mid();
      if (last.d > 0 && m.d > 0) target().dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, ctrlKey: true, clientX: m.x, clientY: m.y, deltaY: -Math.log(m.d / last.d) / 0.0025 }));
      target().dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaX: last.x - m.x, deltaY: last.y - m.y }));
      last = m;
    };
    const up = (e: PointerEvent) => { pts.delete(e.pointerId); last = pts.size === 2 ? mid() : null; };
    node.addEventListener('pointerdown', down, true); node.addEventListener('pointermove', move, true);
    node.addEventListener('pointerup', up, true); node.addEventListener('pointercancel', up, true);
    return { destroy() { node.removeEventListener('pointerdown', down, true); node.removeEventListener('pointermove', move, true); node.removeEventListener('pointerup', up, true); node.removeEventListener('pointercancel', up, true); } };
  }
  function toggle(key: string) { if (open.has(key)) open.delete(key); else open.add(key); open = new Set(open); }
  function setTab(t: Tab) { tab = t; if (t === 'device') mpane = 'view'; const u = new URL(location.href); u.searchParams.set('tab', t); history.replaceState(null, '', u); }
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
      <span class="fe-file">{label(caseFile) || 'case'} · {model.doc.case.id ?? 'case'}</span>
      <nav>{#each TABS as t (t.id)}<button class:fe-on={tab === t.id} onclick={() => setTab(t.id)}>{t.label}</button>{/each}</nav>
      <span class="fe-stats">{stats}</span>
      {#if canSave}<button class="fe-editbtn" data-testid="fe-edit" onclick={toggleEdit}>{editing ? 'ปิดการแก้ไข' : 'แก้ไข'}</button>{/if}
      <span class="fe-ro">{canSave ? (dirty ? 'มีการแก้ไขที่ยังไม่บันทึก' : 'แก้ไขได้ · บันทึกเป็น PR') : 'อ่านอย่างเดียว'} · v{version}</span>
    </header>
    {#if editing && canSave}
      <div class="fe-editbar" data-testid="fe-edit-panel">
        <div class="fe-modes"><button class:fe-on={editMode === 'fields'} data-testid="fe-mode-fields" onclick={() => (editMode = 'fields')}>ช่องกรอก</button><button class:fe-on={editMode === 'yaml'} data-testid="fe-mode-yaml" onclick={() => (editMode = 'yaml')}>YAML</button></div>
        <select class="fe-filepick" data-testid="fe-file-pick" value={editKey ?? ''} onchange={(e) => void switchFile(e.currentTarget.value)} aria-label="ไฟล์ที่แก้">
          {#if caseFile}<option value={caseFile}>{label(caseFile)} (คดีนี้)</option>{/if}
          <optgroup label="คลังโลก world/*.yaml">{#each worldList as w (w.path)}<option value={WORLD_DIR + w.path}>world/{w.path}</option>{/each}</optgroup>
          {#if otherCases.length}<optgroup label="คดีอื่น (เปิดหน้าใหม่)">{#each otherCases as id (id)}<option value={'event:' + id}>{id}</option>{/each}</optgroup>{/if}
        </select>
        <span class="fe-gh" data-testid="fe-gh">
          {#if !gh}…
          {:else if !gh.configured}<span class="fe-err">GitHub OAuth ยังไม่ได้ตั้งค่า</span>
          {:else if !gh.canLink}<span class="fe-err">ต้องเข้าด้วยบัญชีผู้เล่นที่เป็น God</span>
          {:else if !gh.linked}ยังไม่ได้เชื่อม GitHub <button data-testid="fe-gh-link" onclick={() => startSave(true)} disabled={saving}>เชื่อมบัญชี GitHub</button>
          {:else}PR ในชื่อ <b>@{gh.login}</b>{/if}
        </span>
        <span class:fe-err={localErrors > 0} class="fe-check" data-testid="fe-check">{yamlError ? 'YAML ผิดรูปแบบ' : localErrors ? 'ตรวจไม่ผ่าน ' + localErrors : 'ตรวจผ่าน'}</span>
        {#if fileInfo?.pr && fileInfo.pr.state !== 'merged'}<a class="fe-prlink" href={fileInfo.pr.url} target="_blank" rel="noopener" data-testid="fe-my-pr">PR #{fileInfo.pr.number} ของคุณ{fileInfo.pr.state === 'closed' ? ' (ปิดแล้ว)' : fileInfo.pr.draft ? ' (draft)' : ''}</a>{/if}
        <span class="fe-dstate" class:fe-err={draftSaveErr} data-testid="fe-draft-state">{draftSaveErr ? 'เก็บร่างบนเซิร์ฟเวอร์ไม่สำเร็จ' : draftSavedAt ? 'ร่างเก็บบนเซิร์ฟเวอร์ ' + hhmm(draftSavedAt) : ''}</span>
        <input data-testid="fe-note" bind:value={saveNote} maxlength="500" placeholder="หมายเหตุถึงผู้รีวิว (ไม่บังคับ)" />
        <button data-testid="fe-revert" onclick={() => void revert()} disabled={!dirty || saving}>คืนค่า</button>
        <button class="fe-save" data-testid="fe-save" onclick={askSave} disabled={!changed || saving || !!yamlError || localErrors > 0 || !gh?.configured || !gh?.canLink}>{saving ? 'กำลังบันทึก…' : gh && !gh.linked ? 'เชื่อม GitHub แล้วบันทึกเป็น PR' : 'บันทึกเป็น PR'}</button>
      </div>
      {#if saveMsg}<div class="fe-msg" class:fe-ok={saveMsg.kind === 'ok'} class:fe-err={saveMsg.kind === 'err'} data-testid="fe-save-msg">{saveMsg.text} {#if saveMsg.url}<a href={saveMsg.url} target="_blank" rel="noopener">เปิด PR</a>{/if}</div>{/if}
      {#if editMode === 'yaml'}
        <section class="fe-edit"><textarea data-testid="fe-yaml" bind:value={draft} spellcheck="false" aria-label={label(editKey)}></textarea>{#if yamlError}<p class="fe-err fe-yerr">{yamlError}</p>{/if}</section>
      {/if}
    {/if}
    {#if chooser}
      <div class="fe-modal" role="dialog" aria-modal="true" data-testid="fe-chooser">
        <div class="fe-mbox">
          <h3>เริ่มแก้ {label(chooser.key)} จากฉบับไหน</h3>
          <button data-testid="fe-start-main" onclick={() => pickStart('main')}><b>main</b><small>ฉบับที่ใช้อยู่ตอนนี้</small></button>
          {#if chooser.info.pr && chooser.info.pr.state !== 'merged' && chooser.info.prYaml != null}
            <button data-testid="fe-start-pr" onclick={() => pickStart('pr')}><b>PR #{chooser.info.pr.number} ของคุณ</b><small>{chooser.info.pr.state === 'closed' ? 'ปิดแล้ว ยังไม่ merge' : chooser.info.pr.draft ? 'draft' : 'รอรีวิว'} · {chooser.info.pr.headRepo}</small></button>
          {/if}
          {#if chooser.info.draft && chooser.info.draft.yaml !== mainText}
            <button data-testid="fe-start-draft" onclick={() => startFrom('draft', chooser!.info)}><b>ร่างที่ยังไม่บันทึก</b><small>แก้ล่าสุด {hhmm(chooser.info.draft.updatedAt)} (เก็บบนเซิร์ฟเวอร์)</small></button>
          {/if}
          {#if draftPending(chooser.info)}<p class="fe-muted">มีร่างที่ยังไม่บันทึก ถ้าเลือก main หรือ PR จะถามก่อนเขียนทับร่าง</p>{/if}
        </div>
      </div>
    {/if}
    {#if draftWarn}
      <div class="fe-modal" role="dialog" aria-modal="true" data-testid="fe-draft-warn">
        <div class="fe-mbox">
          <h3>มีร่างของ {label(draftWarn.key)} ที่ยังไม่บันทึก</h3>
          {#if draftWarn.stale}<p class="fe-err" data-testid="fe-draft-stale">PR #{draftWarn.info.pr?.number} ของคุณมี commit ใหม่กว่า หลังจากร่างนี้เริ่มจาก PR (เช่น บันทึกจากอีกเครื่อง)</p>{/if}
          <p>ร่างนี้แก้ล่าสุด {hhmm(draftWarn.info.draft!.updatedAt)} (เก็บบนเซิร์ฟเวอร์) ถ้าเริ่มจาก {draftWarn.kind === 'pr' ? 'PR #' + (draftWarn.info.pr?.number ?? '') + ' ของคุณ' : 'main'} ร่างนี้จะถูกเขียนทับเมื่อเริ่มแก้</p>
          <button data-testid="fe-draft-continue" onclick={() => { startFrom('draft', draftWarn!.info); draftWarn = null; }}><b>ทำต่อจากร่าง</b><small>เปิดร่างที่ค้างไว้</small></button>
          <button data-testid="fe-draft-discard" onclick={() => void discardDraftAndStart()}><b>ทิ้งร่าง แล้วเริ่มจาก {draftWarn.kind === 'pr' ? 'PR ของคุณ' : 'main'}</b><small>ลบร่างบนเซิร์ฟเวอร์</small></button>
          <div class="fe-mrow"><button data-testid="fe-draft-back" onclick={() => { if (!draftWarn!.stale) chooser = { key: draftWarn!.key, info: draftWarn!.info }; draftWarn = null; }}>ย้อนกลับ</button></div>
        </div>
      </div>
    {/if}
    {#if savePanel}
      <div class="fe-modal" role="dialog" aria-modal="true" data-testid="fe-save-panel">
        <div class="fe-mbox">
          <h3>บันทึก {label(editKey)} เป็น PR</h3>
          {#if needClosedChoice && fileInfo?.pr}
            <p>PR #{fileInfo.pr.number} ของคุณถูกปิดโดยยังไม่ merge</p>
            <div class="fe-choice">
              <button class:fe-on={closedChoice === 'reopen'} data-testid="fe-closed-reopen" onclick={() => (closedChoice = 'reopen')}>เปิด PR #{fileInfo.pr.number} เดิมกลับมา</button>
              <button class:fe-on={closedChoice === 'new'} data-testid="fe-closed-new" onclick={() => (closedChoice = 'new')}>เปิด PR ใหม่</button>
            </div>
          {/if}
          <p>{prOpen && fileInfo?.pr ? 'เพิ่ม commit เข้า PR #' + fileInfo.pr.number + ' (ตอนนี้เป็น ' + (fileInfo.pr.draft ? 'draft' : 'พร้อมให้รีวิว') + ') หลังบันทึกให้เป็นแบบไหน' : 'เปิด PR แบบไหน'}</p>
          <div class="fe-choice">
            <button class:fe-on={prDraftChoice === true} data-testid="fe-pr-draft" onclick={() => (prDraftChoice = true)}>Draft<small>ยังไม่พร้อมรีวิว</small></button>
            <button class:fe-on={prDraftChoice === false} data-testid="fe-pr-ready" onclick={() => (prDraftChoice = false)}>พร้อมให้รีวิว<small>Ready for review</small></button>
          </div>
          <p class="fe-muted">{gh?.linked ? 'บันทึกในชื่อ @' + gh.login : 'จะไปยืนยันบัญชี GitHub ก่อน'} · ถ้าบัญชีนี้ไม่มีสิทธิ์เขียน itio-co/Kido-Game-Hub ระบบจะ fork ไปที่บัญชีของคุณ แล้วเปิด PR จาก fork</p>
          <div class="fe-mrow">
            <button data-testid="fe-save-cancel" onclick={() => (savePanel = false)}>ยกเลิก</button>
            <button class="fe-save" data-testid="fe-save-go" disabled={!canGo || saving} onclick={() => startSave(false)}>ไป GitHub แล้วบันทึก</button>
          </div>
        </div>
      </div>
    {/if}
    {#if tab !== 'device'}<div class="fe-mpanes" role="tablist" aria-label="ส่วนที่แสดง" data-testid="fe-mpanes">
      {#if hasTree}<button role="tab" aria-selected={shownPane === 'tree'} class:fe-on={shownPane === 'tree'} data-testid="fe-mpane-tree" onclick={() => (mpane = 'tree')}>{tab === 'flow' ? 'ต้นไม้' : 'คลังโลก'}</button>{/if}
      <button role="tab" aria-selected={shownPane === 'view'} class:fe-on={shownPane === 'view'} data-testid="fe-mpane-view" onclick={() => (mpane = 'view')}>{viewLabel}</button>
      <button role="tab" aria-selected={shownPane === 'insp'} class:fe-on={shownPane === 'insp'} data-testid="fe-mpane-insp" onclick={() => (mpane = 'insp')}>{inspLabel}</button>
    </div>{/if}
    <div class="fe-main" class:fe-noleft={tab === 'map' || tab === 'coverage'} class:fe-deviceonly={tab === 'device'} data-mpane={shownPane}>
      {#if tab === 'flow' || tab === 'world'}
        <aside class="fe-left">
          <div class="fe-ph">{tab === 'flow' ? 'Component Tree · คดี' : 'คลังโลก (world library)'}</div>
          <Tree nodes={tree} {selected} {open} onselect={(k) => select(k)} ontoggle={toggle} />
        </aside>
      {/if}
      <main class="fe-centre" use:pinch>
        {#if tab === 'flow'}
          <FlowCanvas {model} {selected} {focus} initialZoom={q.get('zoom') ?? 'fit'} onselect={(k) => select(k, 'canvas')} />
        {:else if tab === 'world'}
          <div class="fe-wv">
            {#if info}
              <h2>{info.title} <small>{info.kind}</small></h2>
              {#if info.image}<img class="fe-big" use:assetSrc={info.image} alt="" />{/if}
              {#each info.sections.filter((s) => s.images?.length) as s, i (i)}
                <h3>{s.title}</h3>
                <div class="fe-grid">{#each s.images ?? [] as im, j (j)}<button onclick={() => im.link && select(im.link)}><img use:assetSrc={im.src} alt="" loading="lazy" /><span>{im.caption}</span></button>{/each}</div>
              {/each}
              {#if linked.length}
                <h3>ภาพจากรายการที่ลิงก์ไว้</h3>
                <div class="fe-grid">{#each linked as im (im.link)}<button onclick={() => select(im.link)}><img use:assetSrc={im.src} alt="" loading="lazy" /><span>{im.caption}</span></button>{/each}</div>
              {:else if !info.image && !info.sections.some((s) => s.images?.length)}<p class="fe-muted">รายการนี้ไม่มีภาพ ดู property ทางขวา</p>{/if}
            {:else}<p class="fe-muted">เลือกรายการในคลังโลกทางซ้าย</p>{/if}
          </div>
        {:else if tab === 'device'}
          {#await import('./DevicePreview.svelte') then M}<M.default caseYaml={draft || baseData?.caseYaml || ''} caseLabel={label(editKey ?? caseFile) || 'case'} />{/await}
          <!--placeholder--> caseYaml={draft || baseData?.caseYaml || ''} caseLabel={label(editKey ?? caseFile) || 'case'} />
        {:else if tab === 'map'}
          <MapView {model} {selected} onselect={(k) => { selected = k; mpane = 'insp'; }} />
        {:else}
          <CoverageView {model} onselect={(k) => { selected = k; mpane = 'insp'; }} />
        {/if}
      </main>
      {#if tab !== 'device'}<aside class="fe-right" class:fe-wide={editing && editMode === 'fields'}>
        {#if editing && canSave && editMode === 'fields'}
          <div class="fe-ph">แก้ไขแบบช่องกรอก</div>
          <div class="fe-fields" data-testid="fe-fields">
            {#each Object.entries(sugg) as [k, vals] (k)}<datalist id={'fe-dl-' + k}>{#each vals as v (v)}<option value={v}></option>{/each}</datalist>{/each}
            {#if yamlError}<p class="fe-err">YAML ผิดรูปแบบ แก้ในโหมด YAML ก่อน: {yamlError}</p>
            {:else if !selPath}<p class="fe-muted">เลือกฉาก จุดกด step ลูกศร หรือบท แล้วแก้ช่องที่นี่ หรือ <button class="fe-linkbtn" data-testid="fe-whole" onclick={() => select('case')}>แก้ทุกช่องของไฟล์</button>{selected ? ' (รายการนี้คำนวณจากข้อมูลอื่น แก้ตรงไม่ได้)' : ''}</p>
            {:else}
              <h3 class="fe-fh">{selPath.length ? selPath.join(' › ') : 'ทั้งไฟล์ ' + label(editKey)}</h3>
              {#key selPath.join('.')}<FieldEditor value={selValue} path={selPath} name={String(selPath.at(-1) ?? '')} openDepth={selPath.length ? 2 : 1} {sugg} {ops} context={formContext} />{/key}
              {#if selStep}
                <h3 class="fe-fh">ลูกศรออกจาก step «{selStep}» (edges)</h3>
                {#each edgesFrom(draftJs, selStep) as i (i)}
                  <div class="fe-edge" data-testid={'fe-edge-' + i}><FieldEditor value={valueAt(ydoc!, ['edges', i])} path={['edges', i]} name="edge" {sugg} {ops} context={formContext} /><button onclick={() => ops.del(['edges', i])}>ลบลูกศร</button></div>
                {/each}
                <button data-testid="fe-edge-add" onclick={() => ops.add(['edges'], { from: selStep, to: '', when: '' })}>+ ลูกศรใหม่จาก step นี้</button>
              {/if}
            {/if}
          </div>
        {/if}
        <div class="fe-ph">Inspector</div><Inspector {info} onselect={(k) => select(k)} />
      </aside>{/if}
    </div>
  </div>
{/if}

<style>
  /* nes-flow-editor-mobile: the editor opens on every screen width; below 1000px the layout rules are at the end of this block */
  .fe-mpanes { display: none; }
  .fe-filepick { max-width: 230px; font-size: 12px; }
  .fe-dstate { font-size: 11px; color: var(--fe-ink-2); }
  .fe-modal { position: fixed; inset: 0; z-index: 50; display: flex; align-items: center; justify-content: center; background: var(--fe-shadow); }
  .fe-mbox { width: 440px; max-width: calc(100vw - 40px); background: var(--fe-white); border-radius: 8px; padding: 16px 18px; box-shadow: 0 10px 30px var(--fe-shadow); font-size: 13px; display: flex; flex-direction: column; gap: 8px; }
  .fe-mbox h3 { margin: 0 0 4px; font-size: 15px; }
  .fe-mbox p { margin: 2px 0; }
  .fe-mbox > button, .fe-choice button { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; text-align: left; padding: 8px 10px; border: 1px solid var(--fe-line); border-radius: 6px; background: var(--fe-white); cursor: pointer; font: inherit; }
  .fe-mbox > button:hover, .fe-choice button:hover { border-color: var(--fe-link); }
  .fe-mbox small { color: var(--fe-ink-2); font-size: 11px; }
  .fe-choice { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .fe-choice button.fe-on { border: 2px solid var(--fe-link); background: var(--fe-blue-soft); }
  .fe-mrow { display: flex; justify-content: flex-end; gap: 8px; margin-top: 6px; }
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
  :global(img[data-missing]) { min-width: 48px; min-height: 36px; outline: 1px dashed currentColor; }
  .fe-big { max-width: 100%; max-height: 52vh; display: block; background: var(--fe-white); border-radius: 4px; box-shadow: 0 1px 4px var(--fe-shadow); }
  .fe-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; }
  .fe-grid button { background: var(--fe-white); border: 1px solid var(--fe-line); border-radius: 4px; padding: 0; cursor: pointer; font: inherit; text-align: left; }
  .fe-grid img { width: 100%; aspect-ratio: 4 / 3; object-fit: cover; display: block; }
  .fe-grid span { display: block; font-size: 10px; padding: 3px 5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .fe-muted { color: var(--fe-muted); }
  /* kido-ui-device-preview: the Device tab is one full-width preview pane */
  .fe-main.fe-deviceonly { grid-template-columns: minmax(0, 1fr); }
  .fe-deviceonly .fe-centre { padding: 0; overflow: hidden; }

  /* nes-flow-editor-mobile (owner 2026-12-18: usable on any phone size): below 1000px one pane at a time, picked in .fe-mpanes */
  @media (max-width: 999px) {
    .fe-gate { margin: 12vh auto; padding: 0 16px; box-sizing: border-box; }
    .fe-app { height: 100dvh; max-width: 100vw; overflow: hidden; }
    .fe-top { height: auto; min-height: 40px; flex-wrap: wrap; gap: 4px 8px; padding: 5px 8px; }
    .fe-top nav { margin-left: 0; }
    .fe-top nav button { padding: 6px 9px; }
    .fe-file, .fe-stats { display: none; }
    .fe-ro { margin-left: auto; font-size: 11px; }
    .fe-editbar { gap: 6px; padding: 6px 8px; }
    .fe-filepick { max-width: 100%; min-width: 0; flex: 1 1 150px; }
    .fe-editbar input { min-width: 0; flex: 1 1 140px; }
    .fe-editbar button, .fe-editbtn { min-height: 30px; }
    .fe-edit { height: 50%; min-width: 0; }
    .fe-edit textarea { width: 100%; box-sizing: border-box; overflow: auto; font-size: 12px; }
    .fe-mpanes { flex: none; display: flex; gap: 4px; padding: 4px 8px; background: var(--fe-white); border-bottom: 1px solid var(--fe-line); }
    .fe-mpanes button { flex: 1 1 0; min-width: 0; min-height: 32px; font: inherit; font-size: 12px; cursor: pointer; border: 1px solid var(--fe-line); border-radius: 6px; background: var(--fe-white); color: var(--fe-ink); }
    .fe-mpanes button.fe-on { background: var(--fe-blue); border-color: var(--fe-blue); color: var(--fe-white); font-weight: 600; }
    .fe-main, .fe-main:has(.fe-wide), .fe-main.fe-noleft { grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(0, 1fr); }
    .fe-left, .fe-centre, .fe-right { grid-area: 1 / 1; min-width: 0; border: 0; }
    .fe-main[data-mpane='view'] .fe-left, .fe-main[data-mpane='view'] .fe-right,
    .fe-main[data-mpane='tree'] .fe-centre, .fe-main[data-mpane='tree'] .fe-right,
    .fe-main[data-mpane='insp'] .fe-left, .fe-main[data-mpane='insp'] .fe-centre { display: none; }
    .fe-wv { padding: 12px; }
    .fe-modal { padding: 12px; box-sizing: border-box; }
    .fe-mbox { width: 100%; max-width: 440px; max-height: calc(100dvh - 24px); overflow: auto; box-sizing: border-box; padding: 14px; min-width: 0; }
  }
  @media (max-width: 359px) {
    .fe-logo { width: 100%; }
    .fe-top nav button { padding: 6px 8px; }
  }
  @media (max-width: 420px) {
    .fe-choice { grid-template-columns: 1fr; }
  }
</style>
