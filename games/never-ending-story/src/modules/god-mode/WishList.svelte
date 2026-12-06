<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import { playerAuthHeaders } from '../../lib/cloudSync';
  import { t } from '../../lib/i18n';
  import { short } from '../god/api';
  import { readPlayerId } from '../../lib/playerId';
  import {
    fetchWishPage,
    fetchWishShotUrl,
    stampText,
    type WishPage,
    type WishRow,
  } from './wish';
  import { partitionWishes } from './wishDraft';

  let { onClose, onMakeWish }: { onClose?: () => void; onMakeWish?: () => void } = $props();

  let loading = $state(true);
  let failure = $state(false);
  let pack = $state<WishPage>({ wishes: [], total: 0, page: 1, pageSize: 200 });
  let open = $state<WishRow | null>(null);
  let zoom = $state<string | null>(null);
  let thumbs = $state<Record<string, string>>({});
  /** Blob URLs of images 1.. of the open wish (image 0 is in `thumbs`). */
  let extras = $state<string[]>([]);

  const groups = $derived(partitionWishes(pack.wishes, readPlayerId().playerId));
  const headers = () => playerAuthHeaders();

  function revokeAll(map: Record<string, string>): void {
    for (const url of Object.values(map)) URL.revokeObjectURL(url);
  }

  function closeDetail(): void {
    for (const url of extras) URL.revokeObjectURL(url);
    extras = [];
    open = null;
  }

  async function openWish(w: WishRow): Promise<void> {
    closeDetail();
    open = w;
    const rest = w.images.filter((i) => i.index > 0);
    const urls = await Promise.all(rest.map((i) => fetchWishShotUrl(`${location.origin}${new URL(i.url, location.origin).pathname}`, fetch, headers())));
    if (open?.id !== w.id) {
      for (const url of urls) if (url) URL.revokeObjectURL(url);
      return;
    }
    extras = urls.filter((u): u is string => !!u);
  }

  async function loadShots(rows: WishRow[]): Promise<void> {
    const next: Record<string, string> = {};
    await Promise.all(rows.map(async (w) => {
      if (!w.screenshotUrl) return;
      const path = new URL(w.screenshotUrl, location.origin).pathname;
      const url = await fetchWishShotUrl(`${location.origin}${path}`, fetch, headers());
      if (url) next[w.id] = url;
    }));
    revokeAll(thumbs);
    thumbs = next;
  }

  async function load(page: number): Promise<void> {
    loading = true;
    failure = false;
    closeDetail();
    zoom = null;
    const result = await fetchWishPage(page, fetch, headers(), location.origin, undefined, 200);
    loading = false;
    if (!result.ok) {
      failure = true;
      pack = { wishes: [], total: 0, page, pageSize: 200 };
      return;
    }
    pack = result.page;
    await loadShots(result.page.wishes);
  }

  function roleLabel(role: string | null): string {
    if (role === 'god' || role === 'super_god' || role === 'a_god' || role === 'player') return t(`god.role.${role}`);
    return '';
  }

  function sender(w: WishRow): string {
    if (w.playerId) return short(w.playerId);
    return t('god.wish.senderAdmin');
  }

  onMount(() => { void load(1); });
  onDestroy(() => { revokeAll(thumbs); for (const url of extras) URL.revokeObjectURL(url); });
</script>

