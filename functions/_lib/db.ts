/** Acceso a D1. Sin ORM: consultas explícitas y parámetros ligados. */

import type { Env, ProfileRow, SubmissionRow, User } from './types';

export async function upsertUser(
  env: Env,
  claims: { sub: string; name?: string; email?: string; picture?: string },
): Promise<User> {
  const now = Date.now();
  const existing = await env.DB.prepare(
    'SELECT * FROM users WHERE iccount_sub = ?',
  ).bind(claims.sub).first<User>();

  if (existing) {
    await env.DB.prepare(
      `UPDATE users SET name = ?, email = ?, picture = ?, last_login_at = ? WHERE id = ?`,
    ).bind(
      claims.name ?? existing.name,
      claims.email ?? existing.email,
      claims.picture ?? existing.picture,
      now,
      existing.id,
    ).run();
    return {
      ...existing,
      name: claims.name ?? existing.name,
      email: claims.email ?? existing.email,
      picture: claims.picture ?? existing.picture,
      last_login_at: now,
    };
  }

  const user: User = {
    id: crypto.randomUUID(),
    iccount_sub: claims.sub,
    name: claims.name ?? null,
    email: claims.email ?? null,
    picture: claims.picture ?? null,
    created_at: now,
    last_login_at: now,
  };
  await env.DB.prepare(
    `INSERT INTO users (id, iccount_sub, name, email, picture, created_at, last_login_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).bind(
    user.id, user.iccount_sub, user.name, user.email, user.picture,
    user.created_at, user.last_login_at,
  ).run();
  return user;
}

export async function userBySub(env: Env, sub: string): Promise<User | null> {
  return env.DB.prepare('SELECT * FROM users WHERE iccount_sub = ?').bind(sub).first<User>();
}

export interface SubmissionInput {
  id: string;
  userId: string;
  kind: 'new' | 'update' | 'details';
  slug: string;
  name: string;
  version: string;
  type: string;
  summary: string;
  description: string;
  readme: string;
  repoUrl: string;
  assetUrl: string;
  iconUrl: string;
  developer: string;
  license: string;
  notes: string;
  sourceUrl: string;
}

export async function createSubmission(env: Env, input: SubmissionInput): Promise<SubmissionRow> {
  const now = Date.now();
  await env.DB.prepare(
    `INSERT INTO submissions
      (id, user_id, status, kind, events, slug, name, version, type, summary, description, readme,
       repo_url, asset_url, icon_url, developer, license, notes, source_url,
       created_at, updated_at)
     VALUES (?, ?, 'queued', ?, '[]', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(
    input.id, input.userId, input.kind, input.slug, input.name, input.version, input.type,
    input.summary, input.description, input.readme, input.repoUrl, input.assetUrl,
    input.iconUrl, input.developer, input.license, input.notes, input.sourceUrl,
    now, now,
  ).run();
  const row = await submissionById(env, input.id);
  if (!row) throw new Error('Could not save the submission.');
  return row;
}

export async function submissionById(env: Env, id: string): Promise<SubmissionRow | null> {
  return env.DB.prepare('SELECT * FROM submissions WHERE id = ?').bind(id).first<SubmissionRow>();
}

export async function listSubmissions(env: Env, userId: string, limit = 50): Promise<SubmissionRow[]> {
  const result = await env.DB.prepare(
    `SELECT * FROM submissions WHERE user_id = ?
     ORDER BY created_at DESC LIMIT ?`,
  ).bind(userId, limit).all<SubmissionRow>();
  return result.results;
}

export async function countActive(env: Env, userId: string): Promise<number> {
  const row = await env.DB.prepare(
    `SELECT COUNT(*) AS total FROM submissions
     WHERE user_id = ? AND status IN ('queued', 'auditing')`,
  ).bind(userId).first<{ total: number }>();
  return Number(row?.total || 0);
}

export async function countSince(env: Env, userId: string, since: number): Promise<number> {
  const row = await env.DB.prepare(
    'SELECT COUNT(*) AS total FROM submissions WHERE user_id = ? AND created_at >= ?',
  ).bind(userId, since).first<{ total: number }>();
  return Number(row?.total || 0);
}

export async function markAuditing(env: Env, id: string): Promise<void> {
  await env.DB.prepare(
    `UPDATE submissions SET status = 'auditing', updated_at = ?
     WHERE id = ? AND status = 'queued'`,
  ).bind(Date.now(), id).run();
}

export async function appendAuditEvent(
  env: Env,
  id: string,
  event: { stage: string; message: string; status?: string },
): Promise<void> {
  const row = await submissionById(env, id);
  if (!row) return;
  let events: unknown[] = [];
  if (row.events) {
    try { events = JSON.parse(row.events) as unknown[]; } catch { events = []; }
  }
  if (!Array.isArray(events)) events = [];
  events.push({
    at: Date.now(),
    stage: String(event.stage || 'audit').slice(0, 40),
    message: String(event.message || '').slice(0, 300),
    status: String(event.status || 'info').slice(0, 20),
  });
  await env.DB.prepare(
    'UPDATE submissions SET events = ?, updated_at = ? WHERE id = ?',
  ).bind(JSON.stringify(events.slice(-60)), Date.now(), id).run();
}

export async function profileByUser(env: Env, userId: string): Promise<ProfileRow | null> {
  return env.DB.prepare('SELECT * FROM profiles WHERE user_id = ?').bind(userId).first<ProfileRow>();
}

export async function profileByHandle(env: Env, handle: string): Promise<ProfileRow | null> {
  return env.DB.prepare('SELECT * FROM profiles WHERE handle = ?').bind(handle).first<ProfileRow>();
}

export async function upsertProfile(
  env: Env,
  userId: string,
  input: { handle: string; displayName: string; avatarUrl: string; bio: string },
): Promise<ProfileRow> {
  const now = Date.now();
  const existing = await profileByUser(env, userId);
  if (existing) {
    await env.DB.prepare(
      `UPDATE profiles SET handle = ?, display_name = ?, avatar_url = ?, bio = ?, updated_at = ?
       WHERE user_id = ?`,
    ).bind(input.handle, input.displayName, input.avatarUrl, input.bio, now, userId).run();
  } else {
    await env.DB.prepare(
      `INSERT INTO profiles (user_id, handle, display_name, avatar_url, bio, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).bind(userId, input.handle, input.displayName, input.avatarUrl, input.bio, now, now).run();
  }
  const row = await profileByUser(env, userId);
  if (!row) throw new Error('Could not save the profile.');
  return row;
}

export interface AuditOutcome {
  status: 'approved' | 'rejected' | 'error';
  report?: unknown;
  releaseUrl?: string;
  sha256?: string;
  size?: number;
  sourceUrl?: string;
  error?: string;
}

export async function applyAuditOutcome(env: Env, id: string, outcome: AuditOutcome): Promise<void> {
  const now = Date.now();
  await env.DB.prepare(
    `UPDATE submissions
     SET status = ?, report = COALESCE(?, report), release_url = COALESCE(?, release_url),
         sha256 = COALESCE(?, sha256), size = COALESCE(?, size),
         source_url = COALESCE(?, source_url), error = ?, updated_at = ?
     WHERE id = ?`,
  ).bind(
    outcome.status,
    outcome.report ? JSON.stringify(outcome.report) : null,
    outcome.releaseUrl || null,
    outcome.sha256 || null,
    typeof outcome.size === 'number' ? outcome.size : null,
    outcome.sourceUrl || null,
    outcome.error || null,
    now,
    id,
  ).run();
  await appendAuditEvent(env, id, {
    stage: outcome.status,
    message: outcome.error || (outcome.status === 'approved' ? 'Approved and published.' : 'Finished.'),
    status: outcome.status,
  });
}
