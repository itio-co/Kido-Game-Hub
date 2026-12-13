/**
 * Case 02 3D house walk (t1111u/t1118u/t1119u): a small three.js house (two floors, a hallway, stairs) with the Case 02 rooms and
 * the Tripo props. The camera walks at eye height along waypoints between rooms (via the stairs when the floor changes): no warp.
 * Plain three.js (already a game dependency) plus its GLTFLoader addon; no other dependency. Renders on demand, low pixel ratio for phones.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Room } from './code.ts';

type P = [number, number, number];
export type RoomDef = { id: Room; floor: 1 | 2; x0: number; locked?: boolean; open?: boolean };
/** Rooms are 4 m wide (x) and 4 m deep (z 0..4); the hallway runs along z 4..5.6, the stairs along z 5.6..6.9. */
export const ROOMS3D: RoomDef[] = [
  { id: 'living', floor: 1, x0: 0 },
  { id: 'kitchen', floor: 1, x0: 4 },
  { id: 'grandma', floor: 1, x0: 8, locked: true },
  { id: 'study', floor: 2, x0: 0 },
  { id: 'mek', floor: 2, x0: 4 },
  { id: 'deck', floor: 2, x0: 8, open: true },
];
const H = 3; // floor height
const def = (id: Room) => ROOMS3D.find((r) => r.id === id)!;
const yOf = (r: RoomDef) => (r.floor - 1) * H;
const xc = (r: RoomDef) => r.x0 + 2;
/** Rooms reachable through one door / the stairs from a room (click-walk exits). */
export function exitsOf(room: Room): Room[] {
  const r = def(room);
  const out = ROOMS3D.filter((o) => o.floor === r.floor && Math.abs(o.x0 - r.x0) === 4).map((o) => o.id);
  if (room === 'living') out.push('study');
  if (room === 'study') out.push('living');
  return out;
}
/** Eye-level waypoints (floor positions) from one room to another; floor changes go down/up the stairs. */
export function path3d(from: Room, to: Room): P[] {
  const a = def(from), b = def(to);
  const ya = yOf(a), yb = yOf(b);
  const pts: P[] = [[xc(a), ya, 3.9], [xc(a), ya, 4.8]];
  if (a.floor !== b.floor) {
    const down: P[] = [[4.9, 0, 4.8], [4.9, 0, 6.25], [4.4, 0, 6.25], [0.7, H, 6.25], [0.3, H, 6.25], [0.3, H, 4.8]];
    pts.push(...(a.floor === 1 ? down : [...down].reverse()));
  }
  pts.push([xc(b), yb, 4.8], [xc(b), yb, 3.9], [xc(b), yb, 2.4]);
  return pts;
}
/** Total walking length in metres (tests: a floor change is longer than a same-floor walk). */
export const pathLength = (pts: P[]) => pts.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - pts[i]![0], p[1] - pts[i]![1], p[2] - pts[i]![2]), 0);

/** Props: the Tripo GLBs placed in their rooms (target height in metres, floor position, yaw). */
export const PROPS3D: { file: string; room: Room; at: P; height: number; yaw: number }[] = [
  { file: 'case02-filing-cabinet.glb', room: 'study', at: [0.75, H, 0.55], height: 1.7, yaw: 0 },
  { file: 'case02-porch-lantern.glb', room: 'deck', at: [9.75, H + 0.72, 0.75], height: 0.5, yaw: 0 },
  { file: 'case02-lounge-chair.glb', room: 'deck', at: [10.6, H, 1.6], height: 0.95, yaw: -0.5 },
  { file: 'case02-telescope.glb', room: 'deck', at: [11.35, H, 0.8], height: 1.55, yaw: 0.6 },
];

export type House3D = {
  showRoom(room: Room): void;
  walk(from: Room, to: Room): Promise<void>;
  /** Screen position (px in the canvas) of a room's door, for the exit buttons. */
  doorScreen(room: Room): { x: number; y: number; visible: boolean };
  resize(): void;
  ready: Promise<void>;
  dispose(): void;
};

