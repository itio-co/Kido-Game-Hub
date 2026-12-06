<script lang="ts">
  /**
   * Shared lab chrome: title, LAB badge, optional God settings gear, close button rightmost.
   * A new lab uses this and the settings button appears automatically when that module has registered settings.
   */
  import { t } from '../../lib/i18n';
  import GameSettingsButton from './GameSettingsButton.svelte';

  let { title, moduleId, onClose, closeLabel }: { title: string; moduleId: string; onClose: () => void; closeLabel?: string } = $props();
</script>

<header class="labh" data-testid="lab-header">
  <h2>{title} <span class="labh-badge" data-testid="lab-badge">LAB</span></h2>
  <div class="labh-actions">
    <GameSettingsButton owner={moduleId} />
    <button type="button" class="labh-close" data-testid="lab-close" onclick={onClose}>{closeLabel ?? t('cfg.close')}</button>
  </div>
</header>

<style>
  .labh { display: flex; align-items: center; gap: 8px; padding: 10px 12px; border-bottom: 1px solid var(--border); }
  h2 { margin: 0; flex: 1; min-width: 0; font-size: calc(var(--fs, 16px) + 2px); overflow-wrap: anywhere; }
  .labh-badge { display: inline-block; vertical-align: middle; background: var(--accent); color: var(--accent-ink); border-radius: var(--radius-pill, 999px); padding: 1px 8px; font-size: var(--fs-sm, 13px); font-weight: 800; letter-spacing: 0.06em; }
  .labh-actions { display: flex; align-items: center; gap: 8px; flex: none; }
  .labh-close { background: var(--chip); color: var(--chip-ink); border: 1px solid var(--border); border-radius: 10px; padding: 8px 12px; font-weight: 700; min-height: 40px; }
</style>
