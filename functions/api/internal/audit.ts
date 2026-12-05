/** Callback firmado desde GitHub Actions con el resultado de la auditoría. */
import { verifyHmac } from '../../_lib/crypto';
import {
  appendAuditEvent,
  applyAuditOutcome,
  claimPackage,
  markAuditing,
  submissionById,
} from '../../_lib/db';
import { fail, json } from '../../_lib/http';
import type { HandlerContext } from '../../_lib/types';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA_RE = /^[a-f0-9]{64}$/i;
const MAX_BODY = 400_000;

export async function onRequestPost({ request, env }: HandlerContext): Promise<Response> {
  const secret = String(env.AUDIT_CALLBACK_SECRET || '');
  if (!secret) return fail(503, 'Audit not configured.');

  const raw = await request.text();
  if (raw.length > MAX_BODY) return fail(413, 'Report too large.');

  const signature = request.headers.get('x-pulsar-signature') || '';
  if (!(await verifyHmac(secret, raw, signature))) return fail(401, 'Invalid signature.');

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw);
  } catch {
    return fail(400, 'Invalid JSON.');
  }

  const id = typeof body.submission_id === 'string' ? body.submission_id : '';
  if (!UUID_RE.test(id)) return fail(400, 'Invalid submission.');
  const row = await submissionById(env, id);
  if (!row) return fail(404, 'Submission not found.');

  if (body.status === 'auditing') {
    await markAuditing(env, id);
    await appendAuditEvent(env, id, {
      stage: typeof body.stage === 'string' ? body.stage : 'auditing',
      message: typeof body.message === 'string' ? body.message : 'Auditing…',
      status: 'info',
    });
    return json({ ok: true });
  }

  const status = body.status;
  if (status !== 'approved' && status !== 'rejected' && status !== 'error') {
    return fail(400, 'Invalid status.');
  }

  const releaseUrl = typeof body.release_url === 'string' ? body.release_url : '';
  if (releaseUrl && !/^https:\/\//.test(releaseUrl)) {
    return fail(400, 'The release URL is not https.');
  }
  const sha256 = typeof body.sha256 === 'string' && SHA_RE.test(body.sha256)
    ? body.sha256.toLowerCase()
    : undefined;
  const size = Number.isFinite(Number(body.size)) ? Math.max(0, Number(body.size)) : undefined;

  await applyAuditOutcome(env, id, {
    status,
    report: body.report && typeof body.report === 'object' ? body.report : undefined,
    releaseUrl,
    sha256,
    size,
    sourceUrl: typeof body.source_url === 'string' ? body.source_url : undefined,
    error: typeof body.error === 'string' ? body.error.slice(0, 500) : undefined,
  });

  // Un envío nuevo publicado fija al autor como dueño del paquete.
  if (status === 'approved' && row.kind === 'new') {
    await claimPackage(env, row.slug, row.user_id);
  }

  return json({ ok: true });
}
