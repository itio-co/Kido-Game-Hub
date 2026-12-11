<script lang="ts">
  import { t } from '../../lib/i18n';

  let { testid = 'map-locked' }: { testid?: string } = $props();
</script>

<div class="ec-map-locked" data-testid={testid} role="status">
  <span class="ec-map-locked-icon" aria-hidden="true">
    <svg viewBox="0 0 24 24" width="48" height="48">
      <rect x="5" y="11" width="14" height="10" rx="2" fill="currentColor" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
    </svg>
  </span>
  <p class="ec-map-locked-title">{t('hud.houseMapLocked')}</p>
  <p class="ec-map-locked-hint">{t('event.mapLockedHint')}</p>
</div>

<style>
  .ec-map-locked {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 10px;
    padding: 20px 16px;
    box-sizing: border-box;
    text-align: center;
    background: var(--surface);
    color: var(--ink);
  }
  .ec-map-locked-icon {
    display: grid;
    place-items: center;
    width: 72px;
    height: 72px;
    border-radius: 50%;
    background: var(--surface-2, var(--hud, var(--sheet)));
    color: var(--ink);
    border: 2px solid var(--line, var(--border));
  }
  .ec-map-locked-title,
  .ec-map-locked-hint {
    margin: 0;
    max-width: 16em;
    line-height: 1.4;
  }
  .ec-map-locked-title {
    font-weight: 800;
    font-size: var(--fs, 16px);
    color: var(--ink);
  }
  .ec-map-locked-hint {
    font-weight: 600;
    font-size: var(--fs-sm, 15px);
    color: var(--muted, var(--text));
  }
</style>
