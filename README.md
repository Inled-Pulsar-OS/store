# 3pp store

The official third-party store for contributors: apps, GNOME Shell extensions
and Sayri skills/plugins. One catalog, two clients:

- **AppInstall / `pkm`** — the native client (Libadwaita and the PulsarUI store).
- **3pp.inled.es** — the Astro website (`store-os.inled.es` is kept as a
  signpost to the new domain).

The catalog is still a static **Pulsar Repo v1** source of truth
(`packages/<id>/package.json` → `index.json`), so AppInstall works without any
API. Accounts, submissions and audits are an add-on for publishing, not a
requirement to consume the catalog.

---

## Architecture

| Piece | Runtime | Cost |
| --- | --- | --- |
| Website | Astro static build on Cloudflare Pages | Free |
| API (`/auth`, `/api`) | Pages Functions (Workers) | Free (100k requests/day) |
| Accounts + submissions | Cloudflare D1 | Free (5 GB, 5M reads/day, 100k writes/day) |
| Audit + release | GitHub Actions on a public repo | Free for public repositories |
| Package storage | GitHub Releases | Free |

No R2, KV, Queues, Durable Objects or paid Cloudflare features are used.
Secrets live in Cloudflare and GitHub, never in the repository.

### Publishing flow

1. The user signs in with **Iccount** (OAuth 2.0 + PKCE, code exchanged
   server-side; the secret never reaches the browser).
2. The web form sends only **metadata**: id, version, type, summary,
   description, README, GitHub repo and a public HTTPS link to the package.
3. The Worker validates it, applies rate limits, stores the submission in D1
   and dispatches `repository_dispatch` to GitHub Actions.
4. Actions downloads the package from the URL, computes its SHA-256, inspects
   archive paths and scripts, optionally queries VirusTotal and an LLM, and
   writes a report.
5. If it passes, Actions creates a GitHub **Release** with the package, adds
   `packages/<id>/package.json` + `README.md` to `main`, regenerates the
   catalog and calls the Worker back with the result.
6. If it fails, only the report is stored; the user sees it and can resubmit.

Nothing from the submission is executed. The package link is downloaded by a
GitHub-hosted runner, so there is no server-side execution surface in
Cloudflare. The worker receives signed progress callbacks for every stage
(download, archive scan, VirusTotal, AI, release, catalog commit), and the
submission page renders that timeline live.

### Updates, details and profiles

- `/update` publishes a new version of an existing package.
- `/edit` changes the listing without publishing a version: name, summary,
  description, README, icon, developer or license.
- `/cuenta` also edits the public creator profile: handle, display name, photo
  URL and a Markdown bio. Creator names in package pages link to
  `/perfil/?u=<handle>` when the profile exists.
- Packages without an `icon` get a deterministic monogram tile (first letter +
  fixed hue derived from the id), not generated artwork.

Package icons are served from `hosted.inled.es/cdn/<name>.png`; the Notes demo
package intentionally has no icon to exercise the fallback.

### Ownership, bans and administration

- A package belongs to the account that first published it: `/update` and
  `/edit` only list packages you own, and the API rejects anything else. A
  package you have not claimed yet is only editable when its `developer`
  matches your 3pp handle; after that first edit it is linked to your account.
- Administrators are configured with the `ADMIN_EMAILS` secret (comma-separated
  addresses), never in code. They can suspend accounts, remove packages from
  the store and assign a package to the 3pp handle that should maintain it, from
  `/admin`.
- Removing a package hides it from the web store (`/api/banned` is what the
  pages filter with) and blocks further updates.

The catalog is also served as static JSON at `/index.json` (Pulsar Repo v1) and
`/schema/index.json` (legacy flat catalog), which is what AppInstall reads when
the 3pp store is added as a source.

---

## Local development

Requires Node 22+ (the local API uses `node:sqlite`).

```bash
npm install
cp .dev.vars.example .dev.vars   # fill in the values
npm run dev                      # http://localhost:4321
```

`npm run dev` runs the Astro site **and** the real API handlers through
`scripts/dev-api.mjs`, backed by a local SQLite file at
`.wrangler/dev-store.sqlite` (schema applied automatically). This is only a dev
shim: production uses Cloudflare D1 with the same handler code.

