import type { SubmissionRow } from './types';

/** Forma pública de un envío: sin README ni campos internos. */
export function publicSubmission(row: SubmissionRow) {
  let report: unknown = null;
  if (row.report) {
    try { report = JSON.parse(row.report); } catch { report = null; }
  }
  let events: unknown[] = [];
  if (row.events) {
    try { events = JSON.parse(row.events) as unknown[]; } catch { events = []; }
  }
  return {
    id: row.id,
    kind: row.kind || 'new',
    events: Array.isArray(events) ? events : [],
    slug: row.slug,
    name: row.name,
    version: row.version,
    type: row.type,
    status: row.status,
    release_url: row.release_url,
    error: row.error,
    report,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}
