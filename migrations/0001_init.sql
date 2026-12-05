-- Pulsar Store — D1 (plan gratuito de Cloudflare).
-- Solo metadatos de cuenta y envíos. Los paquetes no se guardan aquí: viven en
-- GitHub Releases y se auditan en GitHub Actions.

CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  iccount_sub   TEXT NOT NULL UNIQUE,
  name          TEXT,
  email         TEXT,
  picture       TEXT,
  created_at    INTEGER NOT NULL,
  last_login_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS submissions (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id),
  status      TEXT NOT NULL DEFAULT 'queued'
              CHECK (status IN ('queued', 'auditing', 'approved', 'rejected', 'error')),
  slug        TEXT NOT NULL,
  name        TEXT NOT NULL,
  version     TEXT NOT NULL,
  type        TEXT NOT NULL,
  summary     TEXT NOT NULL,
  description TEXT,
  readme      TEXT,
  repo_url    TEXT NOT NULL,
  asset_url   TEXT NOT NULL,
  icon_url    TEXT,
  developer   TEXT,
  license     TEXT,
  notes       TEXT,
  source_url  TEXT,
  sha256      TEXT,
  size        INTEGER,
  release_url TEXT,
  report      TEXT,
  error       TEXT,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_submissions_user ON submissions(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_submissions_status ON submissions(status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_submissions_slug ON submissions(slug);
