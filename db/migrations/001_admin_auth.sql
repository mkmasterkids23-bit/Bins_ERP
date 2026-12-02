CREATE TABLE IF NOT EXISTS admin_auth_credentials (
  singleton SMALLINT PRIMARY KEY CHECK (singleton = 1),
  password_hash TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS admin_auth_sessions (
  session_hash CHAR(64) PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS admin_auth_sessions_expires_at_idx
  ON admin_auth_sessions (expires_at);
