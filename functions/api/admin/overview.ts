/** Panel de superusuario: usuarios, paquetes y envíos recientes. */
import { isAdmin } from '../../_lib/admin';
import { listPackageRecords, listRecentSubmissions, listUsers, profileByUser, userBySub } from '../../_lib/db';
import { fail, json } from '../../_lib/http';
import { readSession } from '../../_lib/session';
import type { HandlerContext } from '../../_lib/types';

export async function onRequestGet({ request, env }: HandlerContext): Promise<Response> {
  const session = await readSession(request, env);
  if (!session) return fail(401, 'Not signed in.');
  const user = await userBySub(env, session.sub);
  if (!user) return fail(401, 'La cuenta ya no existe.');
  if (!isAdmin(env, user)) return fail(403, 'Administrators only.');

  const users = await listUsers(env);
  const profiles = new Map<string, string>();
  for (const account of users) {
    const profile = await profileByUser(env, account.id);
    if (profile) profiles.set(account.id, profile.handle);
  }

  const submissions = (await listRecentSubmissions(env, 40)).map((row) => {
    const account = users.find((entry) => entry.id === row.user_id);
    return {
      id: row.id,
      kind: row.kind || 'new',
      slug: row.slug,
      name: row.name,
      version: row.version,
      status: row.status,
      user_id: row.user_id,
      user_label: account ? (profiles.get(account.id) || account.email || account.name || '') : '',
      created_at: row.created_at,
      error: row.error,
    };
  });

  return json({
    admin: { email: user.email, name: user.name },
    users: users.map((account) => ({
      id: account.id,
      name: account.name || '',
      email: account.email || '',
      handle: profiles.get(account.id) || '',
      banned: Boolean(account.banned_at),
      ban_reason: account.ban_reason || '',
      created_at: account.created_at,
      last_login_at: account.last_login_at,
    })),
    packages: (await listPackageRecords(env)).map((row) => ({
      id: row.id,
      owner_id: row.user_id || '',
      banned: Boolean(row.banned_at),
      ban_reason: row.ban_reason || '',
    })),
    submissions,
  });
}
