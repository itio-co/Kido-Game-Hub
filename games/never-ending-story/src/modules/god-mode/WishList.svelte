<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import type { KidoActionEvent } from '@itio/kido-ui';
  import { playerAuthHeaders } from '../../lib/cloudSync';
  import { t } from '../../lib/i18n';
  import { short } from '../god/api';
  import { readPlayerId } from '../../lib/playerId';
  import { createNesKidoEngine, NesKidoRenderer } from '../kido-ui-bridge';
  import {
    fetchWishPage,
    fetchWishThread,
    postWishMessage,
    toggleWishReaction,
    WISH_CHAT_EMOJIS,
    WISH_CHAT_MAX_TEXT,
    type WishChatMessage,
    deleteWish,
    fetchWishShotUrl,
    resendWish,
    stampText,
    wishCopy,
    WISH_MAX_TITLE,
    type WishPage,
    type WishRow,
  } from './wish';
  import { canPullBack, partitionWishes } from './wishDraft';
  import wishListUiYaml from './screens/wish-list.ui.yaml?raw';
  import wishListSchemaYaml from './screens/wish-list.schema.yaml?raw';
  import wishDetailUiYaml from './screens/wish-detail.ui.yaml?raw';
  import wishDetailSchemaYaml from './screens/wish-detail.schema.yaml?raw';

  let { onClose, onMakeWish }: { onClose?: () => void; onMakeWish?: () => void } = $props();

  let loading = $state(true);
  let failure = $state(false);
  let pack = $state<WishPage>({ wishes: [], total: 0, page: 1, pageSize: 200 });
  let open = $state<WishRow | null>(null);
  let zoom = $state<string | null>(null);
  let thumbs = $state<Record<string, string>>({});
  /** Blob URLs of images 1.. of the open wish (image 0 is in `thumbs`). */
  let extras = $state<string[]>([]);

  /** Each of the two groups folds away on its header. */
  let folded = $state({ yours: false, comeTrue: false });
  /** Pull-back of an own, still undecided wish: editing its text, confirming a delete, or waiting on the server. */
  let editing = $state(false);
  let titleDraft = $state('');
  let draft = $state('');
  let confirmDelete = $state(false);
  let busy = $state(false);
  let changeError = $state('');

  /** Wish #16: the Slack-like thread under the open wish. */
  let chatMessages = $state<WishChatMessage[]>([]);
  let chatSide = $state<'author' | 'god'>('author');
  let chatDraft = $state('');
  let chatLoading = $state(false);
  let chatBusy = $state(false);
  let chatError = $state('');
  let chatPicker = $state(false);
  let chatReactFor = $state<number | null>(null);
  let chatSeq = 0;

  const me = readPlayerId().playerId;
  const groups = $derived(partitionWishes(pack.wishes, me));
  const headers = () => playerAuthHeaders();

  function revokeAll(map: Record<string, string>): void {
    for (const url of Object.values(map)) URL.revokeObjectURL(url);
  }

  function closeDetail(): void {
    editing = false;
    confirmDelete = false;
    changeError = '';
    for (const url of extras) URL.revokeObjectURL(url);
    extras = [];
    open = null;
    chatSeq++;
    chatMessages = [];
    chatDraft = '';
    chatError = '';
    chatPicker = false;
    chatReactFor = null;
    chatBusy = false;
    chatLoading = false;
  }

  async function loadThread(id: string): Promise<void> {
    const seq = ++chatSeq;
    chatLoading = true;
    const r = await fetchWishThread(id, fetch, headers());
    if (seq !== chatSeq || open?.id !== id) return;
    chatLoading = false;
    if (!r.ok) {
      // An older Worker has no thread endpoint: keep the wish readable and say the thread is unavailable.
      chatError = t('god.wish.chat.err.' + r.failure);
      return;
    }
    chatMessages = r.thread.messages;
    chatSide = r.thread.side;
  }

  async function openWish(w: WishRow): Promise<void> {
    closeDetail();
    open = w;
    void loadThread(w.id);
    const rest = w.images.filter((i) => i.index > 0);
    const urls = await Promise.all(rest.map((i) => fetchWishShotUrl(location.origin + new URL(i.url, location.origin).pathname, fetch, headers())));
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
      const url = await fetchWishShotUrl(location.origin + path, fetch, headers());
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

  function startEdit(w: WishRow): void {
    const copy = wishCopy(w.wishTitle, w.text);
    titleDraft = copy.title;
    draft = copy.description;
    editing = true;
    confirmDelete = false;
    changeError = '';
  }

  function failureKey(err: string): string {
    return err === 'not-pending' || err === 'not-author' || err === 'not-found' ? 'god.wish.change.' + err : 'god.wish.err.' + err;
  }

  async function sendAgain(w: WishRow): Promise<void> {
    busy = true;
    changeError = '';
    const r = await resendWish(w.id, draft, titleDraft, fetch, headers());
    busy = false;
    if (!r.ok) { changeError = t(failureKey(r.failure)); return; }
    await load(1);
  }

  async function remove(w: WishRow): Promise<void> {
    busy = true;
    changeError = '';
    const r = await deleteWish(w.id, fetch, headers());
    busy = false;
    if (!r.ok) { changeError = t(failureKey(r.failure)); confirmDelete = false; return; }
    await load(1);
  }

  function roleLabel(role: string | null): string {
    if (role === 'god' || role === 'super_god' || role === 'a_god' || role === 'player') return t('god.role.' + role);
    return '';
  }

  function sender(w: WishRow): string {
    if (w.playerId) return short(w.playerId);
    return t('god.wish.senderAdmin');
  }

  function toCardItem(w: WishRow) {
    const copy = wishCopy(w.wishTitle, w.text);
    return {
      id: w.id,
      number: w.number,
      text: copy.title || copy.description,
      createdAt: w.createdAt,
      stamp: stampText(w.createdAt),
      statusLabel: t('god.wishes.status.' + w.status),
      releasedVersionText: w.releasedVersion ? t('god.wishes.version', { v: w.releasedVersion }) : undefined,
      sender: sender(w),
      role: w.role,
      roleLabel: w.playerId && roleLabel(w.role) ? roleLabel(w.role) : undefined,
      thumbUrl: thumbs[w.id],
      moreLabel: w.images.length > 1 ? t('god.wish.imageMore', { n: w.images.length - 1 }) : undefined,
      enlargeLabel: t('god.wish.enlarge'),
      inspectUrl: w.inspectUrl,
      inspectLabel: t('god.wish.inspectLink'),
    };
  }


  function chatAuthor(m: WishChatMessage): string {
    if (m.mine) return t('god.wish.chat.you');
    if (m.authorSide === 'god') return m.authorName ? t('god.wish.chat.godNamed', { name: m.authorName }) : 'God';
    return m.authorName || t('god.wish.senderAdmin');
  }

  function chatFailure(failure: string): string {
    return t('god.wish.chat.err.' + failure);
  }

  async function sendChat(): Promise<void> {
    const w = open;
    const body = chatDraft.trim();
    if (!w || !body || chatBusy) return;
    chatBusy = true;
    chatError = '';
    const r = await postWishMessage(w.id, body, fetch, headers());
    if (open?.id !== w.id) return;
    chatBusy = false;
    if (!r.ok) { chatError = chatFailure(r.failure); return; }
    chatMessages = r.thread.messages;
    chatDraft = '';
    chatPicker = false;
  }

  async function reactChat(payload: unknown): Promise<void> {
    const w = open;
    const p = payload && typeof payload === 'object' ? (payload as { messageId?: unknown; emoji?: unknown }) : {};
    if (!w || typeof p.messageId !== 'number' || typeof p.emoji !== 'string' || chatBusy) return;
    chatBusy = true;
    chatError = '';
    const r = await toggleWishReaction(w.id, p.messageId, p.emoji, fetch, headers());
    if (open?.id !== w.id) return;
    chatBusy = false;
    chatReactFor = null;
    if (!r.ok) { chatError = chatFailure(r.failure); return; }
    chatMessages = r.thread.messages;
  }

  const lightboxData = $derived({
    src: zoom ?? '',
    alt: t('god.wish.shotAlt'),
    ariaLabel: t('god.wish.enlarge'),
    closeLabel: t('god.wish.closeShot'),
  });

  const listData = $derived.by(() => ({
    canMakeWish: Boolean(onMakeWish),
    viewState: loading ? 'loading' : failure ? 'error' : 'ready',
    yoursGroup: {
      key: 'yours',
      title: t('god.wish.yourWish'),
      emptyText: t('god.wish.yourEmpty'),
      folded: folded.yours,
      items: groups.yours.map(toCardItem),
    },
    comeTrueGroup: {
      key: 'come-true',
      title: t('god.wish.comeTrue'),
      emptyText: t('god.wish.comeTrueEmpty'),
      folded: folded.comeTrue,
      items: groups.comeTrue.map(toCardItem),
    },
    lightbox: lightboxData,
    labels: {
      makeAWish: t('god.wish.makeAWish'),
      loading: t('god.wish.listLoading'),
      error: t('god.wish.listError'),
      retry: t('god.wish.listRetry'),
    },
  }));

  function handleListAction(event: KidoActionEvent): void {
    switch (event.type) {
      case 'makeWish':
        onMakeWish?.();
        break;
      case 'retryLoad':
        void load(1);
        break;
      case 'toggleGroup':
        if (event.payload === 'yours') folded = { ...folded, yours: !folded.yours };
        else if (event.payload === 'come-true') folded = { ...folded, comeTrue: !folded.comeTrue };
        break;
      case 'openWish': {
        const id = typeof event.payload === 'string' ? event.payload : '';
        const found = pack.wishes.find((w) => w.id === id);
        if (found) void openWish(found);
        break;
      }
      case 'zoomImage':
        if (typeof event.payload === 'string') zoom = event.payload;
        break;
      case 'closeLightbox':
        zoom = null;
        break;
    }
  }

  const listEngine = createNesKidoEngine({
    uiSchema: wishListUiYaml,
    dataSchema: wishListSchemaYaml,
    data: {
      canMakeWish: false,
      viewState: 'loading',
      yoursGroup: { key: 'yours', title: '', emptyText: '', folded: false, items: [] },
      comeTrueGroup: { key: 'come-true', title: '', emptyText: '', folded: false, items: [] },
      lightbox: { src: '' },
      labels: {},
    },
    onAction: handleListAction,
  });

  $effect.pre(() => {
    listEngine.setData(listData);
  });

  const detailData = $derived.by(() => {
    const w = open;
    const pullable = w ? canPullBack(w, me) : false;
    const copy = wishCopy(w?.wishTitle, w?.text ?? '');
    const screenText = w && (w.title || w.screen)
      ? (w.title || w.screen) + (w.appVersion ? ' · v' + w.appVersion : '')
      : '';
    return {
      text: copy.description,
      detailSubject: copy.title,
      showDetailSubject: !editing && copy.title.length > 0,
      showDetailText: !editing && copy.description.length > 0,
      editing,
      showDeleteConfirm: pullable && confirmDelete,
      showPullBackActions: pullable && !confirmDelete && !editing,
      hasChangeError: pullable && Boolean(changeError),
      changeError,
      hasScreenMeta: Boolean(screenText),
      screenMeta: screenText,
      hasStoryMeta: Boolean(w?.storyId),
      storyMeta: w?.storyId ? t('god.wishes.story', { id: w.storyId }) : '',
      hasVersionMeta: Boolean(w?.releasedVersion),
      versionMeta: w?.releasedVersion ? t('god.wishes.version', { v: w.releasedVersion }) : '',
      editTitle: {
        value: titleDraft,
        label: t('god.wish.wishTitle'),
        placeholder: t('god.wish.wishTitlePlaceholder'),
        maxLength: WISH_MAX_TITLE,
        disabled: busy,
        ariaLabel: t('god.wish.wishTitle'),
      },
      editField: {
        value: draft,
        label: t('god.wish.description'),
        rows: 6,
        maxLength: 2000,
        disabled: busy,
        ariaLabel: t('god.wish.editLabel'),
      },
      editActions: [
        {
          id: 'send',
          label: busy ? t('god.wish.sending') : t('god.wish.resend'),
          variant: 'primary',
          action: 'resendWish',
          disabled: busy || (!draft.trim() && !titleDraft.trim()),
          testid: 'wish-edit-send',
        },
        {
          id: 'cancel',
          label: t('god.wish.cancel'),
          variant: 'secondary',
          action: 'cancelEdit',
          disabled: busy,
          testid: 'wish-edit-cancel',
        },
      ],
      deleteConfirmActions: [
        {
          id: 'yes',
          label: t('god.wish.deleteYes'),
          variant: 'primary',
          action: 'confirmDeleteYes',
          disabled: busy,
          testid: 'wish-delete-yes',
        },
        {
          id: 'no',
          label: t('god.wish.cancel'),
          variant: 'secondary',
          action: 'confirmDeleteNo',
          disabled: busy,
          testid: 'wish-delete-no',
        },
      ],
      pullBackActions: [
        {
          id: 'pull-back',
          label: t('god.wish.pullBack'),
          variant: 'secondary',
          action: 'startEdit',
          testid: 'wish-pull-back',
        },
        {
          id: 'delete',
          label: t('god.wish.delete'),
          variant: 'secondary',
          action: 'promptDelete',
          testid: 'wish-delete',
        },
      ],
      lightbox: lightboxData,
      showThread: !editing,
      thread: {
        messages: chatMessages.map((m) => ({
          id: m.id,
          body: m.body,
          stamp: stampText(m.createdAt),
          author: chatAuthor(m),
          side: m.authorSide,
          mine: m.mine,
          reactions: m.reactions.map((r) => ({ emoji: r.emoji, count: r.count, mine: r.mine })),
        })),
        emojis: WISH_CHAT_EMOJIS,
        draft: chatDraft,
        maxLength: WISH_CHAT_MAX_TEXT,
        busy: chatBusy,
        loading: chatLoading,
        pickerOpen: chatPicker,
        reactFor: chatReactFor,
        error: chatError,
        side: chatSide,
        labels: {
          title: t('god.wish.chat.title'),
          empty: t('god.wish.chat.empty'),
          loading: t('god.wish.chat.loading'),
          placeholder: t('god.wish.chat.placeholder'),
          send: t('god.wish.chat.send'),
          sending: t('god.wish.chat.sending'),
          emoji: t('god.wish.chat.emoji'),
          react: t('god.wish.chat.react'),
          addReaction: t('god.wish.chat.addReaction'),
        },
      },
      labels: {
        deleteConfirm: t('god.wish.deleteConfirm'),
      },
    };
  });

  function handleDetailAction(event: KidoActionEvent): void {
    const w = open;
    switch (event.type) {
      case 'setEditTitle':
        if (typeof event.payload === 'string') titleDraft = event.payload.replace(/[\r\n]/g, ' ').slice(0, WISH_MAX_TITLE);
        break;
      case 'setEditText':
        if (typeof event.payload === 'string') draft = event.payload;
        break;
      case 'startEdit':
        if (w) startEdit(w);
        break;
      case 'resendWish':
        if (w) void sendAgain(w);
        break;
      case 'cancelEdit':
        editing = false;
        changeError = '';
        break;
      case 'promptDelete':
        confirmDelete = true;
        changeError = '';
        break;
      case 'confirmDeleteYes':
        if (w) void remove(w);
        break;
      case 'confirmDeleteNo':
        confirmDelete = false;
        break;
      case 'closeLightbox':
        zoom = null;
        break;
      case 'setChatDraft':
        if (typeof event.payload === 'string') chatDraft = [...event.payload].slice(0, WISH_CHAT_MAX_TEXT).join('');
        break;
      case 'sendChat':
        void sendChat();
        break;
      case 'toggleChatPicker':
        chatPicker = !chatPicker;
        break;
      case 'insertChatEmoji':
        if (typeof event.payload === 'string' && WISH_CHAT_EMOJIS.includes(event.payload)) {
          chatDraft = [...(chatDraft + event.payload)].slice(0, WISH_CHAT_MAX_TEXT).join('');
        }
        break;
      case 'toggleReactionPicker':
        chatReactFor = typeof event.payload === 'number' && chatReactFor !== event.payload ? event.payload : null;
        break;
      case 'toggleChatReaction':
        void reactChat(event.payload);
        break;
    }
  }

  const detailEngine = createNesKidoEngine({
    uiSchema: wishDetailUiYaml,
    dataSchema: wishDetailSchemaYaml,
    data: {
      text: '',
      detailSubject: '',
      showDetailSubject: false,
      showDetailText: false,
      editing: false,
      showDeleteConfirm: false,
      showPullBackActions: false,
      hasChangeError: false,
      hasScreenMeta: false,
      hasStoryMeta: false,
      hasVersionMeta: false,
      editTitle: {},
      editField: {},
      editActions: [],
      deleteConfirmActions: [],
      pullBackActions: [],
      lightbox: { src: '' },
      showThread: true,
      thread: {},
      labels: {},
    },
    onAction: handleDetailAction,
  });

  $effect.pre(() => {
    detailEngine.setData(detailData);
  });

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
      {#if onClose && !open}
        <button type="button" data-testid="wish-list-close" onclick={onClose}>{t('god.float.close')}</button>
      {/if}
    </header>

    {#if open}
      {@const w = open}
      <article class="detail" data-testid="wish-detail" data-id={w.id}>
        <div class="meta-row">
          <span class="when">{#if w.number != null}<b class="wno" data-testid="wish-detail-number">#{w.number}</b>{/if}<time datetime={w.createdAt} data-testid="wish-detail-date">{stampText(w.createdAt)}</time></span>
          <span class="badge wstat" data-testid="wish-detail-status">{t('god.wishes.status.' + w.status)}</span>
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

        <NesKidoRenderer engine={detailEngine} testid="wish-detail-kido" />

        {#if w.inspectUrl}
          <p class="meta"><a href={w.inspectUrl} data-testid="wish-detail-link" target="_blank" rel="noopener">{t('god.wish.inspectLink')}</a></p>
        {/if}
      </article>
    {:else}
      <NesKidoRenderer engine={listEngine} testid="wish-list-kido" />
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
    gap: 10px;
  }
  header {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  h2 {
    margin: 0;
    font-size: 16px;
    flex: 1;
  }
  header button {
    font: inherit;
    font-size: 13px;
    font-weight: 700;
    padding: 6px 10px;
    border-radius: 10px;
    border: 1px solid color-mix(in srgb, var(--foam) 35%, transparent);
    background: var(--surface-2);
    color: var(--text);
    cursor: pointer;
  }
  .list :global(.wl-make) {
    width: 100%;
    padding: 10px 14px;
    border-radius: 12px;
    border: 0;
    background: var(--accent);
    color: var(--accent-ink);
    font: inherit;
    font-weight: 800;
    cursor: pointer;
  }
  .list :global(.wl-groups) {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .list :global(.wl-meta),
  .list :global(.wd-meta),
  .meta {
    margin: 0;
    font-size: 12px;
    opacity: 0.78;
  }
  .list :global(.wl-err),
  .list :global(.wd-err) {
    margin: 0;
    font-size: 13px;
    color: var(--danger);
    font-weight: 700;
  }
  .list :global(.wd-body),
  .list :global(.wd-subject) {
    margin: 0;
    white-space: pre-wrap;
    word-break: break-word;
  }
  .list :global(.wd-subject) {
    font-size: 18px;
    font-weight: 800;
    color: var(--text);
  }
  .meta-row {
    display: flex;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
  }
  .when {
    display: inline-flex;
    align-items: baseline;
    min-width: 0;
  }
  time {
    font-size: 11px;
    opacity: 0.8;
  }
  .wno {
    font-size: 12px;
    font-weight: 800;
    color: var(--cyan, var(--accent));
    letter-spacing: 0.02em;
    margin-right: 4px;
  }
  .badge {
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 0.04em;
    padding: 2px 8px;
    border-radius: 999px;
    background: var(--surface);
    color: var(--text);
  }
  .badge.wstat {
    color: var(--cyan, var(--accent));
    border: 1px solid var(--cyan, var(--border));
  }
  .from {
    margin: 0;
    font-size: 12px;
    opacity: 0.85;
  }
  .role {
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
  .role[data-role="super_god"],
  .role[data-role="a_god"] {
    background: var(--surface);
    color: var(--text);
  }
  .detail {
    display: flex;
    flex-direction: column;
    gap: 10px;
    overflow: auto;
    flex: 1;
    min-height: 0;
  }
  .shot {
    padding: 0;
    background: transparent;
    border: 0;
    cursor: pointer;
  }
  .shot img {
    width: 72px;
    border-radius: 8px;
    display: block;
  }
  .shot.big {
    align-self: flex-start;
  }
  .shot.big img {
    width: 120px;
  }
  .gallery {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
  .noshot {
    font-size: 12px;
    opacity: 0.7;
  }
  a {
    color: var(--cyan, var(--text));
  }
</style>
