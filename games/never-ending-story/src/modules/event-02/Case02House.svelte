<script lang="ts">
  /** 3D house walk view (t1119u): the current room in 3D, door exits to the adjacent rooms (click-walk), and a walk API the map drives. */
  import { onDestroy, onMount } from 'svelte';
  import { assetUrl } from '../../lib/assetUrl.ts';
  import { mountHouse, exitsOf, ROOMS3D, type House3D } from './house3d.ts';
  import type { Room } from './code.ts';

  let { room, travelling = false, label, onExit }: { room: Room; travelling?: boolean; label: (r: Room) => string; onExit: (to: Room) => void } = $props();
  let canvas: HTMLCanvasElement;
  let house: House3D | null = null;
  let exits = $state<{ id: Room; side: 'left' | 'right' | 'stairs'; locked: boolean }[]>([]);
  let shown: Room | null = null;

  function place() {
    if (!house) return;
    exits = exitsOf(shown ?? room).map((id) => {
      const to = ROOMS3D.find((r) => r.id === id)!;
      const cur = ROOMS3D.find((r) => r.id === (shown ?? room))!;
      return { id, side: to.floor !== cur.floor ? 'stairs' : to.x0 < cur.x0 ? 'left' : 'right', locked: !!to.locked };
    });
  }
  /** Walk the camera from the shown room to another (the parent awaits it, then saves the room). */
  export async function walk(to: Room) {
    if (!house) return;
    exits = [];
    await house.walk(shown ?? room, to);
    shown = to;
    place();
  }
  onMount(() => {
    house = mountHouse(canvas, (f) => assetUrl('models/' + f), window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    house.showRoom(room); shown = room; place();
    house.ready.then(() => { if (house && !travelling) { house.showRoom(shown ?? room); place(); } });
    const ro = new ResizeObserver(() => { house?.resize(); place(); });
    ro.observe(canvas);
    return () => ro.disconnect();
  });
  $effect(() => { const r = room; if (house && !travelling && r !== shown) { house.showRoom(r); shown = r; place(); } });
  onDestroy(() => house?.dispose());
</script>

<div class="h3" data-testid="case02-house3d" data-room={room}>
  <canvas bind:this={canvas}></canvas>
  {#if !travelling}
    {#each exits as e (e.id)}
      <button class="exit {e.side}" class:locked={e.locked} data-testid={'case02-exit-' + e.id} onclick={() => onExit(e.id)}>
        {e.side === 'left' ? '← ' : ''}{e.locked ? '🔒' : e.side === 'stairs' ? '🪜' : '🚪'} {label(e.id)}{e.side === 'right' ? ' →' : ''}
      </button>
    {/each}
  {/if}
</div>

<style>
  .h3 { position: absolute; inset: 0; overflow: hidden; }
  canvas { width: 100%; height: 100%; display: block; touch-action: none; }
  .exit { position: absolute; top: 46%; max-width: 46%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; border: 2px solid var(--ink); border-radius: 999px; padding: 6px 12px; background: var(--accent); color: var(--accent-ink); font: inherit; font-weight: 800; font-size: 0.85em; box-shadow: 0 2px 8px color-mix(in srgb, var(--ink) 35%, transparent); }
  .exit.left { left: 8px; } .exit.right { right: 8px; } .exit.stairs { top: auto; bottom: 12px; left: 50%; transform: translateX(-50%); }
  .exit.locked { background: var(--chip); color: var(--ink); opacity: 0.8; }
</style>
