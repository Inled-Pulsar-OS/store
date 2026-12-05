import { checkSameOrigin, fail, redirect } from '../_lib/http';
import { clearSessionCookie } from '../_lib/session';
import type { HandlerContext } from '../_lib/types';

export async function onRequestPost({ request, env }: HandlerContext): Promise<Response> {
  const origin = checkSameOrigin(request, env);
  if (origin) return origin;
  const response = redirect('/');
  response.headers.append('Set-Cookie', clearSessionCookie(request, env));
  return response;
}

export function onRequestGet(): Response {
  return fail(405, 'Use POST to sign out.');
}
