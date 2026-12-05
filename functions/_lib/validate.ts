/** Validación estricta de lo que llega al formulario. */

import { readString } from './http';

export const TYPES = [
  'flatpak', 'deb', 'rpm', 'arch', 'appimage',
  'gnome-extension', 'sayri-skill', 'sayri-plugin', 'archive',
] as const;

export type PackageType = typeof TYPES[number];

export interface SubmissionData {
  id: string;
  kind: 'new' | 'update' | 'details';
  name: string;
  version: string;
  type: PackageType;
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

const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._@+-]{1,127}$/;
const VERSION_RE = /^[A-Za-z0-9][A-Za-z0-9.+_~-]{0,63}$/;

function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.localhost')) return true;
  if (host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.home.arpa')) return true;
  if (host === 'metadata.google.internal' || host === 'metadata') return true;
  if (host.startsWith('[')) return true; // IPv6 literal: no lo necesitamos.

  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
  }
  return false;
}

/** URL https pública, sin credenciales, puerto estándar y host no interno. */
export function publicHttpsUrl(raw: string, { required = true } = {}): string | null {
  if (!raw) return required ? null : '';
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  if (url.username || url.password) return null;
  if (url.port && url.port !== '443' && url.port !== '80') return null;
  if (!url.hostname || isPrivateHost(url.hostname)) return null;
  if (raw.length > 1000) return null;
  return url.toString();
}

/** Repositorio de GitHub, que es lo que audita el flujo de Actions. */
export function githubRepo(raw: string): string | null {
  const url = publicHttpsUrl(raw);
  if (!url) return null;
  const parsed = new URL(url);
  if (parsed.hostname !== 'github.com' && parsed.hostname !== 'www.github.com') return null;
  const parts = parsed.pathname.replace(/\.git$/, '').split('/').filter(Boolean);
  if (parts.length !== 2) return null;
  if (!/^[A-Za-z0-9_.-]+$/.test(parts[0]) || !/^[A-Za-z0-9_.-]+$/.test(parts[1])) return null;
  return `https://github.com/${parts[0]}/${parts[1]}`;
}

export function validateSubmission(
  body: Record<string, unknown>,
  fallbackDeveloper: string,
): { data: SubmissionData } | { error: string } {
  const kindRaw = readString(body.kind, 16);
  const kind: SubmissionData['kind'] = kindRaw === 'update' || kindRaw === 'details' ? kindRaw : 'new';

  const id = readString(body.id, 128);
  if (!ID_RE.test(id)) {
    return { error: 'The identifier must start with a letter or number and use only letters, numbers, . _ @ + -' };
  }

  const name = readString(body.name, 80);
  if (!name) return { error: 'Falta el nombre.' };

  const version = readString(body.version, 64);
  if (!VERSION_RE.test(version)) {
    return { error: 'La versión no es válida (ejemplo: 1.2.0).' };
  }

  const type = readString(body.type, 32) as PackageType;
  if (!TYPES.includes(type)) return { error: 'Invalid package type.' };

  const summary = readString(body.summary, 160);
  if (!summary) return { error: 'Falta el resumen.' };

  const description = readString(body.description, 8000);
  const readme = readString(body.readme, 60000);
  if (kind !== 'details' && !description && !readme) {
    return { error: 'Add a description or a README.' };
  }

  const repoUrl = githubRepo(readString(body.repo, 300));
  if (!repoUrl) return { error: 'The repository must be an https://github.com/user/repo URL.' };

  const rawAsset = readString(body.asset, 1000);
  const assetUrl = kind === 'details' ? '' : publicHttpsUrl(rawAsset);
  if (kind !== 'details' && !assetUrl) {
    return { error: 'The package link must be a public https URL.' };
  }

  const rawIcon = readString(body.icon, 1000);
  const iconUrl = rawIcon ? publicHttpsUrl(rawIcon) : '';
  if (rawIcon && !iconUrl) return { error: 'The icon must be a public https URL.' };

  const license = readString(body.license, 80);
  const notes = readString(body.notes, 2000);
  const developer = readString(body.developer, 80) || fallbackDeveloper;

  return {
    data: {
      id, kind, name, version, type, summary, description, readme,
      repoUrl, assetUrl, iconUrl, developer, license, notes,
      sourceUrl: repoUrl,
    },
  };
}
