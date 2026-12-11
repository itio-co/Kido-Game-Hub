<script lang="ts">
  import SettingsPanel from '../src/components/SettingsPanel.svelte';
  import type { DockPrefs } from '../src/modules/dock/types';
  import type { ThemeId } from '../src/lib/themeIds';
  import type { TextSize } from '../src/lib/types';

  let { theme = 'house', width = 412, height = 800 }: { theme?: ThemeId; width?: number; height?: number } = $props();

  let textSize = $state<TextSize>('md');
  let sound = $state(false);
  let ui = $state<ThemeId>('house');
  let preset = $state<DockPrefs['preset']>('standard');
  $effect(() => { ui = theme; });
  const dockPrefs = $derived<DockPrefs>({ preset, panels: {} });
</script>

<div class="phone" data-theme={ui} data-text={textSize} style:width={`${width}px`} style:height={`${height}px`} style="max-width:none;max-height:none">
  <SettingsPanel
    menu
    textSize={textSize}
    soundEnabled={sound}
    onTextSize={(s) => (textSize = s)}
    onSound={(v) => (sound = v)}
    onClose={() => {}}
    showGod
    godOn={false}
    onGodToggle={() => {}}
    uiTheme={ui}
    {dockPrefs}
    onTheme={(id) => (ui = id)}
    onDockPreset={(p) => (preset = p)}
  />
</div>
