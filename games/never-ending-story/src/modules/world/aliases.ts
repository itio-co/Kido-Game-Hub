/**
 * God-only picture aliases (world 0.1.1 publish split). Pages in the player bundle (3D model editor, asset browser) ask for
 * a God-only picture by alias, so the private repo path never appears in dist (the published-assets check fails the build
 * when a private path is named in a script). The Worker maps the alias to the private file.
 */
export const PRIVATE_ALIASES: Record<string, string> = {
  'ref/clock-ref': 'assets-src/clock/ref/clock-ref.png',
  'ref/nightstand-ref': 'assets-src/nightstand/ref/nightstand-ref.png',
};
