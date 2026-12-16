<!-- flow-editor field mode (nes-case01-flow): one form for any part of case01.yaml. Recursive: maps become labelled rows,
     lists get up / down / delete / add, scalars are inputs (datalist suggestions for id-like keys). Every change goes through
     ops, which edit the YAML Document in place, so comments and order stay. -->
<script lang="ts" module>
  /** open / closed state of each folded group, by field path, so re-rendering after an edit keeps what the God opened */
  import { SvelteMap } from 'svelte/reactivity';
  const opened = new SvelteMap<string, boolean>();
</script>

<script lang="ts">
  import Self from './FieldEditor.svelte';
  import { blankLike, type YPath, type FieldOps } from './yamlEdit.ts';
  let { value, path, name, depth = 0, openDepth = 2, inline = false, sugg, ops }: { value: unknown; path: YPath; name: string; depth?: number; openDepth?: number; inline?: boolean; sugg: Record<string, string[]>; ops: FieldOps } = $props();
  const isArr = $derived(Array.isArray(value));
  const isObj = $derived(!!value && typeof value === 'object' && !Array.isArray(value));
  const list = $derived(sugg[name] ? 'fe-dl-' + name : undefined);
  const tid = $derived('fe-field-' + path.join('.'));
  let newKey = $state('');
  const items = $derived((isArr ? value : []) as unknown[]);
  const entries = $derived(isObj ? Object.entries(value as Record<string, unknown>) : []);
  const isColl = (v: unknown) => !!v && typeof v === 'object';
  /** a small map of plain values (a { th, en } text, an x/y pair) is always open */
  const small = $derived(isObj && entries.length <= 3 && entries.every(([, v]) => !isColl(v)));
  const label = (v: unknown, i: number) => '#' + (i + 1) + (v && typeof v === 'object' && 'id' in v && (v as { id?: unknown }).id ? ' · ' + String((v as { id: unknown }).id) : '');
  function commit(raw: string) {
    if (typeof value === 'number') { const n = Number(raw); ops.set(path, raw.trim() === '' ? null : Number.isFinite(n) ? n : raw); }
    else ops.set(path, raw === '' && value === null ? null : raw);
  }
</script>

{#snippet mapRows()}
  {#each entries as [k, v] (k)}
    {#if isColl(v)}
      <div class="fe-sub"><Self value={v} path={[...path, k]} name={k} depth={depth + 1} {openDepth} {sugg} {ops} /><button class="fe-x" title="ลบช่อง {k}" onclick={() => ops.del([...path, k])}>✕</button></div>
    {:else}
      <div class="fe-row"><span class="fe-k" title={k}>{k}</span><Self value={v} path={[...path, k]} name={k} depth={depth + 1} {openDepth} {sugg} {ops} /><button class="fe-x" title="ลบช่อง {k}" onclick={() => ops.del([...path, k])}>✕</button></div>
    {/if}
  {/each}
  <div class="fe-addkey"><input bind:value={newKey} placeholder="ชื่อช่องใหม่" data-testid={tid + '-newkey'} /><button onclick={() => { const k = newKey.trim(); if (k) { ops.set([...path, k], ''); newKey = ''; } }}>+ ช่อง</button></div>
{/snippet}

{#snippet listRows()}
  {#each items as it, i (i)}
    <div class="fe-item" data-testid={tid + '.' + i + '-item'}>
      <div class="fe-ibar"><span>{label(it, i)}</span>
        <button title="ย้ายขึ้น" disabled={i === 0} onclick={() => ops.move(path, i, i - 1)} data-testid={tid + '.' + i + '-up'}>↑</button>
        <button title="ย้ายลง" disabled={i === items.length - 1} onclick={() => ops.move(path, i, i + 1)} data-testid={tid + '.' + i + '-down'}>↓</button>
        <button title="ลบ" onclick={() => ops.del([...path, i])}>✕</button>
      </div>
      <Self value={it} path={[...path, i]} {name} depth={depth + 1} {openDepth} inline {sugg} {ops} />
    </div>
  {/each}
  <button class="fe-add" onclick={() => ops.add(path, items.length ? blankLike(items[items.length - 1]) : '')} data-testid={tid + '-add'}>+ เพิ่ม</button>
{/snippet}

{#if isArr}
  {#if depth === 0 || inline}{@render listRows()}{:else}<details class="fe-d" open={opened.get(tid) ?? depth < openDepth} ontoggle={(e) => opened.set(tid, e.currentTarget.open)}><summary>{name} <small>[{items.length}]</small></summary>{@render listRows()}</details>{/if}
{:else if isObj}
  {#if depth === 0 || inline}{@render mapRows()}{:else}<details class="fe-d" open={opened.get(tid) ?? (depth < openDepth || small)} ontoggle={(e) => opened.set(tid, e.currentTarget.open)}><summary>{name}</summary>{@render mapRows()}</details>{/if}
{:else if typeof value === 'boolean'}
  <input type="checkbox" checked={value} data-testid={tid} onchange={(e) => ops.set(path, e.currentTarget.checked)} />
{:else if typeof value === 'string' && (value.length > 48 || value.includes('\n'))}
  <textarea rows={Math.min(6, Math.ceil(value.length / 40) + 1)} value={value} data-testid={tid} onchange={(e) => commit(e.currentTarget.value)}></textarea>
{:else}
  <input type={typeof value === 'number' ? 'number' : 'text'} step="any" value={value ?? ''} {list} data-testid={tid} onchange={(e) => commit(e.currentTarget.value)} />
{/if}

<style>
  .fe-row { display: grid; grid-template-columns: 96px 1fr 18px; gap: 4px; align-items: start; margin: 2px 0; }
  .fe-sub { display: grid; grid-template-columns: 1fr 18px; gap: 4px; align-items: start; }
  .fe-k { color: var(--fe-muted); font-size: 11px; padding-top: 4px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  input, textarea { width: 100%; box-sizing: border-box; font: inherit; font-size: 12px; padding: 2px 5px; border: 1px solid var(--fe-line); border-radius: 4px; background: var(--fe-white); color: var(--fe-ink); }
  input[type='checkbox'] { width: auto; }
  textarea { resize: vertical; }
  .fe-d { border-left: 2px solid var(--fe-line); padding-left: 6px; margin: 3px 0; }
  summary { cursor: pointer; font-size: 11px; color: var(--fe-ink-2); font-weight: 600; padding: 2px 0; }
  summary small { color: var(--fe-muted); font-weight: 400; }
  .fe-item { border: 1px solid var(--fe-line); border-radius: 4px; padding: 3px 5px; margin: 3px 0; background: var(--fe-soft); }
  .fe-ibar { display: flex; gap: 3px; align-items: center; font-size: 10px; color: var(--fe-muted); }
  .fe-ibar span { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  button { font: inherit; font-size: 11px; cursor: pointer; border: 1px solid var(--fe-line); border-radius: 4px; background: var(--fe-white); color: var(--fe-ink); padding: 0 5px; }
  button:disabled { opacity: 0.4; cursor: default; }
  .fe-x { border: 0; background: none; color: var(--fe-muted); padding: 2px 0; }
  .fe-add { margin: 2px 0 4px; }
  .fe-addkey { display: grid; grid-template-columns: 1fr auto; gap: 4px; margin: 4px 0; opacity: 0.8; }
</style>
