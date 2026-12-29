<script lang="ts">
  import { appBase } from '../../lib/deployment';
  import { t } from '../../lib/i18n';
  import { ApiError, god } from '../god/api';
  import { tick } from 'svelte';
  import { playerAuthHeaders } from '../../lib/cloudSync';
  import { captureElement } from './capture';
  import WishSheet from './WishSheet.svelte';
  import { offlineState } from '../../lib/offline.svelte';
  import WishList from './WishList.svelte';
  import type { Role } from '../../lib/roles';
  import { can, type Permission } from '../policy';
  import { actAsOptions, effectiveAccess } from './actAs';
  import { avoidOverlappingBox, floatDragged, godAdminUrl, guardFloatGesture, nextFloatPosition, placeGodMenu, GOD_FLOAT_Z_INDEX, type FloatPrefs } from './floatState';
  import { inspectDocument, type InspectPage } from './inspect';
  import { appendShot, emptyDraft, type WishDraft } from './wishDraft';
  import { loadWishDraft } from './wishDraftStore';

  let {
    page,
    prefs,
    onPrefs,
    role = 'super_god',
    actions = null as string[] | null,
    actingAs = null as Role | null,
    onActAs = undefined as ((next: Role | null) => void) | undefined,
    captureTarget = undefined as (() => HTMLElement | null) | undefined,
    adminLink = true,
  }: {
    page: InspectPage;
    prefs: FloatPrefs;
    onPrefs: (next: FloatPrefs) => void;
    /** Server-confirmed role. Kept for labels; menu items gate on `actions`. */
    role?: Role | null;
    /** Actions from GET /api/god/me. Menu entries hide when a listed action is missing. */
    actions?: string[] | null;
    /** View-only preview role (below `role`), or null for the real role. Never sent to a server. */
    actingAs?: Role | null;
    onActAs?: (next: Role | null) => void;
    /** Element photographed for wish images. Defaults to the positioned stage (the game phone); the admin page passes its document body. */
    captureTarget?: () => HTMLElement | null;
    /** Show the Admin menu row. The admin page itself turns it off. */
    adminLink?: boolean;
  } = $props();

  const actOptions = $derived(actAsOptions(role));
  /** What this page shows: the acting role and its actions (view as player gives a player with none), never the real ones. */
  const eff = $derived(effectiveAccess({ role: role ?? null, actions: actions ?? [] }, actingAs));
  const may = (perm: Permission): boolean => can(eff.role, perm, eff.actions);
  /** Role rows of the «view as another role» submenu, lowest first; the real role is last and means "no acting". */
  const roleRows = $derived(role ? [...actOptions, role] : []);
  const currentRole = $derived(actingAs ?? role);
  let actSub = $state(false);
  const roleName = (value: Role) => t(`god.role.${value}`);
  function actAs(next: Role | null): void {
    onActAs?.(next);
    menu = false;
    actSub = false;
  }

  let menu = $state(false);
  let inspect = $state(false);
  let shareTtl = $state<'1h' | '24h' | '7d'>('24h');
  let shareUrl = $state('');
  let shareError = $state('');
  let sharing = $state(false);
  let dragging = $state(false);
  let capturing = $state(false);
  let draft = $state<WishDraft | null>(null);
  let captureMode = $state(false);
  let listOpen = $state(false);
  let root = $state<HTMLDivElement>();
  let x = $state(0.78);
  let y = $state(0.62);
  /** On-screen position: may be nudged off a dialog header; not written back to prefs. */
  let viewX = $state(0.78);
  let viewY = $state(0.62);

  function headerBox(): { left: number; top: number; right: number; bottom: number } | null {
    const stage = root?.offsetParent as HTMLElement | null;
    if (!stage) return null;
    const header = stage.querySelector('[data-testid="game-status-bar"], [data-overlay-host] header h2, .sheet .head, .sheet header, dialog.sheet h2') as HTMLElement | null;
    if (!header) return null;
    const s = stage.getBoundingClientRect();
    const h = header.getBoundingClientRect();
    if (s.width <= 0 || s.height <= 0) return null;
    return {
      left: (h.left - s.left) / s.width,
      top: (h.top - s.top) / s.height,
      right: (h.right - s.left) / s.width,
      bottom: (h.bottom - s.top) / s.height,
    };
  }

  function avoidBoxes(stage: HTMLElement): { left: number; top: number; right: number; bottom: number }[] {
    const s = stage.getBoundingClientRect();
    if (s.width <= 0 || s.height <= 0) return [];
    return [...stage.querySelectorAll('[data-god-avoid]')]
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.width > 0 && r.height > 0)
      .map((r) => ({
        left: (r.left - s.left) / s.width,
        top: (r.top - s.top) / s.height,
        right: (r.right - s.left) / s.width,
        bottom: (r.bottom - s.top) / s.height,
      }));
  }

  function syncView(): void {
    const stage = root?.offsetParent as HTMLElement | null;
    const rect = stage?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) {
      viewX = x;
      viewY = y;
      return;
    }
    let next = avoidOverlappingBox({ x, y }, headerBox(), { width: rect.width, height: rect.height });
    // god-mode 1.16.1: also step off sheet controls marked data-god-avoid (e.g. the bag ✕), which the
    // bubble covered because it sits above every sheet. Saved preferences are not changed.
    if (stage) for (const box of avoidBoxes(stage)) next = avoidOverlappingBox(next, box, { width: rect.width, height: rect.height }, undefined, 'beside');
    viewX = next.x;
    viewY = next.y;
  }
  let moved = false;
  let startX = 0;
  let startY = 0;
  let originX = 0;
  let originY = 0;
  /** True after a tap opens the menu, until a new pointerdown arrives on the menu. */
  let suppressItemClick = false;

  let menuEl = $state<HTMLDivElement>();
  let bubbleEl = $state<HTMLButtonElement>();
  let menuBox = $state<{ left: number; top: number; maxHeight?: number } | null>(null);

  function readSafeAreaInsets(from: HTMLElement): { top: number; right: number; bottom: number; left: number } {
    const probe = document.createElement('div');
    probe.setAttribute('data-wish-skip', '');
    probe.style.cssText =
      'position:absolute;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)';
    from.appendChild(probe);
    const css = getComputedStyle(probe);
    const insets = {
      top: Number.parseFloat(css.paddingTop) || 0,
      right: Number.parseFloat(css.paddingRight) || 0,
      bottom: Number.parseFloat(css.paddingBottom) || 0,
      left: Number.parseFloat(css.paddingLeft) || 0,
    };
    probe.remove();
    return insets;
  }

  function applyMenuPlacement(): void {
    const stage = root?.offsetParent as HTMLElement | null;
    if (!stage || !root || !menuEl) return;
    const stageRect = stage.getBoundingClientRect();
    const bubbleEl = root.querySelector('.bubble') as HTMLElement | null;
    const bubbleRect = (bubbleEl ?? root).getBoundingClientRect();
    const menuRect = menuEl.getBoundingClientRect();
    if (menuRect.width <= 0 || menuRect.height <= 0 || stageRect.width <= 0 || stageRect.height <= 0) return;
    const scaleX = stage.offsetWidth > 0 ? stageRect.width / stage.offsetWidth : 1;
    const scaleY = stage.offsetHeight > 0 ? stageRect.height / stage.offsetHeight : 1;
    const toLocal = (box: DOMRect) => ({
      x: (box.left - stageRect.left) / scaleX,
      y: (box.top - stageRect.top) / scaleY,
      width: box.width / scaleX,
      height: box.height / scaleY,
    });
    const hud = stage.querySelector('header.hud') as HTMLElement | null;
    const hudBottom = hud ? (hud.getBoundingClientRect().bottom - stageRect.top) / scaleY : 0;
    const next = placeGodMenu({
      bubble: toLocal(bubbleRect),
      menu: { width: menuRect.width / scaleX, height: menuRect.height / scaleY },
      stage: { width: stage.offsetWidth, height: stage.offsetHeight },
      insets: readSafeAreaInsets(root),
      hudBottom,
    });
    const origin = toLocal(root.getBoundingClientRect());
    const naturalHeight = menuRect.height / scaleY;
    menuBox = {
      left: next.x - origin.x,
      top: next.y - origin.y,
      maxHeight: next.maxHeight < naturalHeight - 0.5 ? next.maxHeight : undefined,
    };
  }

  $effect(() => {
    if (!menu) {
      menuBox = null;
      actSub = false;
      return;
    }
    void x;
    void y;
    let cancelled = false;
    const run = () => {
      if (cancelled) return;
      applyMenuPlacement();
    };
    void tick().then(() => {
      run();
      requestAnimationFrame(run);
    });
    const stage = root?.offsetParent as HTMLElement | null;
    const observer = new ResizeObserver(run);
    if (stage) observer.observe(stage);
    if (menuEl) observer.observe(menuEl);
    window.addEventListener('resize', run);
    window.visualViewport?.addEventListener('resize', run);
    return () => {
      cancelled = true;
      observer.disconnect();
      window.removeEventListener('resize', run);
      window.visualViewport?.removeEventListener('resize', run);
    };
  });


  $effect(() => {
    if (!dragging) {
      x = prefs.x;
      y = prefs.y;
    }
  });

  const doc = $derived(inspectDocument(page));
  const sections = $derived(Object.entries(doc));

  function stageBox(): { width: number; height: number } | null {
    const stage = root?.offsetParent as HTMLElement | null;
    const rect = stage?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return null;
    return { width: rect.width, height: rect.height };
  }

  function point(event: PointerEvent): void {
    const stage = stageBox();
    if (!stage) return;
    const dx = event.clientX - startX;
    const dy = event.clientY - startY;
    if (floatDragged(dx, dy)) moved = true;
    const next = nextFloatPosition({ x: originX, y: originY }, { x: dx, y: dy }, stage);
    x = next.x;
    y = next.y;
  }

  function onDown(event: PointerEvent): void {
    guardFloatGesture(event);
    dragging = true;
    moved = false;
    startX = event.clientX;
    startY = event.clientY;
    originX = x;
    originY = y;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }

  function onMove(event: PointerEvent): void {
    if (!dragging) return;
    guardFloatGesture(event);
    point(event);
  }

  function onUp(event?: PointerEvent, toggleMenu = true): void {
    if (event) guardFloatGesture(event);
    if (!dragging) return;
    dragging = false;
    onPrefs({ on: true, x, y });
    if (!moved && toggleMenu) {
      menu = !menu;
      suppressItemClick = menu;
    }
  }

  function onMenuPointerDown(): void {
    suppressItemClick = false;
  }

  // Android Chrome starts pull-to-refresh on a (passive) touchmove even when
  // the bubble has touch-action: none and pointer capture. These listeners
  // must be non-passive so preventDefault can cancel that gesture, and a
  // horizontal drag must not start a back/forward swipe.
  $effect(() => {
    const el = bubbleEl;
    if (!el) return;
    const onTouch = (event: TouchEvent) => {
      if (event.touches.length > 1) return;
      guardFloatGesture(event);
    };
    el.addEventListener('touchstart', onTouch, { passive: false });
    el.addEventListener('touchmove', onTouch, { passive: false });
    return () => {
      el.removeEventListener('touchstart', onTouch);
      el.removeEventListener('touchmove', onTouch);
    };
  });


  function choose(action: () => void): (event: MouseEvent) => void {
    return (event: MouseEvent) => {
      // A leftover click has no new pointerdown on the menu, so the suppress flag is still set.
      if (suppressItemClick) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      action();
    };
  }

  function onBubbleContextMenu(event: MouseEvent): void {
    event.preventDefault();
  }

  function openAdmin(): void {
    window.location.assign(godAdminUrl(window.location.origin, appBase()));
  }

  function openInspect(): void {
    menu = false;
    inspect = true;
    shareUrl = '';
    shareError = '';
  }

  /** Hide the float, photograph the stage, then run `use`. A failed capture still continues with a null shot. */
  async function takeShot(use: (shot: string | null) => void): Promise<void> {
    capturing = true;
    await tick();
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    const stage = captureTarget ? captureTarget() : (root?.offsetParent as HTMLElement | null);
    const shot = stage ? await captureElement(stage) : null;
    capturing = false;
    use(shot);
  }

  /** Open the wish list page. The Make a Wish row starts a new request. */
  function openList(): void {
    menu = false;
    inspect = false;
    listOpen = true;
  }

  /** Open the Wish Request from the list: the draft saved on this device, or a blank one. Capture happens later via +. */
  function openWish(): void {
    menu = false;
    inspect = false;
    listOpen = false;
    captureMode = false;
    draft = loadWishDraft() ?? emptyDraft();
  }

  /** Make a wish: photograph the screen the player is on, then go straight into the Wish Request with that photo. */
  async function startWish(): Promise<void> {
    menu = false;
    inspect = false;
    listOpen = false;
    captureMode = false;
    await takeShot((shot) => {
      const saved = loadWishDraft();
      draft = { ...appendShot(saved ?? emptyDraft(), shot), step: 'write' };
    });
  }

  function addWishImage(): void {
    captureMode = true;
  }

  async function captureWishImage(): Promise<void> {
    await takeShot((shot) => {
      draft = appendShot(draft ?? emptyDraft(), shot);
      captureMode = false;
    });
  }

  function closeWish(): void {
    draft = null;
    captureMode = false;
    listOpen = true;
  }

  function closeList(): void {
    listOpen = false;
    draft = null;
    captureMode = false;
  }

  async function shareLink(): Promise<void> {
    sharing = true;
    shareError = '';
    try {
      const made = await god<{ url: string }>('snapshots', { method: 'POST', headers: playerAuthHeaders(), body: JSON.stringify({ ttl: shareTtl, document: doc }) });
      shareUrl = made.url;
    } catch (error) {
      shareUrl = '';
      shareError = error instanceof ApiError ? error.code : 'error';
    } finally {
      sharing = false;
    }
  }

  async function copyLink(): Promise<void> {
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      shareError = 'copy';
    }
  }

  $effect(() => {
    x;
    y;
    root;
    const frame = requestAnimationFrame(() => syncView());
    const stage = root?.offsetParent ?? root?.parentElement;
    if (!stage) return () => cancelAnimationFrame(frame);
    const observer = new MutationObserver(() => syncView());
    observer.observe(stage, { childList: true, subtree: true });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  });

