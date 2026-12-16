<script lang="ts">
  import type { TreeNode } from './model.ts';
  let { nodes, selected, open, onselect, ontoggle }: { nodes: TreeNode[]; selected: string | null; open: Set<string>; onselect: (key: string) => void; ontoggle: (key: string) => void } = $props();
</script>

{#snippet branch(list: TreeNode[], depth: number)}
  {#each list as n (n.key)}
    <div class="fe-tn" class:fe-on={selected === n.key} style:padding-left={6 + depth * 14 + 'px'} data-key={n.key}>
      {#if n.children?.length}
        <button class="fe-tw" onclick={() => ontoggle(n.key)} aria-label="toggle">{open.has(n.key) ? '▾' : '▸'}</button>
      {:else}<span class="fe-tw"></span>{/if}
      <button class="fe-tl" onclick={() => onselect(n.key)} title={n.note ?? n.label}>
        <span class="fe-ti">{n.icon}</span><span class="fe-tt">{n.label}</span>
        {#if n.dot}<i class={'fe-dot fe-' + n.dot}></i>{/if}
      </button>
    </div>
    {#if n.children?.length && open.has(n.key)}{@render branch(n.children, depth + 1)}{/if}
  {/each}
{/snippet}

<div class="fe-tree">{@render branch(nodes, 0)}</div>

<style>
  .fe-tree { font-size: 12px; padding: 4px 0 20px; }
  .fe-tn { display: flex; align-items: center; height: 24px; }
  .fe-tn:hover { background: var(--fe-soft); }
  .fe-tn.fe-on { background: var(--fe-blue-soft); }
  .fe-tw { width: 16px; flex: none; background: none; border: 0; color: var(--fe-muted); cursor: pointer; padding: 0; font-size: 10px; }
  .fe-tl { display: flex; align-items: center; gap: 5px; background: none; border: 0; cursor: pointer; padding: 0 6px 0 0; min-width: 0; flex: 1; text-align: left; font: inherit; color: var(--fe-ink); }
  .fe-ti { width: 16px; text-align: center; flex: none; }
  .fe-tt { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .fe-dot { width: 7px; height: 7px; border-radius: 50%; flex: none; margin-left: auto; }
  .fe-regen { background: var(--fe-red); } .fe-legacy { background: var(--fe-purple); } .fe-canonical { background: var(--fe-green); }
</style>
