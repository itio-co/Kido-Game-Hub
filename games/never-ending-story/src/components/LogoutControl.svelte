<script lang="ts">
  /**
   * Self-contained Log out control for the player Settings account area.
   * Hidden for anonymous guests (progress would be lost). Drop into a future
   * settings-menu account category without other SettingsPanel wiring.
   */
  import { onMount } from 'svelte';
  import { t } from '../lib/i18n';
  import { appStorage } from '../lib/deployment';
  import { lineStatus } from '../lib/lineAuth';
  import { isLogoutEligible, logoutSession } from '../lib/logout';

  const LINKED_KEY = 'nesg.settings.lineLinked';
  const TOKEN_KEY = 'nesg.playerToken.v1';

  let {
    linked = undefined as boolean | undefined,
  }: {
    /** When the parent already knows the LINE link state, skip a second fetch. */
    linked?: boolean;
  } = $props();

  let status = $state<{ linked: boolean } | null | undefined>(linked === undefined ? undefined : { linked });
  let confirm = $state(false);
  let busy = $state(false);
  let failed = $state(false);
  let scrim = $state<HTMLDivElement | undefined>(undefined);

  const cachedLinked = () => {
    try { return appStorage.getItem(LINKED_KEY) === '1'; } catch { return false; }
  };
  const hasToken = () => {
    try { return !!appStorage.getItem(TOKEN_KEY); } catch { return false; }
  };
  const show = $derived(isLogoutEligible(status, cachedLinked(), hasToken()));

  onMount(() => {
    if (linked !== undefined) return;
    void lineStatus().then((s) => {
      if (s) status = { linked: s.linked };
      else if (status === undefined) status = cachedLinked() ? { linked: true } : { linked: false };
    });
  });

  $effect(() => {
    const node = scrim;
    if (!node) return;
    const host = document.querySelector('.settings-scrim') ?? document.querySelector('.phone') ?? document.body;
    if (node.parentElement !== host) host.appendChild(node);
    const btn = node.querySelector<HTMLElement>('[data-testid="settings-logout-dismiss"]');
    btn?.focus();
    return () => { node.remove(); };
  });

  function openConfirm(): void {
    failed = false;
    confirm = true;
  }

  function cancel(): void {
    if (busy) return;
    confirm = false;
  }

  async function confirmLogout(): Promise<void> {
    if (busy) return;
    busy = true;
    failed = false;
    const result = await logoutSession();
    if (result === 'error') {
      failed = true;
      busy = false;
    }
  }
</script>

{#if show}
  <section class="logout-block" data-testid="settings-logout">
    <button type="button" class="logout-btn" data-testid="settings-logout-button" disabled={busy} onclick={openConfirm}>
      {t('settings.logout')}
    </button>
  </section>
{/if}

{#if confirm}
  <div
    bind:this={scrim}
    class="logout-scrim"
    data-testid="settings-logout-dialog"
    role="presentation"
    onclick={(event) => { if (event.target === event.currentTarget) cancel(); }}
  >
    <div
      class="logout-card"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-logout-title"
      aria-describedby="settings-logout-body"
      tabindex="-1"
      onkeydown={(event) => { if (event.key === 'Escape') cancel(); }}
    >
      <header class="logout-head">
        <h2 id="settings-logout-title">{t('settings.logout.confirmTitle')}</h2>
        <button type="button" class="logout-dismiss" data-testid="settings-logout-dismiss" disabled={busy} onclick={cancel} aria-label={t('settings.close')}>{t('settings.close')}</button>
      </header>
      <p id="settings-logout-body">{t('settings.logout.confirmBody')}</p>
      {#if failed}<p class="logout-err" data-testid="settings-logout-error">{t('settings.logout.error')}</p>{/if}
      <div class="logout-actions">
        <button type="button" class="logout-cancel" data-testid="settings-logout-cancel" disabled={busy} onclick={cancel}>{t('settings.logout.cancel')}</button>
        <button type="button" class="logout-confirm" data-testid="settings-logout-confirm" disabled={busy} onclick={confirmLogout}>{t('settings.logout.confirm')}</button>
      </div>
    </div>
  </div>
{/if}

<style>
  .logout-block { margin: 0 0 14px; }
  .logout-btn {
    width: 100%;
    min-height: 44px;
    border-radius: 10px;
    border: 2px solid var(--danger);
    background: transparent;
    color: var(--danger);
    font: inherit;
    font-weight: 800;
  }
  .logout-btn:disabled { opacity: 0.6; }
  .logout-scrim {
    position: absolute;
    inset: 0;
    z-index: 50;
    background: var(--scrim);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px 16px;
    box-sizing: border-box;
  }
  .logout-card {
    width: 100%;
    max-width: 320px;
    margin: 0;
    background: var(--surface);
    border: 2px solid var(--border);
    border-radius: 16px;
    padding: 16px 16px 18px;
    color: var(--text);
    box-shadow: 0 12px 32px color-mix(in srgb, var(--scrim) 80%, transparent);
    outline: none;
  }
  .logout-head {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0 0 8px;
  }
  .logout-head h2 { margin: 0; flex: 1; min-width: 0; font-size: calc(var(--fs) + 2px); }
  .logout-dismiss {
    margin-left: auto;
    flex: 0 0 auto;
    min-height: 44px;
    min-width: 44px;
    border-radius: 10px;
    border: 1px solid var(--line, var(--border));
    background: var(--btn, var(--chip));
    color: var(--btn-ink, var(--text));
    font: inherit;
    font-weight: 700;
    padding: 8px 12px;
  }
  .logout-card p { margin: 0 0 14px; line-height: 1.5; }
  .logout-err { color: var(--danger); }
  .logout-actions { display: grid; gap: 8px; }
  .logout-actions button {
    min-height: 44px;
    width: 100%;
    border-radius: 10px;
    border: 1px solid var(--border);
    font: inherit;
    font-weight: 700;
    padding: 8px 14px;
  }
  .logout-cancel { background: var(--chip); color: var(--text); }
  .logout-confirm { background: var(--danger); color: var(--text); border-color: var(--danger); }
  .logout-actions button:disabled { opacity: 0.6; }
</style>