</script>

<div class="god-float" class:capturing class:requesting={(!!draft || listOpen) && !captureMode} class:capture-mode={captureMode} data-wish-skip data-no-pull bind:this={root} style="left:{viewX * 100}%;top:{viewY * 100}%;z-index:{GOD_FLOAT_Z_INDEX}">
  {#if captureMode}
    <button
      type="button"
      class="bubble capture"
      data-testid="god-float-capture"
      data-no-pull
      aria-label={t('god.float.capture')}
      onpointerdown={onDown}
      onpointermove={onMove}
      onpointerup={(event) => { onUp(event, false); if (!moved) void captureWishImage(); }}
      onpointercancel={onUp}
      oncontextmenu={onBubbleContextMenu}
    >{t('god.float.capture')}</button>
  {:else if menu}
    <div
      class="menu"
      class:ready={!!menuBox}
      bind:this={menuEl}
      data-testid="god-float-menu"
      style={menuBox
        ? `left:${menuBox.left}px;top:${menuBox.top}px;${menuBox.maxHeight != null ? `max-height:${menuBox.maxHeight}px;overflow-y:auto;` : ''}`
        : ''}
    >
      {#if actSub && role}
        <div class="gf-sub" data-testid="god-float-act-menu" role="menu" aria-label={t('god.float.actAs')}>
          <button type="button" class="gf-back" data-testid="god-float-act-back" onpointerdown={onMenuPointerDown} onclick={choose(() => (actSub = false))}><span class="gf-chev" aria-hidden="true">‹</span>{t('god.float.actMenuBack')}</button>
          {#each roleRows as option (option)}
            <button
              type="button"
              role="menuitemradio"
              aria-checked={currentRole === option}
              class="gf-role"
              class:on={currentRole === option}
              data-testid={option === role ? 'god-float-act-return' : `god-float-act-${option}`}
              onpointerdown={onMenuPointerDown}
              onclick={choose(() => actAs(option === role ? null : option))}
            ><span>{roleName(option)}</span>{#if currentRole === option}<span class="gf-check" data-testid="god-float-act-current" aria-hidden="true">✓</span>{/if}</button>
          {/each}
        </div>
      {:else}
        {#if adminLink && may('admin:access')}<button type="button" data-testid="god-float-admin" disabled={offlineState.offline} onpointerdown={onMenuPointerDown} onclick={choose(openAdmin)}>{t('god.float.admin')}</button>{/if}
        {#if may('inspect:use')}<button type="button" data-testid="god-float-inspect" onpointerdown={onMenuPointerDown} onclick={choose(openInspect)}>{t('god.float.inspect')}</button>{/if}
        {#if may('wishes:read') || may('wishes:create')}<button type="button" data-testid="god-float-wish" disabled={offlineState.offline} onpointerdown={onMenuPointerDown} onclick={choose(may('wishes:create') ? startWish : openList)}>{t('god.float.wish')}</button>{/if}
        {#if onActAs && role && (actOptions.length > 0 || actingAs)}
          <button type="button" class="gf-item-sub" data-testid="god-float-act" aria-haspopup="menu" aria-expanded="false" onpointerdown={onMenuPointerDown} onclick={choose(() => (actSub = true))}><span>{t('god.float.actAs')}</span><span class="gf-chev" aria-hidden="true">›</span></button>
        {/if}
      {/if}
      {#if offlineState.offline}<p class="menu-offline" data-testid="god-float-offline">{t('offline.needsServer')}</p>{/if}
    </div>
  {/if}
  {#if !captureMode}
  <button
    type="button"
    class="bubble"
    data-testid="god-float"
    data-no-pull
    bind:this={bubbleEl}
    aria-label={t('god.float.icon')}
    aria-expanded={menu}
    onpointerdown={onDown}
    onpointermove={onMove}
    onpointerup={onUp}
    onpointercancel={onUp}
    oncontextmenu={onBubbleContextMenu}
  >{t('god.float.toggle')}</button>
  {/if}
  {#if actingAs && role && onActAs && !captureMode}
    <button type="button" class="gfacting" class:lefty={viewX < 0.5} data-testid="god-float-acting" onclick={() => actAs(null)}>{t('god.float.acting', { role: roleName(actingAs) })} · {t('god.float.actBack')}</button>
  {/if}
</div>

{#if listOpen && !draft && !captureMode && !capturing}
  <WishList onClose={closeList} onMakeWish={may('wishes:create') ? openWish : undefined} />
{/if}

{#if draft && !captureMode && !capturing}
  <WishSheet {page} {draft} onDraft={(next) => (draft = next)} onAddImage={addWishImage} onClose={closeWish} />
{/if}


{#if inspect}
  <section class="inspect" data-testid="god-inspect" aria-label={t('god.float.inspectTitle')}>
    <header>
      <h2>{t('god.float.inspectTitle')}</h2>
      <label class="ttl">{t('god.float.shareFor')}
        <select data-testid="god-share-ttl" bind:value={shareTtl}>
          <option value="1h">{t('god.float.ttl1h')}</option>
          <option value="24h">{t('god.float.ttl24h')}</option>
          <option value="7d">{t('god.float.ttl7d')}</option>
        </select>
      </label>
      <button type="button" data-testid="god-inspect-share" disabled={sharing} onclick={shareLink}>{t('god.float.share')}</button>
      <button type="button" data-testid="god-inspect-close" onclick={() => (inspect = false)}>{t('god.float.close')}</button>
      {#if shareUrl}
        <p class="share" data-testid="god-share-url"><a href={shareUrl}>{shareUrl}</a>
          <button type="button" onclick={copyLink}>{t('god.float.copyLink')}</button>
        </p>
      {/if}
      {#if shareError}<p class="share err" role="alert">{t('god.float.shareError')}</p>{/if}
    </header>
    {#each sections as [key, value] (key)}
      <details open={key === 'page' || key === 'scene' || key === 'event' || key === 'versions'}>
        <summary>{key}</summary>
        <pre>{JSON.stringify(value, null, 2)}</pre>
      </details>
    {/each}
  </section>
{/if}

<style>
  .god-float {
    position: absolute;
    z-index: 500;
    transform: translate(-50%, -50%);
    /* Size to the bubble so opening the menu does not shift the icon under the finger. */
    width: 64px;
    height: 64px;
  }
  .god-float.capturing, .god-float.requesting { visibility: hidden; pointer-events: none; }
  .bubble {
    width: 64px;
    height: 64px;
    border: 0;
    border-radius: 50%;
    background: radial-gradient(circle at 35% 30%, var(--surface), var(--surface) 55%, var(--surface));
    color: var(--text);
    font-weight: 800;
    letter-spacing: 0.04em;
    box-shadow: 0 8px 18px var(--scrim);
    touch-action: none;
    overscroll-behavior: none;
    cursor: grab;
  }
  .bubble.capture {
    width: auto;
    min-width: 64px;
    padding: 0 14px;
    border-radius: 999px;
    font-size: 13px;
    letter-spacing: 0.02em;
  }
  .menu {
    position: absolute;
    left: 50%;
    bottom: calc(100% + 6px);
    transform: translateX(-50%);
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 168px;
    z-index: 1;
    /* Hidden until placeGodMenu sets left/top, so the fallback above-center pose cannot paint off-screen. */
    visibility: hidden;
  }
  .menu.ready {
    visibility: visible;
    bottom: auto;
    transform: none;
  }
  .gf-sub { display: flex; flex-direction: column; gap: 6px; padding: 8px; border-radius: 12px; background: var(--surface); border: 1px solid var(--cyan, var(--border)); }
  .menu .gf-item-sub, .menu .gf-back, .menu .gf-role { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 0 12px; text-align: left; }
  .menu .gf-back { justify-content: flex-start; gap: 6px; color: var(--text-muted); font-size: var(--fs-sm); }
  .gf-chev { font-size: 1.2em; line-height: 1; color: var(--text-muted); }
  .menu .gf-role.on { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
  .gf-check { font-weight: 800; }
  .gfacting { position: absolute; right: 0; top: calc(100% + 4px); white-space: nowrap; min-height: 32px; padding: 0 12px; border-radius: 999px; border: 1px solid var(--accent); background: var(--accent); color: var(--accent-ink); font-size: var(--fs-sm); font-weight: 800; box-shadow: 0 4px 10px var(--scrim); }
  .gfacting.lefty { right: auto; left: 0; }
  .menu-offline { margin: 4px 6px 2px; font-size: var(--fs-sm); opacity: 0.85; max-width: 220px; }
  .menu button:disabled { opacity: 0.45; }
  .menu button, .inspect header button {
    min-height: 40px;
    border-radius: 10px;
    border: 1px solid var(--cyan, var(--border));
    background: var(--surface);
    color: var(--text);
    font-weight: 700;
  }
  .inspect {
    position: absolute;
    z-index: 20;
    left: 10px;
    right: 10px;
    top: 64px;
    bottom: 16px;
    overflow: auto;
    padding: 12px;
    border-radius: 16px;
    background: var(--surface);
    color: var(--text);
    border: 1px solid var(--cyan, var(--border));
    user-select: text;
  }
  .inspect header { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  .ttl { display: flex; gap: 6px; align-items: center; font-size: 0.9rem; }
  .ttl select, .share button { min-height: 40px; border-radius: 10px; }
  .share { flex-basis: 100%; margin: 0; word-break: break-all; font-size: 12px; }
  .share.err { color: var(--accent); }
  .inspect h2 { margin: 0; font-size: 1rem; flex: 1; }
  .inspect details { margin-top: 8px; }
  .inspect summary { cursor: pointer; font-weight: 700; }
  .inspect pre {
    margin: 6px 0 0;
    white-space: pre-wrap;
    word-break: break-word;
    font-size: 12px;
    line-height: 1.4;
  }
</style>
