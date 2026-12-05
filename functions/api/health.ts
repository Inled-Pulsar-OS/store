import { json } from '../_lib/http';
import type { HandlerContext } from '../_lib/types';

/** Estado del despliegue sin revelar secretos. */
export async function onRequestGet({ env }: HandlerContext): Promise<Response> {
  let db = false;
  try {
    await env.DB.prepare('SELECT 1 AS ok').first();
    db = true;
  } catch {
    db = false;
  }

  return json({
    ok: db,
    db,
    auth: Boolean(env.ICCCOUNT_CLIENT_ID && env.ICCCOUNT_CLIENT_SECRET && env.SESSION_SECRET),
    publish: Boolean(env.GITHUB_TOKEN && env.AUDIT_CALLBACK_SECRET),
    repository: env.GITHUB_REPO || 'InledGroup/store',
  });
}
