<script lang="ts">
  import { onMount, tick, type Snippet } from 'svelte';
  import {
    WIDE_AT,
    backAction,
    iconPath,
    menuKeyTarget,
    resolveSelected,
    settingsMode,
    visibleCategories,
    type SettingsCategory,
    type SettingsMode,
    type SettingsSub,
  } from './settingsNav.ts';

  /**
   * The standard settings control (master-detail), used the way Android Settings works:
   *  - narrow: a list of categories (icon, title, one-line summary); tap one to push its detail page; the header gets a back arrow.
   *  - wide:   a persistent left rail with the detail on the right.
   * The control owns layout, focus and keys. The consumer owns the content: it passes the categories (data) and a `detail`
   * snippet that renders the page of one category. Close is always the rightmost control of the header.
   */
  let {
    title,
    categories,
    selected = $bindable<string | null>(null),
    detail,
    actions,
    onClose,
    closeLabel,
    backLabel,
    navLabel = title,
    wideAt = WIDE_AT,
    forceMode = null,
    escape = true,
    autofocus = true,
    testId = 'settings-page',
  }: {
    title: string;
    categories: SettingsCategory[];
    /** Open category id. null = the list (narrow) or the first category (wide). */
    selected?: string | null;
    detail: Snippet<[SettingsCategory, SettingsSub]>;
    /** Extra header controls (for example a role pill), shown left of the close button. */
    actions?: Snippet;
    onClose: () => void;
    closeLabel: string;
    backLabel: string;
    /** Accessible name of the category list. */
    navLabel?: string;
    /** Container width in px from which the rail layout is used. */
    wideAt?: number;
    /** Stories and tests: ignore the width. */
    forceMode?: SettingsMode | null;
    /** Escape goes back one level, then closes. Turn off while the consumer shows its own panel on top. */
    escape?: boolean;
    autofocus?: boolean;
    testId?: string;
  } = $props();

  const uid = Math.random().toString(36).slice(2, 8);
  let width = $state(0);
  // Before the first measurement use the window, so a wide screen does not flash the narrow layout.
  const mode = $derived<SettingsMode>(forceMode ?? settingsMode(width || (typeof window === 'undefined' ? 0 : Math.min(window.innerWidth, 900)), wideAt));
  const list = $derived(visibleCategories(categories));
  const current = $derived(resolveSelected(categories, selected, mode));
  const cat = $derived(list.find((c) => c.id === current) ?? null);

  let stack = $state<{ id: string; title: string }[]>([]);
  const top = $derived(stack.length ? stack[stack.length - 1] : null);
  const view = $derived(mode === 'narrow' && cat ? 'detail' : 'list');
  const headTitle = $derived(mode === 'narrow' && cat ? (top?.title ?? cat.title) : title);
  const paneTitle = $derived(top?.title ?? cat?.title ?? '');
  const headBack = $derived(mode === 'narrow' && !!cat);

  let rootEl: HTMLElement | undefined = $state();
  let headEl: HTMLElement | undefined = $state();
  let paneHeadEl: HTMLElement | undefined = $state();
  let detailEl: HTMLElement | undefined = $state();
  let lastItem: string | null = null;

  const items = (): HTMLButtonElement[] => [...(rootEl?.querySelectorAll<HTMLButtonElement>('[data-snav-item]') ?? [])];
  const focusItem = (id: string | null): void => (items().find((el) => el.dataset.snavItem === id) ?? items()[0])?.focus();

  onMount(() => {
    if (autofocus) void tick().then(() => focusItem(current));
  });

  // A new category (or sub-page) starts at the top of its page.
  $effect(() => {
    void current;
    void top?.id;
    if (detailEl) detailEl.scrollTop = 0;
  });

  async function pick(id: string): Promise<void> {
    lastItem = id;
    stack = [];
    selected = id;
    if (mode === 'narrow') {
      await tick();
      headEl?.focus();
    }
  }

  async function toList(): Promise<void> {
    stack = [];
    selected = null;
    await tick();
    focusItem(lastItem);
  }

  async function pop(): Promise<void> {
    stack = stack.slice(0, -1);
    await tick();
    (mode === 'narrow' ? headEl : paneHeadEl)?.focus();
  }

  async function push(id: string, subTitle: string): Promise<void> {
    stack = [...stack, { id, title: subTitle }];
    await tick();
    (mode === 'narrow' ? headEl : paneHeadEl)?.focus();
  }

  const sub: SettingsSub = {
    get id() { return top?.id ?? null; },
    get depth() { return stack.length; },
    push: (id, subTitle) => void push(id, subTitle),
    back: () => void pop(),
  };

  function back(): void {
    const action = backAction(mode, current, stack.length);
    if (action === 'pop') void pop();
    else if (action === 'list') void toList();
    else onClose();
  }

  function onKey(event: KeyboardEvent): void {
    const target = event.target as HTMLElement | null;
    if (event.key === 'Escape') {
      if (!escape || event.defaultPrevented) return;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      event.preventDefault();
      event.stopPropagation();
      back();
      return;
    }
    const idx = target?.dataset?.snavItem != null ? items().indexOf(target as HTMLButtonElement) : -1;
    if (idx < 0) return;
    const next = menuKeyTarget(event.key, idx, items().length);
    if (next === null) return;
    event.preventDefault();
    items()[next]?.focus();
  }
