<script lang="ts">
  import type { KidoAdapterRenderContext, KidoResolvedNode } from '@itio/kido-ui';

  interface Props {
    node: KidoResolvedNode;
    context: KidoAdapterRenderContext;
    colSpanStyle?: string;
  }

  let { node, context, colSpanStyle }: Props = $props();

  type Reaction = { emoji: string; count: number; mine: boolean };
  type Message = {
    id: number;
    body: string;
    stamp: string;
    author: string;
    side: 'author' | 'god';
    mine: boolean;
    reactions: Reaction[];
  };

  const data = $derived(
    node.value && typeof node.value === 'object' && !Array.isArray(node.value)
      ? (node.value as Record<string, unknown>)
      : {}
  );
  const labels = $derived((data.labels && typeof data.labels === 'object' ? data.labels : {}) as Record<string, string>);
  const messages = $derived(Array.isArray(data.messages) ? (data.messages as Message[]) : []);
  const emojis = $derived(Array.isArray(data.emojis) ? (data.emojis as string[]) : []);
  const draft = $derived(typeof data.draft === 'string' ? data.draft : '');
  const maxLength = $derived(typeof data.maxLength === 'number' ? data.maxLength : 1000);
  const busy = $derived(Boolean(data.busy));
  const loading = $derived(Boolean(data.loading));
  const pickerOpen = $derived(Boolean(data.pickerOpen));
  const error = $derived(typeof data.error === 'string' ? data.error : '');
  const reactFor = $derived(typeof data.reactFor === 'number' ? data.reactFor : null);

  const action = (name: string, fallback: string) => (typeof node.props[name] === 'string' ? String(node.props[name]) : fallback);

  function dispatch(type: string, payload?: unknown) {
    if (node.disabled) return;
    context.dispatch({ type, nodeId: node.id, component: node.component, payload });
  }

  function onInput(event: Event) {
    dispatch(action('inputAction', 'setChatDraft'), (event.currentTarget as HTMLTextAreaElement).value);
  }

  function onKey(event: KeyboardEvent) {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && draft.trim() && !busy) {
      event.preventDefault();
      dispatch(action('sendAction', 'sendChat'));
    }
  }
</script>

