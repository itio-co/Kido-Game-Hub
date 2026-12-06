/** Public entry of the ui-controls module: standard UI controls shared by every game. */
export { default as SettingsPage } from './SettingsPage.svelte';
export {
  WIDE_AT,
  ICONS,
  iconPath,
  settingsMode,
  visibleCategories,
  resolveSelected,
  menuKeyTarget,
  backAction,
  type SettingsCategory,
  type SettingsMode,
  type SettingsSub,
  type SettingsBackAction,
} from './settingsNav.ts';
