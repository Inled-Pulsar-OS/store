/** Revoke a personal / CI-CD API token. */
import { userBySub } from '../../_lib/db';
import { checkSameOrigin, fail, json } from '../../_lib/http';
import { readSession } from '../../_lib/session';
import type { ApiTokenRow, HandlerContext } from '../../_lib/types';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function onRequestDelete({ request, env, params }: HandlerContext): Promise<Response> {
  const blocked = checkSameOrigin(request, env);
  if (blocked) return blocked;

  const session = await readSession(request, env);
  if (!session) return fail(401, 'Not signed in.');
  const user = await userBySub(env, session.sub);
  if (!user) return fail(401, 'Account no longer exists.');

  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  if (!id || !UUID_RE.test(id)) return fail(404, 'Token not found.');

  const row = await env.DB.prepare('SELECT * FROM api_tokens WHERE id = ?')
    .bind(id)
    .first<ApiTokenRow>();
  if (!row || row.user_id !== user.id) return fail(404, 'Token not found.');

  if (!row.revoked_at) {
    await env.DB.prepare('UPDATE api_tokens SET revoked_at = ? WHERE id = ?')
      .bind(Date.now(), id)
      .run();
  }

  return json({ revoked: true, id });
}
