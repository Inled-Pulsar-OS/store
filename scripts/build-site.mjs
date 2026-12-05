#!/usr/bin/env node
/**
 * Assemble the deployable site in dist/.
 *
 *   web/*                -> dist/ (index.html, app.js, style.css, _headers)
 *   index.json           -> dist/index.json            (Pulsar Repo v1)
 *   schema/index.json    -> dist/schema/index.json     (legacy clients)
 *   assets/, packages/   -> dist/ (local payloads, when present)
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST = path.join(ROOT, "dist");

function copyDir(from, to) {
  if (!fs.existsSync(from)) return;
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const source = path.join(from, entry.name);
    const target = path.join(to, entry.name);
    if (entry.isDirectory()) copyDir(source, target);
    else if (entry.isFile()) fs.copyFileSync(source, target);
  }
}

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });

copyDir(path.join(ROOT, "web"), DIST);
copyDir(path.join(ROOT, "assets"), path.join(DIST, "assets"));
copyDir(path.join(ROOT, "packages"), path.join(DIST, "packages"));

const index = path.join(ROOT, "index.json");
if (!fs.existsSync(index)) {
  console.error("index.json is missing; run `npm run build-index` first");
  process.exit(1);
}
fs.copyFileSync(index, path.join(DIST, "index.json"));

const legacy = path.join(ROOT, "schema", "index.json");
if (fs.existsSync(legacy)) {
  fs.mkdirSync(path.join(DIST, "schema"), { recursive: true });
  fs.copyFileSync(legacy, path.join(DIST, "schema", "index.json"));
}

fs.writeFileSync(path.join(DIST, ".nojekyll"), "");
console.log(`Site assembled in ${path.relative(ROOT, DIST)}/`);
