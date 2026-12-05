<script lang="ts">
  import { RhythmGame } from '../rhythm';
  import { stirfryPack } from './pack';
  import { fromShareCode, openShare, reportFinish, sessionBoardScreen, showSessionBoard, takeShareReplay, SessionBoard } from '../share';
  import { rememberStirfryShare, stirfryShareSetting } from './share';

  let { onExit }: { onExit: () => void } = $props();
  let lastSessionId = $state<string | null>(null);
  let root: HTMLDivElement | undefined = $state();

  function onRememberShare(info: { level: string; seed: number; ruleset: string }): void {
    rememberStirfryShare(info);
  }

  async function onShare(sessionId: string): Promise<void> {
    lastSessionId = sessionId;
    const code = fromShareCode();
    if (code) {
      await reportFinish(code, sessionId);
      showSessionBoard(code, sessionId);
      return;
    }
    const setting = stirfryShareSetting();
    if (!setting) return;
    await openShare({ sessionId, setting, gameLabel: 'Stir-fry' });
  }

  // Paint the kitchen on .phone so it shows behind the timer row (the host starts below it).
  $effect(() => {
    const phone = root?.closest('.phone');
    if (!(phone instanceof HTMLElement)) return;
    const href = new URL(stirfryPack.theme.background, document.baseURI).href;
    phone.style.setProperty('--stirfry-kitchen', `url("${href}")`);
    phone.classList.add('has-stirfry-kitchen');
    return () => {
      phone.style.removeProperty('--stirfry-kitchen');
      phone.classList.remove('has-stirfry-kitchen');
    };
  });
</script>

<div class="stirfry-root" bind:this={root}>
  {#if $sessionBoardScreen}
    <SessionBoard code={$sessionBoardScreen.code} sessionId={$sessionBoardScreen.sessionId} onReplay={onExit} onClose={onExit} />
  {/if}
  <RhythmGame pack={stirfryPack} {onExit} {onShare} {onRememberShare} />
</div>

<style>
  .stirfry-root {
    position: absolute;
    inset: 0;
    min-height: 0;
  }

  /* One continuous kitchen from just under the status bar to the bottom. */
  :global(.phone.has-stirfry-kitchen::after) {
    content: "";
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    top: calc(var(--app-status-bar-h) + env(safe-area-inset-top, 0px));
    background-color: var(--surface);
    background-image: var(--stirfry-kitchen);
    background-size: cover;
    background-position: center top;
    pointer-events: none;
    z-index: 8;
  }
  :global(.phone.has-stirfry-kitchen .mg-host) {
    background: transparent;
  }
  :global(.sf[data-pack='stirfry']) {
    background-color: transparent;
    background-image: none;
  }
  :global(.sf[data-pack='stirfry'] .meters) {
    background: var(--hud);
    border-radius: 12px;
    padding: 8px 10px 10px;
  }
  :global(.sf[data-pack='stirfry'] .prompt) {
    background: var(--hud);
    border-radius: 12px;
    padding: 6px 12px;
  }
</style>
