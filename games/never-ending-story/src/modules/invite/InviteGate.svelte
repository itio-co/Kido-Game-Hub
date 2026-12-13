<script lang="ts">
  import { onMount } from 'svelte';
  import { t } from '../../lib/i18n';
  import { INVITE_GATE_EVENT, readInviteCode } from '../../lib/inviteStore';
  import { completeLineName, readLineSignup, startLineLogin } from '../../lib/lineAuth';
  import { lineNameFailure } from '../../lib/lineSignupTicket';
  import { acceptedNickname, nicknameError } from '../../lib/nickname';
  import { ensureToken } from '../../lib/cloudSync';
  import { readPlayerId, setNickname } from '../../lib/playerId';
  import { checkGate, submitCode, type GateState, type JoinError } from './client';
  import { formatCode, normalizeCode } from './rules';

  /** Full-screen invite / waiting-list screen. Renders nothing while the device is allowed in (or we cannot tell yet). */
  let gate = $state<GateState>({ kind: 'open' });
  let code = $state(readInviteCode() ? formatCode(readInviteCode() as string) : '');
  let nick = $state(readPlayerId().nickname ?? '');
  let busy = $state(false);
  let error = $state<JoinError | null>(null);
  let nameErr = $state<string | null>(null);
  /** Why the LINE name step did not finish (ticket used/expired, or a failed call). Not a name-rule error. */
  let notice = $state<string | null>(null);
  let checkedAt = $state<number | null>(null);

  function prefillName(next: GateState): void {
    if (next.kind === 'name' && next.suggested && !acceptedNickname(nick)) nick = next.suggested;
  }

  async function refresh(): Promise<void> {
    busy = true;
    gate = await checkGate();
    prefillName(gate);
    checkedAt = Date.now();
    busy = false;
  }
  onMount(() => {
    void refresh();
    const onBlocked = () => void refresh();
    window.addEventListener(INVITE_GATE_EVENT, onBlocked);
    // A waiting device re-asks every 30 s while the screen is open, so approval lets the player straight in.
    const timer = setInterval(() => { if (gate.kind === 'waiting' && !document.hidden) void check(); }, 30_000);
    return () => { window.removeEventListener(INVITE_GATE_EVENT, onBlocked); clearInterval(timer); };
  });

  async function check(): Promise<void> {
    busy = true;
    gate = await checkGate();
    prefillName(gate);
    checkedAt = Date.now();
    busy = false;
  }
  async function saveName(e: Event): Promise<void> {
    e.preventDefault();
    nameErr = nicknameError(nick);
    if (nameErr) return;
    const value = acceptedNickname(nick);
    if (!value) return;
    setNickname(value);
    nick = value;
    busy = true;
    error = null;
    notice = null;
    if (gate.kind === 'name' && gate.via === 'line') {
      const pending = readLineSignup();
      if (!pending) { nameErr = 'prologue.name.errShort'; busy = false; return; }
      const out = await completeLineName(pending.ticket, value);
      if (!out.ok) {
        const why = lineNameFailure(out.error);
        if (why === 'offline') error = 'offline';
        else if (why === 'chars') nameErr = 'prologue.name.errChars';
        else notice = why === 'expired' ? 'invite.notice.lineExpired' : 'invite.notice.lineFailed';
        // An expired ticket was forgotten by completeLineName: re-check so the device goes back to LINE login.
        if (why === 'expired') { gate = await checkGate(); prefillName(gate); checkedAt = Date.now(); }
        busy = false;
        return;
      }
    } else {
      await ensureToken();
    }
    gate = await checkGate();
    prefillName(gate);
    checkedAt = Date.now();
    busy = false;
  }
  async function join(e: Event): Promise<void> {
    e.preventDefault();
    error = null;
    if (!normalizeCode(code)) { error = 'invalid-code'; return; }
    busy = true;
    const out = await submitCode(code, nick.trim());
    busy = false;
    if (!out.ok) { error = out.error; return; }
    gate = out.state;
    checkedAt = Date.now();
  }
  async function line(): Promise<void> {
    busy = true;
    if ((await startLineLogin()) === 'offline') { error = 'offline'; busy = false; }
  }
  const when = (ms: number | null) => (ms ? new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '');
</script>

