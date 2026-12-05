import { fail, redirect } from '../_lib/http';
import { randomToken } from '../_lib/crypto';
import { authorizationUrl, clientId } from '../_lib/iccount';
import { createStateCookie, safeNext, sessionSecret } from '../_lib/session';
import type { HandlerContext } from '../_lib/types';

export async function onRequestGet({ request, env }: HandlerContext): Promise<Response> {
  if (!clientId(env) || !env.ICCCOUNT_CLIENT_SECRET || !sessionSecret(env)) {
    return fail(503, 'Sign-in is not configured in this deployment.');
  }

  const state = randomToken(24);
  const verifier = randomToken(32);
  const next = safeNext(new URL(request.url).searchParams.get('next'));
  const origin = new URL(request.url).origin;
  const cookie = await createStateCookie(
    { state, verifier, next, origin, exp: Math.floor(Date.now() / 1000) + 600 },
    env,
    request,
  );

  const response = redirect(await authorizationUrl(env, request, state, verifier));
  response.headers.append('Set-Cookie', cookie);
  return response;
}
