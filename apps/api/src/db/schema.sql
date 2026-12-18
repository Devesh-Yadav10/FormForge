-- Dynamic Form Builder — PostgreSQL schema.
-- Drafts live on `forms` (with an optimistic-locking `revision` column);
-- publishing copies the draft into an immutable `form_versions` row and
-- normalises its questions into `questions`. Submissions always reference
-- the exact version they were submitted against.

CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,
  name          TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS forms (
  id                 TEXT PRIMARY KEY,
  owner_id           TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title              TEXT NOT NULL,
  draft_schema       JSONB NOT NULL,
  status             TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published')),
  current_version_id TEXT,
  revision           INTEGER NOT NULL DEFAULT 1,  -- optimistic locking
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS form_versions (
  id             TEXT PRIMARY KEY,
  form_id        TEXT NOT NULL REFERENCES forms(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  schema         JSONB NOT NULL,  -- immutable snapshot, never UPDATE-d
  published_by   TEXT NOT NULL REFERENCES users(id),
  note           TEXT,
  published_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (form_id, version_number)
);

CREATE TABLE IF NOT EXISTS questions (
  id          TEXT NOT NULL,
  version_id  TEXT NOT NULL REFERENCES form_versions(id) ON DELETE CASCADE,
  key         TEXT NOT NULL,
  label       TEXT NOT NULL,
  type        TEXT NOT NULL,
  required    BOOLEAN NOT NULL DEFAULT false,
  position    INTEGER NOT NULL,
  definition  JSONB NOT NULL,
  PRIMARY KEY (version_id, id)
);

CREATE TABLE IF NOT EXISTS form_collaborators (
  form_id TEXT NOT NULL REFERENCES forms(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role    TEXT NOT NULL DEFAULT 'editor' CHECK (role IN ('editor','viewer')),
  PRIMARY KEY (form_id, user_id)
);

CREATE TABLE IF NOT EXISTS presence (
  form_id   TEXT NOT NULL REFERENCES forms(id) ON DELETE CASCADE,
  user_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  last_seen TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (form_id, user_id)
);

CREATE TABLE IF NOT EXISTS submissions (
  id           TEXT PRIMARY KEY,
  form_id      TEXT NOT NULL REFERENCES forms(id) ON DELETE CASCADE,
  version_id   TEXT NOT NULL REFERENCES form_versions(id),
  answers      JSONB NOT NULL,
  duration_ms  INTEGER,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_submissions_form ON submissions(form_id, submitted_at DESC);

-- The UNIQUE constraint is the real duplicate-submission guard: the API
-- inserts the key and the submission in one transaction, so a client retry
-- after a timeout collides here instead of creating a second submission.
CREATE TABLE IF NOT EXISTS idempotency_keys (
  key           TEXT PRIMARY KEY,
  form_id       TEXT NOT NULL REFERENCES forms(id) ON DELETE CASCADE,
  fingerprint   TEXT NOT NULL,
  submission_id TEXT NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS events (
  id           BIGSERIAL PRIMARY KEY,
  form_id      TEXT NOT NULL REFERENCES forms(id) ON DELETE CASCADE,
  version_id   TEXT REFERENCES form_versions(id),
  type         TEXT NOT NULL,
  question_key TEXT,
  session_id   TEXT,
  metadata     JSONB NOT NULL DEFAULT '{}',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_events_form ON events(form_id, created_at);
