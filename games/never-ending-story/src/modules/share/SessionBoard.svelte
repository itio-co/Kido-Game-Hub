<script lang="ts">
  import { onMount } from 'svelte';
  import { t } from '../../lib/i18n';
  import BoardView from './BoardView.svelte';
  import { closeSessionBoard, fetchBoard, openShare, type PublicShare } from './client';
  import { getShareAdapter } from './contract';
  import type { ShareBoard } from './board';

  let {
    code,
    sessionId,
    onReplay,
    onClose,
    gameLabel,
  }: {
    code: string;
    sessionId: string;
    onReplay: () => void;
    onClose: () => void;
    gameLabel?: string;
  } = $props();

  let board = $state<ShareBoard | null>(null);
  let busy = $state(false);

  onMount(() => {
    void (async () => { board = await fetchBoard(code); })();
  });

  async function share(): Promise<void> {
    if (busy) return;
    busy = true;
    try {
      const cur = getCurrent();
      if (!cur) return;
      const mine = board?.rows.find((r) => r.me) ?? board?.me;
      await openShare({ sessionId, setting: cur, stats: mine ? { score: mine.score, timeMs: mine.timeMs } : undefined, gameLabel });
    } finally {
      busy = false;
    }
  }

  function getCurrent() {
    return (['typist', 'typing', 'piano', 'stirfry', 'crossword', 'jigsaw', 'slide', 'challenge'] as const)
      .map((id) => getShareAdapter(id)?.getShareSetting() ?? null)
      .find(Boolean) ?? null;
  }

  function replay(): void {
    closeSessionBoard();
    onReplay();
  }

  function close(): void {
    closeSessionBoard();
    onClose();
  }
</script>

<div class="wrap" data-testid="share-session-board">
  <BoardView {board} />
  <div class="actions">
    <button type="button" class="go" data-testid="share-session-share" onclick={share} disabled={busy}>{t('share.cta')}</button>
    <button type="button" class="ghost" data-testid="share-session-again" onclick={replay}>{t('minigame.winReplay')}</button>
    <button type="button" class="ghost" data-testid="share-session-close" onclick={close}>{t('minigame.winClose')}</button>
  </div>
</div>

<style>
  .wrap {
    position: fixed; inset: 0; z-index: 50;
    overflow: auto;
    padding: calc(16px + env(safe-area-inset-top)) 16px calc(16px + env(safe-area-inset-bottom));
    box-sizing: border-box;
    background: #06212f;
    color: #eaf6ff;
  }
  .actions { margin-top: 16px; display: flex; flex-direction: column; gap: 8px; }
  button { width: 100%; min-height: 44px; border-radius: 999px; font: inherit; font-weight: 800; }
  .go { border: 0; background: #39e0ff; color: #06212f; }
  .ghost { border: 2px solid #0d4a66; background: transparent; color: #eaf6ff; }
</style>
