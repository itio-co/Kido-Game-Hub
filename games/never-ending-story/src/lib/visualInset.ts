/**
 * Android often reports env(safe-area-inset-bottom) as 0 while the nav bar
 * still overlays the page. Measure the gap under the visual viewport and
 * expose it as --visual-bottom so HUD buttons can sit above it.
 */
export function watchVisualBottom(): void {
  const root = document.documentElement;
  const sync = (): void => {
    const vv = window.visualViewport;
    if (!vv) {
      root.style.setProperty('--visual-bottom', '0px');
      return;
    }
    const hidden = Math.max(0, window.innerHeight - vv.offsetTop - vv.height);
    root.style.setProperty('--visual-bottom', `${Math.round(hidden)}px`);
  };
  sync();
  window.visualViewport?.addEventListener('resize', sync);
  window.visualViewport?.addEventListener('scroll', sync);
  window.addEventListener('resize', sync);
}
