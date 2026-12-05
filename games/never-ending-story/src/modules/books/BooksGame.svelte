<script lang="ts">
  import { getContext } from 'svelte';
  import { t, getLocale } from '../../lib/i18n';
  import { STATUS_BAR_KEY, type StatusBarApi } from '../minigame-core';
  import { installDialogKeyboard } from '../minigame-core/dialogKeyboard';
  import { BOOK_STATUSES, autoPercent, newBookId, withProgress, type BookEntry, type BookStatus, type BooksState, type Shelf } from './store.ts';
  import { applyOps, putBook, putShelf, removeBook, removeShelf, type BookOp } from './ops.ts';
  import { queueOps, searchBooks, syncBooks, type SearchError, type SearchItem } from './api.ts';

  let {
    library,
    onChange,
    onExit,
  }: {
    library: BooksState;
    onChange: (next: BooksState) => void;
    onExit: () => void;
  } = $props();

  type Screen = 'library' | 'search' | 'pick' | 'detail' | 'manual' | 'shelves';
  let screen = $state<Screen>('library');
  let tab = $state<'all' | BookStatus>('all');
  let shelfFilter = $state<string>('all');

  // search
  let query = $state('');
  let results = $state<SearchItem[]>([]);
  let page = $state(0);
  let more = $state(false);
  let searching = $state(false);
  let searchError = $state<SearchError | null>(null);
  let searched = $state(false);
  let searchTimer: ReturnType<typeof setTimeout> | null = null;
  let searchSeq = 0;
  let picked = $state<SearchItem | null>(null);

  // book form (detail / manual / pick)
  let editingId = $state<string | null>(null);
  let draftTitle = $state('');
  let draftAuthor = $state('');
  let draftStatus = $state<BookStatus>('want');
  let draftPercent = $state('');
  let draftPage = $state('');
  let draftTotal = $state('');
  let draftShelves = $state<string[]>([]);
  let confirmDelete = $state(false);
  let formError = $state('');

  // shelves screen
  let newShelfName = $state('');
  let shelfError = $state('');
  let renameId = $state<string | null>(null);
  let renameValue = $state('');
  let confirmShelfDelete = $state<string | null>(null);

  let syncTimer: ReturnType<typeof setTimeout> | null = null;
  $effect(() => installDialogKeyboard());
  $effect(() => {
    scheduleSync(0);
    return () => {
      if (syncTimer) clearTimeout(syncTimer);
      if (searchTimer) clearTimeout(searchTimer);
    };
  });

  const books = $derived(library.books);
  const shelves = $derived(library.shelves);
  const counts = $derived({
    all: books.length,
    reading: books.filter((b) => b.status === 'reading').length,
    want: books.filter((b) => b.status === 'want').length,
    finished: books.filter((b) => b.status === 'finished').length,
  });
  const shown = $derived(
    books.filter((b) => (tab === 'all' || b.status === tab) && (shelfFilter === 'all' || b.shelves.includes(shelfFilter))),
  );
  const editing = $derived(editingId ? books.find((b) => b.id === editingId) ?? null : null);
  const autoPct = $derived(autoPercent(numField(draftPage), numField(draftTotal)));
  const percentShown = $derived(autoPct !== undefined ? String(autoPct) : draftPercent);

  function shelfName(shelf: Shelf): string {
    return shelf.preset ? t(`books.cat.${shelf.preset}`) : shelf.name;
  }

  function numField(raw: string): number | undefined {
    const n = Number(raw.trim());
    return raw.trim() && Number.isFinite(n) ? n : undefined;
  }

  function scheduleSync(ms = 600): void {
    if (syncTimer) clearTimeout(syncTimer);
    syncTimer = setTimeout(async () => {
      syncTimer = null;
      const next = await syncBooks(library);
      if (next) onChange(next);
    }, ms);
  }

  function commit(ops: BookOp[]): void {
    const next = applyOps(library, ops);
    onChange(next);
    queueOps(ops);
    scheduleSync();
  }

  function googleLink(volumeId: string): string {
    return `https://books.google.com/books?id=${encodeURIComponent(volumeId)}&hl=${getLocale() === 'en' ? 'en' : 'th'}`;
  }

  // ---- search ----
  function openSearch(): void {
    screen = 'search';
    searchError = null;
  }

  function onQueryInput(): void {
    if (searchTimer) clearTimeout(searchTimer);
    if (query.trim().length < 2) {
      results = [];
      searched = false;
      searchError = null;
      return;
    }
    searchTimer = setTimeout(() => runSearch(0), 450);
  }

  async function runSearch(p: number): Promise<void> {
    if (searchTimer) clearTimeout(searchTimer);
    const seq = ++searchSeq;
    searching = true;
    searchError = null;
    const reply = await searchBooks(query, p);
    if (seq !== searchSeq) return;
    searching = false;
    searched = true;
    if (!reply.ok) {
      searchError = reply.error;
      if (p === 0) results = [];
      return;
    }
    const have = new Set(books.map((b) => b.volumeId).filter(Boolean));
    const items = reply.items.map((i) => ({ ...i, inLibrary: i.inLibrary || have.has(i.volumeId) }));
    results = p === 0 ? items : [...results, ...items.filter((i) => !results.some((r) => r.volumeId === i.volumeId))];
    page = p;
    more = reply.more;
  }

  function pick(item: SearchItem): void {
    picked = item;
    draftStatus = 'want';
    draftShelves = shelfFilter !== 'all' ? [shelfFilter] : [];
    draftPage = '';
    draftTotal = item.pageCount ? String(item.pageCount) : '';
    draftPercent = '';
    formError = '';
    screen = 'pick';
  }

  function addPicked(): void {
    if (!picked) return;
    if (books.some((b) => b.volumeId === picked!.volumeId)) {
      screen = 'search';
      return;
    }
    const book: BookEntry = withProgress({
      id: newBookId(),
      title: picked.title,
      author: picked.authors.join(', '),
      status: draftStatus,
      page: numField(draftPage),
      totalPages: numField(draftTotal),
      percent: numField(draftPercent),
      volumeId: picked.volumeId,
      ...(picked.cover ? { cover: picked.cover } : {}),
      ...(picked.pageCount ? { pageCount: picked.pageCount } : {}),
      shelves: [...draftShelves],
      source: 'search' as const,
      addedAt: Date.now(),
    });
    commit([putBook(book)]);
    results = results.map((r) => (r.volumeId === picked!.volumeId ? { ...r, inLibrary: true } : r));
    picked = null;
    tab = 'all';
    screen = 'library';
  }

  // ---- manual add / edit ----
  function openManual(): void {
    editingId = null;
    draftTitle = query.trim();
    draftAuthor = '';
    draftStatus = 'want';
    draftPercent = '';
    draftPage = '';
    draftTotal = '';
    draftShelves = shelfFilter !== 'all' ? [shelfFilter] : [];
    confirmDelete = false;
    formError = '';
    screen = 'manual';
  }

  function openDetail(book: BookEntry): void {
    editingId = book.id;
    draftTitle = book.title;
    draftAuthor = book.author;
    draftStatus = book.status;
    draftPercent = book.percent !== undefined ? String(book.percent) : '';
    draftPage = book.page !== undefined ? String(book.page) : '';
    draftTotal = book.totalPages !== undefined ? String(book.totalPages) : book.pageCount ? String(book.pageCount) : '';
    draftShelves = [...book.shelves];
    confirmDelete = false;
    formError = '';
    screen = 'detail';
  }

  function saveForm(): void {
    const base = editing;
    const title = base?.volumeId ? base.title : draftTitle.trim();
    if (!title) {
      formError = t('books.needTitle');
      return;
    }
    const book: BookEntry = withProgress({
      ...(base ?? {}),
      id: base?.id ?? newBookId(),
      title,
      author: base?.volumeId ? base.author : draftAuthor.trim(),
      status: draftStatus,
      percent: numField(draftPercent),
      page: numField(draftPage),
      totalPages: numField(draftTotal),
      shelves: [...draftShelves],
      source: base?.source ?? 'manual',
      addedAt: base?.addedAt ?? Date.now(),
    });
    commit([putBook(book)]);
    closeForm();
  }

  function deleteBook(): void {
    if (!editingId) return;
    if (!confirmDelete) {
      confirmDelete = true;
      return;
    }
    commit([removeBook(editingId)]);
    closeForm();
  }

  function closeForm(): void {
    editingId = null;
    confirmDelete = false;
    formError = '';
    screen = 'library';
  }

  function toggleShelf(id: string): void {
    draftShelves = draftShelves.includes(id) ? draftShelves.filter((s) => s !== id) : [...draftShelves, id];
  }

  // ---- shelves ----
  function addShelf(): void {
    const name = newShelfName.trim().slice(0, 40);
    if (!name) {
      shelfError = t('books.needShelfName');
      return;
    }
    if (shelves.length >= 30) {
      shelfError = t('books.tooManyShelves');
      return;
    }
    commit([putShelf({ id: newBookId(), name })]);
    newShelfName = '';
    shelfError = '';
  }

  function startRename(shelf: Shelf): void {
    renameId = shelf.id;
    renameValue = shelfName(shelf);
    confirmShelfDelete = null;
  }

  function saveRename(): void {
    const name = renameValue.trim().slice(0, 40);
    if (!renameId || !name) return;
    commit([putShelf({ id: renameId, name })]);
    renameId = null;
  }

  function deleteShelf(id: string): void {
    if (confirmShelfDelete !== id) {
      confirmShelfDelete = id;
      return;
    }
    commit([removeShelf(id)]);
    if (shelfFilter === id) shelfFilter = 'all';
    confirmShelfDelete = null;
  }

  function back(): void {
    if (screen === 'pick') screen = 'search';
    else if (screen === 'library') onExit();
    else closeForm();
  }

  const statusBar = getContext<StatusBarApi | undefined>(STATUS_BAR_KEY);
  const barTitle = $derived(
    screen === 'search' || screen === 'pick' ? t('books.searchTitle') : screen === 'shelves' ? t('books.shelvesTitle') : t('books.title')
  );
  $effect(() => { statusBar?.setBack(back); });
  $effect(() => { statusBar?.setTitle(barTitle); });

  function errorText(e: SearchError): string {
    return t(`books.searchError.${e}`);
  }

  function progressLine(book: BookEntry): string {
    const parts: string[] = [];
    if (book.percent !== undefined) parts.push(t('books.percentValue', { n: book.percent }));
    if (book.page && book.totalPages) parts.push(t('books.pageOfTotal', { page: book.page, total: book.totalPages }));
    else if (book.page) parts.push(t('books.pageOf', { page: book.page }));
    return parts.join(' · ');
  }
