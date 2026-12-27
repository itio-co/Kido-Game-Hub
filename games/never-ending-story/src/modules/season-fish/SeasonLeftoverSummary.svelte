<script lang="ts">
  /**
   * Leftover summary (season-fish 0.1.3, Revision 4): the first screen after a Meawdoku win that drew seasonal fish.
   * It answers "what is left?" before anything is revealed: the leftover ปลาทู lives, shown as the draw rights.
   * The leftovers are rendered from a list, so other leftover things can be added as more rows later.
   * One primary button «ไปต่อ» opens the card-draw screen. The fish are already awarded when the win happens,
   * so leaving from here never loses them.
   */
  import { t } from '../../lib/i18n';

  let { rights, plaTuSrc = '', onContinue }: {
    rights: number;
    /** Optional ปลาทู art from the host game (Meawdoku's own life icon). */
    plaTuSrc?: string;
    onContinue: () => void;
  } = $props();

  type Leftover = { kind: string; count: number; rights: number };
  // Structured as a list so future leftover rewards can join as extra rows.
  const leftovers = $derived<Leftover[]>([{ kind: 'platu', count: rights, rights }]);
  function focusTitle(node: HTMLElement) { node.focus({ preventScroll: true }); }
</script>

<section class="ssn-left" aria-labelledby="ssn-left-title" data-testid="season-leftover" data-rights={rights}>
  <div class="ssn-left-body">
    <p class="ssn-left-kicker" aria-hidden="true">🎉</p>
    <h2 class="ssn-left-title" id="ssn-left-title" tabindex="-1" use:focusTitle data-testid="season-leftover-title">{t('seasonFish.leftoverTitle')}</h2>
    <p class="ssn-left-sub">{t('seasonFish.leftoverSub')}</p>

    <ul class="ssn-left-list" data-testid="season-leftover-list">
      {#each leftovers as item (item.kind)}
        <li class="ssn-left-row" data-testid="season-leftover-row" data-kind={item.kind} data-count={item.count}>
          <span class="ssn-left-icons" aria-hidden="true">
            {#if plaTuSrc}
              {#each Array.from({ length: Math.max(0, item.count) }, (_, i) => i) as i (i)}<img class="ssn-left-platu" src={plaTuSrc} alt="" />{/each}
            {:else}<span class="ssn-left-emoji">🐟</span>{/if}
          </span>
          <span class="ssn-left-text">
            <b>{t('seasonFish.leftoverPlatu', { n: item.count })}</b>
            <small>{t('seasonFish.leftoverRights', { n: item.rights })}</small>
          </span>
          <span class="ssn-left-badge" aria-hidden="true">×{item.rights}</span>
        </li>
      {/each}
    </ul>
  </div>

  <div class="ssn-left-actions">
    <button type="button" class="ssn-left-btn primary" data-testid="season-leftover-continue" onclick={onContinue}>{t('seasonFish.continue')}</button>
  </div>
</section>

<style>
  .ssn-left {
    position: relative; display: flex; flex-direction: column; gap: 12px; width: 100%; max-width: 400px; min-height: 100%; margin: auto;
    box-sizing: border-box; color: var(--text); overflow-x: clip;
    animation: ssn-left-in 160ms ease-out both;
  }
  .ssn-left-body { display: flex; flex-direction: column; align-items: center; gap: 6px; margin: auto 0; width: 100%; }
  .ssn-left-kicker { margin: 0; font-size: 44px; line-height: 1; }
  .ssn-left-title { margin: 4px 0 0; font-size: 26px; font-weight: 900; line-height: 1.25; text-align: center; outline: none; }
  .ssn-left-sub { margin: 0 0 12px; font-size: 14px; font-weight: 700; opacity: 0.8; text-align: center; }
  .ssn-left-list { list-style: none; margin: 0; padding: 0; width: 100%; display: flex; flex-direction: column; gap: 10px; box-sizing: border-box; }
  .ssn-left-row {
    display: flex; align-items: center; gap: 12px; width: 100%; box-sizing: border-box; padding: 14px 14px; border-radius: 18px;
    background: var(--ssn-batch-card); border: 2px solid var(--ssn-batch-card-border); box-shadow: 0 3px 0 var(--ssn-batch-card-border);
  }
  .ssn-left-icons { display: inline-flex; align-items: center; flex: none; max-width: 45%; }
  .ssn-left-platu { width: 34px; height: 34px; object-fit: contain; }
  .ssn-left-platu + .ssn-left-platu { margin-left: -8px; }
  .ssn-left-emoji { font-size: 32px; line-height: 1; }
  .ssn-left-text { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; flex: 1; min-width: 0; text-align: left; line-height: 1.25; }
  .ssn-left-text b { font-size: 17px; font-weight: 900; }
  .ssn-left-text small { font-size: 13px; font-weight: 700; opacity: 0.8; }
  .ssn-left-badge {
    flex: none; font-size: 16px; font-weight: 900; padding: 4px 10px; border-radius: 12px;
    background: var(--ssn-reward-1); color: var(--ssn-reward-ink); border: 1.5px solid var(--ssn-reward-border);
  }
  .ssn-left-actions { display: flex; flex-direction: column; gap: 8px; width: 100%; padding-top: 4px; }
  .ssn-left-btn {
    display: flex; width: 100%; min-height: 48px; align-items: center; justify-content: center; box-sizing: border-box;
    border-radius: 12px; font: inherit; font-weight: 800; font-size: 17px; border: 1px solid var(--border); padding: 0 12px; cursor: pointer;
    background: var(--hud); color: var(--text);
  }
  .ssn-left-btn.primary { background: var(--accent); color: var(--accent-ink); }
  .ssn-left-btn:focus-visible { outline: 3px solid var(--ssn-reward-border); outline-offset: 2px; }

  @keyframes ssn-left-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
  @media (prefers-reduced-motion: reduce) { .ssn-left { animation: none; } }
</style>
