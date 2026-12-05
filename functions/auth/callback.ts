import { fail, redirect } from '../_lib/http';
import { exchangeCode, IccountError, userInfo } from '../_lib/iccount';
import { upsertUser } from '../_lib/db';
import {
  clearStateCookie,
  createSessionCookie,
  readState,
  returnOrigin,
  safeNext,
  sessionSecret,
} from '../_lib/session';
import type { HandlerContext } from '../_lib/types';

export async function onRequestGet({ request, env }: HandlerContext): Promise<Response> {
  const url = new URL(request.url);
  const code = url.searchParams.get('code') || '';
  const state = url.searchParams.get('state') || '';
  const oauthError = url.searchParams.get('error');

  const stored = await readState(request, env);
  const origin = returnOrigin(stored?.origin, request, env);
  const problem = oauthError
    ? 'You cancelled access or Iccount denied it.'
    : !stored
      ? 'Your sign-in session expired. Please try again.'
      : state !== stored.state
        ? 'The Iccount response does not match this request.'
        : !code
          ? 'Iccount did not return a code.'
          : !sessionSecret(env)
            ? 'The store has no session secret configured.'
            : '';

  if (problem || !stored) {
    const response = redirect(`${origin}/account?error=${encodeURIComponent(problem || 'Invalid sign-in.')}`);
    response.headers.append('Set-Cookie', clearStateCookie(request, env));
    return response;
  }

  try {
    const tokens = await exchangeCode(env, request, code, stored.verifier);
    const profile = await userInfo(env, tokens.access_token);
    const user = await upsertUser(env, profile);
    const session = await createSessionCookie(user, env, request);

    const response = redirect(`${origin}${safeNext(stored.next)}`);
    response.headers.append('Set-Cookie', session);
    response.headers.append('Set-Cookie', clearStateCookie(request, env));
    return response;
  } catch (error) {
    const message = error instanceof IccountError
      ? error.message
      : 'Could not complete sign-in.';
    const response = redirect(`${origin}/account?error=${encodeURIComponent(message)}`);
    response.headers.append('Set-Cookie', clearStateCookie(request, env));
    return response;
  }
}

export function onRequestPost(): Response {
  return fail(405, 'Method not allowed.');
}
