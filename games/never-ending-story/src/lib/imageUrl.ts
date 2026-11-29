import { assetUrl } from './assetUrl.ts';

/** Public image URL under the app base path. Shared by events, packs, and challenge art. */
export function imageUrl(file: string): string {
  return assetUrl(`img/${file}`);
}
