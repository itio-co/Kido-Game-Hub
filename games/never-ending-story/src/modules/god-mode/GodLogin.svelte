<script lang="ts">
  import { onMount } from 'svelte';
  import { t } from '../../lib/i18n';
  import { loginGod } from './login';
  import type { GodAccess } from './accessParse';

  let {
    mode = 'login',
    onSuccess,
    onClose,
  }: {
    mode?: 'login' | 'offline';
    onSuccess: (access?: GodAccess) => void;
    onClose: () => void;
  } = $props();

  let password = $state('');
  let error = $state('');
  let busy = $state(false);
  let closed = false;
  const MARK = 'nesGodLogin';

  function dismiss(viaPop = false): void {
    if (closed) return;
    closed = true;
    onClose();
    if (!viaPop && history.state && history.state[MARK]) history.back();
  }

  async function submit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (busy || mode !== 'login') return;
    busy = true;
    error = '';
    const result = await loginGod(password);
    password = '';
    busy = false;
    if (result.ok) {
      if (closed) return;
      closed = true;
      onSuccess(result.access);
      if (history.state && history.state[MARK]) history.back();
      return;
    }
    if (result.code === 'bad-password') error = t('god.login.bad', { n: result.attemptsLeft });
    else if (result.code === 'locked') error = t('god.login.locked', { min: Math.max(1, Math.ceil(result.retryAfterSec / 60)) });
    else if (result.code === 'not-configured') error = t('god.login.notConfigured');
    else error = t('god.float.loginError');
  }

  onMount(() => {
    const prev = history.state && typeof history.state === 'object' ? history.state : {};
    history.pushState({ ...prev, [MARK]: true }, '');
    const onPop = () => dismiss(true);
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      if (!closed && history.state && history.state[MARK]) history.back();
    };
  });
</script>

<div class="scrim" role="presentation" onclick={() => dismiss()}>
  <div
    class="sheet"
    role="dialog"
    data-testid="god-login"
    data-mode={mode}
    aria-label={mode === 'offline' ? t('offline.needsServer') : t('god.float.loginTitle')}
    tabindex="-1"
    onclick={(event) => event.stopPropagation()}
    onkeydown={(event) => event.stopPropagation()}
  >
    {#if mode === 'offline'}
      <h2>{t('god.float.loginTitle')}</h2>
      <p data-testid="god-login-offline">{t('offline.needsServer')}</p>
      <button type="button" class="close" onclick={() => dismiss()}>{t('god.float.loginClose')}</button>
    {:else}
      <form onsubmit={submit}>
        <h2>{t('god.float.loginTitle')}</h2>
        <label>
          {t('god.login.password')}
          <input type="password" name="god-password" autocomplete="new-password" data-testid="god-login-password" bind:value={password} />
        </label>
        {#if error}<p class="err" data-testid="god-login-error">{error}</p>{/if}
        <button type="submit" class="action" disabled={busy || !password}>{busy ? t('god.loading') : t('god.login.submit')}</button>
        <button type="button" class="close" onclick={() => dismiss()}>{t('god.float.loginClose')}</button>
      </form>
    {/if}
  </div>
</div>

<style>
  /* Sit above the version badge (z-index 40) and the GOD float (200) so Close and the backdrop stay tappable. */
  .scrim { z-index: 210; }
  label { display: flex; flex-direction: column; gap: 6px; font-weight: 700; margin-bottom: 12px; }
  input {
    min-height: 44px;
    border-radius: 10px;
    border: 1px solid var(--cyan);
    background: var(--surface);
    color: white;
    padding: 8px 12px;
    font: inherit;
  }
  .err { color: var(--danger); }
  .action { width: 100%; margin-bottom: 8px; }
</style>
