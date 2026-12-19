<script lang="ts">
  import type { KidoAdapterRenderContext, KidoResolvedNode } from '@itio/kido-ui';

  export interface WishCardItemData {
    id: string;
    number?: number | null;
    text: string;
    createdAt: string;
    stamp: string;
    statusLabel: string;
    releasedVersionText?: string;
    sender: string;
    role?: string | null;
    roleLabel?: string;
    thumbUrl?: string;
    moreLabel?: string;
    enlargeLabel?: string;
    inspectUrl?: string | null;
    inspectLabel?: string;
  }

  export interface WishCardGroupData {
    key: string;
    title: string;
    emptyText: string;
    folded: boolean;
    items: WishCardItemData[];
  }

  interface Props {
    node: KidoResolvedNode;
    context: KidoAdapterRenderContext;
    colSpanStyle?: string;
  }

  let { node, context, colSpanStyle }: Props = $props();

  const group = $derived.by<WishCardGroupData>(() => {
    const raw =
      node.value && typeof node.value === 'object' && !Array.isArray(node.value)
        ? (node.value as Partial<WishCardGroupData>)
        : {};
    return {
      key: String(raw.key ?? node.props.groupKey ?? node.id),
      title: String(raw.title ?? node.props.title ?? ''),
      emptyText: String(raw.emptyText ?? node.props.emptyText ?? ''),
      folded: Boolean(raw.folded),
      items: Array.isArray(raw.items) ? raw.items : [],
    };
  });

  const openAction = $derived(
    typeof node.props.openAction === 'string' ? node.props.openAction : 'openWish'
  );
  const zoomAction = $derived(
    typeof node.props.zoomAction === 'string' ? node.props.zoomAction : 'zoomImage'
  );
  const toggleAction = $derived(
    typeof node.props.toggleAction === 'string' ? node.props.toggleAction : 'toggleGroup'
  );

  function dispatch(type: string, payload?: unknown): void {
    if (node.disabled) return;
    context.dispatch({ type, nodeId: node.id, component: node.component, payload });
  }
</script>

<section
  class="nkb-wgroup"
  data-kido-id={node.id}
  data-testid={'wish-group-' + group.key}
  style={colSpanStyle}
