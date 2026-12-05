-- Ownership of published packages, bans and administrator actions.

ALTER TABLE users ADD COLUMN banned_at INTEGER;
ALTER TABLE users ADD COLUMN ban_reason TEXT;

CREATE TABLE IF NOT EXISTS packages (
  id          TEXT PRIMARY KEY,
  user_id     TEXT REFERENCES users(id),
  banned_at   INTEGER,
  ban_reason  TEXT,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_packages_user ON packages(user_id);
