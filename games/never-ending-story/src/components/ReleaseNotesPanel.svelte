<script lang="ts">
  import { t, getLocale, type Locale } from '../lib/i18n';
  import { formatReleaseDate, listReleases, releaseText } from '../lib/releases';

  let {
    locale = getLocale(),
    onClose,
  }: {
    locale?: Locale;
    onClose: () => void;
  } = $props();

  const currentLocale = $derived(locale ?? getLocale());
  const releases = listReleases();
</script>

<div class="notes-layer" data-testid="release-notes-panel" role="presentation" onclick={(event) => event.stopPropagation()}>
  <header class="head">
    <h2 id="release-notes-title">{t('settings.releaseNotes.title')}</h2>
  </header>
  <div class="sheet-body" data-testid="release-notes-scroll" role="region" aria-labelledby="release-notes-title">
    {#if releases.length === 0}
      <p class="empty" data-testid="release-notes-empty">{t('settings.releaseNotes.empty')}</p>
    {:else}
      <ol class="list">
        {#each releases as entry (entry.version)}
          {@const title = releaseText(entry.title, currentLocale)}
          {@const body = releaseText(entry.body, currentLocale)}
          <li class="item" data-testid="release-notes-item" data-version={entry.version}>
            <div class="meta">
              <strong class="ver">v{entry.version}</strong>
              <time datetime={entry.date}>{formatReleaseDate(entry.date, currentLocale)}</time>
            </div>
            {#if title}<p class="title">{title}</p>{/if}
            {#if body}<p class="body">{body}</p>{/if}
            <a
              class="github"
              data-testid="release-notes-github"
              href={entry.url}
              target="_blank"
              rel="noopener noreferrer"
            >{t('settings.releaseNotes.github')}</a>
          </li>
        {/each}
      </ol>
    {/if}
  </div>
  <div class="sheet-foot">
    <button type="button" class="close" data-testid="release-notes-close" onclick={onClose}>{t('settings.close')}</button>
  </div>
</div>

<style>
  .notes-layer {
    position: absolute;
    inset: 0;
    z-index: 3;
    display: flex;
    flex-direction: column;
    background: var(--sheet, var(--surface));
    color: var(--ink, inherit);
    border-radius: inherit;
    padding: 14px 14px 16px;
    min-height: 0;
  }
  .head { flex: 0 0 auto; margin: 0 0 8px; }
  .head h2 { margin: 0; }
  .sheet-body {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding-bottom: 4px;
  }
  .empty { margin: 8px 0 12px; opacity: 0.85; }
  .list { list-style: none; margin: 0; padding: 0; }
  .item {
    margin: 0 0 14px;
    padding: 0 0 14px;
    border-bottom: 1px solid color-mix(in srgb, var(--line, var(--border)) 25%, transparent);
  }
  .item:last-child { margin-bottom: 0; padding-bottom: 4px; border-bottom: 0; }
  .meta {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
    margin: 0 0 6px;
  }
  .ver { font-size: 1.05em; }
  time { opacity: 0.8; font-size: 0.9em; white-space: nowrap; }
  .title { margin: 0 0 6px; font-weight: 700; line-height: 1.4; }
  .body { margin: 0 0 8px; line-height: 1.5; opacity: 0.92; }
  .github {
    color: var(--line, var(--accent));
    font-weight: 700;
    text-decoration: none;
  }
  .github:hover, .github:focus-visible { text-decoration: underline; }
  .sheet-foot { flex: 0 0 auto; padding-top: 10px; }
  .sheet-foot .close { position: static; }
</style>
