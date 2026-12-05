/** Cliente OAuth 2.0 + OIDC de iccount. El secreto vive solo en el Worker. */

import { sha256 } from './crypto';
import { siteOrigin } from './http';
import type { Env } from './types';

export class IccountError extends Error {}

export function issuer(env: Env): string {
  return String(env.ICCCOUNT_ISSUER || 'https://iccount.inled.es').replace(/\/$/, '');
}

export function clientId(env: Env): string {
  return String(env.ICCCOUNT_CLIENT_ID || '').trim();
}

export function redirectUri(request: Request, env: Env): string {
  const configured = String(env.ICCCOUNT_REDIRECT_URI || '').trim();
  return configured || `${siteOrigin(request, env)}/auth/callback`;
}

export async function authorizationUrl(
  env: Env,
  request: Request,
  state: string,
  verifier: string,
): Promise<string> {
  const challenge = await sha256(verifier);
  const url = new URL(`${issuer(env)}/oauth/authorize`);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', clientId(env));
  url.searchParams.set('redirect_uri', redirectUri(request, env));
  url.searchParams.set('scope', 'openid profile email');
  url.searchParams.set('state', state);
  url.searchParams.set('code_challenge', challenge);
  url.searchParams.set('code_challenge_method', 'S256');
  return url.toString();
}

export async function exchangeCode(
  env: Env,
  request: Request,
  code: string,
  verifier: string,
): Promise<{ access_token: string }> {
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri(request, env),
    code_verifier: verifier,
    client_id: clientId(env),
    client_secret: String(env.ICCCOUNT_CLIENT_SECRET || ''),
  });

  let response: Response;
  try {
    response = await fetch(`${issuer(env)}/oauth/token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body,
    });
  } catch {
    throw new IccountError('Could not reach Iccount.');
  }

  let payload: Record<string, unknown> = {};
  try {
    payload = await response.json();
  } catch {
    /* respuesta no JSON */
  }
  if (!response.ok || typeof payload.access_token !== 'string') {
    throw new IccountError(
      typeof payload.error_description === 'string'
        ? payload.error_description
        : `Iccount rejected the code (${response.status}).`,
    );
  }
  return { access_token: payload.access_token };
}

export interface IccountUser {
  sub: string;
  name?: string;
  email?: string;
  picture?: string;
}

export async function userInfo(env: Env, accessToken: string): Promise<IccountUser> {
  let response: Response;
  try {
    response = await fetch(`${issuer(env)}/oauth/userinfo`, {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
    });
  } catch {
    throw new IccountError('Could not read the Iccount profile.');
  }
  if (!response.ok) throw new IccountError('The Iccount token is not valid.');
  const payload = await response.json() as Record<string, unknown>;
  if (typeof payload.sub !== 'string' || !payload.sub) {
    throw new IccountError('Iccount did not return a user identifier.');
  }
  return {
    sub: payload.sub,
    name: typeof payload.name === 'string' ? payload.name : undefined,
    email: typeof payload.email === 'string' ? payload.email : undefined,
    picture: typeof payload.picture === 'string' ? payload.picture : undefined,
  };
}
