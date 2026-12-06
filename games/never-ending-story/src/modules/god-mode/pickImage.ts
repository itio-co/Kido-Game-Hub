/** Turn a photo picked from the device into a JPEG data URL that fits the wish image limit. */
import { palette } from '../theme/palette.ts';
import { dataUrlBytes, SHOT_MAX_BYTES } from './capture';

const WIDTHS = [900, 720, 600, 480, 360];
const QUALITY = [0.82, 0.7, 0.55, 0.4];

export function isImageFile(file: { type: string }): boolean {
  return /^image\/(jpeg|png|webp|gif|heic|heif|avif)$/i.test(file.type);
}

function load(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image')); };
    img.src = url;
  });
}

/** The first JPEG at or below `maxBytes`, or null when the file is not a readable image. */
export async function fileToShot(file: Blob, maxBytes = SHOT_MAX_BYTES): Promise<string | null> {
  let img: HTMLImageElement;
  try { img = await load(file); } catch { return null; }
  const w0 = img.naturalWidth;
  const h0 = img.naturalHeight;
  if (w0 <= 0 || h0 <= 0) return null;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  let last: string | null = null;
  for (const width of WIDTHS) {
    const scale = Math.min(1, width / w0);
    canvas.width = Math.max(1, Math.round(w0 * scale));
    canvas.height = Math.max(1, Math.round(h0 * scale));
    ctx.fillStyle = palette.foam; // transparent PNGs flatten onto the theme foam, not black
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    for (const q of QUALITY) {
      last = canvas.toDataURL('image/jpeg', q);
      if (dataUrlBytes(last) <= maxBytes) return last;
    }
  }
  return last && dataUrlBytes(last) <= 400_000 ? last : null;
}
