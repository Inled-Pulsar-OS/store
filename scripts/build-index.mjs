#!/usr/bin/env node
/**
 * Build the Pulsar Store catalog.
 *
 * Source of truth: packages/<id>/package.json (Pulsar Repo v1 manifests).
 * Outputs:
 *   index.json         -> v1 catalog used by AppInstall/pkm and the website
 *   schema/index.json  -> legacy flat catalog kept for old clients
 *   CATALOG.md         -> human-readable index
 *
 * Flags:
 *   --check   Verify the committed files are up to date, do not write.
 *   --force   Skip the immutability check (blocked in CI).
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PACKAGES = path.join(ROOT, "packages");
const INDEX = path.join(ROOT, "index.json");
const LEGACY = path.join(ROOT, "schema", "index.json");
const CATALOG_MD = path.join(ROOT, "CATALOG.md");
const META = path.join(ROOT, "pulsar-repo.json");

const TYPES = new Set([
  "flatpak", "deb", "rpm", "arch", "appimage",
  "gnome-extension", "sayri-skill", "sayri-plugin", "archive",
]);
const LEGACY_TYPES = {
  "gnome-extension": "gnome_extension",
  "sayri-skill": "sayri_skill",
  "sayri-plugin": "sayri_plugin",
};
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._@+-]*$/;
const SHA_RE = /^[A-Fa-f0-9]{64}$/;

const args = new Set(process.argv.slice(2));
const check = args.has("--check");
const force = args.has("--force");

class BuildError extends Error {}

function fail(message) {
  throw new BuildError(message);
}

function versionKey(version) {
  return String(version || "0").split(/[.+-]/).map((segment) => {
    const match = segment.match(/^(\d+)/);
    return match ? Number(match[1]) : 0;
  });
}

function compareVersions(a, b) {
  const left = versionKey(a);
  const right = versionKey(b);
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
    const diff = (left[i] || 0) - (right[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function sha256(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

function insidePackage(packageDir, relative) {
  const resolved = path.resolve(packageDir, relative);
  if (!resolved.startsWith(path.resolve(packageDir) + path.sep)) {
    fail(`path escapes its package directory: ${relative}`);
  }
  return resolved;
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    fail(`${path.relative(ROOT, file)}: ${error.message}`);
  }
}

function versionDate(manifest) {
  return manifest.releases.map((release) => release.date || "").sort().pop() || "";
}

function buildPackage(packageDir) {
  const folder = path.basename(packageDir);
  const manifestPath = path.join(packageDir, "package.json");
  if (!fs.existsSync(manifestPath)) fail(`${folder}: package.json is missing`);
  const manifest = readJson(manifestPath);

  const id = String(manifest.id || "").trim();
  if (!id || !ID_RE.test(id)) fail(`${folder}: invalid or missing id`);
  if (id !== folder) fail(`${folder}: id '${id}' must match the folder name`);

  const name = String(manifest.name || "").trim();
  const summary = String(manifest.summary || "").trim();
  if (!name) fail(`${id}: missing name`);
  if (!summary) fail(`${id}: missing summary`);
  if (summary.length > 160) fail(`${id}: summary is longer than 160 chars`);

  const type = String(manifest.type || "").trim();
  if (!TYPES.has(type)) fail(`${id}: unknown type '${type}'`);

  if (!Array.isArray(manifest.releases) || manifest.releases.length === 0) {
    fail(`${id}: at least one release is required`);
  }

  const releases = manifest.releases.map((release) => {
    const version = String(release.version || "").trim();
    if (!version) fail(`${id}: release without version`);
    if (!Array.isArray(release.assets)) fail(`${id} ${version}: assets must be a list`);

    const assets = release.assets.map((asset) => {
      const format = String(asset.format || "").trim().toLowerCase();
      const arch = String(asset.arch || "all").trim();
      if (asset.file) {
        const local = insidePackage(packageDir, String(asset.file));
        if (!fs.existsSync(local)) fail(`${id} ${version}: missing file '${asset.file}'`);
        const relative = path.relative(packageDir, local).split(path.sep).join("/");
        return {
          url: `packages/${id}/${relative}`,
          format,
          arch,
          size: fs.statSync(local).size,
          sha256: sha256(local),
        };
      }
      const url = String(asset.url || "").trim();
      const digest = String(asset.sha256 || "").trim();
      if (!url) fail(`${id} ${version}: asset needs file or url`);
      if (!SHA_RE.test(digest)) fail(`${id} ${version}: external asset needs sha256`);
      return {
        url,
        format,
        arch,
        size: Math.max(0, Number(asset.size) || 0),
        sha256: digest.toLowerCase(),
      };
    });

    if (assets.length === 0) {
      const metadata = manifest.metadata || {};
      const hasRef = metadata.ref || metadata.flatpakref_url || metadata.raw_content;
      if (type !== "flatpak" && !hasRef) fail(`${id} ${version}: no assets`);
    }

    const out = { version, channel: String(release.channel || "stable"), assets };
    if (release.date) out.date = String(release.date);
    if (release.notes) out.notes = String(release.notes);
    return out;
  });

  releases.sort((a, b) => compareVersions(b.version, a.version));

  const pkg = { id, name, summary, type, releases };
  for (const key of ["description", "developer", "license", "homepage", "source"]) {
    if (manifest[key]) pkg[key] = String(manifest[key]);
  }
  for (const key of ["categories", "screenshots"]) {
    if (Array.isArray(manifest[key]) && manifest[key].length) pkg[key] = manifest[key];
  }
  if (manifest.featured) pkg.featured = true;
  if (manifest.metadata) pkg.metadata = manifest.metadata;

  const icon = String(manifest.icon || "").trim();
  if (icon) {
    if (/^https?:\/\//.test(icon)) pkg.icon = icon;
    else if (fs.existsSync(insidePackage(packageDir, icon))) {
      pkg.icon = `packages/${id}/${icon}`;
    } else if (fs.existsSync(path.join(ROOT, "assets", "icons", path.basename(icon)))) {
      pkg.icon = `assets/icons/${path.basename(icon)}`;
    } else {
      fail(`${id}: icon '${icon}' not found`);
    }
  }

  return pkg;
}

function buildIndex(packages, updatedAt) {
  const meta = readJson(META);
  if (!meta.id || !meta.name) fail("pulsar-repo.json: id and name are required");
  const document = {
    schema: "pulsar-repo",
    version: 1,
    id: String(meta.id),
    name: String(meta.name),
    packages: packages.sort((a, b) => a.name.localeCompare(b.name)),
    updated_at: updatedAt,
  };
  for (const key of ["description", "homepage"]) {
    if (meta[key]) document[key] = String(meta[key]);
  }
  return document;
}

/** The pre-v1 flat catalog, so older AppInstall builds keep working. */
function buildLegacy(v1) {
  const packages = v1.packages.map((pkg) => {
    const release = pkg.releases[0] || { version: "1.0", assets: [] };
    const legacyType = LEGACY_TYPES[pkg.type] || pkg.type;
    const metadata = { ...(pkg.metadata || {}) };
    if (metadata.readme_url) {
      metadata.readme_url = metadata.readme_url;
    }
    const formats = {};
    let downloadUrl = "";
    for (const asset of release.assets) {
      if (asset.format) formats[asset.format] = asset.url;
      if (!downloadUrl && (asset.arch === "all" || asset.arch === "x86_64")) {
        downloadUrl = asset.url;
      }
    }
    const entry = {
      id: pkg.id,
      type: legacyType,
      name: pkg.name,
      description: pkg.description || pkg.summary,
      version: release.version,
      author: pkg.developer || "Pulsar",
      download_url: downloadUrl,
      icon_url: pkg.icon || "",
      demo_urls: pkg.screenshots || [],
      github_url: pkg.source || pkg.homepage || "",
      readme_url: metadata.readme_url || "",
      promo_url: "",
      skill_md: typeof metadata.raw_content === "string" ? metadata.raw_content : "",
      security_report: metadata.security_report || {},
      metadata,
      formats,
    };
    return entry;
  });

  return {
    version: 1,
    updated_at: Math.floor(Date.now() / 1000),
    announcement: {
      title: "Publish your App or Plugin on Pulsar Store",
      description:
        "Have an application, GNOME extension or Sayri plugin? Open a pull request " +
        "and Actions will validate it automatically.",
      action_label: "Submit an Application",
      action_url:
        "https://github.com/Inled-Pulsar-OS/store/compare?expand=1",
    },
    packages,
  };
}

