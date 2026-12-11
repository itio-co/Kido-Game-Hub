<script lang="ts">
  /**
   * Lab play chrome lives on the app status bar (game title in the title pill, back arrow).
   * This component no longer draws a title row, LAB badge, settings gear, or close button.
   * Per-game settings live on that game's God admin page (and the #/settings index).
   * Labs still mount it so the play-shell contract stays the same.
   */
  let { title: _title, moduleId: _moduleId, onClose: _onClose, closeLabel: _closeLabel }: {
    title: string; moduleId: string; onClose: () => void; closeLabel?: string;
  } = $props();
</script>
