<script lang="ts">
  import { palette } from '../theme/palette.ts';
  import { qrSvg } from './qr';

  let { value, size = 168 }: { value: string; size?: number } = $props();
  const svg = $derived(qrSvg(value, { module: 6, border: 3, dark: palette.qr.dark, light: palette.qr.light }));
</script>

<div class="qr" style={`width:${size}px;height:${size}px`} data-testid="share-qr">
  {@html svg}
</div>

<style>
  .qr {
    margin: 0 auto;
    background: var(--foam);
    border-radius: 16px;
    padding: 8px;
    box-sizing: border-box;
  }
  .qr :global(svg) { width: 100%; height: 100%; display: block; }
</style>
