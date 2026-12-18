<script lang="ts">
  import type { KidoEngineSnapshot, KidoRendererEngine } from "../../core/index.js";
  import { cssVarsToInlineStyle } from "../../core/index.js";
  import KidoNode from "./KidoNode.svelte";

  interface Props {
    engine: KidoRendererEngine;
  }

  let { engine }: Props = $props();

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
  class="kido-renderer-root @container"
  data-kido-schema={snapshot.schemaId}
  data-kido-theme={snapshot.theme.id}
  data-kido-style-adapter={snapshot.styleAdapterId}
  data-kido-density={snapshot.density}
  style={rootStyle}
>
  {#each snapshot.tree as rootNode (rootNode.id)}
    <KidoNode node={rootNode} context={adapterContext} />
  {/each}
</div>

<style>
  .kido-renderer-root {
    width: 100%;
    height: 100%;
    container: kido-renderer / inline-size;
  }
</style>