`.dev.vars` is ignored by git. It needs:

```dotenv
ICCCOUNT_CLIENT_SECRET=...
SESSION_SECRET=<32+ random bytes>
AUDIT_CALLBACK_SECRET=<32+ random bytes>
GITHUB_TOKEN=            # optional locally; publishing returns 503 without it
ADMIN_EMAILS=you@example.com   # optional locally; superuser emails
```

To test the Iccount login locally, add this exact redirect URI to the OAuth
client in **Iccount → Developer options**:

```
http://localhost:4321/auth/callback
```

The production client uses `https://store-os.inled.es/auth/callback`.

Publishing locally also needs a GitHub token and the audit workflow on the
remote repository; without them the form returns a clear configuration error
instead of pretending to publish.

Other commands:

```bash
npm run build        # build index.json + Astro site into dist/
npm run preview      # preview the production build
npm run validate     # fail if the committed catalog is stale
npm run audit        # legacy manual/issue audit (scripts/audit.js)
```

---

## Production setup

### 1. Cloudflare Pages + D1

```bash
npx wrangler d1 create pulsar-store
# copy database_id into wrangler.toml

npx wrangler pages project create pulsar-store
npm run db:init:remote
```

In the Pages project, bind D1 as `DB` (wrangler.toml already declares it) and
set `3pp.inled.es` as the custom domain and keep `store-os.inled.es` attached
only to show the "this store has moved" notice.

Secrets (never in `wrangler.toml`):

```bash
npx wrangler pages secret put ICCCOUNT_CLIENT_SECRET --project-name pulsar-store
npx wrangler pages secret put SESSION_SECRET          --project-name pulsar-store
npx wrangler pages secret put AUDIT_CALLBACK_SECRET   --project-name pulsar-store
npx wrangler pages secret put GITHUB_TOKEN            --project-name pulsar-store
```

`wrangler.toml` only contains public values: issuer, client id, store origin and
the GitHub repository name.

### 2. Iccount client

- Client id: `ic_uKClg8qnr98s31kK2RkHnZWf` (already in `wrangler.toml`).
- Redirect URIs: `https://store-os.inled.es/auth/callback` (the Worker keeps
  this callback even on the new domain) and, for local development,
  `http://localhost:4321/auth/callback`.
- `COOKIE_DOMAIN=.inled.es` lets the callback on `store-os.inled.es` set the
  session cookie for `3pp.inled.es`; no token ever travels in a URL.
- Scopes: `openid profile email` (email/name only when the user shares them).
- Confidential client: the secret is used only by the Worker during the token
  exchange.

### 3. GitHub token for the Worker

Create a **fine-grained personal access token** limited to
`InledGroup/store`:

| Permission | Access | Why |
| --- | --- | --- |
| Contents | Read and write | `repository_dispatch` and checking whether an id already exists |
| Actions | Read and write | Dispatch the audit workflow / read runs |
| Metadata | Read (mandatory) | GitHub requires it |

No `Administration`, `Secrets`, `Workflows` or organisation-wide permissions
are needed. Store it as the `GITHUB_TOKEN` secret in Cloudflare only.

Actions itself uses the automatic `GITHUB_TOKEN` (declared in
`audit-submission.yml` with `contents: write`) to create releases and commits.

### 4. GitHub Actions secrets

Repository → Settings → Secrets and variables → Actions:

| Secret | Required | Purpose |
| --- | --- | --- |
| `AUDIT_CALLBACK_SECRET` | Yes | Signs the bundle URL and the audit callback (must match Cloudflare) |
| `VIRUSTOTAL_API_KEY` | Recommended | Malware lookup by SHA-256; required to auto-approve binary packages |
| `OPENAI_API_KEY` or `GROQ_API_KEY` | Optional | AI code review of extracted scripts |
| `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID` | For deploy | Used by `publish.yml` to deploy Pages |

Generate the shared secret with `openssl rand -base64 48` and use the same value
in both places. Never commit it.

