// flow-editor server entry (Worker only): GET /api/god/editor-data returns the compiled case + world data to a God
// with admin:access and feature:flow-editor. The data is generated into worker/editor-data.generated.js at build time,
// so it lives in the Worker script and never in Static Assets or the client bundle.
import { requirePolicy, type GodEnv } from '../god/server';
import data from '../../../worker/editor-data.generated.js';
import { EDITOR_FLAG } from './gate.ts';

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
export { flowEditorSaveApi } from './save.ts';
