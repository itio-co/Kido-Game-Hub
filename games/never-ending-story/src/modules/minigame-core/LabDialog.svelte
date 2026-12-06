<script lang="ts">
  import { portalToPhone } from './portalToPhone';
  /**
   * Shared lab overlay: centers its child in the phone viewport with equal padding and a dimmed backdrop.
   * Used for how-to / intro cards and win results so every lab game gets the same centered dialog.
   * Portals onto `.phone` so it stacks above the GOD bubble (z-index 200) and centers in the full frame.
   */
  let {
    testid = 'mg-lab-dialog',
    children,
  }: {
    testid?: string;
    children: import('svelte').Snippet;
  } = $props();

</script>

<div class="mg-lab-dialog" data-testid={testid} use:portalToPhone role="presentation">
  <div class="mg-lab-dialog-panel">
    {@render children()}
  </div>
</div>

<style>
  .mg-lab-dialog {
    position: absolute;
    inset: 0;
    z-index: 220;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
    box-sizing: border-box;
    background: var(--scrim);
    overscroll-behavior-y: none;
  }
  .mg-lab-dialog-panel {
    width: min(100%, 360px);
    overscroll-behavior-y: contain;
    max-height: 100%;
    overflow: auto;
    box-sizing: border-box;
    position: relative;
    z-index: 1;
  }
  .mg-lab-dialog-panel :global(.mg-howto),
  .mg-lab-dialog-panel :global(.card),
  .mg-lab-dialog-panel :global(.win),
  .mg-lab-dialog-panel :global(.ku-win),
  .mg-lab-dialog-panel :global(.sq-win),
  .mg-lab-dialog-panel :global(.cp-win),
  .mg-lab-dialog-panel :global(.sfg-card),
  .mg-lab-dialog-panel :global(.ku-card),
  .mg-lab-dialog-panel :global(.sq-card),
  .mg-lab-dialog-panel :global(.cp-card) {
    width: 100%;
    max-width: none;
    margin: 0;
    box-sizing: border-box;
  }
  @media (prefers-reduced-motion: reduce) {
    .mg-lab-dialog { transition: none; }
  }
</style>
