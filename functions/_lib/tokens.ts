/** Personal / CI-CD API tokens (`p3p_...`) and unified request auth. */
import { randomToken, sha256 } from './crypto';
import { userById, userBySub } from './db';
import { readSession } from './session';
import type { ApiTokenRow, Env, User } from './types';

export const TOKEN_PREFIX = 'p3p_';
export const VALID_SCOPES = ['submit:new', 'submit:update', 'submit:details'] as const;
export type TokenScope = (typeof VALID_SCOPES)[number];

export interface AuthResult {
  user: User;
  authType: 'session' | 'token';
  token: ApiTokenRow | null;
}

export async function generateApiToken(): Promise<{
  rawToken: string;
  tokenPrefix: string;
  tokenHash: string;
}> {
  const rawToken = `${TOKEN_PREFIX}${randomToken(32)}`;
  const tokenPrefix = rawToken.slice(0, 12);
  const tokenHash = await sha256(rawToken);
  return { rawToken, tokenPrefix, tokenHash };
}

export async function authenticateRequest(
  request: Request,
  env: Env,
): Promise<AuthResult | { error: string; status: number } | null> {
  const authHeader = request.headers.get('authorization') || '';
  if (authHeader) {
    const match = authHeader.match(/^Bearer\s+(\S+)$/i);
    if (!match || !match[1].startsWith(TOKEN_PREFIX)) {
      return { error: 'Invalid Authorization header.', status: 401 };
    }
    const rawToken = match[1];
    const tokenHash = await sha256(rawToken);
    const row = await env.DB.prepare('SELECT * FROM api_tokens WHERE token_hash = ?')
      .bind(tokenHash)
      .first<ApiTokenRow>();
    if (!row || row.revoked_at) {
      return { error: 'Invalid or revoked API token.', status: 401 };
    }
    const now = Date.now();
    if (row.expires_at && row.expires_at <= now) {
      return { error: 'API token has expired.', status: 401 };
    }
    const user = await userById(env, row.user_id);
    if (!user) return { error: 'Account no longer exists.', status: 401 };
    if (user.banned_at) return { error: 'Account suspended.', status: 403 };

    await env.DB.prepare('UPDATE api_tokens SET last_used_at = ? WHERE id = ?')
      .bind(now, row.id)
      .run();

    return { user, authType: 'token', token: row };
  }

  const session = await readSession(request, env);
  if (!session) return null;
  const user = await userBySub(env, session.sub);
  if (!user) return { error: 'Account no longer exists.', status: 401 };
  return { user, authType: 'session', token: null };
}

export function tokenAllowsSubmission(
  token: ApiTokenRow,
  kind: 'new' | 'update' | 'details',
  slug: string,
): boolean {
  const scopes = new Set(
    String(token.scopes || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  );
  if (!scopes.has(`submit:${kind}`)) return false;

  const allowedRaw = String(token.allowed_packages || '').trim();
  if (!allowedRaw) return true;
  const allowed = new Set(
    allowedRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  );
  return allowed.has(slug);
}
