<script lang="ts">
  import { t } from '../../lib/i18n';
  import { installDialogKeyboard } from '../minigame-core/dialogKeyboard';
  import {
    BOOK_STATUSES,
    PRESET_CATEGORIES,
    isPresetCategory,
    newBookId,
    parseBookmark,
    autoPercent,
    usedCategories,
    withProgress,
    type BookEntry,
    type BookStatus,
    type BookmarkState,
  } from './store.ts';

  let {
    library = { books: [] },
    onChange,
    onExit,
  }: {
    library?: BookmarkState;
    onChange: (next: BookmarkState) => void;
    onExit: () => void;
  } = $props();

  const books = $derived(parseBookmark(library).books);
  let filter = $state('all');
  let screen = $state<'list' | 'form'>('list');
  let editingId = $state<string | null>(null);
  let draftTitle = $state('');
  let draftAuthor = $state('');
  let draftCategory = $state<string>('fiction');
  let draftCustom = $state('');
  let draftStatus = $state<BookStatus>('want');
  let draftPercent = $state('');
  let draftPage = $state('');
  let draftTotal = $state('');
  let confirmDelete = $state(false);
  let formError = $state('');

  // Shared helper (idempotent; share also installs it). The form carries data-keyboard-dialog.
  $effect(() => installDialogKeyboard());

  const filters = $derived(usedCategories(books));
  const shown = $derived(filter === 'all' ? books : books.filter((book) => book.category === filter));
  const autoPct = $derived(autoPercent(numField(draftPage), numField(draftTotal)));
  const percentShown = $derived(autoPct !== undefined ? String(autoPct) : draftPercent);

  function catLabel(id: string): string {
    return isPresetCategory(id) ? t(`bookmark.cat.${id}`) : id;
  }

  function numField(raw: string): number | undefined {
    const n = Number(raw.trim());
    return raw.trim() && Number.isFinite(n) ? n : undefined;
  }

  function openAdd(): void {
    editingId = null;
    draftTitle = '';
    draftAuthor = '';
    draftCategory = 'fiction';
    draftCustom = '';
    draftStatus = 'want';
    draftPercent = '';
    draftPage = '';
    draftTotal = '';
    confirmDelete = false;
    formError = '';
    screen = 'form';
  }

  function openEdit(book: BookEntry): void {
    editingId = book.id;
    draftTitle = book.title;
    draftAuthor = book.author;
    if (isPresetCategory(book.category)) {
      draftCategory = book.category;
      draftCustom = '';
    } else {
      draftCategory = 'custom';
      draftCustom = book.category;
    }
    draftStatus = book.status;
    draftPercent = book.percent !== undefined ? String(book.percent) : '';
    draftPage = book.page !== undefined ? String(book.page) : '';
    draftTotal = book.totalPages !== undefined ? String(book.totalPages) : '';
    confirmDelete = false;
    formError = '';
    screen = 'form';
  }

  function closeForm(): void {
    screen = 'list';
    editingId = null;
    confirmDelete = false;
    formError = '';
  }

  function saveBook(): void {
    const title = draftTitle.trim();
    if (!title) {
      formError = t('bookmark.needTitle');
      return;
    }
    const category = draftCategory === 'custom' ? draftCustom.trim() : draftCategory;
    if (!category) {
      formError = t('bookmark.needCustomCategory');
      return;
    }
    const id = editingId ?? newBookId();
    const nextBook = withProgress({
      id,
      title,
      author: draftAuthor.trim(),
      category,
      status: draftStatus,
      percent: numField(draftPercent),
      page: numField(draftPage),
      totalPages: numField(draftTotal),
    });
    const booksNext = editingId ? books.map((book) => (book.id === id ? nextBook : book)) : [nextBook, ...books];
    onChange({ books: booksNext });
    if (filter !== 'all' && filter !== nextBook.category) filter = 'all';
    closeForm();
  }

  function deleteBook(): void {
    if (!editingId) return;
    if (!confirmDelete) {
      confirmDelete = true;
      return;
    }
    const id = editingId;
    onChange({ books: books.filter((book) => book.id !== id) });
    closeForm();
  }

  function pageLine(book: BookEntry): string {
    if (book.page && book.totalPages) return t('bookmark.pageOfTotal', { page: book.page, total: book.totalPages });
    if (book.page) return t('bookmark.pageOf', { page: book.page });
    return '';
  }
</script>

