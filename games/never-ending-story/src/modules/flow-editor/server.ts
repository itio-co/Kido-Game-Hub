// flow-editor server entry (Worker only): GET /api/god/editor-data returns the compiled case + world data to a God
// with admin:access and feature:flow-editor. The data is generated into worker/editor-data.generated.ts at build time,
// so it lives in the Worker script and never in Static Assets or the client bundle.
import { requirePolicy, type GodEnv } from '../god/server';
import data from '../../../worker/editor-data.generated.ts';
import { EDITOR_FLAG } from './gate.ts';
import { PRIVATE_KEY } from '../world/publish.ts';
import { PRIVATE_ALIASES } from '../world/aliases.ts';

const reply = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' },
  });

/** GET /api/god/editor-data: 401 without a God session/token, 403 without admin:access or feature:flow-editor, else the data. */
export async function flowEditorDataApi(req: Request, env: GodEnv): Promise<Response> {
  if (req.method !== 'GET' && req.method !== 'HEAD') return reply({ ok: false, error: 'method' }, 405);
  const admin = await requirePolicy(req, env, 'admin:access');
  if (admin instanceof Response) return admin;
  const flagged = await requirePolicy(req, env, EDITOR_FLAG);
  if (flagged instanceof Response) return flagged;
  if (req.method === 'HEAD') return new Response(null, { status: 200, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
  return reply({ ok: true, data }, 200);
}

/** Minimal R2 surface the image route needs (binding EDITOR_ASSETS, private bucket nes-editor-assets). */
export type EditorAssetsBucket = { get(key: string): Promise<{ body: ReadableStream | null; size?: number; httpEtag?: string } | null> };
export type EditorAssetEnv = GodEnv & { EDITOR_ASSETS?: EditorAssetsBucket };

const PICTURE_TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };
/** Only the God-only pictures of the world library (publish split, built into the Worker), never any other bucket key. */
const PRIVATE_FILES = new Set<string>(data.privateAssets ?? []);
const PRIVATE_HEADERS = {
  'cache-control': 'private, no-store',
  'x-robots-tag': 'noindex, nofollow',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'cross-origin-resource-policy': 'same-origin',
  'content-security-policy': "default-src 'none'; sandbox",
};
const deny = (body: unknown, status: number) => {
  const res = reply(body, status);
  for (const [k, v] of Object.entries(PRIVATE_HEADERS)) res.headers.set(k, v);
  return res;
};

/**
 * GET /api/god/asset/<file> (flow-editor 0.1.1): a God-only picture (unpublished or editor-only) from the private R2
 * bucket. Same gate as /api/god/editor-data: 401 without a session, 403 without admin:access or feature:flow-editor.
 * Then 404 for any file that is not on the private list (or not uploaded yet) and 503 when the bucket binding is missing.
 * Always private, no-store, nosniff, noindex.
 */
export async function flowEditorAssetApi(req: Request, env: EditorAssetEnv, rawFile: string): Promise<Response> {
  if (req.method !== 'GET' && req.method !== 'HEAD') return deny({ ok: false, error: 'method' }, 405);
  const admin = await requirePolicy(req, env, 'admin:access');
  if (admin instanceof Response) return admin;
  const flagged = await requirePolicy(req, env, EDITOR_FLAG);
  if (flagged instanceof Response) return flagged;
  let file = '';
  try { file = decodeURIComponent(rawFile); } catch { return deny({ ok: false, error: 'bad-path' }, 400); }
  if (Object.hasOwn(PRIVATE_ALIASES, file)) file = PRIVATE_ALIASES[file];
  else if (!PRIVATE_KEY.test(file)) return deny({ ok: false, error: 'bad-path' }, 400);
  if (!PRIVATE_FILES.has(file)) return deny({ ok: false, error: 'not-found' }, 404);
  const bucket = env.EDITOR_ASSETS;
  if (!bucket || typeof bucket.get !== 'function') return deny({ ok: false, error: 'assets-unavailable' }, 503);
  let obj: Awaited<ReturnType<EditorAssetsBucket['get']>> = null;
  try { obj = await bucket.get(file); } catch { return deny({ ok: false, error: 'assets-unavailable' }, 503); }
  if (!obj || !obj.body) return deny({ ok: false, error: 'not-found' }, 404);
  const headers = new Headers(PRIVATE_HEADERS);
  headers.set('content-type', PICTURE_TYPES[file.split('.').pop()!.toLowerCase()] ?? 'application/octet-stream');
  if (typeof obj.size === 'number') headers.set('content-length', String(obj.size));
  if (obj.httpEtag) headers.set('etag', obj.httpEtag);
  return new Response(req.method === 'HEAD' ? null : obj.body, { status: 200, headers });
}
export { flowEditorSaveApi } from './save.ts';
