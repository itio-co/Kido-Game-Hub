/** Burn the pen strokes of a photo into the image that is sent, so the God reads the same picture the player drew on. */
import { dataUrlBytes } from './capture';
import type { WishStroke } from './wishDraft';

const QUALITY = [0.82, 0.7, 0.55];
/** Stroke width as a share of the image width. */
const INK_WIDTH = 0.007;

function load(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image'));
    img.src = src;
  });
}

/**
 * The photo with strokes drawn on it as a JPEG data URL (<= maxBytes when the ladder allows).
 * Returns the original `src` when there are no strokes or the browser cannot draw it.
 */
export async function flattenInk(src: string, strokes: WishStroke[], color: string, maxBytes = 200_000): Promise<string> {
  if (strokes.length === 0) return src;
  try {
    const img = await load(src);
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    if (w <= 0 || h <= 0) return src;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return src;
    ctx.drawImage(img, 0, 0, w, h);
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(2, w * INK_WIDTH);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const stroke of strokes) {
      ctx.beginPath();
      stroke.points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x * w, y * h) : ctx.lineTo(x * w, y * h)));
      ctx.stroke();
    }
    let out = src;
    for (const q of QUALITY) {
      out = canvas.toDataURL('image/jpeg', q);
      if (dataUrlBytes(out) <= maxBytes) break;
    }
    return out;
  } catch {
    return src;
  }
}
