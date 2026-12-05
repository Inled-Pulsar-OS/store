/** API de GitHub desde el Worker. El token solo existe como secreto. */

import type { Env } from './types';

export function githubRepo(env: Env): string {
  return String(env.GITHUB_REPO || 'InledGroup/store').trim();
}

function token(env: Env): string {
  return String(env.GITHUB_TOKEN || '').trim();
}

async function api(env: Env, path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`https://api.github.com${path}`, {
    ...init,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token(env)}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'pulsar-store',
      ...(init.headers as Record<string, string> | undefined),
    },
  });
}

/** Manifiesto ya publicado con ese id, o null si el id está libre. */
export async function existingPackage(
  env: Env,
  id: string,
): Promise<Record<string, unknown> | null> {
  const response = await api(
    env,
    `/repos/${githubRepo(env)}/contents/packages/${encodeURIComponent(id)}/package.json`,
  );
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`GitHub respondió ${response.status} al comprobar el id.`);
  const payload = await response.json() as { content?: string; encoding?: string };
  if (!payload.content) return null;
  const binary = atob(payload.content.replace(/\n/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return JSON.parse(new TextDecoder().decode(bytes));
}

/** repository_dispatch: el flujo de auditoría vive en la rama por defecto. */
export async function dispatchSubmission(
  env: Env,
  submissionId: string,
  bundleUrl: string,
): Promise<void> {
  const response = await api(env, `/repos/${githubRepo(env)}/dispatches`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      event_type: 'pulsar-submission',
      client_payload: { submission_id: submissionId, bundle_url: bundleUrl },
    }),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`GitHub Actions rejected the submission (${response.status}). ${detail.slice(0, 200)}`);
  }
}
