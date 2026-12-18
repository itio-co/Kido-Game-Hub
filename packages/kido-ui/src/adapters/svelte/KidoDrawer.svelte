<script lang="ts">
  import type { KidoAdapterRenderContext, KidoResolvedNode } from "../../core/index.js";
  import KidoNode from "./KidoNode.svelte";

  interface Props {
    node: KidoResolvedNode;
    context: KidoAdapterRenderContext;
  }

  let { node, context }: Props = $props();

  const isOpen = $derived(
    node.bindPath ? Boolean(node.value) : Boolean(node.props.open)
  );
  const title = $derived(typeof node.props.title === "string" ? node.props.title : "Panel");
  const closeOnBackdrop = $derived(node.props.closeOnBackdrop !== false);
  const closeOnEscape = $derived(node.props.closeOnEscape !== false);
  const confirmLabel = $derived(
    typeof node.props.confirmLabel === "string" ? node.props.confirmLabel : undefined
  );
  const cancelLabel = $derived(
    typeof node.props.cancelLabel === "string" ? node.props.cancelLabel : "Close"
  );

  function slotClass(name: string): string {
    return node.slots[name]?.className ?? "";
  }

  function handleClose() {
    if (node.bindPath) {
      context.setValue(node.bindPath, false);
    }
    const action = typeof node.props.closeAction === "string" ? node.props.closeAction : "drawerClose";
    context.dispatch({
      type: action,
      nodeId: node.id,
      component: node.component,
      payload: { open: false },
    });
  }

  function handleConfirm() {
    const action =
      typeof node.props.confirmAction === "string" ? node.props.confirmAction : "drawerConfirm";
    context.dispatch({
      type: action,
      nodeId: node.id,
      component: node.component,
      payload: { confirmed: true },
    });
    if (node.bindPath) {
      context.setValue(node.bindPath, false);
    }
  }

  function handleKeydown(e: KeyboardEvent) {
    if (isOpen && closeOnEscape && e.key === "Escape") {
      e.preventDefault();
      handleClose();
    }
  }
</script>

<svelte:window onkeydown={handleKeydown} />

{#if isOpen}
  <div class={slotClass("root")} data-kido-id={node.id} data-kido-component="drawer">
    <div
      class={slotClass("backdrop")}
      aria-hidden="true"
      onclick={() => {
        if (closeOnBackdrop) handleClose();
      }}
    ></div>

    <div
      class={slotClass("panel")}
      role="dialog"
      aria-modal="true"
      aria-labelledby={`${node.id}-title`}
    >
      <header class={slotClass("header")}>
        <h2 id={`${node.id}-title`} class={slotClass("title")}>{title}</h2>
        <button
          type="button"
          class={slotClass("close")}
          aria-label="Close drawer"
          onclick={handleClose}
        >
          ✕
        </button>
      </header>

      <div class={slotClass("body")}>
        {#each node.children as child (child.id)}
          <KidoNode node={child} {context} />
        {/each}
      </div>

      <footer class={slotClass("footer")}>
        <button
          type="button"
          onclick={handleClose}
          style="padding: 0.4rem 0.85rem; border-radius: var(--kido-radius-md); border: 1px solid var(--kido-border-strong); background: var(--kido-bg-surface); color: var(--kido-text-primary); font-size: 0.82rem; font-weight: 500; cursor: pointer;"
        >
          {cancelLabel}
        </button>
        {#if confirmLabel}
          <button
            type="button"
            onclick={handleConfirm}
            style="padding: 0.4rem 0.9rem; border-radius: var(--kido-radius-md); border: none; background: var(--kido-bg-accent); color: var(--kido-text-on-accent); font-size: 0.82rem; font-weight: 600; cursor: pointer;"
          >
            {confirmLabel}
          </button>
        {/if}
      </footer>
    </div>
  </div>
{/if}
