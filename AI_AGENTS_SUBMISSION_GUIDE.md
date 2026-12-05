# AI Agent Submission Guide — Pulsar Store

> **Purpose**: how an AI coding agent (or a person) proposes an app, extension or
> Sayri skill to the Pulsar Store at <https://store-os.inled.es> by opening a
> pull request.
>
> Repository: <https://github.com/Inled-Pulsar-OS/store>

---

## How the store works

The Pulsar Store is a **static repository**, not an API. The source of truth is
one manifest per package:

```
packages/<id>/package.json      ← what you edit
index.json                      ← generated, v1 catalog (AppInstall/pkm + web)
schema/index.json               ← generated, legacy flat catalog (old clients)
CATALOG.md                      ← generated, human-readable index
```

`index.json`, `schema/index.json` and `CATALOG.md` are **never edited by hand**;
they are rebuilt from the manifests. The format is documented in
[Pulsar Repo Spec v1](https://github.com/InledGroup/appinstall/blob/main/docs/PULSAR_REPO_SPEC.md).

Publishing happens through a pull request:

1. `validate-pr.yml` runs `node scripts/build-index.mjs --check` on the PR:
   manifests, checksums, immutability. No secret and no PR code execution.
2. `submission-review.yml` labels the PR (`submission`, `needs-review`) and
   posts the next steps. Review is manual.
3. Merging to `main` runs `publish.yml`, which rebuilds the catalog and deploys
   the site to Cloudflare Pages.

## Package types

Pick the `type` that matches the payload:

| `type` | Payload | Installed with |
| --- | --- | --- |
| `flatpak` | `.flatpak`, or `metadata.flatpakref_url` / `metadata.ref` | `flatpak install` |
| `deb` | `.deb` asset | `dpkg -i` + `apt-get install -f` |
| `rpm` | `.rpm` asset | `rpm -i` |
| `arch` | `.pkg.tar.zst` asset | `pacman -U` |
| `appimage` | `.AppImage` asset | copied to `/usr/bin` |
| `gnome-extension` | extension zip, or `metadata.uuid` | GNOME Shell installer |
| `sayri-skill` | `.zip`, or `metadata.raw_content` | extracted into `~/.config/sayri/skills` |
| `sayri-plugin` | `.zip` | extracted into `~/.config/sayri/plugins` |
| `archive` | `.zip` / `.tar.*` | extracted into `~/.local/share/<id>` |

### 1. Sayri skill (`sayri-skill`)

```
sayri-skill-my-skill.zip
├── SKILL.md            # required: YAML frontmatter + prompt instructions
├── scripts/            # optional helpers
├── tools/              # optional tool definitions
└── requirements.txt    # optional Python dependencies
```

```yaml
---
name: sayri-skill-my-skill
title: My Custom Skill
description: What this skill does for Sayri.
version: 1.0.0
author: your-github-username
sandbox_level: LEVEL_1_READONLY
allowed_tools: [tool_name_1, tool_name_2]
required_secrets: [SECRET_NAME]
---
```

### 2. Sayri plugin / gateway (`sayri-plugin`)

Out-of-process sandboxed gateways (Discord, Telegram, MCP, Matrix…).

```
sayri-gateway-myplatform.zip
├── manifest.json       # required
├── gateway.py          # required entrypoint daemon
├── requirements.txt    # optional
└── README.md           # optional
```

`manifest.json` keys: `id`, `name`, `version`, `author`, `description`,
`entrypoint`, `sandbox_level`, `required_secrets`, `authorization`
(`mode`, `allowed_users`, `pairing_pin_required`, rate limits), `capabilities`,
`allowed_domains`. Keep `allowed_users` empty: users pair themselves with an OTP
PIN on first message instead of being hardcoded.

### 3. GNOME extension (`gnome-extension`)

```
my-extension.zip
├── metadata.json       # required: uuid, name, shell-version (45+)
├── extension.js        # required ESM code
├── stylesheet.css      # optional
└── prefs.js            # optional
```

### 4. Desktop applications (`flatpak`, `deb`, `rpm`, `arch`, `appimage`)

- **Flatpak (preferred)**: a real `.flatpak` bundle, or a `.flatpakref` in
  `metadata.flatpakref_url`.
- **Native**: a compiled `.deb`, `.rpm`, `.pkg.tar.zst` or `.AppImage`.

Never submit a generic `.zip` of unpacked source for a desktop app; use
`type: "archive"` only for things that are meant to live in
`~/.local/share/<id>`.

## Manifest anatomy

```json
{
  "id": "com.ejemplo.App",
  "name": "Mi app",
  "summary": "One line, max 160 characters.",
  "type": "deb",
  "developer": "Tu nombre",
  "license": "GPL-3.0-or-later",
  "homepage": "https://ejemplo.com",
  "icon": "icons/com.ejemplo.App.png",
  "screenshots": ["screenshots/1.png"],
  "releases": [
    {
      "version": "1.0.0",
      "channel": "stable",
      "date": "2026-12-05",
      "notes": "Primera versión.",
      "assets": [{ "file": "com.ejemplo.App_1.0.0_amd64.deb", "format": "deb", "arch": "x86_64" }]
    }
  ]
}
```

Rules enforced by the build:

- `id` matches the folder name and the regex `[A-Za-z0-9][A-Za-z0-9._@+-]*`.
- `name` and `summary` are required; `summary` ≤ 160 characters.
- `type` is one of the table above; at least one release.
- Assets are either a **local file** next to the manifest (file name inside the
  package folder) or an **external URL** that must carry `sha256` (HTTPS only).
  `size` and `sha256` are computed for local files, so do not invent them.
- Paths may not escape the package folder.
- **A published version is immutable**: changing the `sha256` of an asset
  already in `index.json` fails the build. Bump `version` instead.

## Submitting (agent procedure)

```bash
git clone https://github.com/<you>/store && cd store
git switch -c submit/<id>

mkdir -p packages/<id>
# write packages/<id>/package.json and drop payloads beside it
cp /path/to/payload packages/<id>/

npm ci
npm run build                       # regenerates index.json, legacy, CATALOG.md
git add packages/<id> index.json schema/index.json CATALOG.md
git commit -m "feat(store): add <id> <version>"
git push -u origin submit/<id>
gh pr create --repo Inled-Pulsar-OS/store --fill
```

Then watch the PR:

```bash
gh pr checks --repo Inled-Pulsar-OS/store <number>
```

If `validate-pr` fails, read the message: it names the package, the version and
the field. Fix the manifest and push again.

## Updating a package

Add a **new release** at the top of `releases[]` with a higher `version`; keep
the old entries untouched. Delete or rewrite only the payloads that no version
references anymore.

## Removing a package

Open a PR that deletes `packages/<id>/` and rerun `npm run build`. Maintainers
can also run the `admin-delete-package` workflow.

## Security model

- Repos are untrusted by design: AppInstall executes **fixed install actions per
  `type`** and never commands taken from a manifest.
- Every asset is downloaded to a temporary file, verified against `sha256` and
  only then installed.
- `metadata` is informational; it is never executed.
- Review is manual. Explain in the PR what the payload does, especially for
  `sayri-plugin` and `sayri-skill`, which land in the user's Sayri config.

## Quick reference

| Action | Command |
| --- | --- |
| Rebuild everything | `npm run build` |
| Validate catalog | `npm run validate` |
| Rebuild index only | `npm run build-index` |
| Assemble `dist/` | `npm run build-site` |
| Serve locally | `python3 -m http.server 8080 --directory dist` |
| Client refresh | `pkm repo refresh` |
