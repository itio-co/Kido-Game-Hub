<script lang="ts">
  import { onMount } from 'svelte';
  import { t } from '../../lib/i18n';
  import { appBase } from '../../lib/deployment';
  import { fetchMyInvite, type MyInvite } from './client';
  import { inviteUrl } from './rules';

  /** Settings card: this player's personal invite link and what became of it. Hidden until the Worker answers. */
  let mine = $state<MyInvite | null | undefined>(undefined);
  let copied = $state(false);
  const link = $derived(mine ? inviteUrl(location.origin, appBase(), mine.code) : '');
  const canNative = typeof navigator !== 'undefined' && typeof (navigator as Navigator & { share?: unknown }).share === 'function';

  onMount(() => { void fetchMyInvite().then((m) => { mine = m; }); });

  async function copy(): Promise<void> {
    try { await navigator.clipboard.writeText(link); copied = true; setTimeout(() => (copied = false), 2000); } catch { /* clipboard blocked */ }
  }
  async function share(): Promise<void> {
    try { await (navigator as Navigator & { share: (d: ShareData) => Promise<void> }).share({ title: t('app.title'), text: t('invite.card.shareText'), url: link }); }
    catch (e) { if ((e as DOMException).name !== 'AbortError') await copy(); }
  }
</script>

{#if mine}
  <section class="inv-card" data-testid="settings-invite">
    <h3>{t('invite.card.title')}</h3>
    <p class="inv-note">{mine.waitingList ? t('invite.card.noteOn') : t('invite.card.noteOff')}</p>
    <p class="inv-code" data-testid="invite-my-code">{mine.display}</p>
    <input class="inv-link" readonly value={link} data-testid="invite-my-link" aria-label={t('invite.card.link')} onfocus={(e) => e.currentTarget.select()} />
    <div class="inv-row">
      <button type="button" class="inv-btn" data-testid="invite-copy" onclick={copy}>{copied ? t('invite.card.copied') : t('invite.card.copy')}</button>
      {#if canNative}<button type="button" class="inv-btn" data-testid="invite-share" onclick={share}>{t('invite.card.share')}</button>{/if}
    </div>
    <p class="inv-stats" data-testid="invite-stats">{mine.waitingList ? t('invite.card.stats', { joined: mine.stats.joined, pending: mine.stats.pending }) : t('invite.card.statsJoined', { joined: mine.stats.joined })}</p>
  </section>
{/if}

<style>
  .inv-card { margin: 12px 0; padding: 12px; border: 2px solid var(--border); border-radius: 16px; color: var(--text); }
  h3 { margin: 0 0 4px; font-size: 1rem; color: var(--accent); }
  .inv-note { margin: 0 0 8px; color: var(--text-muted); font-size: 0.85rem; line-height: 1.4; }
  .inv-code { margin: 0 0 8px; font-size: 1.6rem; font-weight: 800; letter-spacing: 0.14em; text-align: center; }
  .inv-link { width: 100%; box-sizing: border-box; min-height: 40px; padding: 6px 10px; border-radius: 10px; border: 2px solid var(--border); background: transparent; color: var(--text-muted); font: inherit; font-size: 0.8rem; }
  .inv-row { display: flex; gap: 8px; margin-top: 8px; }
  .inv-btn { flex: 1; min-height: 42px; border-radius: 999px; border: 2px solid var(--border); background: transparent; color: var(--text); font: inherit; font-weight: 800; }
  .inv-btn:first-child { border: 0; background: var(--accent); color: var(--accent-ink); }
  .inv-stats { margin: 8px 0 0; color: var(--text-muted); font-size: 0.8rem; text-align: center; }
</style>
