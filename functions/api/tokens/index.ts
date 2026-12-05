/** List and create personal / CI-CD API tokens for the signed-in user. */
import { userBySub } from '../../_lib/db';
import { checkSameOrigin, fail, json, readString } from '../../_lib/http';
import { readSession } from '../../_lib/session';
import { generateApiToken, VALID_SCOPES, type TokenScope } from '../../_lib/tokens';
import type { ApiTokenRow, HandlerContext } from '../../_lib/types';

const MAX_ACTIVE_TOKENS = 20;
const SLUG_RE = /^[A-Za-z0-9][A-Za-z0-9._@+-]{1,127}$/;

function presentToken(row: ApiTokenRow) {
  return {
    id: row.id,
    name: row.name,
    token_prefix: row.token_prefix,
    scopes: row.scopes.split(',').filter(Boolean),
    allowed_packages: row.allowed_packages
      ? row.allowed_packages.split(',').filter(Boolean)
      : [],
    expires_at: row.expires_at,
    last_used_at: row.last_used_at,
    revoked_at: row.revoked_at,
    created_at: row.created_at,
  };
}

export async function onRequestGet({ request, env }: HandlerContext): Promise<Response> {
  const session = await readSession(request, env);
  if (!session) return fail(401, 'Not signed in.');
  const user = await userBySub(env, session.sub);
  if (!user) return fail(401, 'Account no longer exists.');
  if (user.banned_at) return fail(403, 'Account suspended.');

  const result = await env.DB.prepare(
    `SELECT * FROM api_tokens WHERE user_id = ? AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 50`,
  ).bind(user.id).all<ApiTokenRow>();

  return json({ tokens: result.results.map(presentToken) });
}

export async function onRequestPost({ request, env }: HandlerContext): Promise<Response> {
  const blocked = checkSameOrigin(request, env);
  if (blocked) return blocked;

  const session = await readSession(request, env);
  if (!session) return fail(401, 'Not signed in.');
  const user = await userBySub(env, session.sub);
  if (!user) return fail(401, 'Account no longer exists.');
  if (user.banned_at) return fail(403, 'Account suspended.');

  let body: Record<string, unknown>;
  try {
    body = await request.json() as Record<string, unknown>;
  } catch {
    return fail(400, 'Invalid JSON.');
  }

  const name = readString(body.name, 64);
  if (!name) return fail(400, 'Token name is required.');

  const rawScopes = Array.isArray(body.scopes) ? body.scopes : ['submit:update', 'submit:details'];
  const scopes = [...new Set(
    rawScopes
      .map((s) => String(s || '').trim())
      .filter((s): s is TokenScope => (VALID_SCOPES as readonly string[]).includes(s)),
  )];
  if (!scopes.length) {
    return fail(400, 'Select at least one valid scope.');
  }

  let allowedPackages = '';
  if (typeof body.allowed_packages === 'string' && body.allowed_packages.trim()) {
    const list = body.allowed_packages
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    for (const pkgId of list) {
      if (!SLUG_RE.test(pkgId)) {
        return fail(400, `Invalid package identifier in restriction: ${pkgId}`);
      }
    }
    allowedPackages = [...new Set(list)].join(',');
  }

  let expiresAt: number | null = null;
  if (body.expires_in_days !== undefined && body.expires_in_days !== null && body.expires_in_days !== '') {
    const days = Number(body.expires_in_days);
    if (!Number.isFinite(days) || days < 1 || days > 3650) {
      return fail(400, 'Expiration must be between 1 and 3650 days.');
    }
    expiresAt = Date.now() + Math.round(days) * 24 * 60 * 60 * 1000;
  }

  const countRow = await env.DB.prepare(
    `SELECT COUNT(*) AS count FROM api_tokens WHERE user_id = ? AND revoked_at IS NULL`,
  ).bind(user.id).first<{ count: number }>();
  if (Number(countRow?.count || 0) >= MAX_ACTIVE_TOKENS) {
    return fail(429, `Maximum of ${MAX_ACTIVE_TOKENS} active API tokens reached. Revoke an old token first.`);
  }

  const id = crypto.randomUUID();
  const now = Date.now();
  const { rawToken, tokenPrefix, tokenHash } = await generateApiToken();

  await env.DB.prepare(
    `INSERT INTO api_tokens
      (id, user_id, name, token_prefix, token_hash, scopes, allowed_packages, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(
    id,
    user.id,
    name,
    tokenPrefix,
    tokenHash,
    scopes.join(','),
    allowedPackages || null,
    expiresAt,
    now,
  ).run();

  const row = await env.DB.prepare('SELECT * FROM api_tokens WHERE id = ?').bind(id).first<ApiTokenRow>();
  if (!row) return fail(500, 'Could not create API token.');

  return json({
    token: presentToken(row),
    raw_token: rawToken,
  }, 201);
}
