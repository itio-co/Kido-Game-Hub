<script lang="ts">
  import type { Inspect } from './model.ts';
  import { assetUrl } from './assets.ts';
  let { info, onselect }: { info: Inspect | null; onselect: (key: string) => void } = $props();
</script>

<div class="fe-insp">
  {#if !info}
    <p class="fe-empty">เลือกฉาก ลูกศร จุดกด ตัวละคร หรือของ บนผืนผ้าใบหรือใน Component Tree เพื่อดู property</p>
  {:else}
    <div class="fe-ih"><small>{info.kind}</small><h2>{info.title}</h2></div>
    {#if info.image}<img class="fe-ii" src={assetUrl(info.image)} alt="" />{/if}
    {#each info.sections as s, i (i)}
      <section>
        <h3>{s.title}</h3>
        {#if s.chips?.length}<div class="fe-chips">{#each s.chips as c, j (j)}<span class={'fe-chip fe-' + c.tone}>{c.text}</span>{/each}</div>{/if}
        {#if s.rows?.length}
          <dl>
            {#each s.rows as r, j (j)}
              <dt>{r.k}</dt>
              <dd class:fe-code={r.code}>{#if r.link}<button class="fe-link" onclick={() => onselect(r.link!)}>{r.v}</button>{:else}{r.v}{/if}</dd>
            {/each}
          </dl>
        {/if}
        {#if s.text}<p class="fe-text">{s.text}</p>{/if}
        {#if s.pre}<pre>{s.pre}</pre>{/if}
        {#if s.images?.length}
          <div class="fe-imgs">
            {#each s.images as im, j (j)}
              <button class="fe-thumb" disabled={!im.link} onclick={() => im.link && onselect(im.link)}><img src={assetUrl(im.src)} alt="" loading="lazy" /><span>{im.caption}</span></button>
            {/each}
          </div>
        {/if}
      </section>
    {/each}
    <p class="fe-ro">แก้ Case 01 ได้ด้วยปุ่ม «แก้ไข» · คดีอื่นและ world/*.yaml แก้ที่ไฟล์ใน repo</p>
  {/if}
</div>

<style>
  .fe-insp { font-size: 12px; color: var(--fe-ink); padding: 10px 12px 30px; }
  .fe-empty { color: var(--fe-muted); line-height: 1.6; }
  .fe-ih small { color: var(--fe-muted); text-transform: uppercase; font-size: 10px; letter-spacing: 0.04em; }
  .fe-ih h2 { margin: 2px 0 8px; font-size: 14px; word-break: break-all; }
  .fe-ii { width: 100%; max-height: 260px; object-fit: contain; background: var(--fe-soft); border-radius: 4px; }
  section { border-top: 1px solid var(--fe-line); padding: 8px 0; }
  h3 { margin: 0 0 6px; font-size: 11px; color: var(--fe-ink-2); font-weight: 600; }
  dl { display: grid; grid-template-columns: 92px 1fr; gap: 3px 8px; margin: 0; }
  dt { color: var(--fe-muted); overflow: hidden; text-overflow: ellipsis; }
  dd { margin: 0; word-break: break-word; }
  .fe-code { font-family: ui-monospace, monospace; font-size: 11px; }
  .fe-link { background: none; border: 0; padding: 0; color: var(--fe-link); cursor: pointer; text-align: left; font: inherit; word-break: break-all; }
  .fe-link:hover { text-decoration: underline; }
  .fe-text { white-space: pre-wrap; line-height: 1.5; margin: 0; color: var(--fe-ink); }
  pre { white-space: pre-wrap; font-size: 11px; background: var(--fe-soft); padding: 6px; border-radius: 4px; margin: 0; }
  .fe-chips { display: flex; flex-wrap: wrap; gap: 4px; margin-bottom: 6px; }
  .fe-chip { font-size: 10px; padding: 1px 6px; border-radius: 9px; background: var(--fe-line); }
  .fe-regen { background: var(--fe-red-bg); color: var(--fe-red-ink); } .fe-legacy { background: var(--fe-purple-bg); color: var(--fe-purple-ink); } .fe-canonical { background: var(--fe-green-bg); color: var(--fe-green-ink); } .fe-info { background: var(--fe-info-bg); color: var(--fe-info-ink); }
  .fe-imgs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 5px; }
  .fe-thumb { background: var(--fe-soft); border: 1px solid var(--fe-line); border-radius: 4px; padding: 0; cursor: pointer; font: inherit; text-align: left; }
  .fe-thumb img { width: 100%; aspect-ratio: 1; object-fit: cover; display: block; }
  .fe-thumb span { display: block; font-size: 9px; padding: 2px 3px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .fe-ro { color: var(--fe-muted); font-size: 10px; margin-top: 14px; }
</style>