/** Reject edits to an already published version's payload. */
function checkImmutability(next, previous) {
  if (!previous || force) return;
  const published = new Map();
  for (const pkg of previous.packages || []) {
    for (const release of pkg.releases || []) {
      for (const asset of release.assets || []) {
        published.set(`${pkg.id}@${release.version}:${asset.url}`, asset.sha256);
      }
    }
  }
  for (const pkg of next.packages) {
    for (const release of pkg.releases) {
      for (const asset of release.assets) {
        const key = `${pkg.id}@${release.version}:${asset.url}`;
        if (published.has(key) && published.get(key) !== asset.sha256) {
          fail(
            `${pkg.id} ${release.version}: asset already published with a different ` +
            "sha256. Bump the version instead of overwriting a release."
          );
        }
      }
    }
  }
}

function buildCatalogMarkdown(v1) {
  const lines = [
    "# Pulsar Store catalog",
    "",
    `Generated from \`packages/*/package.json\` — ${v1.packages.length} packages.`,
    "",
    "| Package | Version | Type | Developer |",
    "| --- | --- | --- | --- |",
  ];
  for (const pkg of v1.packages) {
    const release = pkg.releases[0] || { version: "—" };
    lines.push(
      `| **${pkg.name}** (\`${pkg.id}\`) | ${release.version} | ${pkg.type} | ` +
      `${pkg.developer || "—"} |`
    );
  }
  lines.push("", "Add a source in AppInstall or run `pkm repo add <index.json URL>`.", "");
  return lines.join("\n");
}

