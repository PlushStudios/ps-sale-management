-- D1 isolated synthetic sessions only. Never import existing Neon data.
CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY,expires_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);
CREATE TABLE IF NOT EXISTS attempts (id INTEGER PRIMARY KEY CHECK(id=1),slot INTEGER NOT NULL,uses INTEGER NOT NULL CHECK(uses BETWEEN 1 AND 11));
