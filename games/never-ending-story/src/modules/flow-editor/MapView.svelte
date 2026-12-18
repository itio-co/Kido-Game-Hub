<script lang="ts">
  import type { EditorModel } from './model.ts';
  import { assetUrl } from './assets.ts';
  let { model, selected, onselect }: { model: EditorModel; selected: string | null; onselect: (key: string) => void } = $props();
  const COL = { regen: 'var(--fe-red)', canonical: 'var(--fe-green)', present: 'var(--fe-blue)' };
</script>

<div class="fe-map">
  {#each model.floors as fl (fl.floor)}
    <figure>
      <figcaption>ชั้น {fl.floor} · กล้อง {model.cameras(fl.floor).length} จุด</figcaption>
      <div class="fe-plan">
        {#if fl.file}<img src={assetUrl(fl.file)} alt={'floor ' + fl.floor} />{:else}<div class="fe-noplan">ไม่มีภาพผัง</div>{/if}
        {#each model.cameras(fl.floor) as c (c.key)}
          <button class="fe-cam" class:fe-on={c.views.some((v) => selected === 'w:' + v)} class:fe-low={c.lowConfidence} style:left={c.x + '%'} style:top={c.y + '%'} style:--c={COL[c.status]} onclick={() => onselect('w:' + c.views[0])} title={c.views.join('\n')}>
            <svg viewBox="-20 -20 40 40" width="40" height="40" style:transform={'rotate(' + c.facing + 'deg)'}><path d="M 0 -18 L 9 -2 L -9 -2 z" style:fill="var(--c)" opacity="0.85" /><circle r="6" style:fill="var(--c)" style:stroke="var(--fe-white)" stroke-width="2" /></svg>
            <span>{c.cameraIds.join(', ') || c.room.split('/').pop()}</span>
          </button>
        {/each}
      </div>
    </figure>
  {/each}
  <div class="fe-legend"><i style:background={COL.canonical}></i> canonical <i style:background={COL.regen}></i> ต้อง regen <i style:background={COL.present}></i> มีภาพ (ยังไม่ยืนยัน) <span class="fe-lowk">เส้นประ = ตำแหน่งประมาณ (low confidence)</span> · ลูกศร = ทิศที่กล้องหัน</div>
</div>

<style>
  .fe-map { display: flex; flex-wrap: wrap; gap: 24px; padding: 20px; align-content: flex-start; overflow: auto; height: 100%; box-sizing: border-box; background: var(--fe-canvas); }
  figure { margin: 0; background: var(--fe-white); border-radius: 6px; padding: 10px; box-shadow: 0 1px 4px var(--fe-shadow); }
  figcaption { font-size: 13px; font-weight: 600; margin-bottom: 8px; }
  .fe-plan { position: relative; width: min(36vw, 500px); }
  .fe-plan img { width: 100%; display: block; }
  .fe-noplan { height: 300px; display: grid; place-items: center; color: var(--fe-muted); background: var(--fe-soft); }
  .fe-cam { position: absolute; transform: translate(-50%, -50%); background: none; border: 0; padding: 0; cursor: pointer; width: 40px; height: 40px; }
  .fe-cam svg { display: block; }
  .fe-cam span { position: absolute; top: 34px; left: 50%; transform: translateX(-50%); font-size: 10px; background: var(--fe-tag-bg); color: var(--fe-white); padding: 0 4px; border-radius: 3px; white-space: nowrap; }
  .fe-cam.fe-low svg circle { stroke-dasharray: 3 2; }
  .fe-cam.fe-on { outline: 3px solid var(--fe-yellow); border-radius: 50%; }
  .fe-legend { width: 100%; font-size: 12px; color: var(--fe-ink-2); display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
  .fe-legend i { width: 10px; height: 10px; border-radius: 50%; display: inline-block; margin-left: 8px; }
  .fe-lowk { margin-left: 12px; }
  /* nes-flow-editor-mobile: 36vw is tiny on a phone */
  @media (max-width: 999px) { .fe-map { gap: 14px; padding: 12px; } figure { max-width: 100%; box-sizing: border-box; } .fe-plan { width: min(100%, calc(100vw - 48px)); } }
</style>
