/** Perfil público por handle. */
import { profileByHandle } from '../../_lib/db';
import { fail, json } from '../../_lib/http';
import type { HandlerContext } from '../../_lib/types';
import { renderMarkdown } from '../../../src/lib/markdown';

const HANDLE_RE = /^[a-z0-9][a-z0-9._-]{2,31}$/;

export async function onRequestGet({ env, params }: HandlerContext): Promise<Response> {
  const raw = Array.isArray(params.handle) ? params.handle[0] : params.handle;
  const handle = String(raw || '').toLowerCase();
  if (!HANDLE_RE.test(handle)) return fail(404, 'Profile not found.');

  const profile = await profileByHandle(env, handle);
  if (!profile) return fail(404, 'Profile not found.');

  return json({
    profile: {
      handle: profile.handle,
      display_name: profile.display_name || profile.handle,
      avatar_url: profile.avatar_url || '',
      bio_html: profile.bio ? renderMarkdown(profile.bio) : '',
      updated_at: profile.updated_at,
    },
  });
}
