<script lang="ts">
  import { t } from '../../lib/i18n';
  import type { ThemeId } from '../../lib/themeIds';
  import ThemePicker from './ThemePicker.svelte';

  let {
    value,
    eventLocked = false,
    eventTheme = null,
    onPick,
    onClose,
  }: {
    value: ThemeId;
    eventLocked?: boolean;
    eventTheme?: ThemeId | null;
    onPick: (id: ThemeId) => void;
    onClose: () => void;
  } = $props();
</script>

<div class="scrim" onclick={onClose} role="presentation">
  <dialog class="sheet" aria-label={t('theme.picker.title')} open data-testid="room-theme-sheet" onclick={(event) => event.stopPropagation()}>
    <h2>{t('theme.picker.title')}</h2>
    <ThemePicker {value} {eventLocked} {eventTheme} {onPick} />
    <button type="button" class="close" onclick={onClose}>{t('settings.close')}</button>
  </dialog>
</div>
