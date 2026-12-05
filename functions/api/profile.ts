/** Perfil público del creador: se edita desde la cuenta. */
import { profileByHandle, profileByUser, upsertProfile, userBySub } from '../_lib/db';
import { checkSameOrigin, fail, json, readString } from '../_lib/http';
import { readSession } from '../_lib/session';
import type { HandlerContext } from '../_lib/types';
import { publicHttpsUrl } from '../_lib/validate';

const HANDLE_RE = /^[a-z0-9][a-z0-9._-]{2,31}$/;

async function currentUser({ request, env }: HandlerContext) {
  const session = await readSession(request, env);
  if (!session) return null;
  return userBySub(env, session.sub);
}

function suggestedHandle(name: string): string {
  const base = name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 32);
  return HANDLE_RE.test(base) ? base : 'contributor';
}

export async function onRequestGet(context: HandlerContext): Promise<Response> {
  const user = await currentUser(context);
  if (!user) return fail(401, 'Not signed in.');
  if (user.banned_at) return fail(403, 'Account suspended.');
  const profile = await profileByUser(context.env, user.id);
  return json({
    profile: profile
      ? {
        handle: profile.handle,
        display_name: profile.display_name || '',
        avatar_url: profile.avatar_url || '',
        bio: profile.bio || '',
      }
      : {
        handle: suggestedHandle(user.name || user.iccount_sub),
        display_name: user.name || '',
        avatar_url: user.picture || '',
        bio: '',
      },
  });
}

export async function onRequestPut(context: HandlerContext): Promise<Response> {
  const { request, env } = context;
  const blocked = checkSameOrigin(request, env);
  if (blocked) return blocked;
  const user = await currentUser(context);
  if (!user) return fail(401, 'Not signed in.');
  if (user.banned_at) return fail(403, 'Account suspended.');

  let body: Record<string, unknown>;
  try {
    body = await request.json() as Record<string, unknown>;
  } catch {
    return fail(400, 'Invalid JSON.');
  }

  const handle = readString(body.handle, 32).toLowerCase();
  if (!HANDLE_RE.test(handle)) {
    return fail(400, 'Handle must be 3-32 characters: letters, numbers, . _ -');
  }
  const displayName = readString(body.display_name, 60);
  const rawAvatar = readString(body.avatar_url, 1000);
  const avatar = rawAvatar ? publicHttpsUrl(rawAvatar) : '';
  if (rawAvatar && !avatar) return fail(400, 'The photo must be a public https URL.');
  const bio = readString(body.bio, 8000);

  const other = await profileByHandle(env, handle);
  if (other && other.user_id !== user.id) {
    return fail(409, 'That handle is already taken.');
  }

  const profile = await upsertProfile(env, user.id, {
    handle,
    displayName: displayName || user.name || handle,
    avatarUrl: avatar || '',
    bio,
  });
  return json({
    profile: {
      handle: profile.handle,
      display_name: profile.display_name || '',
      avatar_url: profile.avatar_url || '',
      bio: profile.bio || '',
    },
  });
}
