/** Keep the album as a direct child of `.phone` so it covers the screen above inner stacking contexts (season-fish 0.1.0). */
export function portalToPhone(node: HTMLElement) {
  const place = () => {
    const host = document.querySelector('.phone') ?? document.body;
    if (node.parentElement !== host) host.appendChild(node);
  };
  place();
  const id = window.setInterval(place, 100);
  return {
    destroy() {
      clearInterval(id);
      node.remove();
    },
  };
}
