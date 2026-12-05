import { isAdmin } from '../../_lib/admin';
import { json, fail } from '../../_lib/http';
import { userBySub } from '../../_lib/db';
import { readSession } from '../../_lib/session';
import type { HandlerContext } from '../../_lib/types';

export async function onRequestGet({ request, env }: HandlerContext): Promise<Response> {
  const session = await readSession(request, env);
  if (!session) return fail(401, 'Not signed in.');
  const user = await userBySub(env, session.sub);
  if (!user) return fail(401, 'La cuenta ya no existe.');
  return json({
    user: {
      sub: user.iccount_sub,
      name: user.name,
      email: user.email,
      picture: user.picture,
      admin: isAdmin(env, user),
      banned: Boolean(user.banned_at),
    },
  });
}
