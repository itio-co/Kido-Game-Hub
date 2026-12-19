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
  const label = $derived(String(boundObj?.label ?? node.props.label ?? ''));
  const ariaLabel = $derived(
    typeof (boundObj?.ariaLabel ?? node.props.ariaLabel) === 'string'
      ? String(boundObj?.ariaLabel ?? node.props.ariaLabel)
      : label || undefined
  );
  const rows = $derived(Number(boundObj?.rows ?? node.props.rows ?? 4));
  const maxLength = $derived(
    typeof (boundObj?.maxLength ?? node.props.maxLength) === 'number'
      ? Number(boundObj?.maxLength ?? node.props.maxLength)
      : undefined
  );
  const disabled = $derived(Boolean(node.disabled || boundObj?.disabled));
  const wrapperClass = $derived(
    typeof node.props.wrapperClass === 'string' ? node.props.wrapperClass : ''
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
  const singleLine = $derived(Boolean(node.props.singleLine));
  const bare = $derived(Boolean(node.props.bare) || wrapperClass === 'wz-paper' || wrapperClass === 'wz-field');
  const showCount = $derived(Boolean(node.props.showCount) && typeof maxLength === 'number');

  function nextValue(raw: string): string {
    const cleaned = singleLine ? raw.replace(/[\r\n]/g, ' ') : raw;
    return typeof maxLength === 'number' ? cleaned.slice(0, maxLength) : cleaned;
  }

  function publish(raw: string): void {
    const next = nextValue(raw);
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

  function handleInput(event: Event): void {
    publish((event.currentTarget as HTMLInputElement | HTMLTextAreaElement).value);
  }
</script>

<label
  class="{wrapperClass} {bare ? 'nkb-ta-shell' : 'nkb-ta-wrap'}"
  data-kido-id={node.id}
  data-testid={wrapperTestid}
  style={colSpanStyle}
>
  {#if label || showCount}
    <span class="nkb-ta-head">
      {#if label}<span class="nkb-ta-label">{label}</span>{/if}
      {#if showCount && maxLength != null}
        <span class="nkb-ta-count" data-testid="{testid}-count">{textValue.length}/{maxLength}</span>
      {/if}
    </span>
  {/if}
  {#if singleLine}
    <input
      class="nkb-ta"
      class:nkb-ta-bordered={!bare}
      data-testid={testid}
      type="text"
      maxlength={maxLength}
      {placeholder}
      aria-label={ariaLabel}
      value={textValue}
      {disabled}
      oninput={handleInput}
    />
  {:else}
    <textarea
      class="nkb-ta"
      class:nkb-ta-bordered={!bare}
      data-testid={testid}
      {rows}
      maxlength={maxLength}
      {placeholder}
      aria-label={ariaLabel}
      value={textValue}
      {disabled}
      oninput={handleInput}
    ></textarea>
  {/if}
</label>

<style>
  .nkb-ta-wrap,
  .nkb-ta-shell {
    display: flex;
    flex-direction: column;
    gap: 6px;
    width: 100%;
    box-sizing: border-box;
  }
  .nkb-ta-shell {
    padding: 12px 14px;
    border-radius: 16px;
    background: var(--surface-2);
    border: 1px solid color-mix(in srgb, var(--foam) 35%, transparent);
  }
  .nkb-ta-shell:focus-within {
    border-color: var(--cyan, var(--accent));
  }
  .nkb-ta-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
  }
  .nkb-ta-label {
    font-size: 13px;
    font-weight: 700;
    color: var(--text);
  }
  .nkb-ta-count {
    margin-left: auto;
    font-size: 12px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    color: var(--text-muted);
  }
  .nkb-ta {
    width: 100%;
    box-sizing: border-box;
    margin: 0;
    color: var(--text);
    font: inherit;
    line-height: 1.45;
    background: transparent;
  }
  .nkb-ta-bordered {
    padding: 10px 12px;
    border-radius: var(--radius, 12px);
    border: 1px solid var(--border);
    background: var(--surface-2);
    resize: vertical;
  }
  .nkb-ta-bordered:focus {
    outline: 2px solid var(--cyan, var(--accent));
    outline-offset: 1px;
  }
  .nkb-ta-shell .nkb-ta {
    border: 0;
    outline: none;
    box-shadow: none;
    padding: 0;
    background: transparent;
    resize: none;
  }
  .nkb-ta-shell textarea.nkb-ta {
    flex: 1;
    min-height: 84px;
    font-size: 18px;
    line-height: 1.45;
  }
  .nkb-ta-shell input.nkb-ta {
    font-size: 16px;
    line-height: 1.35;
  }
  .nkb-ta::placeholder {
    color: var(--text-muted);
  }
</style>
