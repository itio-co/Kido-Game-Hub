// God-only pictures (world publish split, kido nes-publish-asset-cdn): files that are not published are not in Static Assets.
// A Svelte action on <img>/<a> loads them through GET /never/api/god/asset/<file>, which checks the God session
// (admin:access + feature:flow-editor). Anyone else gets 401/403, so the element stays without a src and is hidden.
import { appBase } from './deployment';
import { playerAuthHeaders } from './cloudSync';

const blobs = new Map<string, Promise<string | null>>();
export function godAssetUrl(file: string): string {
  return new URL('api/god/asset/' + file.split('/').map(encodeURIComponent).join('/'), location.origin + appBase() + '/').href;
}
async function fetchGod(file: string): Promise<string | null> {
  const url = godAssetUrl(file);
  const bearer = playerAuthHeaders();
  let res = await fetch(url, { credentials: 'same-origin', headers: bearer });
  if ((res.status === 401 || res.status === 403) && bearer.authorization) res = await fetch(url, { credentials: 'same-origin' });
  return res.ok ? URL.createObjectURL(await res.blob()) : null;
}
export function godBlobUrl(file: string): Promise<string | null> {
  let p = blobs.get(file);
  if (!p) {
    p = fetchGod(file).catch(() => null);
    blobs.set(file, p);
    void p.then((u) => { if (!u) blobs.delete(file); });
  }
  return p;
}

/**
 * use:godSrc={{ file, fallback }}: file = God-only project path (loaded through the God route), or null/undefined to use
 * fallback (a public URL). Nothing is requested from a public path that no longer exists.
 */
export function godSrc(node: HTMLImageElement | HTMLAnchorElement, opts: { file?: string | null; fallback?: string | null }) {
  let current = '';
  const apply = (o: { file?: string | null; fallback?: string | null }) => {
    const key = (o.file ?? '') + '|' + (o.fallback ?? '');
    current = key;
    if (!o.file) {
      if (o.fallback) node.setAttribute('src', o.fallback); else node.removeAttribute('src');
      return;
    }
    node.removeAttribute('src');
    node.dataset.godOnly = '1';
    void godBlobUrl(o.file).then((u) => {
      if (current !== key) return;
      if (u) node.setAttribute('src', u); else if (o.fallback) node.setAttribute('src', o.fallback);
    });
  };
  apply(opts);
  return { update: apply };
}
