/** Keep a node as a direct child of `.phone` so it escapes inner stacking contexts (lab z-index, etc.). */
export function portalToPhone(node: HTMLElement) {
  const place = () => {
    const host = document.querySelector('.phone');
    if (host && node.parentElement !== host) host.appendChild(node);
  };
  place();
  const id = window.setInterval(place, 50);
  return {
    destroy() {
      clearInterval(id);
      node.remove();
    },
  };
}
