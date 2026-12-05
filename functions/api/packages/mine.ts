/** Paquetes que puede actualizar la cuenta actual. */
import { isAdmin } from '../../_lib/admin';
import { listPackageRecords, profileByUser, userBySub } from '../../_lib/db';
import { fail, json } from '../../_lib/http';
import { readSession } from '../../_lib/session';
import type { HandlerContext } from '../../_lib/types';

export async function onRequestGet({ request, env }: HandlerContext): Promise<Response> {
  const session = await readSession(request, env);
  if (!session) return fail(401, 'Not signed in.');
  const user = await userBySub(env, session.sub);
  if (!user) return fail(401, 'La cuenta ya no existe.');

  const admin = isAdmin(env, user);
  const profile = await profileByUser(env, user.id);
  const records = await listPackageRecords(env);

  const ownedIds = records
    .filter((row) => row.user_id === user.id)
    .map((row) => row.id);
  const ids = records
    .filter((row) => admin || row.user_id === user.id)
    .map((row) => row.id);
  const banned = records.filter((row) => row.banned_at).map((row) => row.id);

  return json({
    admin,
    handle: profile?.handle || '',
    ids,
    owned_ids: ownedIds,
    banned,
  });
}