</script>

{#snippet cover(src: string | undefined, title: string, size: 'sm' | 'md' | 'lg')}
  <span class="cover {size}" aria-hidden="true">
    {#if src}
      <img src={src} alt="" loading="lazy" referrerpolicy="no-referrer" />
    {:else}
      <span class="ph">{title}</span>
    {/if}
  </span>
{/snippet}

{#snippet statusPicker()}
  <fieldset>
    <legend>{t('books.statusLabel')}</legend>
    <div class="row-chips">
      {#each BOOK_STATUSES as status (status)}
        <button type="button" class="chip" class:on={draftStatus === status} data-testid="books-status-{status}" aria-pressed={draftStatus === status} onclick={() => (draftStatus = status)}>
          {t(`books.status.${status}`)}
        </button>
      {/each}
    </div>
  </fieldset>
  {#if draftStatus === 'reading'}
    <div class="progress" data-testid="books-reading-fields">
      <label>
        <span>{t('books.pageLabel')}</span>
        <input data-testid="books-page" inputmode="numeric" pattern="[0-9]*" bind:value={draftPage} />
      </label>
      <label>
        <span>{t('books.totalLabel')}</span>
        <input data-testid="books-total" inputmode="numeric" pattern="[0-9]*" bind:value={draftTotal} />
      </label>
      <label>
        <span>{t('books.percentLabel')}</span>
        <input data-testid="books-percent" inputmode="numeric" pattern="[0-9]*" value={percentShown} disabled={autoPct !== undefined} oninput={(e) => (draftPercent = e.currentTarget.value)} />
      </label>
    </div>
  {/if}
{/snippet}

{#snippet shelfPicker()}
  {#if shelves.length}
    <fieldset>
      <legend>{t('books.shelvesLabel')}</legend>
      <div class="row-chips">
        {#each shelves as shelf (shelf.id)}
          <button type="button" class="chip" class:on={draftShelves.includes(shelf.id)} data-testid="books-pick-shelf-{shelf.id}" aria-pressed={draftShelves.includes(shelf.id)} onclick={() => toggleShelf(shelf.id)}>
            {shelfName(shelf)}
          </button>
        {/each}
      </div>
    </fieldset>
  {/if}
{/snippet}

<div class="lib" data-testid="books-game" data-screen={screen} data-gameplay>
  <header class="top">
    {#if screen === 'library'}
      <button type="button" class="ib add" data-testid="books-add" onclick={openSearch}>＋ {t('books.add')}</button>
    {:else}
      <span class="spacer"></span>
    {/if}
  </header>

  {#if screen === 'library'}
    <div class="tabs" role="tablist" aria-label={t('books.statusLabel')}>
      {#each ['all', 'reading', 'want', 'finished'] as const as id (id)}
        <button type="button" role="tab" class="tab" class:on={tab === id} aria-selected={tab === id} data-testid="books-tab-{id}" onclick={() => (tab = id)}>
          <span>{id === 'all' ? t('books.filterAll') : t(`books.status.${id}`)}</span>
          <b>{counts[id]}</b>
        </button>
      {/each}
    </div>
    <div class="shelfbar" aria-label={t('books.shelvesLabel')}>
      <button type="button" class="chip" class:on={shelfFilter === 'all'} data-testid="books-shelf-all" onclick={() => (shelfFilter = 'all')}>{t('books.allShelves')}</button>
      {#each shelves as shelf (shelf.id)}
        <button type="button" class="chip" class:on={shelfFilter === shelf.id} data-testid="books-shelf-{shelf.id}" onclick={() => (shelfFilter = shelf.id)}>{shelfName(shelf)}</button>
      {/each}
      <button type="button" class="chip ghosty" data-testid="books-manage-shelves" onclick={() => (screen = 'shelves')}>{t('books.manageShelves')}</button>
    </div>
    {#if shown.length === 0}
      <div class="empty" data-testid="books-empty">
        <p>{books.length ? t('books.emptyFilter') : t('books.empty')}</p>
        {#if !books.length}
          <button type="button" class="primary" onclick={openSearch}>{t('books.searchCta')}</button>
        {/if}
      </div>
    {:else}
      <ul class="grid" data-testid="books-list">
        {#each shown as book (book.id)}
          <li>
            <button type="button" class="card" data-testid="books-item-{book.id}" onclick={() => openDetail(book)}>
              {@render cover(book.cover, book.title, 'md')}
              <span class="name">{book.title}</span>
              <span class="meta">{book.author || t('books.noAuthor')}</span>
              {#if book.status === 'reading'}
                <span class="bar" data-testid="books-progress-{book.id}"><span class="fill" style="width:{book.percent ?? 0}%"></span></span>
                <span class="meta">{progressLine(book)}</span>
              {:else}
                <span class="badge {book.status}">{t(`books.status.${book.status}`)}</span>
              {/if}
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  {:else if screen === 'search'}
    <form class="searchbox" role="search" data-keyboard-dialog onsubmit={(e) => { e.preventDefault(); if (query.trim().length >= 2) void runSearch(0); }}>
      <input
        data-testid="books-search-input"
        type="search"
        enterkeyhint="search"
        autocomplete="off"
        placeholder={t('books.searchPlaceholder')}
        aria-label={t('books.searchPlaceholder')}
        bind:value={query}
        oninput={onQueryInput}
      />
      <button type="submit" class="primary" data-testid="books-search-go">{t('books.searchGo')}</button>
    </form>
    <p class="hint">{t('books.searchHint')}</p>
    {#if searchError}
      <p class="err" role="alert" data-testid="books-search-error" data-error={searchError}>{errorText(searchError)}</p>
    {/if}
    {#if searching && !results.length}
      <p class="hint" data-testid="books-search-loading">{t('books.searching')}</p>
    {/if}
    {#if results.length}
      <ul class="results" data-testid="books-results">
        {#each results as item (item.volumeId)}
          <li>
            <button type="button" class="result" data-testid="books-result-{item.volumeId}" onclick={() => pick(item)}>
              {@render cover(item.cover, item.title, 'sm')}
              <span class="rtext">
                <span class="name">{item.title}</span>
                <span class="meta">{item.authors.join(', ') || t('books.noAuthor')}{item.year ? ` · ${item.year}` : ''}</span>
                {#if item.inLibrary}<span class="have">{t('books.inLibrary')}</span>{/if}
              </span>
            </button>
          </li>
        {/each}
      </ul>
      {#if more}
        <button type="button" class="ghost wide" data-testid="books-search-more" disabled={searching} onclick={() => runSearch(page + 1)}>{t('books.searchMore')}</button>
      {/if}
    {:else if searched && !searching && !searchError}
      <p class="hint" data-testid="books-search-none">{t('books.searchNone')}</p>
    {/if}
    {#if results.length}<p class="attrib">{t('books.poweredBy')}</p>{/if}
    <button type="button" class="ghost wide" data-testid="books-manual" onclick={openManual}>{t('books.manualAdd')}</button>
  {:else if screen === 'pick' && picked}
    <div class="bsheet" data-testid="books-pick">
      <div class="pickhead">
        {@render cover(picked.cover, picked.title, 'lg')}
        <div>
          <h2>{picked.title}</h2>
          <p class="meta">{picked.authors.join(', ') || t('books.noAuthor')}</p>
          {#if picked.pageCount}<p class="meta">{t('books.pages', { n: picked.pageCount })}</p>{/if}
        </div>
      </div>
      {#if picked.description}<p class="desc">{picked.description}</p>{/if}
      {@render statusPicker()}
      {@render shelfPicker()}
      {#if picked.inLibrary}<p class="hint">{t('books.inLibrary')}</p>{/if}
      <div class="actions">
        <button type="button" class="primary" data-testid="books-pick-add" disabled={picked.inLibrary} onclick={addPicked}>{t('books.addToLibrary')}</button>
        <a class="ghost link" href={googleLink(picked.volumeId)} target="_blank" rel="noopener noreferrer">{t('books.viewOnGoogle')}</a>
      </div>
      <p class="attrib">{t('books.poweredBy')}</p>
    </div>
  {:else if screen === 'detail' || screen === 'manual'}
    <form class="bsheet" data-testid="books-form" data-keyboard-dialog onsubmit={(e) => { e.preventDefault(); saveForm(); }}>
      {#if editing?.volumeId}
        <div class="pickhead">
          {@render cover(editing.cover, editing.title, 'lg')}
          <div>
            <h2>{editing.title}</h2>
            <p class="meta">{editing.author || t('books.noAuthor')}</p>
            {#if editing.pageCount}<p class="meta">{t('books.pages', { n: editing.pageCount })}</p>{/if}
          </div>
        </div>
      {:else}
        <h2>{editing ? t('books.edit') : t('books.manualTitle')}</h2>
        <label>
          <span>{t('books.titleLabel')}</span>
          <input data-testid="books-title" bind:value={draftTitle} autocomplete="off" />
        </label>
        <label>
          <span>{t('books.authorLabel')} <em>{t('books.optional')}</em></span>
          <input data-testid="books-author" bind:value={draftAuthor} autocomplete="off" />
        </label>
      {/if}
      {@render statusPicker()}
      {@render shelfPicker()}
      {#if formError}<p class="err" role="alert" data-testid="books-form-error">{formError}</p>{/if}
      <div class="actions">
        <button type="submit" class="primary" data-testid="books-save">{t('books.save')}</button>
        <button type="button" class="ghost" data-testid="books-cancel" onclick={closeForm}>{t('books.cancel')}</button>
        {#if editing}
          <button type="button" class="danger" data-testid="books-delete" onclick={deleteBook}>{confirmDelete ? t('books.deleteConfirm') : t('books.delete')}</button>
        {/if}
      </div>
      {#if editing?.volumeId}
        <a class="ghost link wide" data-testid="books-google-link" href={googleLink(editing.volumeId)} target="_blank" rel="noopener noreferrer">{t('books.viewOnGoogle')}</a>
        <p class="attrib">{t('books.poweredBy')}</p>
      {/if}
    </form>
  {:else if screen === 'shelves'}
    <div class="bsheet" data-testid="books-shelves">
      <form class="newshelf" data-keyboard-dialog onsubmit={(e) => { e.preventDefault(); addShelf(); }}>
        <input data-testid="books-new-shelf" placeholder={t('books.newShelfPlaceholder')} aria-label={t('books.newShelfPlaceholder')} maxlength="40" bind:value={newShelfName} autocomplete="off" />
        <button type="submit" class="primary" data-testid="books-new-shelf-add">{t('books.newShelf')}</button>
      </form>
      {#if shelfError}<p class="err" role="alert">{shelfError}</p>{/if}
      {#if !shelves.length}<p class="hint">{t('books.noShelves')}</p>{/if}
      <ul class="shelflist">
        {#each shelves as shelf (shelf.id)}
          <li data-testid="books-shelf-row-{shelf.id}">
            {#if renameId === shelf.id}
              <input bind:value={renameValue} maxlength="40" aria-label={t('books.renameShelf')} />
              <button type="button" class="primary" onclick={saveRename}>{t('books.save')}</button>
            {:else}
              <span class="sname">{shelfName(shelf)} <em>{t('books.count', { n: books.filter((b) => b.shelves.includes(shelf.id)).length })}</em></span>
              <button type="button" class="ghost" onclick={() => startRename(shelf)}>{t('books.renameShelf')}</button>
              <button type="button" class="danger" onclick={() => deleteShelf(shelf.id)}>{confirmShelfDelete === shelf.id ? t('books.deleteConfirm') : t('books.delete')}</button>
            {/if}
          </li>
        {/each}
      </ul>
      <p class="hint">{t('books.shelfDeleteHint')}</p>
    </div>
  {/if}
</div>

<style>
  .lib {
    position: absolute;
    inset: 0;
    z-index: 6;
    display: flex;
    flex-direction: column;
    background: repeating-linear-gradient(0deg, var(--surface) 0 6px, var(--surface-2) 6px 7px);
    color: var(--text);
    padding: 12px 14px 24px;
    overflow: auto;
    overscroll-behavior-y: contain;
  }
  .top {
    display: grid;
    grid-template-columns: 44px 1fr auto;
    align-items: center;
    gap: 8px;
    background: var(--btn);
    color: var(--btn-ink);
    border-radius: 12px;
    padding: 8px 10px;
    margin-bottom: 12px;
  }
  .top h1 { margin: 0; font-size: 1.15rem; font-weight: 800; text-align: center; color: var(--btn-ink); }
  .ib, .chip, .primary, .ghost, .danger, .tab, .card, .result { font: inherit; cursor: pointer; }
  .ib {
    min-width: 44px;
    min-height: 44px;
    border: 0;
    border-radius: 10px;
    background: color-mix(in srgb, var(--btn-ink) 16%, transparent);
    color: var(--btn-ink);
    font-size: 1.2rem;
  }
  .ib.add { font-size: 0.9rem; font-weight: 800; padding: 0 12px; white-space: nowrap; }
  .spacer { min-width: 44px; }
  .tabs { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; margin-bottom: 10px; }
  .tab {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    min-height: 52px;
    border: 2px solid var(--border);
    border-radius: 12px;
    background: var(--books-paper);
    color: var(--text);
    font-size: 0.82rem;
    font-weight: 700;
    padding: 4px 2px;
  }
  .tab b { font-size: 1.05rem; }
  .tab.on { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
  .shelfbar { display: flex; gap: 8px; overflow-x: auto; padding-bottom: 6px; margin-bottom: 8px; scrollbar-width: none; }
  .chip {
    flex: none;
    border: 2px solid var(--border);
    background: var(--books-paper);
    color: var(--text);
    border-radius: var(--radius-pill, 999px);
    padding: 6px 12px;
    min-height: 40px;
    font-weight: 700;
    font-size: 0.9rem;
  }
  .chip.on { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
  .chip.ghosty { border-style: dashed; }
  .empty { margin: 28px 8px; text-align: center; line-height: 1.45; display: flex; flex-direction: column; gap: 14px; align-items: center; }
  .grid {
    list-style: none;
    margin: 0;
    padding: 10px 8px 14px;
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 14px 10px;
    border-radius: 12px;
    background: var(--books-paper);
  }
  .card {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 4px;
    width: 100%;
    border: 0;
    background: transparent;
    color: inherit;
    text-align: left;
    padding: 0;
  }
  .cover {
    position: relative;
    display: block;
    overflow: hidden;
    border-radius: 4px 8px 8px 4px;
    background: var(--books-cover-placeholder);
    box-shadow: inset 4px 0 0 color-mix(in srgb, var(--books-cover-ink) 25%, transparent), 0 3px 0 var(--wood);
  }
  .cover.md { width: 100%; aspect-ratio: 2 / 3; }
  .cover.sm { width: 56px; height: 84px; flex: none; }
  .cover.lg { width: 104px; height: 156px; flex: none; }
  .cover img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .ph {
    position: absolute;
    inset: 8px 6px;
    display: flex;
    align-items: center;
    justify-content: center;
    text-align: center;
    font-weight: 800;
    font-size: 0.78rem;
    line-height: 1.25;
    color: var(--books-cover-ink);
    overflow: hidden;
    word-break: break-word;
  }
  .cover.sm .ph { font-size: 0.55rem; inset: 4px; }
  .name { font-weight: 800; font-size: 0.92rem; line-height: 1.25; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .meta { font-size: 0.78rem; color: var(--text-muted); overflow: hidden; text-overflow: ellipsis; }
  .card .meta { white-space: nowrap; }
  .badge { align-self: flex-start; font-size: 0.72rem; font-weight: 800; border-radius: 999px; padding: 2px 8px; background: var(--surface-2); color: var(--text); border: 1px solid var(--border); }
  .badge.finished { background: var(--success); color: var(--accent-ink); border-color: var(--success); }
  .bar { display: block; height: 7px; border-radius: 99px; background: color-mix(in srgb, var(--border) 22%, transparent); overflow: hidden; }
  .fill { display: block; height: 100%; background: var(--accent); }
  .searchbox { display: flex; gap: 8px; }
  .searchbox input { flex: 1; min-width: 0; }
  .hint { margin: 8px 2px; font-size: 0.85rem; color: var(--text-muted); }
  .attrib { margin: 6px 2px 10px; font-size: 0.75rem; color: var(--text-muted); text-align: right; }
  .results { list-style: none; margin: 6px 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
  .result {
    display: flex;
    gap: 12px;
    width: 100%;
    text-align: left;
    border: 2px solid var(--border);
    border-radius: 12px;
    background: var(--books-paper);
    color: inherit;
    padding: 8px;
  }
  .rtext { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
  .have { align-self: flex-start; font-size: 0.75rem; font-weight: 800; border-radius: 999px; padding: 2px 8px; background: var(--success); color: var(--accent-ink); }
  .bsheet {
    display: flex;
    flex-direction: column;
    gap: 12px;
    background: var(--books-paper);
    border: 6px solid var(--border);
    border-radius: 14px;
    padding: 14px;
  }
  .bsheet h2 { margin: 0; font-size: 1.1rem; line-height: 1.3; }
  .pickhead { display: flex; gap: 14px; align-items: flex-start; }
  .pickhead .meta { margin: 4px 0 0; }
  .desc { margin: 0; font-size: 0.85rem; line-height: 1.45; display: -webkit-box; -webkit-line-clamp: 4; line-clamp: 4; -webkit-box-orient: vertical; overflow: hidden; }
  label, fieldset { display: flex; flex-direction: column; gap: 6px; border: 0; margin: 0; padding: 0; }
  legend, label span { font-weight: 700; margin-bottom: 4px; }
  em { font-style: normal; font-weight: 400; color: var(--text-muted); }
  input {
    font: inherit;
    padding: 10px 12px;
    border: 2px solid var(--border);
    border-radius: 10px;
    background: var(--surface-2);
    color: var(--text);
    min-height: 44px;
  }
  input:disabled { background: var(--books-paper-disabled); }
  .row-chips, .actions, .progress { display: flex; flex-wrap: wrap; gap: 8px; }
  .progress label { flex: 1 1 110px; }
  .primary, .ghost, .danger { min-height: 44px; border-radius: 10px; padding: 0 16px; font-weight: 800; }
  .primary { border: 0; background: var(--accent); color: var(--accent-ink); }
  .primary:disabled { opacity: 0.5; }
  .ghost { border: 2px solid var(--border); background: transparent; color: var(--text); }
  .link { display: inline-flex; align-items: center; justify-content: center; text-decoration: none; }
  .wide { width: 100%; margin-top: 8px; }
  .danger { border: 2px solid var(--danger); background: var(--surface-2); color: var(--danger); margin-left: auto; }
  .err { margin: 6px 2px; color: var(--danger); font-weight: 700; }
  .newshelf { display: flex; gap: 8px; }
  .newshelf input { flex: 1; min-width: 0; }
  .shelflist { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
  .shelflist li { display: flex; gap: 8px; align-items: center; border-bottom: 1px solid color-mix(in srgb, var(--border) 30%, transparent); padding-bottom: 8px; }
  .shelflist li input { flex: 1; min-width: 0; }
  .sname { flex: 1; font-weight: 800; }
  .shelflist .danger { margin-left: 0; }
  @media (min-width: 900px) {
    .lib { padding: 24px 18%; }
    .grid { grid-template-columns: repeat(5, minmax(0, 1fr)); }
  }
</style>