export function mountHouse(canvas: HTMLCanvasElement, modelUrl: (file: string) => string, reduceMotion = false): House3D {
  const cs = getComputedStyle(canvas);
  // Colors are theme tokens (--c02-3d-*, src/modules/theme/themes.css); unset tokens fall back to white.
  const tok = (name: string) => cs.getPropertyValue('--c02-3d-' + name).trim() || 'white';
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(tok('bg'));
  const camera = new THREE.PerspectiveCamera(58, 1, 0.05, 60);
  scene.add(new THREE.HemisphereLight(tok('sky'), tok('ground'), 1.6));
  const sun = new THREE.DirectionalLight(tok('sun'), 1.1);
  sun.position.set(6, 12, 9);
  scene.add(sun);
  const geos: THREE.BufferGeometry[] = [], mats: THREE.Material[] = [];
  const mat = (color: string) => { const m = new THREE.MeshStandardMaterial({ color, roughness: 0.85 }); mats.push(m); return m; };
  const M = { wall: mat(tok('wall')), wall2: mat(tok('wall2')), floor: mat(tok('floor')), deck: mat(tok('deck')), hall: mat(tok('hall')), dark: mat(tok('dark')), sofa: mat(tok('sofa')), bed: mat(tok('bed')), tile: mat(tok('tile')), stove: mat(tok('stove')), door: mat(tok('door')), rail: mat(tok('rail')), lock: mat(tok('lock')), paper: mat(tok('paper')) };
  const box = (w: number, h: number, d: number, at: P, m: THREE.Material, name?: string) => {
    const g = new THREE.BoxGeometry(w, h, d); geos.push(g);
    const mesh = new THREE.Mesh(g, m); mesh.position.set(at[0] + w / 2, at[1] + h / 2, at[2] + d / 2); if (name) mesh.name = name; scene.add(mesh); return mesh;
  };
  const WH = 2.7, T = 0.08, DW = 1.1, DH = 2.15;
  // floors / slabs
  for (const r of ROOMS3D) box(4, 0.06, 4, [r.x0, yOf(r) - 0.06, 0], r.open ? M.deck : r.id === 'kitchen' ? M.tile : M.floor);
  box(12, 0.06, 2.9, [0, -0.06, 4], M.hall);
  box(12, 0.06, 1.6, [0, H - 0.06, 4], M.hall);
  box(0.6, 0.06, 1.3, [0, H - 0.06, 5.6], M.hall);
  // walls per room (back, sides, front with a door gap)
  for (const r of ROOMS3D) {
    const y = yOf(r), wm = r.floor === 2 ? M.wall2 : M.wall;
    if (r.open) {
      box(4, 0.9, T, [r.x0, y, 0], M.rail); box(T, 0.9, 4, [r.x0 + 4 - T, y, 0], M.rail);
      box(T, WH, 4, [r.x0, y, 0], wm);
      box(4 / 2 - DW / 2, WH, T, [r.x0, y, 4 - T], wm); box(4 / 2 - DW / 2, WH, T, [r.x0 + 2 + DW / 2, y, 4 - T], wm);
      continue;
    }
    box(4, WH, T, [r.x0, y, 0], wm);
    box(T, WH, 4, [r.x0, y, 0], wm);
    if (r.x0 + 4 >= 12) box(T, WH, 4, [r.x0 + 4 - T, y, 0], wm);
    box(4 / 2 - DW / 2, WH, T, [r.x0, y, 4 - T], wm);
    box(4 / 2 - DW / 2, WH, T, [r.x0 + 2 + DW / 2, y, 4 - T], wm);
    box(DW, WH - DH, T, [r.x0 + 2 - DW / 2, y + DH, 4 - T], wm);
    if (r.locked) { box(DW, DH, 0.05, [r.x0 + 2 - DW / 2, y, 4 - 0.05], M.door, 'door-' + r.id); box(0.12, 0.12, 0.04, [r.x0 + 2 + 0.3, y + 1.0, 4.0], M.lock); }
  }
  // ceilings over the floor-2 rooms and hallway (the deck stays open to the night sky)
  for (const r of ROOMS3D) if (r.floor === 2 && !r.open) box(4, 0.06, 4, [r.x0, H + WH, 0], M.wall2);
  box(12, 0.06, 2.9, [0, H + WH, 4], M.wall2);
  // hallway outer wall + floor-2 railing over the stair well, end walls
  box(12, WH * 2 + 0.3, T, [0, 0, 6.9], M.wall);
  box(11.4, 0.9, 0.05, [0.6, H, 5.58], M.rail);
  box(T, WH * 2 + 0.3, 2.9, [12 - T, 0, 4], M.wall); box(T, WH * 2 + 0.3, 2.9, [0, 0, 4], M.wall);
  // stairs: 12 steps along the stair strip from x 4.4 (floor 1) up to x 0.7 (floor 2)
  for (let i = 0; i < 12; i++) box(0.31, (i + 1) * (H / 12), 1.2, [4.4 - (i + 1) * 0.31, 0, 5.65], M.dark);
  // simple furniture so each room reads
  box(2.2, 0.45, 0.9, [0.9, 0, 0.3], M.sofa); box(2.2, 0.5, 0.2, [0.9, 0.45, 0.3], M.sofa); box(1.0, 0.4, 0.6, [1.5, 0, 1.6], M.dark); // living
  box(3.6, 0.9, 0.6, [4.2, 0, 0.1], M.tile); box(0.7, 0.92, 0.6, [6.2, 0, 0.1], M.stove); box(1.4, 0.75, 0.9, [5.2, 0, 1.8], M.dark); // kitchen
  box(1.6, 0.75, 0.7, [2.1, H, 0.25], M.dark); box(0.25, 0.3, 0.02, [2.8, H + 0.75, 0.6], M.paper); box(0.3, 2.0, 1.6, [0.1, H, 1.7], M.dark); // study desk, photo frame, shelf
  box(1.4, 0.5, 2.0, [4.3, H, 0.2], M.bed); box(0.6, 0.6, 0.5, [7.1, H, 0.3], M.dark); // Uncle Mek's room
  box(0.6, 0.72, 0.6, [9.45, H, 0.45], M.dark); // deck side table under the lantern
  // room lights (warm), and night stars over the deck
  for (const r of ROOMS3D) { const l = new THREE.PointLight(r.open ? tok('lamp-open') : tok('lamp'), r.open ? 6 : 9, 7, 1.6); l.position.set(xc(r), yOf(r) + 2.3, 2); scene.add(l); }
  const starGeo = new THREE.BufferGeometry(); geos.push(starGeo);
  const sp: number[] = []; for (let i = 0; i < 160; i++) sp.push(8 + Math.random() * 30 - 10, 8 + Math.random() * 14, -6 - Math.random() * 20);
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  const starMat = new THREE.PointsMaterial({ color: tok('star'), size: 0.12 }); mats.push(starMat);
  scene.add(new THREE.Points(starGeo, starMat));

  // Tripo props
  const loader = new GLTFLoader();
  const ready = Promise.all(PROPS3D.map((p) => loader.loadAsync(modelUrl(p.file)).then((g) => {
    const obj = g.scene;
    const bb = new THREE.Box3().setFromObject(obj); const size = bb.getSize(new THREE.Vector3());
    const s = p.height / (size.y || 1); obj.scale.setScalar(s);
    const bb2 = new THREE.Box3().setFromObject(obj); const c = bb2.getCenter(new THREE.Vector3());
    obj.position.set(p.at[0] - c.x, p.at[1] - bb2.min.y, p.at[2] - c.z);
    obj.rotation.y = p.yaw; obj.name = 'prop-' + p.file;
    obj.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { geos.push(m.geometry); (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => { mats.push(x); const map = (x as THREE.MeshStandardMaterial).map; if (map) map.anisotropy = 1; }); } });
    scene.add(obj); render();
  }).catch(() => undefined))).then(() => undefined);

  const EYE = 1.45;
  function look(pos: P, target: P) { camera.position.set(pos[0], pos[1], pos[2]); camera.lookAt(target[0], target[1], target[2]); }
  function viewOf(room: Room): [P, P] {
    const r = def(room), y = yOf(r), x = xc(r);
    if (room === 'deck') return [[x - 1.5, y + 1.6, 3.75], [x + 0.3, y + 0.75, 0.7]];
    if (room === 'study') return [[x + 1.4, y + 1.6, 3.75], [x - 0.9, y + 0.85, 0.5]];
    return [[x + 1.2, y + 1.65, 3.8], [x - 0.6, y + 0.6, 0.4]];
  }
  let current: Room = 'living';
  let disposed = false;
  function render() { if (!disposed) renderer.render(scene, camera); }
  function showRoom(room: Room) { current = room; const [p, t] = viewOf(room); look(p, t); render(); }
  function walk(from: Room, to: Room): Promise<void> {
    const pts = path3d(from, to);
    const [startPos, startLook] = viewOf(from);
    const [endPos, endLook] = viewOf(to);
    const way: P[] = [startPos, ...pts.map((p) => [p[0], p[1] + EYE, p[2]] as P), endPos];
    const segs = way.slice(1).map((p, i) => Math.hypot(p[0] - way[i]![0], p[1] - way[i]![1], p[2] - way[i]![2]));
    const total = segs.reduce((a, b) => a + b, 0);
    const SPEED = reduceMotion ? 12 : 2.6;
    const dur = Math.max(0.6, total / SPEED) * 1000;
    const at = (d: number): P => {
      let left = Math.max(0, Math.min(total, d));
      for (let i = 0; i < segs.length; i++) {
        if (left <= segs[i]! || i === segs.length - 1) { const k = segs[i]! ? Math.min(1, left / segs[i]!) : 1; const a = way[i]!, b = way[i + 1]!; return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; }
        left -= segs[i]!;
      }
      return way[way.length - 1]!;
    };
    return new Promise((resolve) => {
      const t0 = performance.now();
      const tick = () => {
        if (disposed) return resolve();
        const u = Math.min(1, (performance.now() - t0) / dur);
        const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
        const d = e * total;
        const pos = at(d);
        const ahead = at(d + 1.6);
        let tgt: P = [ahead[0], ahead[1] - 0.1, ahead[2]];
        if (u < 0.08) tgt = startLook; else if (u > 0.92) tgt = endLook;
        if (Math.hypot(tgt[0] - pos[0], tgt[2] - pos[2]) < 0.05) tgt = endLook;
        look(pos, tgt); render();
        if (u < 1) requestAnimationFrame(tick); else { showRoom(to); resolve(); }
      };
      requestAnimationFrame(tick);
    });
  }
  function doorScreen(room: Room) {
    const r = def(room), cur = def(current);
    const target = r.floor !== cur.floor ? new THREE.Vector3(xc(cur) + 1.2, yOf(cur) + 1.3, 3.95) : new THREE.Vector3(xc(cur) + (r.x0 > cur.x0 ? 0.42 : -0.42), yOf(cur) + 1.1, 3.95);
    const v = target.project(camera); const w = canvas.clientWidth, h = canvas.clientHeight;
    return { x: (v.x + 1) / 2 * w, y: (1 - v.y) / 2 * h, visible: v.z < 1 && Math.abs(v.x) <= 1.1 && Math.abs(v.y) <= 1.1 };
  }
  function resize() {
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); render();
  }
  resize(); showRoom('living');
  return {
    showRoom, walk, doorScreen, resize, ready,
    dispose() { disposed = true; geos.forEach((g) => g.dispose()); mats.forEach((m) => m.dispose()); renderer.dispose(); },
  };
}
