<script lang="ts">
  import { onMount } from 'svelte';
  import { t } from '../lib/i18n';
  import { appStorage } from '../lib/deployment';
  import { offlineState } from '../lib/offline.svelte';
  import LineMark from './LineMark.svelte';
  import { lineStatus, localHasProgress, startLineLogin, takeNotice, unlinkLine, type LineNotice, type LineStatus } from '../lib/lineAuth';

  let { onStatus }: { onStatus?: (status: LineStatus | null | undefined) => void } = $props();

  // Collapsible "Connect" section. Default: collapsed once linked, open otherwise; a tap is remembered on this device.
  const OPEN_KEY = 'nesg.settings.connectOpen';
  const LINKED_KEY = 'nesg.settings.lineLinked';
  const read = (key: string): string | null => { try { return appStorage.getItem(key); } catch { return null; } };
  const write = (key: string, value: string): void => { try { appStorage.setItem(key, value); } catch { /* private mode */ } };

  // undefined = checking, null = offline / API unavailable.
  let status = $state<LineStatus | null | undefined>(undefined);
  $effect(() => { onStatus?.(status); });
  // Success notices (bound, same, adopted, merged) are not shown: the linked card already says so.
  const first = takeNotice();
  let notice = $state<LineNotice | 'unlinked' | 'offline' | null>(first === 'error' || first === 'cancelled' ? first : null);
  let busy = $state(false);
  let choice = $state<string | null>(read(OPEN_KEY));
  const progress = localHasProgress();
  // Before the status arrives, use the last known link state so the section does not jump open then shut.
  const linkedNow = $derived(status ? status.linked : read(LINKED_KEY) === '1');
  const open = $derived(notice ? true : choice ? choice === 'open' : !linkedNow);

  onMount(() => {
    void lineStatus().then((s) => {
      status = s;
      if (s) write(LINKED_KEY, s.linked ? '1' : '0');
    });
  });

  function toggle(): void {
    const next = open ? 'closed' : 'open';
    if (next === 'closed') notice = null;
    choice = next;
    write(OPEN_KEY, next);
  }

  async function login(): Promise<void> {
    busy = true;
    if ((await startLineLogin()) === 'offline') { notice = 'offline'; busy = false; }
  }

  async function unlink(): Promise<void> {
    busy = true;
    if (await unlinkLine()) { status = { linked: false, boundAt: null, merges: 0, canUnlink: false }; write(LINKED_KEY, '0'); notice = 'unlinked'; }
    busy = false;
  }

  const noticeText = (n: string) => (n === 'unlinked' ? t('settings.line.unlinked') : n === 'offline' ? t('settings.line.offline') : t(`settings.line.notice.${n}`));
  const down = $derived(offlineState.offline || status === null);
  const summary = $derived(status === undefined && !offlineState.offline ? '' : down ? t('settings.connect.offline') : status?.linked ? t('settings.line.linked') : t('settings.connect.notLinked'));
</script>

<section class="connect" class:open data-testid="settings-line" data-open={open ? 'true' : 'false'} data-state={offlineState.offline || status === null ? 'offline' : status === undefined ? 'checking' : status.linked ? 'linked' : progress ? 'connect' : 'login'}>
  <button type="button" class="connect-toggle" data-testid="settings-line-toggle" aria-expanded={open} aria-controls="settings-line-body" onclick={toggle}>
    <span class="label">{t('settings.connect')}</span>
    <span class="current" class:on={status?.linked && !offlineState.offline}>{#if status?.linked && !offlineState.offline}<i class="dot" aria-hidden="true"></i>{/if}{summary}</span>
    <span class="chevron" aria-hidden="true">▾</span>
  </button>
  {#if open}
    <div id="settings-line-body" class="body" data-testid="settings-line-body">
      {#if status === undefined && !offlineState.offline}
        <p class="hint">{t('settings.line.checking')}</p>
      {:else if offlineState.offline || status === null}
        <p class="hint">{t('settings.line.offline')}</p>
        <button type="button" class="linebtn" data-testid="settings-line-login" disabled={true} onclick={login}>
          <LineMark />
          {progress ? t('settings.line.connect') : t('settings.line.login')}
        </button>
      {:else if status && status.linked}
        <div class="linked" data-testid="settings-line-linked">
          <div class="who">
            <span class="dot" aria-hidden="true"></span>
            <div><strong>{t('settings.line.linked')}</strong><span>{t('settings.line.linkedHint')}</span></div>
          </div>
          {#if status.canUnlink}
            <p class="hint">{t('settings.line.unlinkNote')}</p>
            <button type="button" class="toggle wide" data-testid="settings-line-unlink" disabled={busy} onclick={unlink}>{t('settings.line.unlink')}</button>
          {:else}
            <p class="hint" data-testid="settings-line-merged">{t('settings.line.mergedNote')}</p>
          {/if}
        </div>
      {:else}
        <p class="hint">{progress ? t('settings.line.connectHint') : t('settings.line.loginHint')}</p>
        <button type="button" class="linebtn" data-testid="settings-line-login" disabled={busy} onclick={login}>
          <LineMark />
          {progress ? t('settings.line.connect') : t('settings.line.login')}
        </button>
      {/if}
      {#if offlineState.offline}<small class="notice bad" data-testid="settings-line-offline">{t('offline.needsServer')}</small>{/if}
      {#if notice}<small class="notice" class:bad={notice === 'error' || notice === 'offline'} data-testid="settings-line-notice">{noticeText(notice)}</small>{/if}
    </div>
  {/if}
</section>

<style>
  .connect { margin: 0 0 14px; }
  .connect-toggle {
    width: 100%;
    min-height: 44px;
    display: flex;
    align-items: center;
    gap: 8px;
    border-radius: 10px;
    border: 1px solid var(--line);
    background: var(--paper, var(--chip));
    color: var(--ink, white);
    padding: 8px 12px;
    font: inherit;
    text-align: left;
  }
  .connect-toggle .label { font-weight: 700; }
  .connect-toggle .current {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 6px;
    opacity: 0.85;
    font-size: var(--fs-sm);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .connect-toggle .chevron { transition: transform 150ms ease; }
  .connect.open .connect-toggle .chevron { transform: rotate(180deg); }
  .body { margin: 8px 0 0; }
  .hint { margin: 0 0 8px !important; font-size: 0.8em; opacity: 0.8; line-height: 1.45 !important; }
  .linebtn, .wide {
    width: 100%;
    min-height: 44px;
    border-radius: 10px;
    font: inherit;
    font-weight: 800;
  }
  .linebtn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    background: var(--chip);
    border: 2px solid var(--border);
    color: var(--text);
  }
  .linebtn:disabled, .wide:disabled { opacity: 0.6; }
  .linked {
    padding: 10px 12px 12px;
    border-radius: 12px;
    border: 1px solid var(--line, color-mix(in srgb, var(--accent) 45%, transparent));
    background: var(--paper, var(--surface-2));
  }
  .who { display: flex; align-items: center; gap: 10px; }
  .linked .hint { margin: 10px 0 8px !important; }
  .dot { width: 10px; height: 10px; border-radius: 50%; background: var(--success); flex: 0 0 auto; display: inline-block; }
  .who strong { display: block; }
  .who span:not(.dot) { display: block; font-size: 0.8em; opacity: 0.8; }
  .notice { display: block; margin: 6px 0 0; color: var(--success); }
  .notice.bad { color: var(--danger); }
</style>