<div class="bm" data-testid="bookmark-game" data-gameplay>
  <header class="top">
    <button type="button" class="ib" data-testid="bookmark-exit" aria-label={t('bookmark.back')} onclick={onExit}>←</button>
    <h1>{t('bookmark.title')}</h1>
    {#if screen === 'list'}
      <button type="button" class="ib add" data-testid="bookmark-add" onclick={openAdd}>{t('bookmark.add')}</button>
    {:else}
      <span class="spacer"></span>
    {/if}
  </header>

  {#if screen === 'form'}
    <form
      class="form"
      data-testid="bookmark-form"
      data-keyboard-dialog
      onsubmit={(event) => {
        event.preventDefault();
        saveBook();
      }}
    >
      <h2>{editingId ? t('bookmark.edit') : t('bookmark.add')}</h2>
      <label>
        <span>{t('bookmark.titleLabel')}</span>
        <input data-testid="bookmark-title" bind:value={draftTitle} autocomplete="off" required />
      </label>
      <label>
        <span>{t('bookmark.authorLabel')} <em>{t('bookmark.authorOptional')}</em></span>
        <input data-testid="bookmark-author" bind:value={draftAuthor} autocomplete="off" />
      </label>
      <label>
        <span>{t('bookmark.categoryLabel')}</span>
        <select data-testid="bookmark-category" bind:value={draftCategory}>
          {#each PRESET_CATEGORIES as id (id)}
            <option value={id}>{catLabel(id)}</option>
          {/each}
          <option value="custom">{t('bookmark.categoryCustom')}</option>
        </select>
      </label>
      {#if draftCategory === 'custom'}
        <label>
          <span>{t('bookmark.categoryCustomLabel')}</span>
          <input data-testid="bookmark-category-custom" bind:value={draftCustom} autocomplete="off" />
        </label>
      {/if}
      <fieldset>
        <legend>{t('bookmark.statusLabel')}</legend>
        <div class="statuses">
          {#each BOOK_STATUSES as status (status)}
            <button
              type="button"
              class="chip"
              class:on={draftStatus === status}
              data-testid="bookmark-status-{status}"
              aria-pressed={draftStatus === status}
              onclick={() => (draftStatus = status)}
            >
              {t(`bookmark.status.${status}`)}
            </button>
          {/each}
        </div>
      </fieldset>
      {#if draftStatus === 'reading'}
        <div class="progress" data-testid="bookmark-reading-fields">
          <label>
            <span>{t('bookmark.pageLabel')}</span>
            <input data-testid="bookmark-page" inputmode="numeric" pattern="[0-9]*" bind:value={draftPage} />
          </label>
          <label>
            <span>{t('bookmark.totalLabel')} <em>{t('bookmark.totalOptional')}</em></span>
            <input data-testid="bookmark-total" inputmode="numeric" pattern="[0-9]*" bind:value={draftTotal} />
          </label>
          <label>
            <span>{t('bookmark.percentLabel')}</span>
            <input
              data-testid="bookmark-percent"
              inputmode="numeric"
              pattern="[0-9]*"
              value={percentShown}
              disabled={autoPct !== undefined}
              oninput={(event) => {
                draftPercent = event.currentTarget.value;
              }}
            />
          </label>
        </div>
      {/if}
      {#if formError}
        <p class="err" data-testid="bookmark-form-error" role="alert">{formError}</p>
      {/if}
      <div class="actions">
        <button type="submit" class="primary" data-testid="bookmark-save">{t('bookmark.save')}</button>
        <button type="button" class="ghost" data-testid="bookmark-cancel" onclick={closeForm}>{t('bookmark.cancel')}</button>
        {#if editingId}
          <button type="button" class="danger" data-testid="bookmark-delete" onclick={deleteBook}>
            {confirmDelete ? t('bookmark.deleteConfirm') : t('bookmark.delete')}
          </button>
        {/if}
      </div>
    </form>
  {:else}
    <div class="filters" role="tablist" aria-label={t('bookmark.categoryLabel')}>
      <button
        type="button"
        class="chip"
        class:on={filter === 'all'}
        data-testid="bookmark-filter-all"
        onclick={() => (filter = 'all')}
      >
        {t('bookmark.filterAll')}
      </button>
      {#each filters as id (id)}
        <button
          type="button"
          class="chip"
          class:on={filter === id}
          data-testid="bookmark-filter-{id}"
          onclick={() => (filter = id)}
        >
          {catLabel(id)}
        </button>
      {/each}
    </div>
    {#if shown.length === 0}
      <p class="empty" data-testid="bookmark-empty">{t('bookmark.empty')}</p>
    {:else}
      <ul class="list" data-testid="bookmark-list">
        {#each shown as book (book.id)}
          <li>
            <button type="button" class="row" data-testid="bookmark-item-{book.id}" onclick={() => openEdit(book)}>
              <span class="name">{book.title}</span>
              <span class="meta">
                {book.author || t('bookmark.noAuthor')}
                · {catLabel(book.category)}
                · {t(`bookmark.status.${book.status}`)}
              </span>
              {#if book.status === 'reading'}
                <span class="bar" data-testid="bookmark-progress-{book.id}">
                  <span class="fill" style="width:{book.percent ?? 0}%"></span>
                </span>
                <span class="prog">
                  {#if book.percent !== undefined}{t('bookmark.percentValue', { n: book.percent })}{/if}
                  {#if pageLine(book)}
                    {' · '}{pageLine(book)}
                  {/if}
                </span>
              {/if}
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  {/if}
</div>

<style>
  .bm {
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
    background: linear-gradient(90deg, var(--border), var(--border));
    color: var(--text);
    border-radius: 12px;
    padding: 8px 10px;
    margin-bottom: 12px;
  }
  .top h1 {
    margin: 0;
    font-size: 1.15rem;
    font-weight: 800;
    text-align: center;
  }
  .ib, .chip, .primary, .ghost, .danger {
    font: inherit;
    cursor: pointer;
  }
  .ib {
    min-width: 44px;
    min-height: 44px;
    border: 0;
    border-radius: 10px;
    background: color-mix(in srgb, var(--foam) 18%, transparent);
    color: var(--text);
    font-size: 1.2rem;
  }
  .ib.add {
    font-size: 0.85rem;
    font-weight: 700;
    padding: 0 10px;
    white-space: nowrap;
  }
  .spacer { min-width: 44px; }
  .filters {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 12px;
  }
  .chip {
    border: 2px solid var(--border);
    background: var(--bookmark-paper);
    color: var(--text);
    border-radius: 999px;
    padding: 6px 12px;
    font-weight: 700;
    font-size: 0.9rem;
  }
  .chip.on {
    background: var(--border);
    color: var(--text);
  }
  .empty {
    margin: 32px 8px;
    text-align: center;
    line-height: 1.45;
    font-size: var(--fs, 1rem);
  }
  .list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .row {
    display: flex;
    flex-direction: column;
    gap: 4px;
    width: 100%;
    text-align: left;
    border: 2px solid var(--border);
    border-radius: 12px;
    background: var(--bookmark-paper);
    color: inherit;
    padding: 12px;
  }
  .name { font-weight: 800; font-size: 1.05rem; }
  .meta, .prog { font-size: 0.85rem; opacity: 0.85; }
  .bar {
    display: block;
    height: 8px;
    border-radius: 99px;
    background: color-mix(in srgb, var(--border) 18%, transparent);
    overflow: hidden;
    margin-top: 4px;
  }
  .fill {
    display: block;
    height: 100%;
    background: var(--border);
  }
  .form {
    display: flex;
    flex-direction: column;
    gap: 12px;
    background: var(--bookmark-paper);
    border: 8px solid var(--border);
    border-radius: 14px;
    padding: 14px;
  }
  .form h2 { margin: 0; font-size: 1.1rem; }
  label, fieldset { display: flex; flex-direction: column; gap: 6px; border: 0; margin: 0; padding: 0; }
  legend, label span { font-weight: 700; }
  em { font-style: normal; font-weight: 400; opacity: 0.7; }
  input, select {
    font: inherit;
    padding: 10px 12px;
    border: 2px solid var(--border);
    border-radius: 10px;
    background: var(--surface-2);
    color: inherit;
    min-height: 44px;
  }
  input:disabled { background: var(--bookmark-paper-disabled); }
  .statuses, .actions, .progress { display: flex; flex-wrap: wrap; gap: 8px; }
  .progress label { flex: 1 1 120px; }
  .primary, .ghost, .danger {
    min-height: 44px;
    border-radius: 10px;
    padding: 0 16px;
    font-weight: 800;
  }
  .primary { border: 0; background: var(--border); color: var(--text); }
  .ghost { border: 2px solid var(--border); background: transparent; color: var(--text); }
  .danger { border: 2px solid var(--danger); background: var(--surface-2); color: var(--danger); margin-left: auto; }
  .err { margin: 0; color: var(--danger); font-weight: 700; }
  @media (min-width: 900px) {
    .bm { padding: 24px 18%; }
  }
</style>