>
  <h3>
    <button
      type="button"
      class="nkb-wfold"
      data-testid={'wish-group-' + group.key + '-toggle'}
      aria-expanded={!group.folded}
      onclick={() => dispatch(toggleAction, group.key)}
    >
      <span class="nkb-wchev" aria-hidden="true">{group.folded ? '▸' : '▾'}</span>
      <span data-testid={'wish-group-' + group.key + '-title'}>{group.title}</span>
      <span class="nkb-wcount" data-testid={'wish-group-' + group.key + '-count'}>({group.items.length})</span>
    </button>
  </h3>
  {#if !group.folded}
    {#if group.items.length === 0}
      <p class="nkb-wmeta" data-testid={'wish-group-' + group.key + '-empty'}>{group.emptyText}</p>
    {:else}
      <ul class="nkb-wrows">
        {#each group.items as item (item.id)}
          <li class="nkb-wcard" data-testid="wish-card" data-id={item.id}>
            {#if item.thumbUrl}
              <button
                type="button"
                class="nkb-wthumb-btn"
                data-testid="wish-card-thumb"
                aria-label={item.enlargeLabel ?? 'Enlarge'}
                onclick={() => dispatch(zoomAction, item.thumbUrl)}
              >
                <img class="nkb-wthumb" src={item.thumbUrl} alt="" />
                {#if item.moreLabel}
                  <span class="nkb-wmore" data-testid="wish-card-more">{item.moreLabel}</span>
                {/if}
              </button>
            {:else}
              <div class="nkb-wthumb nkb-wempty" data-testid="wish-card-noshot"></div>
            {/if}
            <button
              type="button"
              class="nkb-winfo"
              data-testid="wish-card-open"
              onclick={() => dispatch(openAction, item.id)}
            >
              <div class="nkb-wmeta-row">
                <span class="nkb-wwhen"><time datetime={item.createdAt}>{item.stamp}</time></span>
                <span class="nkb-wbadge" data-testid="wish-card-status">{item.statusLabel}</span>
              </div>
              <p class="nkb-wpreview">
                {#if item.number != null}<b class="nkb-wno" data-testid="wish-card-number">#{item.number}</b> {/if}{item.text}
              </p>
              {#if item.releasedVersionText}
                <p class="nkb-wfrom" data-testid="wish-card-version">{item.releasedVersionText}</p>
              {/if}
              <p class="nkb-wfrom">
                <code>{item.sender}</code>
                {#if item.roleLabel}
                  <span class="nkb-wrole" data-role={item.role ?? undefined}>{item.roleLabel}</span>
                {/if}
              </p>
            </button>
            {#if item.inspectUrl}
              <a
                class="nkb-wilink"
                href={item.inspectUrl}
                data-testid="wish-card-link"
                target="_blank"
                rel="noopener"
              >{item.inspectLabel ?? 'Inspect'}</a>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
  {/if}
</section>

<style>
  .nkb-wgroup {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .nkb-wgroup h3 {
    margin: 0;
  }
  .nkb-wfold {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 6px 4px;
    border: 0;
    background: transparent;
    color: var(--text);
    font: inherit;
    font-size: 14px;
    font-weight: 800;
    text-align: left;
    cursor: pointer;
  }
  .nkb-wchev {
    width: 14px;
    text-align: center;
  }
  .nkb-wcount {
    opacity: 0.7;
    font-weight: 600;
  }
  .nkb-wmeta {
    margin: 0;
    font-size: 12px;
    opacity: 0.78;
  }
  .nkb-wrows {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .nkb-wcard {
    display: flex;
    gap: 10px;
    align-items: flex-start;
    padding: 8px;
    border-radius: 12px;
    background: var(--surface-2);
    border: 1px solid color-mix(in srgb, var(--foam) 30%, transparent);
  }
  .nkb-wthumb-btn {
    position: relative;
    padding: 0;
    border: 0;
    background: transparent;
    cursor: pointer;
    flex: none;
  }
  .nkb-wthumb {
    width: 56px;
    height: 76px;
    object-fit: cover;
    border-radius: 8px;
    display: block;
    border: 1px solid color-mix(in srgb, var(--foam) 30%, transparent);
    background: var(--surface);
    flex: none;
  }
  .nkb-wthumb.nkb-wempty {
    min-height: 48px;
  }
  .nkb-wmore {
    position: absolute;
    right: 4px;
    bottom: 4px;
    padding: 1px 5px;
    border-radius: 999px;
    font-size: 10px;
    font-weight: 800;
    background: var(--surface);
    color: var(--text);
  }
  .nkb-winfo {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 0;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .nkb-wmeta-row {
    display: flex;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
  }
  .nkb-wwhen {
    display: inline-flex;
    align-items: baseline;
    min-width: 0;
  }
  .nkb-wwhen time {
    font-size: 11px;
    opacity: 0.8;
  }
  .nkb-wbadge {
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 0.04em;
    padding: 2px 8px;
    border-radius: 999px;
    background: var(--surface);
    color: var(--cyan, var(--accent));
    border: 1px solid var(--cyan, var(--border));
  }
  .nkb-wpreview {
    margin: 0;
    font-size: 13px;
    display: -webkit-box;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
    white-space: pre-wrap;
    word-break: break-word;
  }
  .nkb-wno {
    font-size: 12px;
    font-weight: 800;
    color: var(--cyan, var(--accent));
    letter-spacing: 0.02em;
    margin-right: 4px;
  }
  .nkb-wfrom {
    margin: 0;
    font-size: 11px;
    opacity: 0.85;
  }
  .nkb-wrole {
    display: inline-block;
    margin-left: 6px;
    font-size: 10px;
    font-weight: 800;
    letter-spacing: 0.04em;
    padding: 1px 6px;
    border-radius: 999px;
    background: var(--surface);
    color: var(--accent);
  }
  .nkb-wrole[data-role="super_god"],
  .nkb-wrole[data-role="a_god"] {
    background: var(--surface);
    color: var(--text);
  }
  .nkb-wilink {
    flex: none;
    writing-mode: horizontal-tb;
    font-size: 11px;
    padding: 8px 4px 0 0;
    align-self: flex-end;
    color: var(--cyan, var(--text));
  }
</style>
