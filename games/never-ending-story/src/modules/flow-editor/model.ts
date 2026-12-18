/**
 * flow-editor model: turns a case (nes-case/0.1) and the world library into what the read-only editor draws.
 * Pure (no DOM, no fetch): frames grouped by chapter, labelled arrows, the case and world trees, map cameras,
 * coverage, and an inspector record for any selected object. The Svelte views only render this.
 */
import { coverage, indexWorld, regenList, viewFile, canonOf, type CoverageRow, type RegenItem, type WorldIndex, type WorldFile, type Node, type Entry } from '../world/index.ts';
import type { CaseDoc, Step, Page, Hotspot, Text, Scene } from '../case-flow/index.ts';

export type EditorData = { caseFile?: string; caseDoc: CaseDoc; caseYaml?: string; worldFiles: WorldFile[] };
export type FileFlags = { regen: boolean; legacy: boolean; canonical: boolean; reasons: string[]; refs: string[] };
export type Placement = { character: string; name: string; sprite: string | null; x: number; y: number; scale: number; z: number; variant?: string };
export type Frame = {
  id: string; kind: string; title: string; section: string;
  stepId?: string; pageId?: string; sceneId?: string; room?: string | null;
  /** nes-case/0.2: time slot of a room frame (Case 01). */ time?: string | null;
  /** Link to another event's editor (?event=<id>), for a cross-event link frame. */ eventLink?: string;
  /** project path of the picture, e.g. public/img/case02/x.webp (null: minigame or no picture). */
  file: string | null; imageName: string | null; worldOwners: string[];
  shot: string | null; plate: string | null; placements: Placement[]; propOverlays: string[];
  hotspots: Hotspot[]; flags: FileFlags;
  x: number; y: number;
};
export type EdgeKind = 'next' | 'page' | 'win' | 'fail' | 'cond' | 'loop' | 'door' | 'walk' | 'event' | 'time';
export type FlowEdge = { id: string; from: string; to: string; kind: EdgeKind; label: string; when: string };
export type Section = { id: string; title: string; frames: string[]; x: number; y: number; w: number; h: number };
export type TreeNode = { key: string; label: string; icon: string; dot?: 'regen' | 'legacy' | 'canonical'; note?: string; children?: TreeNode[] };
export type Row = { k: string; v: string; link?: string; code?: boolean };
export type InspectSection = { title: string; rows?: Row[]; chips?: { text: string; tone: 'regen' | 'legacy' | 'canonical' | 'info' | 'plain' }[]; text?: string; pre?: string; images?: { src: string; caption: string; link?: string }[] };
export type Inspect = { kind: string; title: string; image?: string; sections: InspectSection[] };
export type MapCamera = { key: string; x: number; y: number; facing: number; floor: number; room: string; cameraIds: string[]; views: string[]; status: 'regen' | 'canonical' | 'present'; lowConfidence: boolean };

export const TIME_LABEL: Record<string, string> = { now: 'ตอนนี้ 17:00', afternoon: 'บ่ายนี้ 14:00', yesterday: 'เมื่อวาน' };
export const FRAME_W = 150;
export const FRAME_H = 267;
const GAP_X = 70, PAD = 28, ROW_GAP = 150, ROW_MAX = 3600, SECTION_GAP = 90;

export const th = (t: Text | string | undefined | null): string => (t == null ? '' : typeof t === 'string' ? t : t.th || t.en || '');
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

export type EditorModel = ReturnType<typeof buildModel>;

