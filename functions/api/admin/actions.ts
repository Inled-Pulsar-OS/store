/** Acciones de superusuario: banear cuentas, banear paquetes y asignarlos. */
import { isAdmin } from '../../_lib/admin';
import {
  banPackage,
  banUser,
  packageRecord,
  profileByHandle,
  setPackageOwner,
  userById,
  userBySub,
} from '../../_lib/db';
import { checkSameOrigin, fail, json, readString } from '../../_lib/http';
import { readSession } from '../../_lib/session';
import type { HandlerContext } from '../../_lib/types';

export async function onRequestPost({ request, env }: HandlerContext): Promise<Response> {
  const origin = checkSameOrigin(request, env);
  if (origin) return origin;

  const session = await readSession(request, env);
  if (!session) return fail(401, 'Not signed in.');
  const actor = await userBySub(env, session.sub);
  if (!actor) return fail(401, 'La cuenta ya no existe.');
  if (actor.banned_at) return fail(403, 'Account suspended.');
  if (!isAdmin(env, actor)) return fail(403, 'Administrators only.');

  let body: Record<string, unknown>;
  try {
    body = await request.json() as Record<string, unknown>;
  } catch {
    return fail(400, 'Invalid JSON.');
  }

  const action = readString(body.action, 40);
  const reason = readString(body.reason, 200);

  if (action === 'user.ban' || action === 'user.unban') {
    const id = readString(body.user_id, 64);
    const target = await userById(env, id);
    if (!target) return fail(404, 'Account not found.');
    if (target.id === actor.id) return fail(400, 'You cannot suspend your own account.');
    await banUser(env, id, action === 'user.ban', reason);
    return json({ ok: true });
  }

  if (action === 'package.ban' || action === 'package.unban') {
    const id = readString(body.id, 128);
    if (!id) return fail(400, 'Missing package id.');
    await banPackage(env, id, action === 'package.ban', reason);
    return json({ ok: true });
  }

  if (action === 'package.assign') {
    const id = readString(body.id, 128);
    if (!id) return fail(400, 'Missing package id.');
    const handle = readString(body.handle, 32).toLowerCase();
    if (!handle) {
      await setPackageOwner(env, id, null);
      return json({ ok: true, owner: null });
    }
    const profile = await profileByHandle(env, handle);
    if (!profile) return fail(404, 'No 3pp profile uses that handle.');
    const owner = await userById(env, profile.user_id);
    if (!owner) return fail(404, 'That profile has no account.');
    await setPackageOwner(env, id, owner.id);
    return json({ ok: true, owner: { id: owner.id, handle: profile.handle } });
  }

  if (action === 'package.status') {
    const id = readString(body.id, 128);
    const record = await packageRecord(env, id);
    return json({
      id,
      banned: Boolean(record?.banned_at),
      owner_id: record?.user_id || '',
    });
  }

  return fail(400, 'Unknown action.');
}
