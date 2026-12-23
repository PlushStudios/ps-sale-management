-- Run ONLY on separate ps_beta_auth database, as an owner distinct from ps_beta_runtime.
-- Provision limited login role separately via private console, never Git.
BEGIN;
DO $$ BEGIN
  IF current_database() <> 'ps_beta_auth' OR current_user = 'ps_beta_runtime' THEN
    RAISE EXCEPTION 'Wrong database or owner';
  END IF;
END $$;
CREATE SCHEMA beta_auth;
REVOKE ALL ON SCHEMA beta_auth FROM PUBLIC;
CREATE TABLE beta_auth.sessions (token_hash text PRIMARY KEY CHECK(token_hash ~ '^[a-f0-9]{64}$'), expires_at bigint NOT NULL);
CREATE TABLE beta_auth.attempts (id integer PRIMARY KEY CHECK(id=1), slot bigint NOT NULL, uses integer NOT NULL CHECK(uses BETWEEN 1 AND 11));
REVOKE ALL ON ALL TABLES IN SCHEMA beta_auth FROM PUBLIC;
GRANT USAGE ON SCHEMA beta_auth TO ps_beta_runtime;
GRANT SELECT, INSERT, DELETE ON beta_auth.sessions TO ps_beta_runtime;
GRANT SELECT, INSERT, UPDATE ON beta_auth.attempts TO ps_beta_runtime;
COMMIT;
