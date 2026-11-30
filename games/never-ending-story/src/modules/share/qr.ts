/** Render a QR code as an SVG string. Encoder: vendored uqr (MIT). */
// typings live in vendor/uqr.mjs.d.ts; svelte-check/bundler resolution still needs this.
// @ts-expect-error vendored ESM has no project allowJs
import { encode } from './vendor/uqr.mjs';
import { palette } from '../theme/palette.ts';

export function qrSvg(text: string, opts?: { module?: number; dark?: string; light?: string; border?: number }): string {
  const border = opts?.border ?? 3;
  const unit = opts?.module ?? 6;
  const dark = opts?.dark ?? palette.qr.dark;
  const light = opts?.light ?? palette.qr.light;
  const { data, size } = encode(text, { ecc: 'M', border: 0 });
  const dim = (size + border * 2) * unit;
  const parts: string[] = [];
  for (let y = 0; y < size; y++) {
    const row = data[y]!;
    for (let x = 0; x < size; x++) {
      if (row[x]) parts.push(`M${(x + border) * unit},${(y + border) * unit}h${unit}v${unit}h-${unit}z`);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}" width="${dim}" height="${dim}" role="img" aria-hidden="true"><rect width="${dim}" height="${dim}" fill="${light}"/><path fill="${dark}" d="${parts.join('')}"/></svg>`;
}
