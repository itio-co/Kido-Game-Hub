<script lang="ts">
  import type { Component } from 'svelte';
  import { t } from '../../lib/i18n';
  import { LAB_GAMES, loadLab } from '../../lib/labGames';
  import { GOD_FLOAT_Z_INDEX, hasGodPet } from './floatState';

  let { actions, onClose }: { actions: readonly string[] | null; onClose: () => void } = $props();

  let View = $state<Component<{ onClose: () => void }> | null>(null);
  let failed = $state(false);
  let busy = $state(false);

  async function open(id: string): Promise<void> {
    const game = LAB_GAMES.find((g) => g.id === id);
    if (!game) return;
    // Modules tagged isLab without a lab.ts view (stirfry, piano, typing, typist) already have a play route.
    // Opening it does not go through the lab chunk loader, so challenge/event clients keep their existing bundles.
    if (!game.hasView) {
      onClose();
      window.location.hash = game.route;
      return;
    }
    busy = true;
    failed = false;
    try {
      // The lab chunk (and its wasm) is fetched only here, after the same GOD check as the bubble.
      View = await loadLab(id, hasGodPet(actions));
    } catch {
      failed = true;
    } finally {
      busy = false;
    }
  }
</script>

<div class="lab-layer" style="z-index:{GOD_FLOAT_Z_INDEX - 1}" data-wish-skip data-overlay-host>
  {#if View}
    <View onClose={() => (View = null)} />
  {:else}
    <section class="sheet-lab" data-testid="god-lab" aria-label={t('god.lab.title')}>
      <header>
        <h2>{t('god.lab.title')}</h2>
        <button type="button" data-testid="god-lab-close" onclick={onClose}>{t('god.float.close')}</button>
      </header>
      <p class="note">{t('god.lab.note')}</p>
      {#each LAB_GAMES as game (game.id)}
        <button type="button" class="item" data-testid="god-lab-{game.id}" disabled={busy} onclick={() => void open(game.id)}>
          <span>{t(`god.lab.game.${game.id}`)}</span><span class="badge">LAB</span>
        </button>
      {/each}
      {#if failed}<p class="note err" role="alert">{t('god.lab.failed')}</p>{/if}
    </section>
  {/if}
</div>

<style>
  .lab-layer { position: absolute; inset: 0; background: var(--scrim); }
  .sheet-lab { position: absolute; left: 10px; right: 10px; top: 64px; display: flex; flex-direction: column; gap: 8px; padding: 12px; border-radius: 16px; background: var(--surface); color: var(--text); border: 1px solid var(--border); }
  header { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  h2 { margin: 0; font-size: 1rem; }
  .note { margin: 0; font-size: var(--fs-sm, 13px); color: var(--text-muted); }
  .err { color: var(--danger); }
  button { min-height: 40px; border-radius: 10px; border: 1px solid var(--border); background: var(--chip); color: var(--chip-ink); font-weight: 700; padding: 0 12px; }
  .item { display: flex; align-items: center; justify-content: space-between; gap: 8px; text-align: left; }
  .badge { background: var(--accent); color: var(--accent-ink); border-radius: var(--radius-pill, 999px); padding: 1px 8px; font-size: var(--fs-sm, 13px); font-weight: 800; letter-spacing: 0.06em; }
</style>
