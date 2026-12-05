import { submissionById, userBySub } from '../../_lib/db';
import { fail, json } from '../../_lib/http';
import { publicSubmission } from '../../_lib/present';
import { readSession } from '../../_lib/session';
import type { HandlerContext } from '../../_lib/types';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function onRequestGet({ request, env, params }: HandlerContext): Promise<Response> {
  const session = await readSession(request, env);
  if (!session) return fail(401, 'Not signed in.');
  const user = await userBySub(env, session.sub);
  if (!user) return fail(401, 'La cuenta ya no existe.');

  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  if (!id || !UUID_RE.test(id)) return fail(404, 'Submission not found.');

  const row = await submissionById(env, id);
  if (!row || row.user_id !== user.id) return fail(404, 'Submission not found.');
  return json({ submission: publicSubmission(row) });
}