<div class="wish-scrim" data-wish-skip role="presentation">
<section class="list" data-testid="wish-list" aria-label={t('god.wish.listTitle')}>
  <header>
    {#if open}
      <button type="button" class="to-list" data-testid="wish-list-back" onclick={closeDetail}>{t('god.wish.backToList')}</button>
    {/if}
    <h2>{open ? t('god.wish.detailTitle') : t('god.wish.listTitle')}</h2>
    {#if onClose && !open}<button type="button" data-testid="wish-list-close" onclick={onClose}>{t('god.float.close')}</button>{/if}
  </header>
  {#if onMakeWish && !open}
    <button type="button" class="primary make" data-testid="wish-list-make" onclick={onMakeWish}>{t('god.wish.makeAWish')}</button>
  {/if}

  {#if loading}
    <p class="meta" data-testid="wish-list-loading">{t('god.wish.listLoading')}</p>
  {:else if failure}
    <p class="err" role="alert" data-testid="wish-list-error">{t('god.wish.listError')}</p>
    <div class="row"><button type="button" class="primary" onclick={() => load(1)}>{t('god.wish.listRetry')}</button></div>
  {:else if open}
    {@const w = open}
    <article class="detail" data-testid="wish-detail" data-id={w.id}>
      <div class="meta-row">
        <time datetime={w.createdAt} data-testid="wish-detail-date">{stampText(w.createdAt)}</time>
        <span class="badge wstat" data-testid="wish-detail-status">{t(`god.wishes.status.${w.status}`)}</span>
        <span class="badge" class:fresh={!w.readAt} data-testid="wish-detail-badge">{w.readAt ? t('god.wishes.read') : t('god.wishes.unread')}</span>
      </div>
      <p class="from">{t('god.wish.sender')}: <code data-testid="wish-detail-sender">{sender(w)}</code>
        {#if w.playerId && roleLabel(w.role)}<span class="role" data-role={w.role}>{roleLabel(w.role)}</span>{/if}
      </p>
      {#if thumbs[w.id]}
        <button type="button" class="shot big" data-testid="wish-detail-thumb" onclick={() => (zoom = thumbs[w.id])} aria-label={t('god.wish.enlarge')}>
          <img src={thumbs[w.id]} alt={t('god.wish.shotAlt')} />
        </button>
      {:else if w.screenshotUrl}
        <div class="noshot">{t('god.wish.noShot')}</div>
      {/if}
      {#if extras.length > 0}
        <div class="gallery" data-testid="wish-detail-gallery">
          {#each extras as src, i (src)}
            <button type="button" class="shot" data-testid="wish-detail-extra" onclick={() => (zoom = src)} aria-label={t('god.wish.imageOf', { current: i + 2, total: w.images.length })}>
              <img src={src} alt={t('god.wish.imageOf', { current: i + 2, total: w.images.length })} />
            </button>
          {/each}
        </div>
      {/if}
      <p class="body" data-testid="wish-detail-text">{w.text}</p>
      {#if w.title || w.screen}<p class="meta">{w.title || w.screen}{w.appVersion ? ` · v${w.appVersion}` : ''}</p>{/if}
      {#if w.storyId}<p class="meta">{t('god.wishes.story', { id: w.storyId })}</p>{/if}
      {#if w.releasedVersion}<p class="meta" data-testid="wish-detail-version">{t('god.wishes.version', { v: w.releasedVersion })}</p>{/if}
      {#if w.inspectUrl}<p class="meta"><a href={w.inspectUrl} data-testid="wish-detail-link" target="_blank" rel="noopener">{t('god.wish.inspectLink')}</a></p>{/if}
    </article>
  {:else}
    <section class="group" data-testid="wish-group-yours">
      <h3 data-testid="wish-group-yours-title">{t('god.wish.yourWish')}</h3>
      {#if groups.yours.length === 0}
        <p class="meta" data-testid="wish-group-yours-empty">{t('god.wish.yourEmpty')}</p>
      {:else}
        <ul class="rows">
          {#each groups.yours as w (w.id)}
            <li class="card" data-testid="wish-card" data-id={w.id}>
              {#if thumbs[w.id]}
                <button type="button" class="thumb-btn" data-testid="wish-card-thumb" aria-label={t('god.wish.enlarge')} onclick={() => (zoom = thumbs[w.id])}>
                  <img class="thumb" src={thumbs[w.id]} alt="" />
                  {#if w.images.length > 1}<span class="more" data-testid="wish-card-more">{t('god.wish.imageMore', { n: w.images.length - 1 })}</span>{/if}
                </button>
              {:else}
                <div class="thumb empty" data-testid="wish-card-noshot"></div>
              {/if}
              <button type="button" class="info" data-testid="wish-card-open" onclick={() => openWish(w)}>
                <div class="meta-row">
                  <time datetime={w.createdAt}>{stampText(w.createdAt)}</time>
                  <span class="badge wstat" data-testid="wish-card-status">{t(`god.wishes.status.${w.status}`)}</span>
                  <span class="badge" class:fresh={!w.readAt}>{w.readAt ? t('god.wishes.read') : t('god.wishes.unread')}</span>
                </div>
                <p class="preview">{w.text}</p>
                {#if w.releasedVersion}<p class="from" data-testid="wish-card-version">{t('god.wishes.version', { v: w.releasedVersion })}</p>{/if}
                <p class="from"><code>{sender(w)}</code>
                  {#if w.playerId && roleLabel(w.role)}<span class="role" data-role={w.role}>{roleLabel(w.role)}</span>{/if}
                </p>
              </button>
              {#if w.inspectUrl}<a class="ilink" href={w.inspectUrl} data-testid="wish-card-link" target="_blank" rel="noopener">{t('god.wish.inspectLink')}</a>{/if}
            </li>
          {/each}
        </ul>
      {/if}
    </section>
    <section class="group" data-testid="wish-group-come-true">
      <h3 data-testid="wish-group-come-true-title">{t('god.wish.comeTrue')}</h3>
      {#if groups.comeTrue.length === 0}
        <p class="meta" data-testid="wish-group-come-true-empty">{t('god.wish.comeTrueEmpty')}</p>
      {:else}
        <ul class="rows">
          {#each groups.comeTrue as w (w.id)}
            <li class="card" data-testid="wish-card" data-id={w.id}>
              {#if thumbs[w.id]}
                <button type="button" class="thumb-btn" data-testid="wish-card-thumb" aria-label={t('god.wish.enlarge')} onclick={() => (zoom = thumbs[w.id])}>
                  <img class="thumb" src={thumbs[w.id]} alt="" />
                  {#if w.images.length > 1}<span class="more" data-testid="wish-card-more">{t('god.wish.imageMore', { n: w.images.length - 1 })}</span>{/if}
                </button>
              {:else}
                <div class="thumb empty" data-testid="wish-card-noshot"></div>
              {/if}
              <button type="button" class="info" data-testid="wish-card-open" onclick={() => openWish(w)}>
                <div class="meta-row">
                  <time datetime={w.createdAt}>{stampText(w.createdAt)}</time>
                  <span class="badge wstat" data-testid="wish-card-status">{t(`god.wishes.status.${w.status}`)}</span>
                  <span class="badge" class:fresh={!w.readAt}>{w.readAt ? t('god.wishes.read') : t('god.wishes.unread')}</span>
                </div>
                <p class="preview">{w.text}</p>
                {#if w.releasedVersion}<p class="from" data-testid="wish-card-version">{t('god.wishes.version', { v: w.releasedVersion })}</p>{/if}
                <p class="from"><code>{sender(w)}</code>
                  {#if w.playerId && roleLabel(w.role)}<span class="role" data-role={w.role}>{roleLabel(w.role)}</span>{/if}
                </p>
              </button>
              {#if w.inspectUrl}<a class="ilink" href={w.inspectUrl} data-testid="wish-card-link" target="_blank" rel="noopener">{t('god.wish.inspectLink')}</a>{/if}
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  {/if}

  {#if zoom}
    <div class="zoom" data-testid="wish-zoom" role="dialog" tabindex="0" aria-label={t('god.wish.enlarge')} onclick={() => (zoom = null)} onkeydown={(e) => { if (e.key === 'Escape' || e.key === 'Enter') zoom = null; }}>
      <img src={zoom} alt={t('god.wish.shotAlt')} />
      <button type="button" class="primary" data-testid="wish-zoom-close">{t('god.wish.closeShot')}</button>
    </div>
  {/if}
</section>
</div>

<style>
  .wish-scrim {
    position: absolute;
    inset: 0;
    z-index: 90;
    display: flex;
    justify-content: center;
    background: var(--surface);
  }
  .list {
    position: relative;
    width: min(100%, 480px);
    height: 100%;
    overflow: auto;
    box-sizing: border-box;
    padding: 12px 12px calc(12px + env(safe-area-inset-bottom));
    background: var(--surface);
    color: var(--text);
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .make { width: 100%; flex: none; }
  .group { display: flex; flex-direction: column; gap: 8px; }
  .group h3 { margin: 8px 0 0; font-size: 0.95rem; color: var(--cyan, var(--text)); }
  header {
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: nowrap;
    flex: 0 0 auto;
  }
  h2 { margin: 0; font-size: 1rem; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  button {
    min-height: 44px;
    padding: 0 14px;
    border-radius: 10px;
    border: 1px solid var(--cyan, var(--border));
    background: var(--surface);
    color: var(--text);
    font-weight: 700;
  }
  button.primary { background: var(--surface); border-color: var(--border); color: var(--text); }
  button:disabled { opacity: 0.5; }
  .to-list { position: static; display: inline-flex; align-items: center; width: auto; height: 44px; min-height: 44px; padding: 0 10px; white-space: nowrap; font-size: 13px; inset: auto; }
  .meta, .from, .preview { margin: 0; font-size: 12px; line-height: 1.45; opacity: 0.9; }
  .err { margin: 0; color: var(--accent); }
  .rows { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; flex: 1; overflow: auto; }
  .card {
    display: flex;
    gap: 10px;
    align-items: flex-start;
    padding: 8px;
    border-radius: 10px;
    background: var(--surface);
    border: 1px solid var(--text-muted);
  }
  .thumb-btn { position: relative; padding: 0; border: 0; background: transparent; min-height: 0; flex: none; }
  .more { position: absolute; right: 2px; bottom: 2px; padding: 0 6px; border-radius: 8px; border: 1px solid var(--border); background: var(--surface); color: var(--text); font-size: 11px; font-weight: 700; line-height: 18px; }
  .gallery { display: flex; flex-wrap: wrap; gap: 8px; }
  .gallery .shot { padding: 0; background: transparent; border: 0; min-height: 0; }
  .gallery .shot img { width: 120px; }
  .info {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
    text-align: left;
    padding: 4px 8px;
    background: transparent;
    border: 0;
    font-weight: 400;
    min-height: 0;
  }
  .thumb, .shot img, .noshot {
    width: 56px;
    aspect-ratio: 390 / 844;
    object-fit: cover;
    border-radius: 6px;
    border: 1px solid color-mix(in srgb, var(--foam) 30%, transparent);
    background: var(--surface);
    flex: none;
  }
  .thumb.empty { min-height: 48px; }
  .meta-row { display: flex; gap: 8px; align-items: center; justify-content: space-between; }
  time { font-size: 11px; opacity: 0.8; }
  .badge { font-size: 11px; font-weight: 800; letter-spacing: 0.04em; padding: 2px 8px; border-radius: 999px; background: var(--surface); color: var(--text); }
  .badge.wstat { color: var(--cyan, var(--accent)); border: 1px solid var(--cyan, var(--border)); }
  .badge.fresh { background: var(--surface); color: var(--accent); }
  .preview { display: -webkit-box; -webkit-line-clamp: 3; line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; white-space: pre-wrap; }
  .role { display: inline-block; margin-left: 6px; font-size: 10px; font-weight: 800; letter-spacing: 0.04em; padding: 1px 6px; border-radius: 999px; background: var(--surface); color: var(--accent); }
  .role[data-role="super_god"], .role[data-role="a_god"] { background: var(--surface); color: var(--text); }
  .detail { display: flex; flex-direction: column; gap: 10px; overflow: auto; flex: 1; min-height: 0; }
  .shot.big { padding: 0; background: transparent; border: 0; align-self: flex-start; }
  .shot.big img { width: 120px; }
  .body { margin: 0; white-space: pre-wrap; word-break: break-word; }
  a { color: var(--cyan, var(--text)); }
  .ilink { flex: none; writing-mode: horizontal-tb; font-size: 11px; padding: 8px 4px 0 0; align-self: flex-end; }
  .zoom {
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
  .zoom img { max-width: 100%; max-height: 80%; object-fit: contain; border-radius: 8px; }
</style>
