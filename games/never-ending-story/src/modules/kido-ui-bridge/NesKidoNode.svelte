<script lang="ts">
  import type { KidoAdapterRenderContext, KidoResolvedNode } from '@itio/kido-ui';
  import { KidoNode } from '@itio/kido-ui/svelte';
  import NesKidoNode from './NesKidoNode.svelte';
  import NesTextarea from './components/NesTextarea.svelte';
  import NesImageLightbox from './components/NesImageLightbox.svelte';
  import NesWishCardList from './components/NesWishCardList.svelte';
  import NesImageAnnotator from './components/NesImageAnnotator.svelte';
  import NesWishThread from './components/NesWishThread.svelte';
  import { hasNesDomainDescendant } from './engine';

  interface Props {
    node: KidoResolvedNode;
    context: KidoAdapterRenderContext;
  }

  let { node, context }: Props = $props();

  type StatItem = {
    id: string;
    label: string;
    value: string | number;
    hint?: string;
    tone?: 'default' | 'accent' | 'success' | 'danger';
  };

  type EvidenceItem = {
    id?: string;
    title: string;
    subtitle?: string;
    description?: string;
    badge?: string;
    meta?: string;
    actionLabel?: string;
    action?: string;
    payload?: unknown;
    href?: string;
    external?: boolean;
    selected?: boolean;
    testid?: string;
  };

  type ActionItem = {
    id: string;
    label: string;
    variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
    action: string;
    payload?: unknown;
    disabled?: boolean;
    testid?: string;
  };

  function hasCustomRenderProps(n: KidoResolvedNode): boolean {
    if (
      typeof n.props.testid === 'string' ||
      typeof n.props.role === 'string' ||
      typeof n.props.className === 'string' ||
      typeof n.props.ariaLabel === 'string' ||
      n.props.ariaExpanded !== undefined ||
      (n.component === 'button' && Boolean(n.bindPath)) ||
      (n.component === 'heading' && Boolean(n.bindPath))
    ) {
      return true;
    }
    for (const child of n.children) {
      if (hasCustomRenderProps(child)) return true;
    }
    return false;
  }

  function slotClass(name: string): string {
    return node.slots[name]?.className ?? '';
  }

  function joinClass(base: string, extra: unknown): string {
    return typeof extra === 'string' && extra ? (base ? base + ' ' + extra : extra) : base;
  }

  function dispatchAction(action: string, payload?: unknown) {
    if (node.disabled) return;
    context.dispatch({
      type: action,
      nodeId: node.id,
      component: node.component,
      payload,
    });
  }

  function handleTabClick(tabId: string) {
    if (node.bindPath) {
      context.setValue(node.bindPath, tabId);
    }
    context.dispatch({
      type: typeof node.props.action === 'string' ? node.props.action : 'tabChange',
      nodeId: node.id,
      component: node.component,
      payload: tabId,
    });
  }

  const colSpanStyle = $derived.by(() => {
    const parts = Object.entries(node.styleVars ?? {}).map(([k, v]) => k + ': ' + v);
    if (typeof node.props.colSpan === 'number') {
      parts.push('grid-column: span ' + node.props.colSpan + ' / span ' + node.props.colSpan);
    }
    return parts.length > 0 ? parts.join('; ') + ';' : undefined;
  });

  const delegateToBuiltin = $derived(!hasNesDomainDescendant(node) && !hasCustomRenderProps(node));

  const headerData = $derived.by(() => {
    const bound = node.value && typeof node.value === 'object' && !Array.isArray(node.value)
      ? (node.value as Record<string, unknown>)
      : {};
    return {
      title: String(bound.title ?? node.props.title ?? ''),
      subtitle: String(bound.subtitle ?? node.props.subtitle ?? ''),
      badge: String(bound.badge ?? node.props.badge ?? ''),
      progressText: String(bound.progressText ?? node.props.progressText ?? ''),
      status: String(bound.status ?? node.props.status ?? 'active'),
      actionLabel: String(bound.actionLabel ?? node.props.actionLabel ?? ''),
      action: typeof (bound.action ?? node.props.action) === 'string' ? String(bound.action ?? node.props.action) : '',
      payload: bound.payload ?? node.props.payload,
    };
  });

  const statItems = $derived.by<StatItem[]>(() => {
    const raw = Array.isArray(node.value)
      ? node.value
      : Array.isArray(node.props.items)
        ? node.props.items
        : [];
    return raw.filter((item): item is StatItem => Boolean(item && typeof item === 'object'));
  });

  const evidenceItems = $derived.by<EvidenceItem[]>(() => {
    if (Array.isArray(node.value)) {
      return node.value.filter((item): item is EvidenceItem => Boolean(item && typeof item === 'object'));
    }
    if (node.value && typeof node.value === 'object') {
      return [node.value as EvidenceItem];
    }
    if (Array.isArray(node.props.items)) {
      return node.props.items.filter((item): item is EvidenceItem => Boolean(item && typeof item === 'object'));
    }
    if (node.props.title) {
      return [{
        id: node.id,
        title: String(node.props.title),
        subtitle: node.props.subtitle ? String(node.props.subtitle) : undefined,
        description: node.props.description ? String(node.props.description) : undefined,
        badge: node.props.badge ? String(node.props.badge) : undefined,
        meta: node.props.meta ? String(node.props.meta) : undefined,
        actionLabel: node.props.actionLabel ? String(node.props.actionLabel) : undefined,
        action: typeof node.props.action === 'string' ? node.props.action : undefined,
        payload: node.props.payload,
        href: typeof node.props.href === 'string' ? node.props.href : undefined,
        external: Boolean(node.props.external),
      }];
    }
    return [];
  });

  const actionItems = $derived.by<ActionItem[]>(() => {
    const raw = Array.isArray(node.value)
      ? node.value
      : Array.isArray(node.props.items)
        ? node.props.items
        : [];
    return raw.filter((item): item is ActionItem => Boolean(item && typeof item === 'object'));
  });
