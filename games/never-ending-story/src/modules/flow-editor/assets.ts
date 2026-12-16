import { appBase } from '../../lib/deployment';
/** URL of a project picture (public/img/...) under the app base, e.g. /never/img/case02/x.webp. */
export function assetUrl(file: string): string {
  return appBase() + '/' + file.replace(/^public\//, '');
}
