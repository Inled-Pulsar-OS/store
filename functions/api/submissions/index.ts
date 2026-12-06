import { signJson } from '../../_lib/crypto';
import { isAdmin } from '../../_lib/admin';
import {
  applyAuditOutcome,
  countActive,
  countSince,
  createSubmission,
  listSubmissions,
  packageRecord,
  profileByUser,
  submissionById,
} from '../../_lib/db';
import { dispatchSubmission, existingPackage, githubRepo } from '../../_lib/github';
import { checkSameOrigin, fail, json, readString, siteOrigin } from '../../_lib/http';
import { authenticateRequest, tokenAllowsSubmission } from '../../_lib/tokens';
import type { HandlerContext } from '../../_lib/types';
import { publicSubmission } from '../../_lib/present';
import { validateSubmission } from '../../_lib/validate';

const MAX_ACTIVE = 3;
const MAX_DAY = 10;
const MAX_BODY = 120_000;

export async function onRequestGet(context: HandlerContext): Promise<Response> {
  const auth = await authenticateRequest(context.request, context.env);
  if (!auth) return fail(401, 'Sign in to continue.');
  if ('error' in auth) return fail(auth.status, auth.error);
  const rows = await listSubmissions(context.env, auth.user.id);
  return json({ submissions: rows.map(publicSubmission) });
}

export async function onRequestPost(context: HandlerContext): Promise<Response> {
  const { request, env } = context;
  const auth = await authenticateRequest(request, env);
  if (!auth) return fail(401, 'Sign in to continue.');
  if ('error' in auth) return fail(auth.status, auth.error);

  if (auth.authType === 'session') {
    const origin = checkSameOrigin(request, env);
    if (origin) return origin;
  }

  const { user, token } = auth;
  const admin = isAdmin(env, user);

  if (user.banned_at) {
    return fail(403, 'This account is suspended, so it cannot publish right now.');
  }

  if (!env.GITHUB_TOKEN || !env.AUDIT_CALLBACK_SECRET) {
    return fail(503, 'Publishing is not configured in this deployment yet.');
  }

  const raw = await request.text();
  if (raw.length > MAX_BODY) return fail(413, 'The submission is too large.');
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw);
  } catch {
    return fail(400, 'The submission is not valid JSON.');
  }
  if (!body || typeof body !== 'object') return fail(400, 'Invalid submission.');

  const kindRaw = readString(body.kind, 16);
  const preKind = kindRaw === 'update' || kindRaw === 'details' ? kindRaw : 'new';
  const preId = readString(body.id, 128);

  let existing: Record<string, unknown> | null = null;
  if (preId) {
    try {
      existing = await existingPackage(env, preId);
    } catch (error) {
      console.error('existingPackage failed', error);
      return fail(502, 'Could not check whether the identifier is available.');
    }
  }

  const mergedBody: Record<string, unknown> =
    preKind !== 'new' && existing
      ? {
          name: existing.name,
          type: existing.type,
          summary: existing.summary,
          description: existing.description,
          developer: existing.developer,
          license: existing.license,
          icon: existing.icon,
          repo: existing.source,
          ...body,
        }
      : body;

  const validated = validateSubmission(mergedBody, user.name || user.iccount_sub);
  if ('error' in validated) return fail(400, validated.error);
  const { data } = validated;

  if (data.kind === 'new' && !admin) {
    const profile = await profileByUser(env, user.id);
    data.developer = profile?.handle || user.name || user.iccount_sub;
  }

  if (token && !tokenAllowsSubmission(token, data.kind, data.id)) {
    return fail(403, `API token is not authorized for ${data.kind} on "${data.id}".`);
  }

  if (await countActive(env, user.id) >= MAX_ACTIVE) {
    return fail(429, 'You already have several submissions queued. Wait for them to finish before sending another.');
  }
  if (await countSince(env, user.id, Date.now() - 24 * 60 * 60 * 1000) >= MAX_DAY) {
    return fail(429, 'You have reached the limit of 10 submissions per day.');
  }

  if (!preId || preId !== data.id) {
    try {
      existing = await existingPackage(env, data.id);
    } catch (error) {
      console.error('existingPackage failed', error);
      return fail(502, 'Could not check whether the identifier is available.');
    }
  }
  const record = await packageRecord(env, data.id);
  if (record?.banned_at && !admin) {
    return fail(403, 'This package was removed from the store by an administrator.');
  }

  if (data.kind === 'new') {
    if (existing) {
      return fail(409, 'That identifier is already published. Use the update form instead.');
    }
  } else {
    if (!existing) {
      return fail(404, 'Package not found. Use the new package form instead.');
    }
    const source = typeof existing.source === 'string'
      ? existing.source.replace(/\.git$/, '').replace(/\/$/, '').toLowerCase()
      : '';
    if (!source || source !== data.repoUrl.toLowerCase()) {
      return fail(409, 'That identifier is published from another repository.');
    }

    const ownerId = record?.user_id || '';
    if (!admin && ownerId && ownerId !== user.id) {
      return fail(403, 'Only the contributor who published this package can change it.');
    }
    if (!admin && !ownerId) {
      return fail(403, 'This package is not linked to your account yet. Ask an administrator to assign it to you.');
    }
  }

  const id = crypto.randomUUID();
  try {
    await createSubmission(env, {
      ...data,
      id,
      userId: user.id,
      slug: data.id,
    });

    const token = await signJson(
      { id, exp: Math.floor(Date.now() / 1000) + 2 * 60 * 60 },
      env.AUDIT_CALLBACK_SECRET,
    );
    const reqOrigin = new URL(request.url).origin;
    const internalOrigin = reqOrigin.endsWith('.pages.dev') ? reqOrigin : 'https://pulsar-store.pages.dev';
    const bundleUrl = `${internalOrigin}/api/internal/bundle?token=${encodeURIComponent(token)}`;
    await dispatchSubmission(env, id, bundleUrl);
  } catch (error) {
    console.error('submission failed', error);
    await applyAuditOutcome(env, id, {
      status: 'error',
      error: 'Could not start the audit in GitHub Actions.',
    }).catch(() => undefined);
    return fail(502, 'Could not start the audit. The submission was not published.');
  }

  const row = await submissionById(env, id);
  return json({
    submission: row ? publicSubmission(row) : { id, status: 'queued' },
    repository: githubRepo(env),
  }, 201);
}