{#if gate.kind !== 'open'}
  <div class="inv-scrim" data-testid="invite-gate" data-state={gate.kind}>
    <div class="inv-card" role="dialog" aria-modal="true" aria-labelledby="inv-title">
      {#if gate.kind === 'name'}
        <span class="inv-badge">{t('invite.badge')}</span>
        <h1 id="inv-title">{t('invite.name.title')}</h1>
        <p class="inv-body">{t(gate.via === 'line' ? 'invite.name.bodyLine' : 'invite.name.body')}</p>
        {#if notice}<p class="inv-error" role="alert" data-testid="invite-notice">{t(notice)}</p>{/if}
        <form onsubmit={saveName}>
          <label class="inv-field">
            <span>{t('invite.name.label')}</span>
            <input
              class="inv-input"
              data-testid="invite-nick-input"
              bind:value={nick}
              maxlength="20"
              autocomplete="nickname"
              autofocus
              aria-invalid={nameErr ? 'true' : 'false'}
              aria-describedby={nameErr ? 'inv-name-err' : undefined}
            />
          </label>
          {#if nameErr}<p id="inv-name-err" class="inv-error" role="alert" data-testid="invite-name-error">{t(nameErr)}</p>{/if}
          {#if error}<p class="inv-error" role="alert" data-testid="invite-error">{t(`invite.error.${error}`)}</p>{/if}
          <button type="submit" class="inv-go" data-testid="invite-name-submit" disabled={busy}>{t('invite.name.submit')}</button>
        </form>
      {:else if gate.kind === 'login'}
        <span class="inv-badge">{t('invite.badge')}</span>
        <h1 id="inv-title">{t('invite.login.title')}</h1>
        <p class="inv-body">{t('invite.login.body')}</p>
        {#if notice}<p class="inv-error" role="alert" data-testid="invite-notice">{t(notice)}</p>{/if}
        <button type="button" class="inv-go" data-testid="invite-login-line" disabled={busy} onclick={line}>{t('invite.login.line')}</button>
        <div class="inv-line">
          <p>{t('invite.login.orCode')}</p>
        </div>
        <form onsubmit={join}>
          <label class="inv-field">
            <span>{t('invite.gate.code')}</span>
            <input
              class="inv-input inv-code"
              data-testid="invite-code-input"
              bind:value={code}
              autocomplete="off"
              autocapitalize="characters"
              spellcheck="false"
              maxlength="12"
              placeholder="XXXX-XXXX"
              aria-invalid={error ? 'true' : 'false'}
            />
          </label>
          {#if error}<p class="inv-error" role="alert" data-testid="invite-error">{t(`invite.error.${error}`)}</p>{/if}
          <button type="submit" class="inv-go" data-testid="invite-submit" disabled={busy}>{t('invite.gate.submit')}</button>
        </form>
      {:else if gate.kind === 'enter'}
        <span class="inv-badge">{t('invite.badge')}</span>
        <h1 id="inv-title">{t('invite.gate.title')}</h1>
        <p class="inv-body">{t('invite.gate.body')}</p>
        {#if notice}<p class="inv-error" role="alert" data-testid="invite-notice">{t(notice)}</p>{/if}
        <form onsubmit={join}>
          <label class="inv-field">
            <span>{t('invite.gate.code')}</span>
            <input
              class="inv-input inv-code"
              data-testid="invite-code-input"
              bind:value={code}
              autocomplete="off"
              autocapitalize="characters"
              spellcheck="false"
              maxlength="12"
              placeholder="XXXX-XXXX"
              aria-invalid={error ? 'true' : 'false'}
            />
          </label>
          <label class="inv-field">
            <span>{t('invite.gate.nick')}</span>
            <input class="inv-input" data-testid="invite-nick-input" bind:value={nick} maxlength="24" autocomplete="nickname" />
          </label>
          {#if error}<p class="inv-error" role="alert" data-testid="invite-error">{t(`invite.error.${error}`)}</p>{/if}
          <button type="submit" class="inv-go" data-testid="invite-submit" disabled={busy}>{t('invite.gate.submit')}</button>
        </form>
        <div class="inv-line">
          <p>{t('invite.gate.played')}</p>
          <button type="button" class="inv-ghost" data-testid="invite-line" disabled={busy} onclick={line}>{t('invite.gate.line')}</button>
        </div>
      {:else if gate.kind === 'waiting' && gate.approved}
        <span class="inv-badge ok">{t('invite.badge')}</span>
        <h1 id="inv-title">{t('invite.approved.title')}</h1>
        <p class="inv-body">{t('invite.approved.body')}</p>
        <button type="button" class="inv-go" data-testid="invite-enter" disabled={busy} onclick={check}>{t('invite.approved.go')}</button>
      {:else if gate.kind === 'waiting'}
        <span class="inv-badge">{t('invite.badge')}</span>
        <h1 id="inv-title">{t('invite.waiting.title')}</h1>
        <p class="inv-body">{t('invite.waiting.body')}</p>
        <ol class="inv-steps">
          <li class="done">{t('invite.waiting.step1')}</li>
          <li class="now">{t('invite.waiting.step2')}</li>
          <li>{t('invite.waiting.step3')}</li>
        </ol>
        {#if gate.requestedAt}<p class="inv-meta" data-testid="invite-requested">{t('invite.waiting.since', { when: when(gate.requestedAt) })}</p>{/if}
        <button type="button" class="inv-go" data-testid="invite-check" disabled={busy} onclick={check}>{busy ? t('invite.waiting.checking') : t('invite.waiting.check')}</button>
        {#if checkedAt}<p class="inv-meta" data-testid="invite-checked">{t('invite.waiting.checked', { when: when(checkedAt) })}</p>{/if}
      {:else if gate.kind === 'rejected'}
        <span class="inv-badge bad">{t('invite.badge')}</span>
        <h1 id="inv-title">{t('invite.rejected.title')}</h1>
        <p class="inv-body">{t('invite.rejected.body')}</p>
        <button type="button" class="inv-ghost" data-testid="invite-check" disabled={busy} onclick={check}>{t('invite.waiting.check')}</button>
      {/if}
    </div>
  </div>
{/if}

<style>
  .inv-scrim {
    position: fixed; inset: 0; z-index: 400;
    display: grid; place-items: center;
    padding: 16px;
    background: var(--surface);
    overflow: auto;
  }
  .inv-card {
    width: min(100%, 400px);
    color: var(--text);
    text-align: center;
    padding: 8px 4px;
  }
  .inv-badge {
    display: inline-block; padding: 3px 12px; border-radius: 999px;
    border: 2px solid var(--accent); color: var(--accent);
    font-size: 0.78rem; font-weight: 800; letter-spacing: 0.04em;
  }
  .inv-badge.ok { border-color: var(--success); color: var(--success); }
  .inv-badge.bad { border-color: var(--danger); color: var(--danger); }
  h1 { margin: 12px 0 6px; font-size: 1.35rem; line-height: 1.3; color: var(--text); }
  .inv-body { margin: 0 0 14px; color: var(--text-muted); line-height: 1.5; font-size: 0.95rem; }
  .inv-field { display: block; text-align: left; margin-bottom: 10px; }
  .inv-field span { display: block; font-size: 0.82rem; color: var(--text-muted); margin-bottom: 4px; }
  .inv-input {
    width: 100%; min-height: 46px; box-sizing: border-box;
    padding: 8px 12px; border-radius: 12px;
    border: 2px solid var(--border); background: transparent; color: var(--text); font: inherit;
  }
  .inv-input:focus { outline: none; border-color: var(--accent); }
  .inv-code { font-weight: 800; letter-spacing: 0.14em; text-align: center; font-size: 1.2rem; text-transform: uppercase; }
  .inv-error { margin: 0 0 8px; color: var(--danger); font-size: 0.9rem; }
  .inv-go, .inv-ghost { width: 100%; min-height: 46px; border-radius: 999px; font: inherit; font-weight: 800; margin-top: 6px; }
  .inv-go { border: 0; background: var(--accent); color: var(--accent-ink); }
  .inv-ghost { border: 2px solid var(--border); background: transparent; color: var(--text); }
  button:disabled { opacity: 0.6; }
  .inv-line { margin-top: 18px; padding-top: 14px; border-top: 1px solid var(--border); }
  .inv-line p { margin: 0 0 6px; color: var(--text-muted); font-size: 0.85rem; }
  .inv-steps { list-style: none; margin: 0 0 12px; padding: 0; text-align: left; display: grid; gap: 8px; }
  .inv-steps li { padding: 8px 12px; border: 2px solid var(--border); border-radius: 12px; color: var(--text-muted); font-size: 0.9rem; }
  .inv-steps li.done { border-color: var(--success); color: var(--text); }
  .inv-steps li.now { border-color: var(--accent); color: var(--text); font-weight: 700; }
  .inv-meta { margin: 8px 0 0; color: var(--text-muted); font-size: 0.8rem; }
</style>