function main() {
  if (!fs.existsSync(PACKAGES)) fail("packages/ is missing");
  const dirs = fs
    .readdirSync(PACKAGES, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(PACKAGES, entry.name))
    .sort();

  const packages = dirs.map(buildPackage);
  const ids = new Set();
  for (const pkg of packages) {
    if (ids.has(pkg.id)) fail(`duplicate package id: ${pkg.id}`);
    ids.add(pkg.id);
  }

  let previous = null;
  if (fs.existsSync(INDEX)) {
    try {
      previous = JSON.parse(fs.readFileSync(INDEX, "utf8"));
    } catch {
      previous = null;
    }
  }
  const updatedAt = check && previous?.updated_at
    ? previous.updated_at
    : new Date().toISOString().replace(/\.\d{3}Z$/, "Z");

  const v1 = buildIndex(packages, updatedAt);
  checkImmutability(v1, previous);
  const legacy = buildLegacy(v1);
  const legacyCurrent = fs.existsSync(LEGACY)
    ? JSON.parse(fs.readFileSync(LEGACY, "utf8"))
    : null;
  if (legacyCurrent?.updated_at) legacy.updated_at = legacyCurrent.updated_at;

  const outputs = [
    [INDEX, JSON.stringify(v1, null, 2) + "\n"],
    [LEGACY, JSON.stringify(legacy, null, 2) + "\n"],
    [CATALOG_MD, buildCatalogMarkdown(v1)],
  ];

  if (check) {
    let stale = false;
    for (const [file, content] of outputs) {
      const current = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
      if (current !== content) {
        console.error(`${path.relative(ROOT, file)} is out of date`);
        stale = true;
      }
    }
    if (stale) {
      console.error("Run `npm run build` and commit the result.");
      process.exit(1);
    }
    console.log(`Catalog OK (${v1.packages.length} packages)`);
    return;
  }

  for (const [file, content] of outputs) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }
  console.log(`Built index.json (${v1.packages.length} packages)`);
}

try {
  main();
} catch (error) {
  if (error instanceof BuildError) {
    console.error(`error: ${error.message}`);
    process.exit(1);
  }
  throw error;
}
