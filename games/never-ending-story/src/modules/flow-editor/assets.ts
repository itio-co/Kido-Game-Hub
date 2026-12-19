import { appBase } from '../../lib/deployment';
import { playerAuthHeaders } from '../../lib/cloudSync';

/** URL of a published project picture (public/img/...) under the app base, e.g. /never/img/case02/x.webp. */
export function assetUrl(file: string): string {
  return appBase() + '/' + file.replace(/^public\//, '');
}

/** God-only pictures (publish split, from GET /api/god/editor-data privateAssets). Set once after the data loads. */
let privateFiles = new Set<string>();
export function setPrivateAssets(files: readonly string[] | undefined): void {
  privateFiles = new Set(files ?? []);
}
/** True for an unpublished or editor-only picture: on the private list, or any file outside public/. */
export function isPrivateAsset(file: string): boolean {
  return privateFiles.has(file) || !file.startsWith('public/');
}
/** GET /never/api/god/asset/<file>: the God-gated route that serves private pictures from the private R2 bucket. */
export function privateAssetUrl(file: string): string {
  return new URL('api/god/asset/' + file.split('/').map(encodeURIComponent).join('/'), location.origin + appBase() + '/').href;
}

// One object URL per private file for the editor session; the request carries the God bearer (an <img> cannot).
// Like god(): the player bearer first; when it is refused and a password-session cookie may exist, once more cookie-only.
// (Only playerAuthHeaders is imported so the shared player chunks stay byte-identical.)
async function fetchPrivate(file: string): Promise<string | null> {
  const url = privateAssetUrl(file);
  const bearer = playerAuthHeaders();
  let res = await fetch(url, { credentials: 'same-origin', headers: bearer });
  if ((res.status === 401 || res.status === 403) && bearer.authorization) res = await fetch(url, { credentials: 'same-origin' });
  return res.ok ? URL.createObjectURL(await res.blob()) : null;
}
const blobs = new Map<string, Promise<string | null>>();
function privateBlobUrl(file: string): Promise<string | null> {
  let p = blobs.get(file);
  if (!p) {
    p = fetchPrivate(file).catch(() => null);
    blobs.set(file, p);
    void p.then((u) => { if (!u) blobs.delete(file); });
  }
  return p;
}

/**
 * Svelte action for every editor picture: <img use:assetSrc={file}>. Published files load from Static Assets;
 * private files load through the God-only route. A private picture that is not available (not uploaded yet,
 * no bucket, no permission) gets data-missing so CSS can show the empty frame.
 */
export function assetSrc(node: HTMLImageElement, file: string | null | undefined) {
  let current = '';
  const apply = (f: string | null | undefined) => {
    current = f ?? '';
    node.removeAttribute('data-missing');
    if (!f) { node.removeAttribute('src'); return; }
    if (!isPrivateAsset(f)) { node.src = assetUrl(f); return; }
    node.removeAttribute('src');
    node.dataset.private = '1';
    void privateBlobUrl(f).then((u) => {
      if (current !== f) return;
      if (u) node.src = u; else node.setAttribute('data-missing', '1');
    });
  };
  apply(file);
  return { update: apply };
}
