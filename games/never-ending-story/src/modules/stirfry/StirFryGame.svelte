<script lang="ts">
  import { RhythmGame } from '../rhythm';
  import { stirfryPack } from './pack';
  import { fromShareCode, openShare, reportFinish, sessionBoardScreen, showSessionBoard, takeShareReplay, SessionBoard } from '../share';
  import { rememberStirfryShare, stirfryShareSetting } from './share';

  let { onExit }: { onExit: () => void } = $props();
  let lastSessionId = $state<string | null>(null);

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
</script>

{#if $sessionBoardScreen}
  <SessionBoard code={$sessionBoardScreen.code} sessionId={$sessionBoardScreen.sessionId} onReplay={onExit} onClose={onExit} />
{/if}
<RhythmGame pack={stirfryPack} {onExit} {onShare} {onRememberShare} />
