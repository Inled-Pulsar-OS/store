-- Profiles, submission kind and audit timeline.

ALTER TABLE submissions ADD COLUMN kind TEXT NOT NULL DEFAULT 'new';
ALTER TABLE submissions ADD COLUMN events TEXT;

CREATE TABLE IF NOT EXISTS profiles (
  user_id      TEXT PRIMARY KEY REFERENCES users(id),
  handle       TEXT NOT NULL COLLATE NOCASE UNIQUE,
  display_name TEXT,
  avatar_url   TEXT,
  bio          TEXT,
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_profiles_handle ON profiles(handle);