export function buildModel(data: EditorData) {
  const doc = data.caseDoc;
  const w: WorldIndex = indexWorld(data.worldFiles);
  const regen = regenList(w);
  const cov: CoverageRow[] = coverage(w);
  const regenByFile = new Map<string, RegenItem>(regen.map((r) => [r.file, r]));
  const assetsByFile = new Map<string, string[]>();
  const canonicalFiles = new Set<string>();
  for (const a of w.assets) {
    if (!isStr(a.asset.file)) continue;
    assetsByFile.set(a.asset.file, [...(assetsByFile.get(a.asset.file) ?? []), a.ownerId]);
    const c = canonOf(a);
    const owner = w.entries.get(a.ownerId);
    if ((a.asset.canonical === true || owner?.node.canonical === true) && !c.offCanon && !c.needsRegen) canonicalFiles.add(a.asset.file);
  }
  const assetDir = typeof doc.case.assets === 'string' ? doc.case.assets : 'public/img/';
  const fileOf = (name: string | undefined | null): string | null => {
    if (!isStr(name)) return null;
    if (name.startsWith('dynamic:')) return null;
    for (const f of [assetDir + name, 'public/img/' + name]) if (assetsByFile.has(f)) return f;
    return assetDir + name;
  };
  const flagsOf = (file: string | null): FileFlags => {
    const r = file ? regenByFile.get(file) : undefined;
    return { regen: !!r && r.reasons.length > 0, legacy: !!r && r.legacySplit, canonical: !!file && canonicalFiles.has(file) && !r, reasons: r?.reasons ?? [], refs: r?.canonicalRefs ?? [] };
  };
  const name = (id: string): string => th(w.entries.get(id)?.node.name) || id;
  const speaker = new Map((doc.characters ?? []).map((c) => [c.id, c.ref ? name(c.ref) : th(c.name) || c.id]));

  // ---------------------------------------------------------------- frames
  const frames: Frame[] = [];
  const byId = new Map<string, Frame>();
  const sections: Section[] = [];
  const shotNode = (id: string | undefined): Node | undefined => (id ? w.entries.get(id)?.node : undefined);
  const mk = (base: Omit<Frame, 'x' | 'y' | 'file' | 'flags' | 'worldOwners' | 'placements' | 'propOverlays' | 'plate'> & { file: string | null }): Frame => {
    const sn = shotNode(base.shot ?? undefined);
    const placements: Placement[] = ((sn?.characters ?? []) as { character: string; sprite?: string | null; x: number; y: number; scale?: number; z?: number; variant?: string }[])
      .map((c) => ({ character: c.character, name: name(c.character), sprite: c.sprite ?? null, x: c.x, y: c.y, scale: c.scale ?? 1, z: c.z ?? 0, variant: c.variant }));
    const f: Frame = { ...base, x: 0, y: 0, flags: flagsOf(base.file), worldOwners: base.file ? (assetsByFile.get(base.file) ?? []) : [], placements, propOverlays: ((sn?.props ?? []) as { prop: string }[]).map((p) => p.prop), plate: isStr(sn?.view) ? (sn!.view as string) : null };
    frames.push(f); byId.set(f.id, f); return f;
  };
  const stepById = new Map(doc.steps.map((s) => [s.id, s]));
  const unitsOf = (s: Step): Frame[] => frames.filter((f) => f.stepId === s.id);
  const addStep = (s: Step, section: string) => {
    if (s.pages?.length) s.pages.forEach((p: Page) => mk({ id: s.id + '/' + p.id, kind: p.kind ?? s.kind, title: th(p.hud) || p.id, section, stepId: s.id, pageId: p.id, room: p.room ?? s.room, file: fileOf(p.image), imageName: p.image ?? null, shot: p.shot ?? null, hotspots: p.hotspots ?? [] }));
    else mk({ id: s.id, kind: s.kind, title: th(s.title), section, stepId: s.id, room: s.room, file: fileOf(s.image), imageName: s.image ?? null, shot: s.shot ?? null, hotspots: s.hotspots ?? [] });
  };
  const chapters = doc.chapters?.length ? doc.chapters : [{ id: 'all', title: { th: 'ทุกฉาก' }, steps: doc.steps.map((s) => s.id) }];
  for (const ch of chapters) {
    const before = frames.length;
    for (const sid of ch.steps) { const s = stepById.get(sid); if (s) addStep(s, ch.id); }
    sections.push({ id: ch.id, title: th(ch.title), frames: frames.slice(before).map((f) => f.id), x: 0, y: 0, w: 0, h: 0 });
  }
  const isCloseup = (x: Scene): boolean => !!x.screen && !['living-room', 'kitchen', 'study', 'house-map'].includes(x.screen);
  const scenes: Scene[] = doc.scenes ?? [];
  /** The explore frame a door to a room opens: its 'now' frame, else its first frame (close-up screens last). */
  const sceneOfRoom = (room: string): Scene | undefined => scenes.find((x) => x.room === room && (!x.time || x.time === 'now') && !isCloseup(x)) ?? scenes.find((x) => x.room === room);
  if (scenes.length) {
    const before = frames.length;
    for (const sc of scenes) {
      const file = viewFile(w, sc.view);
      const roomName = th(sc.title) || name(doc.rooms.find((r) => r.id === sc.room)?.place ?? sc.room);
      const slot = sc.time ? ' · ' + TIME_LABEL[sc.time] : '';
      const floor = sc.floor ? ' · ชั้น ' + sc.floor : '';
      mk({ id: sc.id, kind: 'explore', title: roomName + slot + floor, section: 'scenes', sceneId: sc.id, room: sc.room, time: sc.time ?? null, file, imageName: file ? file.split('/').pop()! : null, shot: sc.shot ?? null, hotspots: sc.hotspots ?? [] });
    }
    sections.push({ id: 'scenes', title: 'ฉากสำรวจห้อง (เดินในบ้าน)', frames: frames.slice(before).map((f) => f.id), x: 0, y: 0, w: 0, h: 0 });
  }
  // nes-case/0.2: one link frame per other event that a hotspot links to (hotspot.toEvent)
  for (const sc of scenes) for (const h of sc.hotspots ?? []) {
    if (!h.toEvent) continue;
    const id = 'event:' + h.toEvent;
    if (byId.has(id)) continue;
    mk({ id, kind: 'event-link', title: 'ไป ' + h.toEvent.replace('case-', 'Case '), section: 'scenes', room: null, file: null, imageName: null, shot: null, hotspots: [], eventLink: h.toEvent });
    sections.find((x) => x.id === 'scenes')?.frames.push(id);
  }
  // layout: sections left to right, wrapping into rows
  let x = 40, y = 70, rowH = 0;
  for (const sec of sections) {
    const wSec = sec.frames.length * (FRAME_W + GAP_X) - GAP_X + PAD * 2;
    if (x > 40 && x + wSec > ROW_MAX) { x = 40; y += rowH + ROW_GAP; rowH = 0; }
    sec.x = x; sec.y = y; sec.w = wSec; sec.h = FRAME_H + PAD * 2 + 20;
    sec.frames.forEach((id, i) => { const f = byId.get(id)!; f.x = x + PAD + i * (FRAME_W + GAP_X); f.y = y + PAD + 14; });
    x += wSec + SECTION_GAP; rowH = Math.max(rowH, sec.h);
  }
  const bounds = { w: Math.max(...sections.map((s) => s.x + s.w)) + 60, h: Math.max(...sections.map((s) => s.y + s.h)) + 90 };

  // ---------------------------------------------------------------- arrows (every arrow has a label)
  const edges: FlowEdge[] = [];
  for (const s of doc.steps) {
    const us = unitsOf(s);
    for (let i = 1; i < us.length; i++) {
      const prev = s.pages![i - 1]!;
      edges.push({ id: 'page:' + us[i - 1]!.id, from: us[i - 1]!.id, to: us[i]!.id, kind: 'page', label: th(prev.action?.label) || (prev.kind === 'choice' ? 'เลือกแล้ว' : 'หน้าถัดไป'), when: 'page ' + (i + 1) });
    }
    us.forEach((u) => {
      const p = s.pages?.find((x) => x.id === u.pageId);
      if (p?.toRoom) { const sc = scenes.find((x) => x.room === p.toRoom); if (sc) edges.push({ id: 'walk:' + u.id, from: u.id, to: sc.id, kind: 'walk', label: 'เดินไป ' + name(doc.rooms.find((r) => r.id === p.toRoom)?.place ?? p.toRoom), when: 'toRoom ' + p.toRoom }); }
    });
  }
  doc.edges.forEach((e, i) => {
    const fromStep = stepById.get(e.from), toStep = stepById.get(e.to);
    if (!fromStep || !toStep) return;
    const a = unitsOf(fromStep).at(-1), b = unitsOf(toStep)[0];
    if (!a || !b) return;
    const when = e.when ?? '';
    let kind: EdgeKind = 'next', label = '';
    if (/minigame\.won/.test(when)) { kind = 'win'; label = 'ชนะ / God ข้าม'; }
    else if (/without a win/.test(when)) { kind = 'fail'; label = 'ออกโดยไม่ชนะ → กลับ'; }
    else if (/codeMatches/.test(when)) { kind = 'cond'; label = 'รหัสถูก'; }
    else if (/wrong code/.test(when)) { kind = 'fail'; label = 'รหัสผิด · ลองใหม่'; }
    else {
      const lastPage = fromStep.pages?.at(-1);
      label = th(fromStep.action?.label) || th(lastPage?.action?.label) || th((fromStep as { actions?: { label?: Text }[] }).actions?.[0]?.label) || 'ต่อไป';
    }
    if (e.from === e.to) kind = 'loop';
    edges.push({ id: 'edge:' + i, from: a.id, to: b.id, kind, label, when });
  });
  for (const sc of scenes) for (const h of sc.hotspots ?? []) {
    if (h.kind !== 'door' || !h.to) continue;
    const target = sceneOfRoom(h.to);
    if (target) edges.push({ id: 'door:' + sc.id + ':' + h.id, from: sc.id, to: target.id, kind: 'door', label: 'ประตู · ' + th(h.label), when: 'tap door ' + h.id });
  }

  // nes-case/0.2: close-ups inside a room (hotspot action go -> scene), time-slot switches, cross-event links, minigame starts
  type Act = { type?: string; scene?: string; minigame?: string } | undefined;
  const mgStep = new Map((doc.minigames ?? []).map((m) => [m.id, m.playedAtStep ?? m.id]));
  const linkMinigame = (from: string, a: Act, via: string) => {
    const step = a?.type === 'minigame' && a.minigame ? mgStep.get(a.minigame) : undefined;
    if (step && byId.has(step) && !edges.some((e) => e.id === 'mg:' + from + ':' + step)) edges.push({ id: 'mg:' + from + ':' + step, from, to: step, kind: 'next', label: 'เล่นมินิเกม', when: 'start minigame ' + a!.minigame });
  };
  const dlgs = (doc.dialogues ?? []);
  for (const sc of scenes) {
    for (const h of sc.hotspots ?? []) {
      const a = h.action as Act;
      if (h.kind !== 'door' && a?.type === 'go' && a.scene && byId.has(a.scene) && a.scene !== sc.id) edges.push({ id: 'go:' + sc.id + ':' + h.id, from: sc.id, to: a.scene, kind: 'door', label: 'ไป · ' + th(h.label), when: 'tap ' + h.id });
      linkMinigame(sc.id, a, h.id);
      if (h.toEvent) {
        const id = 'event:' + h.toEvent;
        if (!edges.some((e) => e.from === sc.id && e.to === id)) edges.push({ id: 'event:' + sc.id + ':' + h.id, from: sc.id, to: id, kind: 'event', label: 'ลิงก์ไป ' + h.toEvent.replace('case-', 'Case ') + (h.flag ? ' (' + h.flag + ')' : ''), when: 'tap ' + h.id });
      }
      if (a?.type === 'clock' || a?.type === 'calendar') {
        for (const other of scenes) {
          if (other.room !== sc.room || !other.time || other.id === sc.id || other.screen !== sc.screen) continue;
          if (a.type === 'clock' && (other.time === 'yesterday' || sc.time === 'yesterday')) continue;
          if (a.type === 'calendar' && other.time === 'afternoon') continue;
          if (!edges.some((e) => e.id === 'time:' + sc.id + ':' + other.id)) edges.push({ id: 'time:' + sc.id + ':' + other.id, from: sc.id, to: other.id, kind: 'time', label: (a.type === 'clock' ? 'นาฬิกา · ' : 'ปฏิทิน · ') + TIME_LABEL[other.time], when: 'change time to ' + other.time });
        }
      }
    }
    // dialogues entered from this scene: their choices may start a minigame or go to a scene
    for (const key of ['enter'] as const) {
      const dl = dlgs.find((x) => x.id === sc[key]);
      for (const c of dl?.choices ?? []) linkMinigame(sc.id, c.action as Act, dl!.id + ':' + c.id);
    }
  }
  for (const sc of scenes) for (const h of sc.hotspots ?? []) {
    const a = h.action as (Act & { dialogue?: string });
    if (a?.type === 'dialogue') { const dl = dlgs.find((x) => x.id === a.dialogue); for (const c of dl?.choices ?? []) linkMinigame(sc.id, c.action as Act, dl!.id + ':' + c.id); }
  }

  // ---------------------------------------------------------------- trees
  const dotOf = (fl: FileFlags): TreeNode['dot'] => (fl.regen ? 'regen' : fl.legacy ? 'legacy' : fl.canonical ? 'canonical' : undefined);
  const viewDot = (id: string): TreeNode['dot'] => { const f = viewFile(w, id); return f ? dotOf(flagsOf(f)) : undefined; };
  const frameNode = (f: Frame): TreeNode => {
    const kids: TreeNode[] = [];
    if (f.shot) {
      kids.push({ key: 'shot:' + f.id, label: 'shot ' + f.shot.split('/').pop(), icon: '🎬', children: [
        ...(f.plate ? [{ key: 'plate:' + f.id, label: 'plate ' + f.plate.replace(/^place\/[^/]+\//, ''), icon: '🖼', dot: viewDot(f.plate) }] : []),
        ...f.placements.map((p) => ({ key: 'char:' + f.id + ':' + p.character, label: p.name + (p.variant ? ' (' + p.variant + ')' : ''), icon: '🧍', note: p.sprite ? 'sprite' : 'ยังไม่มี sprite' })),
        ...f.propOverlays.map((p) => ({ key: 'prop:' + f.id + ':' + p, label: name(p), icon: '📦' })),
      ] });
    } else if (f.file) kids.push({ key: 'img:' + f.id, label: 'ภาพ ' + (f.worldOwners[0] ?? f.imageName ?? '').replace(/^place\/[^/]+\//, ''), icon: '🖼', dot: dotOf(f.flags) });
    for (const h of f.hotspots) kids.push({ key: 'hs:' + f.id + ':' + h.id, label: h.id + ' · ' + th(h.label), icon: h.kind === 'door' ? '🚪' : '◎' });
    const s = f.stepId ? stepById.get(f.stepId) : undefined;
    if (s && (!f.pageId || s.pages?.at(-1)?.id === f.pageId)) for (const g of s.gives ?? []) kids.push({ key: 'give:' + f.id + ':' + g, label: 'ได้ ' + g, icon: '🎁' });
    for (const e of edges.filter((x) => x.from === f.id)) kids.push({ key: 'e:' + e.id, label: '→ ' + e.to + ' · ' + e.label, icon: '↳' });
    return { key: 'f:' + f.id, label: f.id + ' · ' + f.title, icon: f.kind === 'minigame' ? '🎮' : f.kind === 'explore' ? '🚪' : '▢', dot: dotOf(f.flags), children: kids };
  };
  const caseTree: TreeNode[] = [{ key: 'case', label: th(doc.case.title), icon: '📁', children: [
    ...sections.map((sec) => ({ key: 'sec:' + sec.id, label: sec.title, icon: '▦', children: sec.frames.map((id) => frameNode(byId.get(id)!)) })),
    { key: 'items', label: 'ไอเทม (' + ((doc as { items?: unknown[] }).items ?? []).length + ')', icon: '🎒', children: (((doc as { items?: { slug?: string; id?: string; prop?: string }[] }).items) ?? []).map((it) => ({ key: 'item:' + (it.slug ?? it.id), label: (it.slug ?? it.id ?? '') + (it.prop ? ' · ' + name(it.prop) : ''), icon: '🎒' })) },
  ] }];
  const all = [...w.entries.values()];
  const kids = (pid: string, kind: string) => all.filter((e) => e.kind === kind && e.chain.length >= 2 && e.chain[e.chain.length - 2]!.id === pid);
  const wn = (e: Entry, icon: string, label: string, children?: TreeNode[]): TreeNode => ({ key: 'w:' + e.id, label, icon, dot: e.kind === 'view' || e.kind === 'illustration' ? viewDot(e.id) : e.node.canon === false ? 'regen' : undefined, children });
  const worldTree: TreeNode[] = [
    ...all.filter((e) => e.kind === 'house').map((h) => wn(h, '🏘', th(h.node.name) || h.id, [
      ...kids(h.id, 'view').map((v) => wn(v, '🗺', v.id.split('/').pop()!)),
      ...kids(h.id, 'room').map((r) => wn(r, '🚪', th(r.node.name), kids(r.id, 'variant').map((va) => wn(va, '◐', va.id.split('/').pop()! + (va.node.state?.time ? ' · ' + String(va.node.state.time) : ''), kids(va.id, 'view').map((vi) => wn(vi, '📷', vi.id.split('/').pop()! + (vi.node.cameraId ? ' · ' + String(vi.node.cameraId) : ''))))))),
      ...((): TreeNode[] => { const ill = all.filter((e) => e.kind === 'illustration' && e.id.startsWith(h.id + '/')); return ill.length ? [{ key: 'ill:' + h.id, label: 'ภาพประกอบ', icon: '🎨', children: ill.map((i) => wn(i, '🖼', i.id.split('/').pop()!)) }] : []; })(),
    ])),
    { key: 'characters', label: 'ตัวละคร', icon: '🧍', children: all.filter((e) => e.kind === 'character').map((c) => wn(c, '🧍', th(c.node.name), kids(c.id, 'variant').map((va) => wn(va, '◐', va.id.split('/').pop()! + (va.node.canon === false ? ' · off-canon' : ''), kids(va.id, 'view').map((vi) => wn(vi, '📷', vi.id.split('/').pop()!)))))) },
    { key: 'props', label: 'สิ่งของ', icon: '📦', children: all.filter((e) => e.kind === 'prop').map((p) => wn(p, '📦', th(p.node.name) || p.id, kids(p.id, 'variant').flatMap((va) => kids(va.id, 'view').map((vi) => wn(vi, '📷', va.id.split('/').pop() + '/' + vi.id.split('/').pop())))) ) },
    { key: 'shots', label: 'ช็อต', icon: '🎬', children: all.filter((e) => e.kind === 'shot').map((s) => wn(s, '🎬', s.id.split('/').pop()!)) },
  ];

  // ---------------------------------------------------------------- map cameras
  const cameras = (floor: number): MapCamera[] => {
    const groups = new Map<string, MapCamera>();
    for (const v of all.filter((e) => e.kind === 'view' && e.node.floorPlan && e.node.floorPlan.floor === floor)) {
      const fp = v.node.floorPlan!;
      const key = fp.x + ',' + fp.y + ',' + fp.facing;
      const g = groups.get(key) ?? { key, x: fp.x, y: fp.y, facing: fp.facing, floor, room: v.chain[1]?.id ?? '', cameraIds: [], views: [], status: 'present' as const, lowConfidence: true };
      if (isStr(v.node.cameraId) && !g.cameraIds.includes(v.node.cameraId)) g.cameraIds.push(v.node.cameraId);
      g.views.push(v.id);
      if (!/low confidence/i.test(String(fp.source ?? ''))) g.lowConfidence = false;
      groups.set(key, g);
    }
    for (const g of groups.values()) {
      const fl = g.views.map((id) => flagsOf(viewFile(w, id)));
      g.status = fl.some((f) => f.regen) ? 'regen' : fl.some((f) => f.canonical) ? 'canonical' : 'present';
    }
    return [...groups.values()];
  };
  const floors = (((doc.case as { houseMapFloors?: { floor: number; view: string }[] }).houseMapFloors) ?? []).map((f) => ({ floor: f.floor, file: viewFile(w, f.view) }));

  // ---------------------------------------------------------------- inspector
  const chip = (fl: FileFlags): InspectSection['chips'] => {
    const c: NonNullable<InspectSection['chips']> = [];
    if (fl.canonical) c.push({ text: 'canonical', tone: 'canonical' });
    if (fl.regen) c.push({ text: 'needsRegen · off-canon', tone: 'regen' });
    if (fl.legacy) c.push({ text: 'legacy composite · needsSplit', tone: 'legacy' });
    if (!c.length) c.push({ text: 'ยังไม่ยืนยัน canonical', tone: 'plain' });
    return c;
  };
  const worldSections = (id: string): InspectSection[] => {
    const e = w.entries.get(id);
    if (!e) return [{ title: 'World', text: 'ไม่พบ ' + id }];
    const n = e.node, out: InspectSection[] = [];
    const fp = n.floorPlan;
    out.push({ title: 'World entity', rows: [
      { k: 'id', v: e.id }, { k: 'kind', v: e.kind }, { k: 'ชื่อ', v: th(n.name) }, { k: 'ไฟล์', v: 'world/' + e.file },
      ...(n.canon === false ? [{ k: 'canon', v: 'false' }] : []),
      ...(isStr(n.cameraId) ? [{ k: 'cameraId', v: n.cameraId }] : []),
      ...(fp ? [{ k: 'floorPlan', v: 'ชั้น ' + fp.floor + ' · x ' + fp.x + ' y ' + fp.y + ' · หัน ' + fp.facing + '°' }] : []),
      ...(isStr(n.view) ? [{ k: 'plate', v: n.view as string, link: 'w:' + n.view }] : []),
    ].filter((r) => r.v) });
    if (n.visual) out.push({ title: 'Visual', text: n.visual.summary, chips: [...(n.visual.must ?? []).map((m) => ({ text: 'must: ' + m, tone: 'canonical' as const })), ...(n.visual.never ?? []).map((m) => ({ text: 'never: ' + m, tone: 'regen' as const }))] });
    const gen = n.generation;
    if (gen && (gen.prompt || gen.references)) out.push({ title: 'Generation prompt' + (gen.promptSource ? ' (' + gen.promptSource + ')' : ''), pre: gen.prompt, rows: (gen.references ?? []).map((r) => ({ k: 'reference', v: r, link: 'w:' + r })) });
    const files = (n.assets ?? []).filter((a) => isStr(a.file) || isStr(a.from) || isStr(a.ref));
    if (files.length) {
      const imgs = files.filter((a) => isStr(a.file) && /^public\/.*\.(webp|jpg|jpeg|png)$/.test(a.file)).map((a) => ({ src: a.file!, caption: a.file!.replace(/^public\//, '') }));
      const fl = files.map((a) => (a.file ? flagsOf(a.file) : null)).find((f) => f && (f.regen || f.legacy || f.canonical)) ?? flagsOf(files.find((a) => a.file)?.file ?? null);
      out.push({ title: 'Assets', images: imgs, rows: files.map((a) => ({ k: a.ref ? 'ref' : a.from ? 'crop' : (a.type ?? 'file'), v: String(a.ref ?? a.file ?? a.from), link: a.ref ? 'w:' + a.ref : undefined })), chips: chip(fl) });
      if (fl.reasons.length) out.push({ title: 'ทำไมต้อง regen', text: fl.reasons.join(' '), rows: fl.refs.map((r) => ({ k: 'regen จาก', v: r, link: 'w:' + r })) });
    }
    if (n.references?.length) out.push({ title: 'Reference set', rows: n.references.map((r) => ({ k: [r.angle, r.time].filter(Boolean).join(' · ') || 'ref', v: r.ref + (r.canonical ? '  ✓ canonical' : ''), link: 'w:' + r.ref })) });
    const shotChars = (n.characters ?? []) as { character: string; x: number; y: number; z?: number }[];
    if (e.kind === 'shot' && shotChars.length) out.push({ title: 'Characters', rows: shotChars.map((c) => ({ k: name(c.character), v: 'x ' + c.x + ' y ' + c.y + ' z ' + (c.z ?? 0), link: 'w:' + c.character })) });
    if (isStr(n.notes)) out.push({ title: 'Notes', text: n.notes });
    return out;
  };
  const transitions = (id: string): InspectSection => ({ title: 'ลูกศร', rows: [
    ...edges.filter((e) => e.to === id).map((e) => ({ k: '← ' + e.from, v: e.label, link: 'e:' + e.id })),
    ...edges.filter((e) => e.from === id).map((e) => ({ k: '→ ' + e.to, v: e.label, link: 'e:' + e.id })),
  ] });
  const inspect = (key: string | null): Inspect => {
    if (!key) return { kind: 'Case', title: th(doc.case.title), sections: [{ title: 'สรุป', rows: [{ k: 'บท', v: String(chapters.length) }, { k: 'frames', v: String(frames.length) }, { k: 'ลูกศร', v: String(edges.length) }, { k: 'ภาพต้อง regen / split', v: String(regen.length) }] }, { title: 'วิธีใช้', text: 'เลือก frame, จุดกดในภาพ, ตัวละคร, ลูกศร หรือรายการในต้นไม้ เพื่อดู properties' }] };
    const [t, ...rest] = key.split(':');
    const restS = rest.join(':');
    if (t === 'w') return { kind: 'World · ' + (w.entries.get(restS)?.kind ?? '?'), title: restS, image: viewFile(w, restS) ?? undefined, sections: worldSections(restS) };
    if (t === 'e') {
      const e = edges.find((x) => x.id === restS);
      if (!e) return { kind: 'Arrow', title: restS, sections: [] };
      const from = byId.get(e.from);
      const s = from?.stepId ? stepById.get(from.stepId) : undefined;
      return { kind: 'Arrow · ' + e.kind, title: e.from + ' → ' + e.to, sections: [{ title: 'Transition', rows: [
        { k: 'from', v: e.from, link: 'f:' + e.from }, { k: 'to', v: e.to, link: 'f:' + e.to }, { k: 'kind', v: e.kind }, { k: 'label', v: e.label }, { k: 'when', v: e.when, code: true },
        ...(e.kind === 'fail' && s?.onFailBack ? [{ k: 'onFailBack', v: s.onFailBack }] : []),
        ...((s?.sets ?? []).length ? [{ k: 'sets', v: s!.sets!.join(', ') }] : []),
        ...((s?.gives ?? []).length ? [{ k: 'gives', v: s!.gives!.join(', ') }] : []),
      ] }] };
    }
    if (t === 'sec') { const sec = sections.find((x) => x.id === restS); return { kind: 'Chapter', title: sec?.title ?? restS, sections: [{ title: 'Frames', rows: (sec?.frames ?? []).map((id) => ({ k: id, v: byId.get(id)?.title ?? '', link: 'f:' + id })) }] }; }
    if (t === 'item') { const it = (((doc as { items?: { slug?: string; id?: string; prop?: string; givenAt?: string; kind?: string; note?: string }[] }).items) ?? []).find((x) => (x.slug ?? x.id) === restS); return { kind: 'Item', title: restS, sections: [{ title: 'Item', rows: [{ k: 'kind', v: it?.kind ?? '' }, { k: 'givenAt', v: it?.givenAt ?? '', link: it?.givenAt ? 'f:' + it.givenAt : undefined }, { k: 'prop', v: it?.prop ?? '', link: it?.prop ? 'w:' + it.prop : undefined }].filter((r) => r.v) }, ...(it?.prop ? worldSections(it.prop) : [])] }; }
    const fid = t === 'f' ? restS : rest[0]!;
    const f = byId.get(fid);
    if (!f) return { kind: '?', title: key, sections: [] };
    const sub = rest.slice(1).join(':');
    if (t === 'f') {
      const s = f.stepId ? stepById.get(f.stepId) : undefined;
      const p = s?.pages?.find((x) => x.id === f.pageId);
      const src = (p ?? s) as (Step & Page) | undefined;
      const sc = f.sceneId ? scenes.find((x) => x.id === f.sceneId) : undefined;
      const lines = (src?.lines ?? []).map((l) => (speaker.get(l.who) ?? l.who) + ': ' + th(l.text));
      const mg = s?.minigame ? doc.minigames?.find((m) => m.id === s.minigame) : undefined;
      return { kind: 'Frame · ' + f.kind, title: f.id, image: f.file ?? undefined, sections: [
        { title: sc ? 'Scene' : 'Step', rows: [
          { k: 'id', v: f.id }, { k: 'ชื่อ', v: f.title }, { k: 'kind', v: f.kind },
          ...(f.room ? [{ k: 'room', v: f.room + ' → ' + (doc.rooms.find((r) => r.id === f.room)?.place ?? ''), link: 'w:' + (doc.rooms.find((r) => r.id === f.room)?.place ?? '') }] : []),
          ...(sc ? [{ k: 'view', v: sc.view, link: 'w:' + sc.view }] : []),
          ...(sc?.time ? [{ k: 'ช่วงเวลา', v: TIME_LABEL[sc.time] ?? sc.time }] : []),
          ...(f.eventLink ? [{ k: 'ไปอีเวนต์', v: f.eventLink + ' (?event=' + f.eventLink + ')' }] : []),
          ...(src?.hud ? [{ k: 'hud', v: th(src.hud) }] : []),
          ...((s?.gives ?? []).length ? [{ k: 'gives', v: s!.gives!.join(', ') }] : []),
          ...((s?.sets ?? []).length ? [{ k: 'sets', v: s!.sets!.join(', ') }] : []),
          ...((s?.requires ?? []).length ? [{ k: 'requires', v: s!.requires!.join(', ') }] : []),
          ...(mg ? [{ k: 'minigame', v: mg.id + ' · ' + mg.module + (mg.gdp ? ' · ' + mg.gdp : '') }] : []),
          ...(s?.onFailBack ? [{ k: 'onFailBack', v: s.onFailBack, link: 'f:' + s.onFailBack }] : []),
        ] },
        ...(lines.length ? [{ title: 'บทพูด', text: lines.join('\n') }] : []),
        ...(f.shot ? [{ title: 'Shot (ประกอบภาพ)', rows: [{ k: 'shot', v: f.shot, link: 'w:' + f.shot }, ...(f.plate ? [{ k: 'plate', v: f.plate, link: 'w:' + f.plate }] : []), ...f.placements.map((c) => ({ k: c.name, v: 'sprite ' + (c.sprite ?? 'ยังไม่มี'), link: 'char:' + f.id + ':' + c.character })), ...f.propOverlays.map((pp) => ({ k: 'prop', v: pp, link: 'prop:' + f.id + ':' + pp }))] }] : []),
        ...(f.hotspots.length ? [{ title: 'จุดกดในภาพ (hotspots)', rows: f.hotspots.map((h) => ({ k: h.id, v: h.kind + ' · ' + th(h.label), link: 'hs:' + f.id + ':' + h.id })) }] : []),
        ...(f.file ? [{ title: 'ภาพ / flags', rows: [{ k: 'image', v: f.imageName ?? '' }, ...f.worldOwners.map((o) => ({ k: 'world', v: o, link: 'w:' + o }))], chips: chip(f.flags), text: f.flags.reasons.join(' ') || undefined }] : []),
        ...(f.flags.refs.length ? [{ title: 'regen จากภาพอ้างอิง', rows: f.flags.refs.map((r) => ({ k: 'ref', v: r, link: 'w:' + r })) }] : []),
        transitions(f.id),
      ] };
    }
    if (t === 'hs') {
      const h = f.hotspots.find((x) => x.id === sub);
      if (!h) return { kind: 'Hotspot', title: sub, sections: [] };
      const act = h.action as { view?: string } | undefined;
      const toScene = h.to ? scenes.find((x) => x.room === h.to) : undefined;
      const room = h.to ? doc.rooms.find((r) => r.id === h.to) : undefined;
      return { kind: 'Hotspot · ' + h.kind, title: h.id, image: f.file ?? undefined, sections: [
        { title: 'Hotspot', rows: [{ k: 'id', v: h.id }, { k: 'frame', v: f.id, link: 'f:' + f.id }, { k: 'kind', v: h.kind }, { k: 'label', v: th(h.label) }, { k: 'x, y (%)', v: h.x + ', ' + h.y },
          ...(h.to ? [{ k: 'to room', v: h.to + (room?.locked ? ' (ล็อก)' : ''), link: toScene ? 'f:' + toScene.id : undefined }] : []),
          ...(h.when ? [{ k: 'ช่วงเวลา', v: h.when }] : []),
          ...(h.doneEvidence ? [{ k: 'เสร็จเมื่อได้', v: h.doneEvidence }] : []),
          ...(h.flag ? [{ k: 'แสดงเมื่อมี flag', v: h.flag }] : []),
          ...(h.unlessFlag ? [{ k: 'ซ่อนเมื่อมี flag', v: h.unlessFlag }] : []),
          ...(h.toEvent ? [{ k: 'ลิงก์ไปอีเวนต์', v: h.toEvent + ' (?event=' + h.toEvent + ')', link: 'f:event:' + h.toEvent }] : []),
          ...((h.action as { type?: string } | undefined)?.type ? [{ k: 'action', v: JSON.stringify(h.action), code: true }] : []),
          ...(h.action ? [{ k: 'action', v: JSON.stringify(h.action), code: true }] : [])] },
        ...(act?.view ? worldSections(act.view) : []),
        ...(room?.locked ? [{ title: 'ล็อก', text: th((room.locked as { message?: Text }).message) }] : []),
      ] };
    }
    if (t === 'char') {
      const c = f.placements.find((x) => x.character === sub);
      if (!c) return { kind: 'Character', title: sub, sections: [] };
      return { kind: 'Character placement', title: c.name, sections: [
        { title: 'Placement', rows: [{ k: 'character', v: c.character, link: 'w:' + c.character }, { k: 'variant', v: c.variant ?? '(default)' }, { k: 'sprite', v: c.sprite ?? 'ยังไม่มี sprite (แสดงเป็นกรอบเปล่า)' }, { k: 'anchor x, y (%)', v: c.x + ', ' + c.y }, { k: 'scale', v: String(c.scale) }, { k: 'z-order', v: String(c.z) }, { k: 'shot', v: f.shot ?? '', link: 'w:' + f.shot }] },
        ...worldSections(c.character),
      ] };
    }
    if (t === 'prop') return { kind: 'Prop overlay', title: name(sub), sections: [{ title: 'Overlay', rows: [{ k: 'prop', v: sub, link: 'w:' + sub }, { k: 'shot', v: f.shot ?? '', link: 'w:' + f.shot }, { k: 'ตำแหน่ง', v: 'ยังไม่ได้กำหนด' }] }, ...worldSections(sub)] };
    if (t === 'shot') return { kind: 'Shot', title: f.shot ?? '', sections: worldSections(f.shot ?? '') };
    if (t === 'plate') return { kind: 'Plate · view', title: f.plate ?? '', image: f.plate ? viewFile(w, f.plate) ?? undefined : undefined, sections: worldSections(f.plate ?? '') };
    if (t === 'img') return { kind: 'Image', title: f.imageName ?? '', image: f.file ?? undefined, sections: f.worldOwners.length ? worldSections(f.worldOwners[0]!) : [] };
    if (t === 'give') return { kind: 'Gives', title: sub, sections: [{ title: 'ได้รับ', rows: [{ k: 'token', v: sub }, { k: 'at', v: f.id, link: 'f:' + f.id }] }] };
    return { kind: '?', title: key, sections: [] };
  };

  return { doc, world: w, frames, byId, sections, edges, bounds, regen, coverage: cov, caseTree, worldTree, cameras, floors, inspect, flagsOf, name };
}

/** The frame a selection key belongs to (to centre the canvas on it), or null. */
export function frameOfKey(m: { byId: Map<string, Frame>; edges: FlowEdge[] }, key: string | null): Frame | null {
  if (!key) return null;
  const [t, ...rest] = key.split(':');
  if (t === 'e') { const e = m.edges.find((x) => x.id === rest.join(':')); return e ? m.byId.get(e.from) ?? null : null; }
  if (t === 'f') return m.byId.get(rest.join(':')) ?? null;
  if (['hs', 'char', 'prop', 'shot', 'plate', 'img', 'give'].includes(t!)) return m.byId.get(rest[0]!) ?? null;
  return null;
}
/** Keys of every ancestor of a key in a tree (to expand the tree down to a selection). */
export function pathTo(tree: TreeNode[], key: string): string[] {
  for (const n of tree) {
    if (n.key === key) return [n.key];
    const sub = n.children ? pathTo(n.children, key) : [];
    if (sub.length) return [n.key, ...sub];
  }
  return [];
}
