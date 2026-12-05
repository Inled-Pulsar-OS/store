/** Lo descarga GitHub Actions con un token firmado y caducable. */
import { verifyJson } from '../../_lib/crypto';
import { submissionById } from '../../_lib/db';
import { fail, json } from '../../_lib/http';
import type { HandlerContext } from '../../_lib/types';

export async function onRequestGet({ request, env }: HandlerContext): Promise<Response> {
  const secret = String(env.AUDIT_CALLBACK_SECRET || '');
  if (!secret) return fail(503, 'Audit not configured.');

  const token = new URL(request.url).searchParams.get('token') || '';
  const payload = await verifyJson<{ id?: string; exp?: number }>(token, secret);
  if (!payload || typeof payload.id !== 'string') return fail(401, 'Invalid token.');
  if (!Number.isFinite(payload.exp) || payload.exp! < Math.floor(Date.now() / 1000)) {
    return fail(401, 'Expired token.');
  }

  const row = await submissionById(env, payload.id);
  if (!row) return fail(404, 'Submission not found.');

  return json({
    submission: {
      id: row.id,
      kind: row.kind || 'new',
      slug: row.slug,
      name: row.name,
      version: row.version,
      type: row.type,
      summary: row.summary,
      description: row.description,
      readme: row.readme,
      repo_url: row.repo_url,
      asset_url: row.asset_url,
      icon_url: row.icon_url,
      developer: row.developer,
      license: row.license,
      notes: row.notes,
      source_url: row.source_url,
      created_at: row.created_at,
    },
  });
}
