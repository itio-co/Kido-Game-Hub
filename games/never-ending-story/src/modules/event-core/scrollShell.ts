/** Vertical scrollTop that centers `node` inside `scroller`, without touching ancestors. */
export function centeredScrollTop(
  scrollTop: number,
  scrollerTop: number,
  scrollerHeight: number,
  nodeTop: number,
  nodeHeight: number,
): number {
  const delta = (nodeTop + nodeHeight / 2) - (scrollerTop + scrollerHeight / 2);
  return scrollTop + delta;
}

/** Scroll `node` to the vertical center of `scroller`. Unlike Element.scrollIntoView, ancestors stay put. */
export function scrollChildToCenter(
  scroller: HTMLElement,
  node: HTMLElement,
  behavior: ScrollBehavior = 'auto',
): void {
  const s = scroller.getBoundingClientRect();
  const n = node.getBoundingClientRect();
  const top = centeredScrollTop(scroller.scrollTop, s.top, s.height, n.top, n.height);
  scroller.scrollTo({ top, behavior });
}

/** Pin the document and `.phone` frame at the origin so the shared status bar cannot scroll away. */
export function resetShellScroll(from?: Element | null): void {
  const root = document.scrollingElement;
  if (root) {
    root.scrollTop = 0;
    root.scrollLeft = 0;
  }
  const phone = (from?.closest?.('.phone') ?? document.querySelector('.phone')) as HTMLElement | null;
  if (phone) {
    phone.scrollTop = 0;
    phone.scrollLeft = 0;
  }
}
