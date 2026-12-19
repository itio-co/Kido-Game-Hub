<script lang="ts">
  import { onMount } from "svelte";
  import type { KidoEngineSnapshot } from "@itio/kido-ui";
  import { KidoRenderer } from "@itio/kido-ui/svelte";
  import {
    createExampleEngine,
    exampleAdapters,
    formatAction,
    prettyJson,
    type ExampleStyleAdapterId,
  } from "../../shared/exampleEngine";

  const engine = createExampleEngine();
  let snapshot = $state<KidoEngineSnapshot>(engine.getSnapshot());
  let adapterId = $state<ExampleStyleAdapterId>("css-vars");

  onMount(() => engine.subscribe((next) => (snapshot = next)));

  function setAdapter(id: ExampleStyleAdapterId) {
    adapterId = id;
    engine.setStyleAdapter(exampleAdapters[id]);
  }
</script>

<div class="example-shell" data-example-framework="svelte">
  <header class="example-toolbar">
    <h1>Kido UI Example</h1>
    <span class="example-framework">Svelte 5</span>
    <div class="example-group" role="group" aria-label="Style adapter">
      <button type="button" data-adapter="css-vars" aria-pressed={adapterId === "css-vars"} onclick={() => setAdapter("css-vars")}>CSS Variables</button>
      <button type="button" data-adapter="tailwind" aria-pressed={adapterId === "tailwind"} onclick={() => setAdapter("tailwind")}>Tailwind CSS</button>
    </div>
    <span class="example-valid" data-valid={String(snapshot.valid)} data-testid="validity">{snapshot.valid ? "Data valid" : `${snapshot.errors.length} validation error(s)`}</span>
  </header>
  <main class="example-main">
    <KidoRenderer {engine} />
    <aside class="example-side">
      <section class="example-card">
        <h2>Live Data</h2>
        <pre data-testid="live-data">{prettyJson(snapshot.data)}</pre>
      </section>
      <section class="example-card">
        <h2>Action Log</h2>
        {#if snapshot.actionLog.length === 0}
          <p class="example-empty">No actions dispatched yet.</p>
        {:else}
          <ol data-testid="action-log">
            {#each snapshot.actionLog as ev, i (i)}
              <li>{formatAction(ev)}</li>
            {/each}
          </ol>
        {/if}
      </section>
    </aside>
  </main>
</div>
