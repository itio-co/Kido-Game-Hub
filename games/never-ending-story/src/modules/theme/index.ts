/** Public entry of the theme module: tokens, resolve/apply, and the room picker. */
export { DEFAULT_THEME, THEME_IDS, isThemeId, parseTheme, type ThemeId } from '../../lib/themeIds.ts';
export { declaredEventTheme, isEventSurface, resolveTheme, type ThemeResolveInput, type ThemeSurface } from './resolve.ts';
export { setPlayerTheme } from './prefs.ts';
export { default as ThemePicker } from './ThemePicker.svelte';
export { default as ThemeSheet } from './ThemeSheet.svelte';
export { palette } from './palette.ts';
export { cssToken } from './cssToken.ts';
