<script lang="ts">
  import { onMount } from 'svelte';
  import { t } from '../../lib/i18n';
  import { formatTime } from '../minigame-core';
  import BoardView from './BoardView.svelte';
  import { isLabGame } from '../../lib/labGames';
  import { beaconVisit, fetchBoard, fetchShare, shareUrlFor, startSharedPlay, type PublicShare } from './client';
  import QrFrame from './QrFrame.svelte';
  import type { ShareBoard } from './board';

  let { code, onClose, onPlayed }: { code: string; onClose: () => void; onPlayed?: () => void } = $props();

  let data = $state<PublicShare | null>(null);
  let board = $state<ShareBoard | null>(null);
  let error = $state('');
  let busy = $state(false);

  onMount(() => {
    void (async () => {
      const got = await fetchShare(code);
      if (!got) { error = t('share.landing.missing'); return; }
      data = got;
      if (got.visitNonce) void beaconVisit(code, got.visitNonce);
      board = await fetchBoard(code);
    })();
  });

  const labLocked = $derived(!!data?.setting && isLabGame(data.setting.module));

  async function play(): Promise<void> {
    if (!data?.setting || busy) return;
    if (labLocked) {
      onClose();
      location.hash = '#/';
      return;
    }
    busy = true;
    try {
      const hash = await startSharedPlay(code, data.setting);
      onPlayed?.();
      location.hash = hash;
    } finally {
      busy = false;
    }
  }
</script>

<div class="land" data-testid="share-landing">
  {#if error}
    <p class="err">{error}</p>
    <button type="button" class="ghost" onclick={onClose}>{t('share.close')}</button>
  {:else if !data}
    <p class="fine">{t('share.landing.loading')}</p>
  {:else}
    <header class="hero">
      <p class="kicker">{t('share.room.kicker')}</p>
      <h1 data-testid="share-landing-name">{data.name}</h1>
      <p class="score" data-testid="share-landing-score">{data.stats.score.toLocaleString()}</p>
      <p class="meta">{data.setting?.module ?? ''} · {data.setting?.level ?? ''} · {formatTime(data.stats.timeMs)}</p>
      <p class="did">{t('share.landing.challenge')}</p>
      {#if data.roomCode}
        <p class="code" data-testid="share-landing-room">{data.roomCode}</p>
        <QrFrame value={shareUrlFor(data.roomCode)} size={128} />
        <p class="fine">{t('share.room.scan')}</p>
      {/if}
      <div class="chips">
        <span class="chip">{t('share.landing.exact')}</span>
      </div>
      <button type="button" class="play" data-testid="share-landing-play" onclick={play} disabled={busy}>{labLocked ? t('share.landing.labLocked') : t('share.landing.play')}</button>
      <p class="fine">{t('share.landing.guest')}</p>
    </header>
    <BoardView {board} teaser />
    <button type="button" class="ghost" onclick={onClose}>{t('share.close')}</button>
  {/if}
</div>

<style>
  .land {
    position: fixed; inset: 0; z-index: 40;
    overflow: auto;
    padding: calc(16px + env(safe-area-inset-top)) 16px calc(16px + env(safe-area-inset-bottom));
    box-sizing: border-box;
    background: var(--surface);
    color: var(--text);
  }
  .hero { text-align: center; }
  .kicker { margin: 8px 0 0; letter-spacing: 0.14em; text-transform: uppercase; color: var(--text); font-weight: 800; font-size: 0.8rem; }
  h1 { margin: 8px 0 0; font-size: 1.6rem; }
  .score { margin: 8px 0 0; font-size: 3rem; font-weight: 800; color: var(--accent); line-height: 1; }
  .meta, .did, .fine { color: var(--text); }
  .did { margin: 12px 0; font-size: 1.05rem; }
  .code {
    display: inline-block;
    margin: 0 0 10px;
    padding: 4px 12px;
    border: 1px solid var(--accent);
    border-radius: 999px;
    color: var(--accent);
    font-weight: 800;
    letter-spacing: 0.14em;
    font-size: 1.05rem;
  }
  .chips { display: flex; justify-content: center; gap: 8px; margin: 0 0 14px; }
  .chip { border: 1px solid var(--border); border-radius: 999px; padding: 4px 10px; font-size: 0.8rem; color: var(--text); }
  .play {
    width: 100%; max-width: 360px; min-height: 48px;
    border: 0; border-radius: 999px;
    background: var(--surface); color: var(--text);
    font: inherit; font-weight: 800; font-size: 1.1rem;
  }
  .ghost {
    display: block; width: 100%; max-width: 360px; margin: 14px auto 0;
    min-height: 44px; border-radius: 999px;
    border: 2px solid var(--border); background: transparent; color: var(--text);
    font: inherit;
  }
  .err { color: var(--danger); }
</style>
