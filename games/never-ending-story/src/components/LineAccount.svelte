<script lang="ts">
  import { onMount } from 'svelte';
  import { t } from '../lib/i18n';
  import { lineStatus, localHasProgress, startLineLogin, takeNotice, unlinkLine, type LineNotice, type LineStatus } from '../lib/lineAuth';

  // undefined = checking, null = offline / API unavailable.
  let status = $state<LineStatus | null | undefined>(undefined);
  let notice = $state<LineNotice | 'unlinked' | 'offline' | null>(takeNotice());
  let busy = $state(false);
  const progress = localHasProgress();

  onMount(() => {
    void lineStatus().then((s) => (status = s));
  });

  async function login(): Promise<void> {
    busy = true;
    if ((await startLineLogin()) === 'offline') { notice = 'offline'; busy = false; }
  }

  async function unlink(): Promise<void> {
    busy = true;
    if (await unlinkLine()) { status = { linked: false, boundAt: null, merges: 0, canUnlink: false }; notice = 'unlinked'; }
    busy = false;
  }

  const noticeText = (n: string) => (n === 'unlinked' ? t('settings.line.unlinked') : n === 'offline' ? t('settings.line.offline') : t(`settings.line.notice.${n}`));
</script>

<section class="line" data-testid="settings-line" data-state={status === undefined ? 'checking' : status === null ? 'offline' : status.linked ? 'linked' : progress ? 'connect' : 'login'}>
  <p class="label">{t('settings.line')}</p>
  {#if status === undefined}
    <p class="hint">{t('settings.line.checking')}</p>
  {:else if status === null}
    <p class="hint">{t('settings.line.offline')}</p>
  {:else if status.linked}
    <div class="linked" data-testid="settings-line-linked">
      <span class="dot" aria-hidden="true"></span>
      <div><strong>{t('settings.line.linked')}</strong><span>{t('settings.line.linkedHint')}</span></div>
    </div>
    {#if status.canUnlink}
      <p class="hint">{t('settings.line.unlinkNote')}</p>
      <button type="button" class="toggle wide" data-testid="settings-line-unlink" disabled={busy} onclick={unlink}>{t('settings.line.unlink')}</button>
    {:else}
      <p class="hint">{t('settings.line.mergedNote')}</p>
    {/if}
  {:else}
    <p class="hint">{progress ? t('settings.line.connectHint') : t('settings.line.loginHint')}</p>
    <button type="button" class="linebtn" data-testid="settings-line-login" disabled={busy} onclick={login}>{progress ? t('settings.line.connect') : t('settings.line.login')}</button>
  {/if}
  {#if notice}<small class="notice" class:bad={notice === 'error' || notice === 'offline'} data-testid="settings-line-notice">{noticeText(notice)}</small>{/if}
</section>

<style>
  .line { margin: 0 0 14px; }
  .label { margin: 0 0 6px; }
  .hint { margin: 0 0 8px !important; font-size: 0.8em; opacity: 0.8; line-height: 1.45 !important; }
  .linebtn, .wide {
    width: 100%;
    min-height: 44px;
    border-radius: 10px;
    font: inherit;
    font-weight: 800;
  }
  .linebtn { background: #06c755; border: 1px solid #06c755; color: #06210d; }
  .linebtn:disabled, .wide:disabled { opacity: 0.6; }
  .linked {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 12px;
    margin: 0 0 8px;
    border-radius: 12px;
    border: 1px solid rgba(57, 224, 255, 0.45);
    background: #0b1622;
  }
  .dot { width: 10px; height: 10px; border-radius: 50%; background: #06c755; flex: 0 0 auto; }
  .linked strong { display: block; }
  .linked span { display: block; font-size: 0.8em; opacity: 0.8; }
  .notice { display: block; margin: 6px 0 0; color: #9dffc3; }
  .notice.bad { color: #ff9a9a; }
</style>