<section class="nkb-thread" data-kido-id={node.id} data-testid="wish-chat" style={colSpanStyle} aria-label={labels.title}>
  <h3 class="nkb-thread-title">
    <span aria-hidden="true">💬</span> {labels.title}
    {#if messages.length > 0}<span class="nkb-thread-count" data-testid="wish-chat-count">{messages.length}</span>{/if}
  </h3>

  {#if loading && messages.length === 0}
    <p class="nkb-thread-note" data-testid="wish-chat-loading">{labels.loading}</p>
  {:else if messages.length === 0}
    <p class="nkb-thread-note" data-testid="wish-chat-empty">{labels.empty}</p>
  {:else}
    <ol class="nkb-thread-list" data-testid="wish-chat-list">
      {#each messages as m (m.id)}
        <li class="nkb-msg" class:nkb-msg-mine={m.mine} data-testid="wish-chat-message" data-side={m.side} data-id={m.id}>
          <div class="nkb-msg-head">
            <span class="nkb-msg-avatar" aria-hidden="true">{m.side === 'god' ? '🌟' : '🙂'}</span>
            <b class="nkb-msg-author">{m.author}</b>
            {#if m.side === 'god'}<span class="nkb-msg-badge">God</span>{/if}
            <time class="nkb-msg-time">{m.stamp}</time>
          </div>
          <p class="nkb-msg-body">{m.body}</p>
          <div class="nkb-msg-reactions">
            {#each m.reactions as r (r.emoji)}
              <button
                type="button"
                class="nkb-react"
                class:nkb-react-mine={r.mine}
                aria-pressed={r.mine}
                aria-label={labels.react + ' ' + r.emoji}
                data-testid="wish-chat-reaction"
                disabled={busy}
                onclick={() => dispatch(action('reactAction', 'toggleChatReaction'), { messageId: m.id, emoji: r.emoji })}
              >{r.emoji} <span>{r.count}</span></button>
            {/each}
            <button
              type="button"
              class="nkb-react nkb-react-add"
              aria-label={labels.addReaction}
              aria-expanded={reactFor === m.id}
              data-testid="wish-chat-react-add"
              disabled={busy}
              onclick={() => dispatch(action('reactPickerAction', 'toggleReactionPicker'), m.id)}
            >☺+</button>
          </div>
          {#if reactFor === m.id}
            <div class="nkb-emoji-row" role="group" aria-label={labels.addReaction} data-testid="wish-chat-react-picker">
              {#each emojis as e (e)}
                <button type="button" class="nkb-emoji" data-testid="wish-chat-react-emoji" disabled={busy}
                  onclick={() => dispatch(action('reactAction', 'toggleChatReaction'), { messageId: m.id, emoji: e })}>{e}</button>
              {/each}
            </div>
          {/if}
        </li>
      {/each}
    </ol>
  {/if}

  <div class="nkb-composer">
    <textarea
      class="nkb-composer-input"
      data-testid="wish-chat-input"
      rows="2"
      maxlength={maxLength}
      placeholder={labels.placeholder}
      aria-label={labels.placeholder}
      value={draft}
      disabled={busy}
      oninput={onInput}
      onkeydown={onKey}
    ></textarea>
    <div class="nkb-composer-bar">
      <button
        type="button"
        class="nkb-composer-emoji"
        data-testid="wish-chat-emoji"
        aria-label={labels.emoji}
        aria-expanded={pickerOpen}
        disabled={busy}
        onclick={() => dispatch(action('pickerAction', 'toggleChatPicker'))}
      >😊</button>
      <span class="nkb-composer-count">{[...draft].length}/{maxLength}</span>
      <button
        type="button"
        class="nkb-composer-send"
        data-testid="wish-chat-send"
        disabled={busy || !draft.trim()}
        onclick={() => dispatch(action('sendAction', 'sendChat'))}
      >{busy ? labels.sending : labels.send}</button>
    </div>
    {#if pickerOpen}
      <div class="nkb-emoji-row" role="group" aria-label={labels.emoji} data-testid="wish-chat-emoji-picker">
        {#each emojis as e (e)}
          <button type="button" class="nkb-emoji" data-testid="wish-chat-emoji-option" disabled={busy}
            onclick={() => dispatch(action('insertAction', 'insertChatEmoji'), e)}>{e}</button>
        {/each}
      </div>
    {/if}
    {#if error}
      <p class="nkb-thread-err" role="alert" data-testid="wish-chat-error">{error}</p>
    {/if}
  </div>
</section>

<style>
  .nkb-thread {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-top: 6px;
    padding-top: 10px;
    border-top: 1px solid color-mix(in srgb, var(--foam) 30%, transparent);
    color: var(--text);
  }
  .nkb-thread-title {
    margin: 0;
    font-size: 14px;
    font-weight: 800;
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .nkb-thread-count {
    font-size: 11px;
    padding: 1px 7px;
    border-radius: 999px;
    background: var(--surface-2);
    border: 1px solid var(--border);
  }
  .nkb-thread-note {
    margin: 0;
    font-size: 12px;
    color: var(--text-muted, var(--text));
    opacity: 0.8;
  }
  .nkb-thread-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .nkb-msg {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 8px 10px;
    border-radius: 12px;
    background: var(--surface-2);
    border: 1px solid color-mix(in srgb, var(--foam) 25%, transparent);
  }
  .nkb-msg-mine {
    border-color: color-mix(in srgb, var(--accent) 55%, transparent);
  }
  .nkb-msg[data-side='god'] {
    background: color-mix(in srgb, var(--accent) 10%, var(--surface-2));
  }
  .nkb-msg-head {
    display: flex;
    align-items: baseline;
    gap: 6px;
    font-size: 12px;
    min-width: 0;
  }
  .nkb-msg-author {
    font-weight: 800;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .nkb-msg-badge {
    font-size: 10px;
    font-weight: 800;
    padding: 0 6px;
    border-radius: 999px;
    background: var(--accent);
    color: var(--accent-ink);
  }
  .nkb-msg-time {
    margin-left: auto;
    font-size: 10px;
    opacity: 0.7;
    white-space: nowrap;
  }
  .nkb-msg-body {
    margin: 0;
    font-size: 14px;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .nkb-msg-reactions {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .nkb-react {
    font: inherit;
    font-size: 13px;
    line-height: 1;
    padding: 4px 8px;
    border-radius: 999px;
    border: 1px solid var(--border);
    background: var(--surface);
    color: var(--text);
    cursor: pointer;
  }
  .nkb-react span {
    font-size: 11px;
    font-weight: 700;
  }
  .nkb-react-mine {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 18%, var(--surface));
  }
  .nkb-react-add {
    opacity: 0.8;
  }
  .nkb-emoji-row {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    padding: 6px;
    border-radius: 12px;
    background: var(--surface);
    border: 1px solid var(--border);
  }
  .nkb-emoji {
    font-size: 20px;
    line-height: 1;
    min-width: 40px;
    min-height: 40px;
    border-radius: 10px;
    border: 0;
    background: transparent;
    cursor: pointer;
  }
  .nkb-emoji:hover,
  .nkb-emoji:focus-visible {
    background: var(--surface-2);
  }
  .nkb-composer {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .nkb-composer-input {
    font: inherit;
    font-size: 14px;
    width: 100%;
    box-sizing: border-box;
    resize: vertical;
    padding: 8px 10px;
    border-radius: 12px;
    border: 1px solid color-mix(in srgb, var(--foam) 35%, transparent);
    background: var(--surface-2);
    color: var(--text);
  }
  .nkb-composer-input:focus {
    outline: none;
    border-color: var(--cyan, var(--accent));
  }
  .nkb-composer-bar {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .nkb-composer-emoji {
    font-size: 18px;
    min-width: 40px;
    min-height: 36px;
    border-radius: 10px;
    border: 1px solid var(--border);
    background: var(--surface-2);
    cursor: pointer;
  }
  .nkb-composer-count {
    font-size: 11px;
    opacity: 0.7;
    margin-right: auto;
  }
  .nkb-composer-send {
    font: inherit;
    font-size: 13px;
    font-weight: 800;
    padding: 8px 16px;
    border-radius: 999px;
    border: 0;
    background: var(--accent);
    color: var(--accent-ink);
    cursor: pointer;
  }
  .nkb-composer-send:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
  .nkb-thread-err {
    margin: 0;
    font-size: 13px;
    font-weight: 700;
    color: var(--danger);
  }
</style>
