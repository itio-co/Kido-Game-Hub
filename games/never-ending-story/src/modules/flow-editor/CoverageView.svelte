<script lang="ts">
  import type { EditorModel } from './model.ts';
  let { model, onselect }: { model: EditorModel; onselect: (key: string) => void } = $props();
  const TH: Record<string, string> = { canonical: '✓ canonical', present: '● มีภาพ', legacy: '◐ legacy', 'off-canon': '✕ off-canon', missing: '· ไม่มี' };
  const kinds = $derived([...new Set(model.coverage.map((r) => r.kind))]);
  const count = (s: string) => model.coverage.reduce((n, r) => n + r.cells.filter((c) => c.status === s).length, 0);
</script>

<div class="fe-cov">
  <p class="fe-sum">
    {#each Object.keys(TH) as s (s)}<span class={'fe-c fe-' + s}>{TH[s]} {count(s)}</span>{/each}
    <span class="fe-c">ต้อง regen ทั้งหมด {model.regen.length} ไฟล์</span>
  </p>
  {#each kinds as k (k)}
    <h3>{k}</h3>
    <table>
      <tbody>
        {#each model.coverage.filter((r) => r.kind === k) as r (r.entity)}
          <tr>
            <th><button class="fe-link" onclick={() => onselect('w:' + r.entity)}>{model.name(r.entity)}</button><small>{r.entity}</small></th>
            {#each r.cells as c, i (i)}
              <td class={'fe-' + c.status}>
                <button disabled={!c.views.length} onclick={() => c.views[0] && onselect('w:' + c.views[0])}><b>{c.angle}</b>{#if c.time}<span>{c.time}</span>{/if}<em>{TH[c.status]}</em></button>
              </td>
            {/each}
          </tr>
        {/each}
      </tbody>
    </table>
  {/each}
</div>

<style>
  .fe-cov { padding: 16px 20px 40px; overflow: auto; height: 100%; box-sizing: border-box; font-size: 12px; background: var(--fe-soft); }
  .fe-sum { display: flex; gap: 6px; flex-wrap: wrap; }
  .fe-c { padding: 2px 8px; border-radius: 9px; background: var(--fe-line); }
  h3 { margin: 18px 0 6px; font-size: 13px; text-transform: capitalize; }
  table { border-collapse: separate; border-spacing: 3px; }
  th { text-align: left; font-weight: 600; padding-right: 10px; white-space: nowrap; vertical-align: top; }
  th small { display: block; color: var(--fe-muted); font-weight: 400; font-size: 10px; }
  td { padding: 0; border-radius: 4px; background: var(--fe-line); }
  td button { all: unset; display: flex; flex-direction: column; padding: 4px 7px; min-width: 92px; cursor: pointer; }
  td button:disabled { cursor: default; }
  td b { font-weight: 600; } td span { color: var(--fe-ink-2); font-size: 10px; } td em { font-style: normal; font-size: 10px; }
  .fe-canonical { background: var(--fe-green-bg); color: var(--fe-green-ink); } .fe-present { background: var(--fe-info-bg); color: var(--fe-info-ink); } .fe-legacy { background: var(--fe-purple-bg); color: var(--fe-purple-ink); } .fe-off-canon { background: var(--fe-red-bg); color: var(--fe-red-ink); } .fe-missing { background: var(--fe-soft); color: var(--fe-muted); }
  .fe-link { background: none; border: 0; padding: 0; color: var(--fe-link); cursor: pointer; font: inherit; font-weight: 600; }
  /* nes-flow-editor-mobile */
  @media (max-width: 999px) { .fe-cov { padding: 10px 8px 30px; } }
</style>