</script>

{#if node.visible}
  {#if delegateToBuiltin}
    <KidoNode {node} {context} />

  {:else if node.component === 'nes-textarea'}
    <NesTextarea {node} {context} {colSpanStyle} />

  {:else if node.component === 'nes-image-lightbox'}
    <NesImageLightbox {node} {context} {colSpanStyle} />

  {:else if node.component === 'nes-wish-card-list'}
    <NesWishCardList {node} {context} {colSpanStyle} />

  {:else if node.component === 'nes-image-annotator'}
    <NesImageAnnotator {node} {context} {colSpanStyle} />

  {:else if node.component === 'nes-wish-thread'}
    <NesWishThread {node} {context} {colSpanStyle} />

  {:else if node.component === 'nes-case-header'}
    <header
      class="nkb-header"
      data-kido-id={node.id}
      data-status={headerData.status}
      data-testid={typeof node.props.testid === 'string' ? node.props.testid : 'nkb-header-' + node.id}
      style={colSpanStyle}
    >
      <div class="nkb-header-main">
        <div class="nkb-header-title-row">
          <h2 class="nkb-header-title">{headerData.title}</h2>
          {#if headerData.badge}
            <span class="nkb-badge">{headerData.badge}</span>
          {/if}
        </div>
        {#if headerData.subtitle}
          <p class="nkb-header-sub">{headerData.subtitle}</p>
        {/if}
        {#if headerData.progressText}
          <p class="nkb-header-meta">{headerData.progressText}</p>
        {/if}
      </div>
      {#if headerData.actionLabel && headerData.action}
        <button
          type="button"
          class="nkb-btn nkb-btn-secondary"
          disabled={node.disabled}
          onclick={() => dispatchAction(headerData.action, headerData.payload)}
        >
          {headerData.actionLabel}
        </button>
      {/if}
    </header>

  {:else if node.component === 'nes-stat-strip'}
    <div
      class="nkb-stats"
      data-kido-id={node.id}
      data-testid={typeof node.props.testid === 'string' ? node.props.testid : 'nkb-stats-' + node.id}
      style={colSpanStyle}
    >
      {#each statItems as item (item.id)}
        <div class="nkb-stat" data-tone={item.tone ?? 'default'} data-testid={'nkb-stat-' + item.id}>
          <span class="nkb-stat-label">{item.label}</span>
          <strong class="nkb-stat-value">{item.value}</strong>
          {#if item.hint}
            <span class="nkb-stat-hint">{item.hint}</span>
          {/if}
        </div>
      {/each}
    </div>

  {:else if node.component === 'nes-evidence-card'}
    <div
      class="nkb-cards"
      data-kido-id={node.id}
      data-testid={typeof node.props.testid === 'string' ? node.props.testid : 'nkb-cards-' + node.id}
      style={colSpanStyle}
    >
      {#each evidenceItems as item, idx (item.id ?? node.id + '-' + idx)}
        <article
          class="nkb-card"
          class:nkb-card-selected={Boolean(item.selected)}
          data-testid={item.testid ?? 'nkb-card-' + (item.id ?? idx)}
        >
          <div class="nkb-card-head">
            <div class="nkb-card-titles">
              <h3 class="nkb-card-title">{item.title}</h3>
              {#if item.subtitle}
                <p class="nkb-card-sub">{item.subtitle}</p>
              {/if}
            </div>
            {#if item.badge}
              <span class="nkb-badge">{item.badge}</span>
            {/if}
          </div>
          {#if item.description}
            <p class="nkb-card-desc">{item.description}</p>
          {/if}
          {#if item.meta}
            <p class="nkb-card-meta">{item.meta}</p>
          {/if}
          {#if item.href && item.actionLabel}
            <div class="nkb-card-foot">
              <a
                class="nkb-btn nkb-btn-primary"
                href={item.href}
                target={item.external ? '_blank' : '_self'}
                rel={item.external ? 'noopener' : undefined}
                data-testid={item.id ? 'nkb-card-open-' + item.id : undefined}
              >
                {item.actionLabel}{#if item.external} ↗{/if}
              </a>
            </div>
          {:else if item.actionLabel && (item.action || typeof node.props.action === 'string')}
            <div class="nkb-card-foot">
              <button
                type="button"
                class="nkb-btn nkb-btn-secondary"
                disabled={node.disabled}
                onclick={() => dispatchAction(item.action ?? String(node.props.action), item.payload ?? item)}
              >
                {item.actionLabel}
              </button>
            </div>
          {/if}
        </article>
      {:else}
        <p class="nkb-empty">{String(node.props.emptyText ?? '—')}</p>
      {/each}
    </div>

  {:else if node.component === 'nes-action-bar'}
    <div
      class="nkb-actions"
      data-kido-id={node.id}
      data-align={String(node.props.align ?? 'start')}
      data-testid={typeof node.props.testid === 'string' ? node.props.testid : 'nkb-actions-' + node.id}
      style={colSpanStyle}
    >
      {#each actionItems as item (item.id)}
        <button
          type="button"
          class={'nkb-btn nkb-btn-' + (item.variant ?? 'secondary')}
          disabled={node.disabled || Boolean(item.disabled)}
          data-testid={item.testid ?? 'nkb-action-' + item.id}
          onclick={() => dispatchAction(item.action, item.payload)}
        >
          {item.label}
        </button>
      {/each}
    </div>

  {:else if node.component === 'page'}
    <section
      class={joinClass(slotClass('root'), node.props.className)}
      data-kido-id={node.id}
      data-testid={typeof node.props.testid === 'string' ? node.props.testid : undefined}
      style={colSpanStyle}
    >
      {#if node.props.title || node.props.subtitle || node.props.badge}
        <header class={slotClass('header')}>
          <div>
            {#if node.props.title}
              <h1 class={slotClass('title')}>{String(node.props.title)}</h1>
            {/if}
            {#if node.props.subtitle}
              <p class={slotClass('subtitle')}>{String(node.props.subtitle)}</p>
            {/if}
          </div>
          {#if node.props.badge}
            <span class="nkb-badge">{String(node.props.badge)}</span>
          {/if}
        </header>
      {/if}
      <div class={slotClass('body')}>
        {#each node.children as child (child.id)}
          <NesKidoNode node={child} {context} />
        {/each}
      </div>
    </section>

  {:else if node.component === 'panel'}
    <section
      class={joinClass(slotClass('root'), node.props.className)}
      data-kido-id={node.id}
      data-testid={typeof node.props.testid === 'string' ? node.props.testid : undefined}
      style={colSpanStyle}
    >
      {#if node.props.title || node.props.subtitle}
        <div class={slotClass('header')}>
          <div>
            {#if node.props.title}
              <h2 class={slotClass('title')}>{String(node.props.title)}</h2>
            {/if}
            {#if node.props.subtitle}
              <p class={slotClass('subtitle')}>{String(node.props.subtitle)}</p>
            {/if}
          </div>
        </div>
      {/if}
      <div class={slotClass('body')}>
        {#each node.children as child (child.id)}
          <NesKidoNode node={child} {context} />
        {/each}
      </div>
    </section>

  {:else if node.component === 'stack' || node.component === 'grid'}
    <div
      class={joinClass(slotClass('root'), node.props.className)}
      data-kido-id={node.id}
      data-testid={typeof node.props.testid === 'string' ? node.props.testid : undefined}
      role={typeof node.props.role === 'string' ? node.props.role : undefined}
      aria-label={typeof node.props.ariaLabel === 'string' ? node.props.ariaLabel : undefined}
      style={colSpanStyle}
    >
      {#each node.children as child (child.id)}
        <NesKidoNode node={child} {context} />
      {/each}
    </div>

  {:else if node.component === 'heading'}
    {@const level = Number(node.props.level ?? 2)}
    {@const headingText = node.bindPath && node.value !== undefined ? String(node.value) : String(node.props.text ?? '')}
    {#if level === 1}
      <h1
        class={joinClass(slotClass('root'), node.props.className)}
        data-kido-id={node.id}
        data-testid={typeof node.props.testid === 'string' ? node.props.testid : undefined}
      >{headingText}</h1>
    {:else if level === 3}
      <h3
        class={joinClass(slotClass('root'), node.props.className)}
        data-kido-id={node.id}
        data-testid={typeof node.props.testid === 'string' ? node.props.testid : undefined}
      >{headingText}</h3>
    {:else}
      <h2
        class={joinClass(slotClass('root'), node.props.className)}
        data-kido-id={node.id}
        data-testid={typeof node.props.testid === 'string' ? node.props.testid : undefined}
      >{headingText}</h2>
    {/if}

  {:else if node.component === 'text'}
    <p
      class={joinClass(slotClass('root'), node.props.className)}
      data-kido-id={node.id}
      data-testid={typeof node.props.testid === 'string' ? node.props.testid : undefined}
      role={typeof node.props.role === 'string' ? node.props.role : undefined}
    >
      {node.bindPath && node.value !== undefined ? String(node.value) : String(node.props.text ?? '')}
    </p>

  {:else if node.component === 'button'}
    {@const btnLabel = node.bindPath && node.value !== undefined ? String(node.value) : String(node.props.label ?? 'Button')}
    <button
      type="button"
      class={joinClass(slotClass('root'), node.props.className)}
      data-kido-id={node.id}
      data-testid={typeof node.props.testid === 'string' ? node.props.testid : undefined}
      aria-label={typeof node.props.ariaLabel === 'string' ? node.props.ariaLabel : undefined}
      aria-expanded={typeof node.props.ariaExpanded === 'boolean' ? node.props.ariaExpanded : undefined}
      disabled={node.disabled}
      onclick={() => dispatchAction(typeof node.props.action === 'string' ? node.props.action : 'click', node.props.payload)}
    >
      {btnLabel}
    </button>

  {:else if node.component === 'tabs'}
    {@const tabs = Array.isArray(node.props.tabs)
      ? (node.props.tabs as Array<{ id: string; label: string }>)
      : []}
    {@const activeTab = typeof node.value === 'string' ? node.value : tabs[0]?.id}
    <div class={slotClass('root')} data-kido-id={node.id} style={colSpanStyle}>
      <div class={slotClass('list')} role="tablist">
        {#each tabs as tab (tab.id)}
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            class={activeTab === tab.id ? slotClass('tabActive') : slotClass('tab')}
            data-testid={'nkb-tab-' + tab.id}
            onclick={() => handleTabClick(tab.id)}
          >
            {tab.label}
          </button>
        {/each}
      </div>
      <div class={slotClass('panel')}>
        {#each node.children as child (child.id)}
          {#if !child.props.tabId || child.props.tabId === activeTab}
            <NesKidoNode node={child} {context} />
          {/if}
        {/each}
      </div>
    </div>

  {:else if node.component === 'form-field'}
    <div class={slotClass('root')} data-kido-id={node.id} style={colSpanStyle}>
      {#if node.props.label}
        <label class={slotClass('label')} for={node.children[0]?.id}>{String(node.props.label)}</label>
      {/if}
      <div class={slotClass('control')}>
        {#each node.children as child (child.id)}
          <NesKidoNode node={child} {context} />
        {/each}
      </div>
      {#if node.props.hint}
        <span class={slotClass('hint')}>{String(node.props.hint)}</span>
      {/if}
    </div>

  {:else}
    <KidoNode {node} {context} />
  {/if}
{/if}

<style>
  .nkb-header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.9rem 1rem;
    border-radius: var(--radius, 12px);
    background: var(--surface-2);
    border: 1px solid var(--border);
    color: var(--text);
  }
  .nkb-header-main {
    min-width: 0;
    flex: 1 1 200px;
  }
  .nkb-header-title-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
  }
  .nkb-header-title {
    margin: 0;
    font-size: 1.05rem;
    font-weight: 700;
    color: var(--text);
  }
  .nkb-header-sub,
  .nkb-header-meta {
    margin: 0.25rem 0 0;
    font-size: 0.84rem;
    color: var(--text-muted);
  }

  .nkb-badge {
    display: inline-flex;
    align-items: center;
    padding: 0.15rem 0.55rem;
    border-radius: var(--radius-pill, 999px);
    font-size: 0.74rem;
    font-weight: 600;
    background: var(--chip);
    color: var(--chip-ink);
    border: 1px solid var(--border);
    white-space: nowrap;
  }

  .nkb-stats {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
    gap: 0.6rem;
  }
  .nkb-stat {
    display: flex;
    flex-direction: column;
    gap: 0.18rem;
    padding: 0.7rem 0.85rem;
    border-radius: var(--radius, 12px);
    background: var(--surface-2);
    border: 1px solid var(--border);
    min-width: 0;
  }
  .nkb-stat-label {
    font-size: 0.75rem;
    color: var(--text-muted);
  }
  .nkb-stat-value {
    font-size: 1.25rem;
    font-weight: 700;
    color: var(--text);
    line-height: 1.2;
  }
  .nkb-stat[data-tone='accent'] .nkb-stat-value {
    color: var(--accent);
  }
  .nkb-stat[data-tone='success'] .nkb-stat-value {
    color: var(--success);
  }
  .nkb-stat[data-tone='danger'] .nkb-stat-value {
    color: var(--danger);
  }
  .nkb-stat-hint {
    font-size: 0.72rem;
    color: var(--text-muted);
  }

  .nkb-cards {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    gap: 0.75rem;
  }
  .nkb-card {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
    padding: 0.85rem 0.95rem;
    border-radius: var(--radius, 12px);
    background: var(--surface-2);
    border: 1px solid var(--border);
    color: var(--text);
    min-width: 0;
  }
  .nkb-card-selected {
    border-color: var(--accent);
    outline: 1px solid var(--accent);
  }
  .nkb-card-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.5rem;
  }
  .nkb-card-titles {
    min-width: 0;
  }
  .nkb-card-title {
    margin: 0;
    font-size: 0.95rem;
    font-weight: 700;
    color: var(--text);
  }
  .nkb-card-sub,
  .nkb-card-desc,
  .nkb-card-meta {
    margin: 0;
    font-size: 0.82rem;
    color: var(--text-muted);
    overflow-wrap: anywhere;
  }
  .nkb-card-foot {
    margin-top: auto;
    padding-top: 0.35rem;
  }
  .nkb-empty {
    margin: 0;
    padding: 0.85rem;
    font-size: 0.85rem;
    color: var(--text-muted);
    border: 1px dashed var(--border);
    border-radius: var(--radius, 12px);
  }

  .nkb-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    align-items: center;
  }
  .nkb-actions[data-align='end'] {
    justify-content: flex-end;
  }
  .nkb-actions[data-align='between'] {
    justify-content: space-between;
  }

  .nkb-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.35rem;
    padding: 0.45rem 0.85rem;
    border-radius: var(--radius-pill, 999px);
    font-size: 0.84rem;
    font-weight: 600;
    font-family: inherit;
    text-decoration: none;
    cursor: pointer;
    border: 1px solid var(--border);
    background: var(--chip);
    color: var(--chip-ink);
  }
  .nkb-btn-primary {
    background: var(--accent);
    color: var(--accent-ink);
    border-color: var(--accent);
  }
  .nkb-btn-secondary {
    background: var(--chip);
    color: var(--chip-ink);
    border-color: var(--border);
  }
  .nkb-btn-ghost {
    background: transparent;
    color: var(--text);
    border-color: var(--border);
  }
  .nkb-btn-danger {
    background: transparent;
    color: var(--danger);
    border-color: var(--danger);
  }
  .nkb-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
</style>
