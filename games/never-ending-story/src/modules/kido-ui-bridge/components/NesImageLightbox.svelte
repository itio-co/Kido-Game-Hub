<script lang="ts">
  import type { KidoAdapterRenderContext, KidoResolvedNode } from '@itio/kido-ui';

  interface Props {
    node: KidoResolvedNode;
    context: KidoAdapterRenderContext;
    colSpanStyle?: string;
  }

  let { node, context, colSpanStyle }: Props = $props();

  const data = $derived.by(() => {
    if (typeof node.value === 'string') {
      return {
        src: node.value,
        alt: String(node.props.alt ?? ''),
        ariaLabel: String(node.props.ariaLabel ?? node.props.alt ?? 'Image'),
        closeLabel: String(node.props.closeLabel ?? 'Close'),
      };
    }
    if (node.value && typeof node.value === 'object' && !Array.isArray(node.value)) {
      const v = node.value as Record<string, unknown>;
      return {
        src: typeof v.src === 'string' ? v.src : '',
        alt: String(v.alt ?? node.props.alt ?? ''),
        ariaLabel: String(v.ariaLabel ?? node.props.ariaLabel ?? v.alt ?? 'Image'),
        closeLabel: String(v.closeLabel ?? node.props.closeLabel ?? 'Close'),
      };
    }
    return { src: '', alt: '', ariaLabel: 'Image', closeLabel: 'Close' };
  });

  const testid = $derived(
    typeof node.props.testid === 'string' ? node.props.testid : 'wish-zoom'
  );
  const closeTestid = $derived(
    typeof node.props.closeTestid === 'string' ? node.props.closeTestid : 'wish-zoom-close'
  );
  const closeAction = $derived(
    typeof node.props.closeAction === 'string' ? node.props.closeAction : 'closeLightbox'
  );

  function close(): void {
    if (node.bindPath && typeof node.value === 'string') {
      context.setValue(node.bindPath, null);
    }
    context.dispatch({
      type: closeAction,
      nodeId: node.id,
      component: node.component,
    });
  }

  function onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape' || event.key === 'Enter') {
      close();
    }
  }
</script>

{#if data.src}
  <div
    class="nkb-lightbox"
    data-kido-id={node.id}
    data-testid={testid}
    role="dialog"
    tabindex="0"
    aria-label={data.ariaLabel}
    style={colSpanStyle}
    onclick={close}
    onkeydown={onKeydown}
  >
    <img src={data.src} alt={data.alt} />
    <button
      type="button"
      class="nkb-lightbox-close"
      data-testid={closeTestid}
      onclick={(event) => { event.stopPropagation(); close(); }}
    >
      {data.closeLabel}
    </button>
  </div>
{/if}

<style>
  .nkb-lightbox {
    position: absolute;
    inset: 0;
    z-index: 30;
    background: var(--surface);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 12px;
    padding: 16px;
  }
  .nkb-lightbox img {
    max-width: 100%;
    max-height: 80%;
    object-fit: contain;
    border-radius: 8px;
  }
  .nkb-lightbox-close {
    font: inherit;
    padding: 8px 16px;
    border-radius: 10px;
    border: 0;
    background: var(--accent);
    color: var(--accent-ink);
    font-weight: 800;
    cursor: pointer;
  }
</style>
