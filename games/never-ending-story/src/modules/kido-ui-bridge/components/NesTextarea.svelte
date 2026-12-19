<script lang="ts">
  import type { KidoAdapterRenderContext, KidoResolvedNode } from '@itio/kido-ui';

  interface Props {
    node: KidoResolvedNode;
    context: KidoAdapterRenderContext;
    colSpanStyle?: string;
  }

  let { node, context, colSpanStyle }: Props = $props();

  const boundObj = $derived(
    node.value && typeof node.value === 'object' && !Array.isArray(node.value)
      ? (node.value as Record<string, unknown>)
      : null
  );

  const textValue = $derived(
    boundObj
      ? String(boundObj.value ?? '')
      : node.value !== undefined && node.value !== null
        ? String(node.value)
        : ''
  );

  const placeholder = $derived(String(boundObj?.placeholder ?? node.props.placeholder ?? ''));
  const ariaLabel = $derived(
    typeof (boundObj?.ariaLabel ?? node.props.ariaLabel) === 'string'
      ? String(boundObj?.ariaLabel ?? node.props.ariaLabel)
      : undefined
  );
  const rows = $derived(Number(boundObj?.rows ?? node.props.rows ?? 4));
  const maxLength = $derived(
    typeof (boundObj?.maxLength ?? node.props.maxLength) === 'number'
      ? Number(boundObj?.maxLength ?? node.props.maxLength)
      : undefined
  );
  const disabled = $derived(Boolean(node.disabled || boundObj?.disabled));
  const wrapperClass = $derived(
    typeof node.props.wrapperClass === 'string' ? node.props.wrapperClass : 'nkb-textarea-wrap'
  );
  const inputClass = $derived(
    typeof node.props.inputClass === 'string' ? node.props.inputClass : 'nkb-textarea-input'
  );
  const wrapperTestid = $derived(
    typeof node.props.wrapperTestid === 'string' ? node.props.wrapperTestid : undefined
  );
  const testid = $derived(
    typeof node.props.testid === 'string' ? node.props.testid : 'nkb-textarea-' + node.id
  );
  const inputAction = $derived(
    typeof node.props.action === 'string' ? node.props.action : 'textareaInput'
  );

  function handleInput(event: Event): void {
    const next = (event.currentTarget as HTMLTextAreaElement).value;
    if (node.bindPath && !boundObj) {
      context.setValue(node.bindPath, next);
    }
    context.dispatch({
      type: inputAction,
      nodeId: node.id,
      component: node.component,
      payload: next,
    });
  }
</script>

<label
  class={wrapperClass}
  data-kido-id={node.id}
  data-testid={wrapperTestid}
  style={colSpanStyle}
>
  {#if node.props.label}
    <span class="nkb-textarea-label">{String(node.props.label)}</span>
  {/if}
  <textarea
    class={inputClass}
    data-testid={testid}
    {rows}
    maxlength={maxLength}
    {placeholder}
    aria-label={ariaLabel}
    value={textValue}
    {disabled}
    oninput={handleInput}
  ></textarea>
</label>

<style>
  .nkb-textarea-wrap {
    display: flex;
    flex-direction: column;
    gap: 6px;
    width: 100%;
    box-sizing: border-box;
  }
  .nkb-textarea-label {
    font-size: 13px;
    font-weight: 700;
    color: var(--text);
  }
  .nkb-textarea-input {
    width: 100%;
    box-sizing: border-box;
    padding: 10px 12px;
    border-radius: var(--radius, 12px);
    border: 1px solid var(--border);
    background: var(--surface-2);
    color: var(--text);
    font: inherit;
    line-height: 1.45;
    resize: vertical;
  }
  .nkb-textarea-input:focus {
    outline: 2px solid var(--cyan, var(--accent));
    outline-offset: 1px;
  }
  .wz-paper {
    display: flex;
    flex-direction: column;
    min-height: 112px;
    padding: 14px 16px;
    border-radius: 16px;
    background: var(--surface-2);
    border: 1px solid color-mix(in srgb, var(--foam) 35%, transparent);
    box-sizing: border-box;
  }
  .wz-paper textarea {
    width: 100%;
    flex: 1;
    min-height: 84px;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--text);
    font: inherit;
    font-size: 18px;
    line-height: 1.45;
    resize: none;
    outline: none;
    box-sizing: border-box;
  }
  .wz-paper textarea::placeholder {
    color: var(--text-muted);
  }
  .wz-paper:focus-within {
    border-color: var(--cyan, var(--accent));
  }
</style>
