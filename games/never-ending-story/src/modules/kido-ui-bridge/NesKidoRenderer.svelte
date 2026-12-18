<script lang="ts">
  import '@itio/kido-ui/style/kido-vars.css';
  import { cssVarsToInlineStyle, type KidoEngineSnapshot, type KidoRendererEngine } from '@itio/kido-ui';
  import NesKidoNode from './NesKidoNode.svelte';

  interface Props {
    engine: KidoRendererEngine;
    testid?: string;
  }

  let { engine, testid }: Props = $props();

  let liveSnapshot = $state<KidoEngineSnapshot | null>(null);

  $effect(() => {
    liveSnapshot = engine.getSnapshot();
    const unsub = engine.subscribe((next) => {
      liveSnapshot = next;
    });
    return unsub;
  });

  const snapshot = $derived(liveSnapshot ?? engine.getSnapshot());
  const rootStyle = $derived(cssVarsToInlineStyle(snapshot.tokens.cssVars));
  const adapterContext = $derived(engine.getAdapterContext());
</script>

<div
  class="nkb-shell"
  data-kido-schema={snapshot.schemaId}
  data-kido-theme={snapshot.theme.id}
  data-kido-style-adapter={snapshot.styleAdapterId}
  data-kido-density={snapshot.density}
  data-testid={testid}
  style={rootStyle}
>
  <div class="nkb-theme">
    {#each snapshot.tree as rootNode (rootNode.id)}
      <NesKidoNode node={rootNode} context={adapterContext} />
    {/each}
  </div>
</div>

<style>
  .nkb-shell {
    width: 100%;
    min-width: 0;
    container: kido-renderer / inline-size;
  }
  .nkb-theme {
    width: 100%;
    min-width: 0;
    --kido-bg-canvas: transparent;
    --kido-bg-surface: var(--surface);
    --kido-bg-surface-subtle: var(--surface-2);
    --kido-bg-input: var(--surface-2);
    --kido-text-primary: var(--text);
    --kido-text-secondary: var(--text-muted);
    --kido-text-muted: var(--text-muted);
    --kido-border-default: var(--border);
    --kido-border-strong: var(--border);
    --kido-brand-primary: var(--accent);
    --kido-brand-primary-hover: var(--accent);
    --kido-brand-on-primary: var(--accent-ink);
    --kido-brand-secondary: var(--chip);
    --kido-brand-on-secondary: var(--chip-ink);
    --kido-status-success: var(--success);
    --kido-status-danger: var(--danger);
    color: var(--text);
  }
  .nkb-theme :global(.kido-page) {
    background: transparent;
    padding: 0;
    max-width: none;
  }
  .nkb-theme :global(.kido-table-wrap) {
    overflow-x: auto;
    max-width: 100%;
  }
</style>
