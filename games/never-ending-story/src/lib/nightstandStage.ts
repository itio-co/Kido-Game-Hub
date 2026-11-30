import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { findAsset } from './showcaseAssets';
import { applyToCamera, camFromMatched } from './editor/cameraMatch';
import { palette } from '../modules/theme/palette.ts';

export type NightstandStage = { dispose: () => void };
export type NightstandVariant = 'lowpoly' | 'master';

/** Cream wall sampled to the crop's background. */
const WALL = palette.nightstand.wood;

const NIGHTSTAND = findAsset('player-room/nightstand')!;

/** Runtime models exported from games/never-ending-story/assets-src/nightstand (Blender). */
export const NIGHTSTAND_MODELS: Record<NightstandVariant, string> = {
  lowpoly: NIGHTSTAND.variants.find((v) => v.id === 'lowpoly')!.url,
  master: NIGHTSTAND.variants.find((v) => v.id === 'master')!.url,
};

/** Camera matched in Blender to showcase/nightstand-ref.png (see showcaseAssets.ts). */
const MATCH = NIGHTSTAND.ref!.camera;

/**
 * Isolated nightstand for the showcase, loaded from a GLB.
 * `fit` uses the Blender-matched camera so it lines up with the crop. `orbit` yaws while dragging.
 */
export function mountNightstandStage(
  canvas: HTMLCanvasElement,
  variant: NightstandVariant,
  mode: 'fit' | 'orbit',
): NightstandStage {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(WALL);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 30);
  // Warm key from the upper left (same direction as the Blender preview sun), warm ambient fill.
  scene.add(new THREE.HemisphereLight(palette.nightstand.hemiSky, palette.nightstand.hemiGround, 1.15));
  const sun = new THREE.DirectionalLight(palette.nightstand.sun, 3.1);
  sun.position.set(-1.3, 1.9, 0.7);
  scene.add(sun);

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  function add(mesh: THREE.Mesh): THREE.Mesh {
    geos.push(mesh.geometry);
    mats.push(mesh.material as THREE.Material);
    scene.add(mesh);
    return mesh;
  }

  // Backdrop: wall, skirting and plank floor behind the table, as in the crop.
  const wall = add(new THREE.Mesh(new THREE.PlaneGeometry(6, 3), new THREE.MeshBasicMaterial({ color: WALL })));
  wall.position.set(0, 1.2, -0.3);
  const skirt = add(
    new THREE.Mesh(new THREE.BoxGeometry(6, 0.085, 0.04), new THREE.MeshBasicMaterial({ color: palette.nightstand.a })),
  );
  skirt.position.set(0, 0.042, -0.28);
  const skirtLine = add(
    new THREE.Mesh(new THREE.BoxGeometry(6, 0.012, 0.05), new THREE.MeshBasicMaterial({ color: palette.nightstand.b })),
  );
  skirtLine.position.set(0, 0.09, -0.275);
  const floor = add(new THREE.Mesh(new THREE.PlaneGeometry(6, 6), new THREE.MeshBasicMaterial({ color: palette.nightstand.c })));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.02;
  const plankTones = [palette.nightstand.d, palette.nightstand.e, palette.nightstand.f, palette.nightstand.g, palette.nightstand.h, palette.nightstand.i];
  const plankD = 0.072;
  const plankGap = 0.006;
  for (let i = 0; i < 40; i += 1) {
    const plank = add(
      new THREE.Mesh(
        new THREE.BoxGeometry(6, 0.02, plankD),
        new THREE.MeshBasicMaterial({ color: plankTones[i % plankTones.length] ?? palette.nightstand.j }),
      ),
    );
    plank.position.set(0, -0.01, -0.26 + i * (plankD + plankGap));
  }

  // Soft contact shadow under the table.
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 128;
  shadowCanvas.height = 128;
  const shadowCtx = shadowCanvas.getContext('2d');
  if (shadowCtx) {
    const shade = shadowCtx.createRadialGradient(64, 64, 10, 64, 64, 62);
    shade.addColorStop(0, palette.nightstand.shadow);
    shade.addColorStop(0.55, palette.nightstand.shadowSoft);
    shade.addColorStop(1, palette.nightstand.shadowClear);
    shadowCtx.fillStyle = shade;
    shadowCtx.fillRect(0, 0, 128, 128);
  }
  const shadowTex = new THREE.CanvasTexture(shadowCanvas);
  shadowTex.colorSpace = THREE.SRGBColorSpace;
  textures.push(shadowTex);
  const shadow = add(
    new THREE.Mesh(
      new THREE.PlaneGeometry(0.86, 0.6),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }),
    ),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0, 0.003, 0);

  const group = new THREE.Group();
  scene.add(group);

  let disposed = false;
  const loader = new GLTFLoader();
  loader.load(
    NIGHTSTAND_MODELS[variant],
    (gltf) => {
      if (disposed) return;
      gltf.scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        geos.push(mesh.geometry);
        const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of list) {
          mats.push(mat);
          if (variant === 'lowpoly' && 'flatShading' in mat) {
            (mat as THREE.MeshStandardMaterial).flatShading = true;
            mat.needsUpdate = true;
          }
          const map = (mat as THREE.MeshStandardMaterial).map;
          if (map) textures.push(map);
        }
      });
      group.add(gltf.scene);
      render();
    },
    undefined,
    (err) => console.warn('nightstand model failed to load', err),
  );

  let yaw = 0.7;
  let dragX = 0;
  let dragging = false;

  function frame(aspect: number): void {
    camera.aspect = aspect;
    if (mode === 'fit') {
      const ref = NIGHTSTAND.ref!;
      const h = ref.width / aspect;
      applyToCamera(camera, camFromMatched(MATCH, ref.width, ref.height), {
        x0: 0, y0: (ref.height - h) / 2, w: ref.width, h,
      });
    } else {
      camera.fov = 32;
      camera.up.set(0, 1, 0);
      const dist = 1.7;
      camera.position.set(Math.sin(yaw) * dist, 0.9, Math.cos(yaw) * dist);
      camera.lookAt(0, 0.26, 0);
      camera.updateProjectionMatrix();
    }
  }

  function render(): void {
    if (disposed) return;
    const width = canvas.clientWidth || 1;
    const viewHeight = canvas.clientHeight || 1;
    renderer.setSize(width, viewHeight, false);
    frame(width / viewHeight);
    renderer.render(scene, camera);
  }

  function down(event: PointerEvent): void {
    if (mode !== 'orbit') return;
    dragging = true;
    dragX = event.clientX;
    canvas.setPointerCapture(event.pointerId);
  }
  function move(event: PointerEvent): void {
    if (!dragging) return;
    yaw -= (event.clientX - dragX) * 0.01;
    dragX = event.clientX;
    render();
  }
  function up(): void {
    dragging = false;
  }

  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  const observer = new ResizeObserver(render);
  observer.observe(canvas);
  render();

  return {
    dispose() {
      disposed = true;
      observer.disconnect();
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', up);
      renderer.dispose();
      for (const geo of geos) geo.dispose();
      for (const mat of mats) mat.dispose();
      for (const tex of textures) tex.dispose();
    },
  };
}