If `VIRUSTOTAL_API_KEY` is missing, ZIP/skill packages can still pass static
review, but `.deb`, `.rpm`, AppImage and other binaries are rejected with an
explicit report. That is deliberate: the store does not approve binaries it
cannot scan.

---

## Security model

- **Public repository, zero secrets.** `.dev.vars`, `.env` and `.wrangler/` are
  ignored; CI secrets are configured in GitHub and Cloudflare.
- **No script execution.** The audit only lists archive entries and reads small
  text files. Package code is never run.
- **Server-side OAuth.** PKCE verifier + state live in a signed, HttpOnly,
  `SameSite=Lax` cookie; the code exchange uses the client secret in the Worker.
- **Signed sessions.** HMAC-SHA256, `HttpOnly`, `Secure` on HTTPS, 7 days.
- **CSRF.** Mutations require a same-origin `Origin` (or Fetch Metadata
  `same-origin`) in addition to `SameSite` cookies.
- **Rate limits (D1).** Max. 3 queued/auditing submissions per account and 10
  per 24 h. Failed dispatches are marked `error` and do not block the queue.
- **Input limits.** Metadata body < 120 KB; id/version allow-lists; name,
  summary, description and README length caps.
- **SSRF protection.** Package and icon links must be public HTTPS URLs without
  credentials, on standard ports, and cannot point to localhost, private ranges,
  link-local addresses or metadata hosts. Actions enforces HTTPS on redirects.
- **Id squatting.** If an id already exists, updates are only accepted when the
  manifest's `source` matches the submitted GitHub repository.
- **Immutability.** Published versions cannot be overwritten; `build-index`
  rejects checksum changes, and the audit rejects duplicate versions.
- **No free-text HTML.** READMEs are rendered with an escaping Markdown parser;
  no raw HTML or scripts are passed through.
- **CSP and headers.** `public/_headers` sets a strict CSP (`script-src 'self'`),
  `nosniff`, `frame-ancestors 'none'` and a restrictive permissions policy.

---

## Catalog format (unchanged)

| File | Purpose |
| --- | --- |
| `packages/<id>/package.json` | **Source of truth** for each package |
| `packages/<id>/README.md` | Optional README, referenced by `metadata.readme` |
| `index.json` | Generated v1 catalog (AppInstall, `pkm`, web) |
| `schema/index.json` | Legacy flat catalog for old clients |
| `CATALOG.md` | Generated human-readable index |

Published assets use immutable GitHub Release URLs with `sha256` and `size`.
`index.json` and `CATALOG.md` are generated by `npm run build` and must not be
edited by hand.

Maintainers can still publish a package with a pull request and
`npm run validate`; the audit dashboard is the normal path for external
developers.

Want your own repository? Fork
[`InledGroup/pulsar-repo-template`](https://github.com/InledGroup/pulsar-repo-template)
or read the [Pulsar Repo Format v1](https://github.com/InledGroup/appinstall/blob/main/docs/PULSAR_REPO_SPEC.md).
Add it in AppInstall or with `pkm repo add <url-to-index.json> "My repo"`.

---

## Layout

```
src/                    Astro pages, layouts, components, catalog loader
public/                 CSS, client scripts, _headers
functions/              Pages Functions (auth, submissions, internal callbacks)
  _lib/                 session, crypto, iccount, GitHub, D1, validation
migrations/             D1 schema
scripts/
  build-index.mjs       validates manifests and generates the catalogs
  audit-submission.mjs  GitHub Actions audit + release + catalog commit
  dev-api.mjs           local API shim for `npm run dev`
  audit.js              legacy manual/issue audit
.github/workflows/      validate-pr, publish, audit-submission, admin-delete
```

---

## Known limitations

- Iccount does not verify email addresses yet, so an account is identified by
  its `sub`, not by email.
- Local publishing requires the real GitHub token and the workflow on the remote
  repository; the local API reports `publish: false` in `/api/health` otherwise.
- D1 free tier has daily write limits; abused accounts hit the per-user limits
  first.
- The AI review depends on the configured provider; without a key the report
  states that only static analysis and VirusTotal ran.
