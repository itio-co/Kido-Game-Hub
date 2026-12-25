<script lang="ts">
  import { onMount } from 'svelte';
  import { t } from '../../lib/i18n';
  import { normalizeRoomCode, CHALLENGE_ALPHABET, normalizeChallengeCode } from './codes';
  import { fetchShare } from './client';
  import { fetchChallengeRoom } from './challengeRoom';

  let { onClose, onJoin }: { onClose: () => void; onJoin: (code: string) => void } = $props();

  let draft = $state('');
  let error = $state('');
  let busy = $state(false);
  let input = $state<HTMLInputElement | undefined>(undefined);
  onMount(() => input?.focus());

  const chars = $derived(Array.from({ length: 6 }, (_, i) => draft[i] ?? ''));

  function onInput(e: Event): void {
    // Crockford: lookalikes map back (O->0, I/L->1) so a typed Challenge Room code never trips on them.
    const raw = (e.target as HTMLInputElement).value.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
    draft = [...raw].filter((c) => CHALLENGE_ALPHABET.includes(c)).slice(0, 6).join('');
    error = '';
  }

  async function submit(): Promise<void> {
    const code = normalizeRoomCode(draft);
    const challengeCode = normalizeChallengeCode(draft);
    if (!code && !challengeCode) { error = t('share.room.badCode'); return; }
    busy = true;
    error = '';
    try {
      // Legacy share rooms first (their alphabet has no 0/1), then Challenge Room codes (/never/c/XXXXXX).
      const got = code ? await fetchShare(code) : null;
      if (!got && challengeCode && (await fetchChallengeRoom(challengeCode))) {
        const base = document.querySelector('meta[name="nes-app-base"]')?.getAttribute('content') || '/never';
        location.assign(`${base.replace(/\/+$/, '')}/c/${challengeCode}`);
        return;
      }
      if (!got || !code) { error = t('share.room.missing'); return; }
      onJoin(got.roomCode || code);
    } finally {
      busy = false;
    }
  }

  function onKey(e: KeyboardEvent): void {
    if (e.key === 'Escape') onClose();
    if (e.key === 'Enter') void submit();
  }
</script>

<svelte:window onkeydown={onKey} />

<div class="scrim" role="presentation" onclick={onClose} onkeydown={onKey} data-testid="join-room">
  <div class="card" role="dialog" aria-labelledby="join-room-title" tabindex="-1" onclick={(e) => e.stopPropagation()}>
    <h2 id="join-room-title">{t('share.room.joinTitle')}</h2>
    <p class="hint">{t('share.room.joinHint')}</p>
    <label class="boxes">
      <span class="sr">{t('share.room.code')}</span>
      {#each chars as ch, i (i)}
        <i class:on={draft.length === i || (draft.length === 6 && i === 5)}>{ch}</i>
      {/each}
      <input
        bind:this={input}
        value={draft}
        oninput={onInput}
        maxlength="6"
        autocomplete="off"
        autocapitalize="characters"
        spellcheck="false"
        inputmode="text"
        data-testid="join-room-code"
        aria-label={t('share.room.code')}
      />
    </label>
    {#if error}<p class="err">{error}</p>{/if}
    <button type="button" class="go" data-testid="join-room-go" disabled={busy || draft.length !== 6} onclick={() => void submit()}>{t('share.room.join')}</button>
    <button type="button" class="ghost" onclick={onClose}>{t('share.room.cancel')}</button>
    <p class="fine">{t('share.room.joinNote')}</p>
  </div>
</div>

<style>
  .scrim {
    position: fixed; inset: 0; z-index: 80;
    display: grid; place-items: center;
    padding: 16px;
    background: var(--scrim);
  }
  .card {
    width: min(100%, 360px);
    max-height: 100%;
    overflow: auto;
    box-sizing: border-box;
    background: var(--sheet, var(--surface));
    color: var(--ink, var(--text));
    border: 2px solid var(--line, var(--border));
    border-radius: 20px;
    padding: 18px 16px 16px;
    text-align: center;
    box-shadow: 0 16px 40px color-mix(in srgb, var(--scrim) 80%, transparent);
  }
  h2 { margin: 0 0 4px; font-size: 1.15rem; color: var(--line, var(--accent)); }
  .hint { margin: 0 0 16px; color: var(--ink, var(--text-muted)); opacity: 0.85; line-height: 1.4; }
  .boxes {
    position: relative;
    display: flex; gap: 6px; justify-content: center;
    margin: 0 0 16px;
  }
  .boxes i {
    width: 42px; height: 52px;
    border: 2px solid var(--line, var(--border));
    border-radius: 12px;
    background: var(--paper, var(--surface-2));
    display: grid; place-items: center;
    font-size: 1.3rem; font-weight: 800; font-style: normal;
  }
  .boxes i.on { border-color: var(--accent, var(--accent)); box-shadow: inset 0 0 0 1px var(--accent, var(--accent)); }
  .boxes input {
    position: absolute; inset: 0;
    opacity: 0.02;
    width: 100%; height: 100%;
    border: 0; background: transparent;
    color: transparent; caret-color: transparent;
    font-size: 1.5rem; letter-spacing: 2.4em;
  }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
  .err { color: var(--danger); margin: 0 0 8px; }
  .fine { margin: 12px 0 0; font-size: 0.75rem; color: var(--ink); opacity: 0.65; line-height: 1.4; }
  button { width: 100%; min-height: 44px; border-radius: 999px; font: inherit; font-weight: 800; margin-top: 8px; }
  .go { border: 0; background: var(--accent, var(--accent)); color: var(--accent-ink, var(--accent-ink)); }
  .go:disabled { opacity: 0.5; }
  .ghost { border: 2px solid var(--line, var(--border)); background: transparent; color: var(--ink, var(--text)); }
  /* When the visible viewport is shorter than the card (keyboard + landscape), drop
     secondary copy and tighten padding so the code boxes and actions still fit. */
  .card:global([data-keyboard-lifted="scroll"]) { padding: 10px 12px 12px; }
  .card:global([data-keyboard-lifted="scroll"]) .hint,
  .card:global([data-keyboard-lifted="scroll"]) .fine { display: none; }
  .card:global([data-keyboard-lifted="scroll"]) .boxes { margin: 0 0 8px; }
  .card:global([data-keyboard-lifted="scroll"]) button { margin-top: 4px; min-height: 40px; }
</style>
