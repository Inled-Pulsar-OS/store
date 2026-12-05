/**
 * Catálogo de la tienda, leído en tiempo de build.
 *
 * Fuente de verdad: `index.json` (Pulsar Repo v1), generado desde
 * `packages/<id>/package.json`. Aquí no se inventa ningún dato: si un campo
 * no existe, queda vacío y la interfaz no lo muestra.
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

export interface Asset {
  url: string;
  format: string;
  arch: string;
  size: number;
  sha256: string;
}

export interface Release {
  version: string;
  channel: string;
  date?: string;
  notes?: string;
  assets: Asset[];
}

export interface SecurityReport {
  score?: number;
  status?: string;
  audited_by?: string;
  summary?: string;
  virustotal_detections?: number;
  timestamp?: number;
}

export interface PackageMetadata {
  readme?: string;
  readme_url?: string;
  security_report?: SecurityReport;
  [key: string]: unknown;
}

export interface PackageRecord {
  id: string;
  name: string;
  summary: string;
  description: string;
  type: string;
  developer: string;
  license: string;
  homepage: string;
  source: string;
  category: string;
  categorySlug: string;
  icon: string;
  screenshots: string[];
  featured: boolean;
  releases: Release[];
  version: string;
  notes: string;
  asset: Asset | null;
  metadata: PackageMetadata;
  readme: string;
  installCommand: string;
  typeLabel: string;
  platformLabel: string;
}

interface RawPackage {
  id: string;
  name?: string;
  summary?: string;
  description?: string;
  type?: string;
  developer?: string;
  license?: string;
  homepage?: string;
  source?: string;
  icon?: string;
  screenshots?: string[];
  featured?: boolean;
  releases?: Release[];
  metadata?: PackageMetadata;
}

export const CATEGORIES = [
  { name: 'Sayri skills', slug: 'sayri-skills', types: ['sayri-skill'] },
  { name: 'Sayri plugins', slug: 'sayri-plugins', types: ['sayri-plugin'] },
  { name: 'GNOME extensions', slug: 'gnome-extensions', types: ['gnome-extension'] },
  {
    name: 'Packages',
    slug: 'paquetes',
    types: ['flatpak', 'deb', 'rpm', 'arch', 'appimage', 'archive'],
  },
] as const;

const TYPE_LABELS: Record<string, string> = {
  flatpak: 'App',
  deb: 'App',
  rpm: 'App',
  arch: 'App',
  appimage: 'App',
  'gnome-extension': 'GNOME extension',
  'sayri-skill': 'Sayri skill',
  'sayri-plugin': 'Sayri plugin',
  archive: 'Package',
};

function categoryFor(type: string) {
  return CATEGORIES.find((category) => (category.types as readonly string[]).includes(type))
    || CATEGORIES[3];
}

function pickAsset(assets: Asset[] | undefined): Asset | null {
  if (!Array.isArray(assets) || assets.length === 0) return null;
  return assets.find((asset) => asset.arch === 'x86_64')
    || assets.find((asset) => asset.arch === 'all' || !asset.arch)
    || assets[0];
}

function compareVersions(a: string, b: string) {
  const left = String(a || '0').split(/[.+-]/).map((part) => parseInt(part, 10) || 0);
  const right = String(b || '0').split(/[.+-]/).map((part) => parseInt(part, 10) || 0);
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
    const diff = (left[i] || 0) - (right[i] || 0);
    if (diff) return diff;
  }
  return 0;
}

function readReadme(metadata: PackageMetadata): string {
  if (!metadata.readme) return '';
  const relative = String(metadata.readme);
  const resolved = path.resolve(ROOT, relative);
  if (!resolved.startsWith(path.join(ROOT, 'packages') + path.sep)) return '';
  try {
    return fs.readFileSync(resolved, 'utf8');
  } catch {
    return '';
  }
}

function load(): PackageRecord[] {
  const doc = JSON.parse(fs.readFileSync(path.join(ROOT, 'index.json'), 'utf8'));
  return (doc.packages as RawPackage[]).map((pkg) => {
    const releases = (pkg.releases || []).slice().sort(
      (a, b) => compareVersions(b.version, a.version),
    );
    const release = releases[0];
    const type = pkg.type || 'archive';
    const category = categoryFor(type);
    return {
      id: pkg.id,
      name: pkg.name || pkg.id,
      summary: pkg.summary || '',
      description: pkg.description || '',
      type,
      developer: pkg.developer || '',
      license: pkg.license || '',
      homepage: pkg.homepage || '',
      source: pkg.source || '',
      category: category.name,
      categorySlug: category.slug,
      icon: pkg.icon || '',
      screenshots: pkg.screenshots || [],
      featured: Boolean(pkg.featured),
      releases,
      version: release?.version || '',
      notes: release?.notes || '',
      asset: pickAsset(release?.assets),
      metadata: pkg.metadata || {},
      readme: readReadme(pkg.metadata || {}),
      installCommand: `pkm install ${pkg.id}`,
      typeLabel: TYPE_LABELS[type] || 'Package',
      platformLabel: type === 'gnome-extension'
        ? 'GNOME Shell'
        : type.startsWith('sayri') ? 'Sayri' : 'Pulsar OS',
    };
  });
}

export const packages: PackageRecord[] = load();
export const catalogUpdatedAt: string = (() => {
  try {
    const doc = JSON.parse(fs.readFileSync(path.join(ROOT, 'index.json'), 'utf8'));
    return doc.updated_at || '';
  } catch {
    return '';
  }
})();

export function countsByCategory(): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const category of CATEGORIES) counts[category.slug] = 0;
  for (const pkg of packages) counts[pkg.categorySlug] += 1;
  return counts;
}

export function packageById(id: string): PackageRecord | undefined {
  return packages.find((pkg) => pkg.id === id);
}

export function formatSize(bytes: number | undefined): string {
  if (!bytes) return '';
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = Number(bytes);
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  return `${value.toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

export function securityOf(pkg: PackageRecord): SecurityReport | null {
  const report = pkg.metadata.security_report;
  if (!report || typeof report !== 'object') return null;
  if (!Number.isFinite(Number(report.score))) return null;
  return report;
}
