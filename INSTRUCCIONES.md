# 📖 Developer Submission & Packaging Guidelines

## 🤖 For AI agents

See **[SKILL.md](SKILL.md)** (also served as `/SKILL.md` on the site) for the
end-to-end procedure: manifests, checksums, PR flow and security model.

## 1. Sayri Skills (`sayri-skill`)

`.zip` containing:

- `SKILL.md`: frontmatter YAML metadata + prompt instructions.
- `scripts/`: executable helper scripts.
- `requirements.txt`: Python dependencies.

## 2. Sayri Plugins (`sayri-plugin`)

`.zip` containing:

- `manifest.json`: capabilities, sandbox level, required secrets and authorization config.
- `gateway.py`: daemon executed out-of-process in a `bwrap` sandbox.

## 3. GNOME Extensions (`gnome-extension`)

`.zip` containing:

- `metadata.json`: `uuid`, `name`, `shell-version` (GNOME 45+).
- `extension.js`: standard ESM code.

## 4. Desktop Applications (`flatpak`, `deb`, `rpm`, `arch`, `appimage`)

One compiled artifact per release:

- **Flatpak** (preferred): a `.flatpak` bundle, or a `.flatpakref` in `metadata.flatpakref_url`.
- **Native**: `.deb`, `.rpm`, `.pkg.tar.zst` or `.AppImage`.

Generic `.zip` archives of source code are not accepted for desktop apps; use
`archive` only for payloads that belong in `~/.local/share/<id>`.

Everything is published by pull request: `npm run build`, commit the regenerated
catalog and open the PR. See [README.md](README.md).
