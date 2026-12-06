<script lang="ts">
  import { onMount } from 'svelte';
  import { t } from '../lib/i18n';
  import { isAndroid, isIos, type InAppKind } from '../lib/inAppBrowser';

  let { kind, url, userAgent }: { kind: InAppKind; url: string; userAgent: string } = $props();

  const ios = isIos(userAgent);
  const android = isAndroid(userAgent);
  let copied = $state(false);
  type InstallEvent = Event & { prompt: () => Promise<void> };
  let install = $state<InstallEvent | null>(null);

  onMount(() => {
    // Only a normal Chrome fires this; an in-app browser never does, so the button stays hidden here.
    const onPrompt = (e: Event) => {
      e.preventDefault();
      install = e as InstallEvent;
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    return () => window.removeEventListener('beforeinstallprompt', onPrompt);
  });

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const box = document.querySelector<HTMLInputElement>('[data-testid="iab-url"]');
      box?.select();
      document.execCommand?.('copy');
    }
    copied = true;
    setTimeout(() => (copied = false), 2500);
  }
</script>

<main class="iab-root" data-testid="inapp-block" data-kind={kind}>
  <section class="iab-card">
    <h1 class="iab-title">{t('iab.title')}</h1>
    <p class="iab-lead">{t('iab.lead', { app: t(`iab.app.${kind}`) })}</p>

    <input class="iab-url" data-testid="iab-url" readonly value={url} aria-label={t('iab.link')} onfocus={(e) => e.currentTarget.select()} />
    <button class="iab-btn" type="button" data-testid="iab-copy" onclick={copy}>{copied ? t('iab.copied') : t('iab.copy')}</button>

    <h2 class="iab-h">{t('iab.openTitle')}</h2>
    <ol class="iab-steps" data-testid="iab-open-steps">
      {#if ios}
        <li>{t('iab.open.ios1', { app: t(`iab.app.${kind}`) })}</li>
        <li>{t('iab.open.ios2')}</li>
      {:else if android}
        <li>{t('iab.open.android1')}</li>
        <li>{t('iab.open.android2')}</li>
      {:else}
        <li>{t('iab.open.other')}</li>
      {/if}
    </ol>

    <h2 class="iab-h">{t('iab.pwaTitle')}</h2>
    <ol class="iab-steps" data-testid="iab-pwa-steps">
      {#if ios}
        <li>{t('iab.pwa.ios')}</li>
      {:else if android}
        <li>{t('iab.pwa.android')}</li>
      {:else}
        <li>{t('iab.pwa.other')}</li>
      {/if}
    </ol>
    {#if install}
      <button class="iab-btn iab-btn-alt" type="button" data-testid="iab-install" onclick={() => install?.prompt()}>{t('iab.install')}</button>
    {/if}

    <p class="iab-note">{t('iab.note')}</p>
  </section>
</main>

<style>
  .iab-root {
    position: fixed;
    inset: 0;
    z-index: 100;
    overflow-y: auto;
    display: grid;
    place-items: center;
    padding: calc(16px + env(safe-area-inset-top, 0px)) 16px calc(16px + env(safe-area-inset-bottom, 0px));
    background: var(--surface);
    color: var(--text);
    font-size: var(--fs, 16px);
  }
  .iab-card {
    width: min(440px, 100%);
    display: grid;
    gap: 10px;
    padding: 20px 18px;
    border-radius: var(--radius, 16px);
    background: var(--surface-2);
    border: 1px solid var(--border);
  }
  .iab-title { margin: 0; font-size: 1.3em; }
  .iab-lead, .iab-note { margin: 0; color: var(--text-muted); line-height: 1.5; }
  .iab-note { font-size: 0.9em; }
  .iab-h { margin: 8px 0 0; font-size: 1em; color: var(--accent); }
  .iab-steps { margin: 0; padding-left: 1.3em; display: grid; gap: 4px; line-height: 1.5; }
  .iab-url {
    width: 100%;
    padding: 10px 12px;
    border-radius: 10px;
    border: 1px solid var(--border);
    background: var(--surface);
    color: var(--text);
    user-select: text;
    -webkit-user-select: text;
  }
  .iab-btn {
    min-height: 44px;
    padding: 10px 16px;
    border-radius: var(--radius-pill, 999px);
    border: 1px solid var(--border);
    background: var(--accent);
    color: var(--accent-ink);
    font-weight: 700;
  }
  .iab-btn-alt { background: var(--chip); color: var(--chip-ink); }
</style>