</script>

<div
  class="snav"
  bind:this={rootEl}
  bind:clientWidth={width}
  role="presentation"
  data-testid={testId}
  data-mode={mode}
  data-view={view}
  onkeydown={onKey}
>
  <header class="snav-head">
    {#if headBack}
      <button type="button" class="snav-iconbtn snav-back" aria-label={backLabel} data-testid={`${testId}-back`} onclick={back}>
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false"><path d="M15 5l-7 7 7 7" /></svg>
      </button>
    {/if}
    <h2 class="snav-title" tabindex="-1" bind:this={headEl} data-testid={`${testId}-title`}>{headTitle}</h2>
    {#if actions}<div class="snav-actions">{@render actions()}</div>{/if}
    <button type="button" class="snav-iconbtn snav-close" aria-label={closeLabel} data-testid={`${testId}-close`} onclick={onClose}>
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18" /></svg>
    </button>
  </header>

  <div class="snav-body">
    <nav class="snav-pane snav-menu" aria-label={navLabel} inert={view === 'detail'} data-testid={`${testId}-menu`}>
      <ul class="snav-list">
        {#each list as c (c.id)}
          <li>
            <button
              type="button"
              class="snav-item"
              class:on={mode === 'wide' && current === c.id}
              data-snav-item={c.id}
              data-testid={`${testId}-item-${c.id}`}
              aria-current={current === c.id && (mode === 'wide' || view === 'detail') ? 'page' : undefined}
              onclick={() => void pick(c.id)}
            >
              <span class="snav-ico" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="22" height="22" focusable="false"><path d={iconPath(c.icon)} /></svg>
              </span>
              <span class="snav-txt">
                <span class="snav-name">{c.title}</span>
                {#if c.summary}<span class="snav-sum">{c.summary}</span>{/if}
              </span>
              <svg class="snav-chev" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path d="M9 5l7 7-7 7" /></svg>
            </button>
          </li>
        {/each}
      </ul>
    </nav>

    <section class="snav-pane snav-detail" bind:this={detailEl} inert={view === 'list'} aria-label={cat?.title} data-testid={`${testId}-detail`} data-cat={cat?.id}>
      {#if cat}
        {#if mode === 'wide'}
          <div class="snav-panehead">
            {#if stack.length}
              <button type="button" class="snav-iconbtn snav-back" aria-label={backLabel} data-testid={`${testId}-back`} onclick={back}>
                <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false"><path d="M15 5l-7 7 7 7" /></svg>
              </button>
            {/if}
            <h3 id={`snav-h-${uid}`} tabindex="-1" bind:this={paneHeadEl}>{paneTitle}</h3>
          </div>
        {/if}
        <div class="snav-content">{@render detail(cat, sub)}</div>
      {/if}
    </section>
  </div>
</div>

<style>
  .snav {
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
    min-height: 0;
    color: var(--ink);
  }
  .snav svg { fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; flex: none; }

  .snav-head { display: flex; align-items: center; gap: 8px; flex: 0 0 auto; padding: 0 0 8px; min-height: 48px; }
  .snav-title {
    margin: 0;
    flex: 1 1 auto;
    min-width: 0;
    font-size: calc(var(--fs) + 2px);
    overflow-wrap: anywhere;
  }
  .snav-title:focus-visible { outline: none; }
  .snav-actions { display: flex; align-items: center; gap: 8px; flex: 0 0 auto; }
  .snav-iconbtn {
    flex: 0 0 auto;
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    border-radius: var(--radius-pill, 999px);
    border: 1px solid var(--line, var(--border));
    background: transparent;
    color: var(--ink);
    padding: 0;
  }
  .snav-iconbtn:hover { background: var(--paper, var(--surface-2)); }
  .snav button:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
  .snav-title:focus, .snav h3:focus { outline: none; }

  .snav-body { position: relative; flex: 1 1 auto; min-height: 0; overflow: hidden; }
  .snav-pane { overflow-y: auto; overscroll-behavior: contain; min-height: 0; }
  .snav-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
  .snav-item {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    min-height: 60px;
    padding: 8px 12px;
    border-radius: var(--radius, 16px);
    border: 1px solid var(--line, var(--border));
    background: var(--paper, var(--surface-2));
    color: var(--ink);
    font: inherit;
    text-align: start;
  }
  .snav-ico {
    flex: 0 0 auto;
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    border-radius: 12px;
    background: var(--accent);
    color: var(--accent-ink);
  }
  .snav-txt { flex: 1 1 auto; min-width: 0; display: grid; gap: 2px; }
  .snav-name { font-weight: 800; overflow-wrap: anywhere; }
  .snav-sum { font-size: var(--fs-sm, 0.85em); color: var(--text-muted, var(--ink)); opacity: 0.9; overflow-wrap: anywhere; }
  .snav-chev { opacity: 0.6; }
  .snav-content { padding: 2px 2px 8px; }
  .snav-panehead { display: flex; align-items: center; gap: 8px; margin: 0 0 8px; }
  .snav-panehead h3 { margin: 0; font-size: calc(var(--fs) + 1px); }

  /* Narrow: two pages stacked, the detail slides over the list. */
  .snav[data-mode='narrow'] .snav-pane {
    position: absolute;
    inset: 0;
    padding: 2px 2px 8px;
    transition: transform 220ms ease, visibility 0s linear 220ms;
  }
  .snav[data-mode='narrow'] .snav-menu { transform: none; visibility: visible; transition-delay: 0s; }
  .snav[data-mode='narrow'] .snav-detail { transform: translateX(100%); visibility: hidden; }
  .snav[data-mode='narrow'][data-view='detail'] .snav-menu { transform: translateX(-24%); visibility: hidden; transition-delay: 0s, 220ms; }
  .snav[data-mode='narrow'][data-view='detail'] .snav-detail { transform: none; visibility: visible; transition-delay: 0s; }

  /* Wide: persistent rail on the left, detail on the right. */
  .snav[data-mode='wide'] .snav-body { display: grid; grid-template-columns: minmax(190px, 250px) minmax(0, 1fr); gap: 0; }
  .snav[data-mode='wide'] .snav-menu { padding: 2px 12px 8px 2px; border-inline-end: 1px solid var(--line, var(--border)); }
  .snav[data-mode='wide'] .snav-detail { padding: 2px 4px 8px 20px; }
  .snav[data-mode='wide'] .snav-list { gap: 4px; }
  .snav[data-mode='wide'] .snav-item { min-height: 52px; border-color: transparent; background: transparent; }
  .snav[data-mode='wide'] .snav-item:hover { background: var(--paper, var(--surface-2)); border-color: var(--line, var(--border)); }
  .snav[data-mode='wide'] .snav-item.on { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
  .snav[data-mode='wide'] .snav-item.on .snav-sum { color: inherit; }
  .snav[data-mode='wide'] .snav-item.on .snav-ico { background: var(--accent-ink); color: var(--accent); }
  .snav[data-mode='wide'] .snav-chev { display: none; }

  @media (prefers-reduced-motion: reduce) {
    .snav[data-mode='narrow'] .snav-pane { transition: none; }
  }
</style>
