import { signJson } from '../../_lib/crypto';
import {
  applyAuditOutcome,
  countActive,
  countSince,
  createSubmission,
  listSubmissions,
  submissionById,
  userBySub,
} from '../../_lib/db';
import { dispatchSubmission, existingPackage, githubRepo } from '../../_lib/github';
import { checkSameOrigin, fail, json, siteOrigin } from '../../_lib/http';
import { readSession } from '../../_lib/session';
import type { HandlerContext } from '../../_lib/types';
import { publicSubmission } from '../../_lib/present';
import { validateSubmission } from '../../_lib/validate';

const MAX_ACTIVE = 3;
const MAX_DAY = 10;
const MAX_BODY = 120_000;

async function currentUser(context: HandlerContext) {
  const session = await readSession(context.request, context.env);
  if (!session) return { error: fail(401, 'Sign in to continue.') } as const;
  const user = await userBySub(context.env, session.sub);
  if (!user) return { error: fail(401, 'La cuenta ya no existe.') } as const;
  return { user } as const;
}

export async function onRequestGet(context: HandlerContext): Promise<Response> {
  const auth = await currentUser(context);
  if ('error' in auth) return auth.error;
  const rows = await listSubmissions(context.env, auth.user.id);
  return json({ submissions: rows.map(publicSubmission) });
}

export async function onRequestPost(context: HandlerContext): Promise<Response> {
  const { request, env } = context;
  const origin = checkSameOrigin(request, env);
  if (origin) return origin;

  const auth = await currentUser(context);
  if ('error' in auth) return auth.error;
  const { user } = auth;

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

  const validated = validateSubmission(body, user.name || user.iccount_sub);
  if ('error' in validated) return fail(400, validated.error);
  const { data } = validated;

  if (await countActive(env, user.id) >= MAX_ACTIVE) {
    return fail(429, 'You already have several submissions queued. Wait for them to finish before sending another.');
  }
  if (await countSince(env, user.id, Date.now() - 24 * 60 * 60 * 1000) >= MAX_DAY) {
    return fail(429, 'You have reached the limit of 10 submissions per day.');
  }

  let existing: Record<string, unknown> | null;
  try {
    existing = await existingPackage(env, data.id);
  } catch (error) {
    console.error('existingPackage failed', error);
    return fail(502, 'Could not check whether the identifier is available.');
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
  }

  const id = crypto.randomUUID();
  try {
    await createSubmission(env, {
      ...data,
      userId: user.id,
      slug: data.id,
    });

    const token = await signJson(
      { id, exp: Math.floor(Date.now() / 1000) + 2 * 60 * 60 },
      env.AUDIT_CALLBACK_SECRET,
    );
    const bundleUrl = `${siteOrigin(request, env)}/api/internal/bundle?token=${encodeURIComponent(token)}`;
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
